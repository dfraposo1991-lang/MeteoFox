import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

REPO=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(REPO/"scripts"))
import avisos_campos as fields
import avisos_recovery as r
import atualizar_precipitacao as update
from avisos_auto_status import diagnose

CYCLE=dt.datetime(2026,12,21,6,tzinfo=dt.timezone.utc)


def grid(task, area):
    w,e,s,n=r.AREAS[area]
    if task.res=="native":
        x,y=np.meshgrid(np.linspace(w+.03,e-.03,32),np.linspace(s+.03,n-.03,42))
        # Avoid degeneracies, preserve native coordinate array order.
        x[1::2]+=0.01
        return x.ravel(),y.ravel()
    step=float(task.res.replace("p","."))
    xs=np.arange(np.ceil(w/step-1e-7),np.floor(e/step+1e-7)+1)*step
    ys=np.arange(np.ceil(s/step-1e-7),np.floor(n/step+1e-7)+1)*step
    x,y=np.meshgrid(xs,ys[::-1]);return x.ravel(),y.ravel()


def grib(task):
    n=task.name
    units=("m" if task.model=="ifs" else "kg m**-2") if n in r.ACCUM else ("kg m**-2 s**-1" if n in r.RATE else "J kg**-1" if n in r.CAPE else "K" if n[0]=="t" else "kg kg**-1")
    upper=n in {"t850","t700","t500","q850","q700"}
    return dict(dataDate=int(task.cycle.strftime("%Y%m%d")),dataTime=task.cycle.hour*100,endStep=task.lead,
                startStep=0 if n in r.ACCUM else task.lead,stepType="accum" if n in r.ACCUM else "instant",
                units=units,typeOfLevel="isobaricInhPa" if upper else "surface",level=int(n[1:]) if upper else 0,
                shortName=r.SHORT_NAMES.get(n,n[0] if upper else n),
                centre={"ifs":"ecmf","aifs-single":"ecmf","gfs":"kwbc","icon":"edzw"}[task.model],
                **({"packingError":0.0} if task.model=="ifs" and n=="tp" else {}))


def field(task, area):
    x,y=grid(task,area)
    # Localised intense, convective area over mainland Portugal; benign elsewhere.
    wet=(np.abs(x+8)<.45)&(np.abs(y-39.5)<.55)
    if area!="B": wet=(np.abs(x-(x.min()+x.max())/2)<.3)&(np.abs(y-(y.min()+y.max())/2)<.3)
    h=task.lead;n=task.name
    if n in r.ACCUM:
        val=np.where(wet, max(0,min(h,24)-6)*5.,0.0)
        if n in {"cp","ACPCP","RAIN_CON"}:val*=.3
        if task.model=="ifs":val/=1000
    elif n in r.RATE:val=np.where(wet,12/3600.,0.)
    elif n in r.CAPE:val=np.where(wet,450.,0.)
    elif n[0]=="t":val=np.full(len(x),{"t850":288,"t700":280,"t500":254}[n])
    else:val=np.full(len(x),.008)
    return x,y,val.astype("f4")


def fixture(root,task):
    for area in r.areas(task.model,task.res):
        x,y,z=field(task,area)
        meta=dict(identity=task.identity(area),grib=grib(task),grid_uuid="a27b8de618c411e4820ab5b098c6a5c0" if task.res=="native" else None)
        r.atomic_npz(task.path(root,area),x=x,y=y,value=z,metadata=json.dumps(meta))


class RecoverTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)

    def test_requirements_and_islands(self):
        self.assertEqual(len(r.tasks(CYCLE)),508)
        self.assertEqual({(t.model,t.res,t.lead) for t in r.tasks(CYCLE)}.__len__(),141)
        for task in r.tasks(CYCLE):
            if task.model!="ifs": self.assertEqual(r.areas(task.model,task.res),("B",))
        self.assertEqual(r.areas("ifs","0p25"),("acores","madeira"))

    def test_temporal_and_unit_validation(self):
        t=r.Task(CYCLE,"gfs","0p25",9,"APCP")
        r.check_metadata(t,grib(t))
        for change in ({"dataTime":0},{"endStep":12},{"startStep":6},{"units":"m"},{"shortName":"cp"}):
            with self.subTest(change=change),self.assertRaises(ValueError):
                r.check_metadata(t,dict(grib(t),**change))
        t=r.Task(CYCLE,"aifs-single","0p25",12,"q850")
        with self.assertRaises(ValueError):r.check_metadata(t,dict(grib(t),level=700))

    def test_gfs_whole_day_index_and_duplicate_six_hour_record(self):
        def line(i, offset, token):return f"{i}:{offset}:d=2026122106:{token}"
        for lead, token, want in [(24,"APCP:surface:0-1 day acc fcst:",100),(48,"APCP:surface:0-2 day acc fcst:",100),(6,"APCP:surface:0-6 hour acc fcst:",200)]:
            lines=[line(1,100,token),line(2,200,token if lead==6 else "OTHER:surface:instant:"),line(3,300,"OTHER:surface:instant:")]
            with patch.object(fields,"index",return_value=lines),patch.object(fields,"read",return_value=b"GRIB") as read:
                self.assertEqual(list(fields.messages("gfs",CYCLE,lead,"0p25",["APCP"])),[("APCP",b"GRIB")])
                self.assertEqual(read.call_args.args[1],(want,100))
        with patch.object(fields,"index",return_value=[line(1,100,"PRATE:surface:2 day fcst:"),line(2,200,"OTHER:surface:instant:")]),patch.object(fields,"read",return_value=b"GRIB"):
            self.assertEqual(list(fields.messages("gfs",CYCLE,48,"0p25",["PRATE"])),[("PRATE",b"GRIB")])

    def test_icon_specific_accumulation(self):
        t=r.Task(CYCLE,"icon","native",9,"RAIN_CON")
        meta=dict(grib(t),units="kg m**-2 s**-1",centre="edzw",discipline=0,parameterCategory=1,parameterNumber=76,shortName="crr")
        r.check_metadata(t,meta)
        for change in ({"parameterNumber":1},{"stepType":"instant"},{"startStep":6}):
            with self.assertRaises(ValueError):r.check_metadata(t,dict(meta,**change))

    def test_resume_only_missing_and_other_model_not_blocked(self):
        tasks=[r.Task(CYCLE,"ifs","0p1",6,"tp"),r.Task(CYCLE,"gfs","0p25",6,"APCP"),r.Task(CYCLE,"icon","native",6,"TOT_PREC")]
        attempted=[]
        def first(root, task):
            attempted.append(task)
            if task.model=="ifs":raise OSError("temporary")
            fixture(root,task)
        with patch.object(r,"tasks",return_value=tasks):
            r.recover(self.root,[CYCLE],10,workers=2,collect=first)
            self.assertCountEqual(attempted,tasks)
            self.assertFalse(r.complete(self.root,tasks[0]))
            self.assertTrue(all(r.complete(self.root,t) for t in tasks[1:]))
            second=[]
            def resume(root,task):second.append(task);fixture(root,task)
            r.recover(self.root,[CYCLE],10,workers=2,collect=resume)
            self.assertEqual(second,[tasks[0]])

    def test_reject_wrong_cycle_and_corrupt_cache(self):
        t=r.Task(CYCLE,"gfs","0p25",6,"APCP");fixture(self.root,t)
        wrong=r.Task(CYCLE+dt.timedelta(hours=6),"gfs","0p25",6,"APCP")
        p=wrong.path(self.root,"B");p.parent.mkdir(parents=True);p.write_bytes(t.path(self.root,"B").read_bytes())
        self.assertFalse(r.complete(self.root,wrong))
        p.write_bytes(b"not an npz");self.assertFalse(r.complete(self.root,wrong))
        self.assertTrue(r.complete(self.root,t))

    def test_significant_reset_of_accumulated_field_rejected(self):
        model,res="gfs","0p25"
        with patch.object(r,"MODELS",((model,res,1),)),patch.object(r,"FIELDS",{model:("APCP",)}):
            for h in range(6,55):fixture(self.root,r.Task(CYCLE,model,res,h,"APCP"))
            task=r.Task(CYCLE,model,res,8,"APCP")
            x,y,z,meta=r.load_field(self.root,task,"B")
            r.atomic_npz(task.path(self.root,"B"),x=x,y=y,value=np.zeros_like(z),metadata=json.dumps(meta))
            with self.assertRaisesRegex(ValueError,"Acumulado diminuiu"):
                r.assemble(self.root,self.root/"assembled",CYCLE)

    def test_ifs_packing_tolerance_preserves_small_negative_but_rejects_reset(self):
        with patch.object(r,"MODELS",(("ifs","0p1",3),)),patch.object(r,"FIELDS",{"ifs":("tp",)}):
            for h in range(6,55,3):
                t=r.Task(CYCLE,"ifs","0p1",h,"tp");x,y,z=field(t,"B")
                z=np.full_like(z,0.010 if h==6 else 0.0098779297)
                meta=dict(identity=t.identity("B"),grib=dict(grib(t),packingError=0.0001220703125),grid_uuid=None)
                r.atomic_npz(t.path(self.root,"B"),x=x,y=y,value=z,metadata=json.dumps(meta))
            r.assemble(self.root,self.root/"assembled",CYCLE)
            t=r.Task(CYCLE,"ifs","0p1",9,"tp");x,y,z,meta=r.load_field(self.root,t,"B")
            r.atomic_npz(t.path(self.root,"B"),x=x,y=y,value=np.zeros_like(z),metadata=json.dumps(meta))
            with self.assertRaisesRegex(ValueError,"Acumulado diminuiu"):
                r.assemble(self.root,self.root/"assembled",CYCLE)

    def test_wrong_model_centre_rejected(self):
        t=r.Task(CYCLE,"gfs","0p25",6,"APCP")
        with self.assertRaises(ValueError):r.check_metadata(t,dict(grib(t),centre="ecmf"))

    def test_missing_grid_cell_rejected(self):
        t=r.Task(CYCLE,"ifs","0p25",6,"tp");x,y,z=field(t,"madeira")
        with self.assertRaises(ValueError):r.check_grid(t,"madeira",x[:-1],y[:-1],z[:-1])

    def test_no_cycle_regression_and_recent_candidate_window(self):
        previous=CYCLE-dt.timedelta(hours=12)
        now=CYCLE+dt.timedelta(hours=9,minutes=23)
        self.assertEqual(update.candidates(previous,now),[CYCLE,CYCLE+dt.timedelta(hours=6)])
        self.assertEqual(update.candidates(CYCLE,now,CYCLE),[])
        self.assertEqual(update.candidates(previous,now,CYCLE),[CYCLE])

    def test_new_infrastructure_never_collects_pre_cutover_cycles(self):
        first=CYCLE+dt.timedelta(hours=12)
        previous=CYCLE-dt.timedelta(hours=12)
        now=first-dt.timedelta(minutes=30)
        self.assertEqual(update.candidates(previous,now,not_before=first),[])
        self.assertEqual(update.candidates(previous,now,explicit=CYCLE,not_before=first),[])
        self.assertEqual(update.candidates(previous,first+dt.timedelta(hours=4),not_before=first),[first])
        self.assertEqual(update.candidates(previous,first+dt.timedelta(hours=10),not_before=first),
                         [first,first+dt.timedelta(hours=6)])
        pub=self.root/"pub.json"
        pub.write_text(json.dumps({"run":previous.isoformat()}))
        output=self.root/"candidate.json"
        with patch.object(r,"collect_field",side_effect=AssertionError("Pre-cutover download")) as collect:
            state=update.run(self.root,pub,output,1,now=now,not_before=first)
        collect.assert_not_called()
        self.assertEqual(state["candidates"],{})
        self.assertEqual(state["state"],"waiting_for_first_cycle")
        self.assertEqual(diagnose({"run":previous.isoformat()},state,now)["state"],"waiting_for_first_cycle")
        self.assertFalse(output.exists())

    def test_partial_does_not_change_published_json(self):
        p=self.root/"previous.json";p.write_text(json.dumps({"run":(CYCLE-dt.timedelta(hours=6)).isoformat()}))
        out=self.root/"candidate.json";out.write_text("old candidate")
        t=r.Task(CYCLE,"gfs","0p25",6,"APCP")
        with patch.object(r,"tasks",return_value=[t]),patch.object(r,"recover",return_value={}):
            state=update.run(self.root,p,out,1,explicit=CYCLE,now=CYCLE+dt.timedelta(hours=8))
        self.assertEqual(state["state"],"pending")
        self.assertFalse(out.exists());self.assertEqual(update.read_run(p),CYCLE-dt.timedelta(hours=6))

    def test_status_distinguishes_stale_and_recovery(self):
        pub={"run":(CYCLE-dt.timedelta(hours=12)).isoformat()}
        now=CYCLE+dt.timedelta(hours=8)
        status={"last_attempt_utc":(now-dt.timedelta(minutes=10)).isoformat(),"state":"pending","candidates":{}}
        self.assertEqual(diagnose(pub,status,now)["state"],"recovering")
        self.assertEqual(diagnose(pub,status,now+dt.timedelta(hours=1))["state"],"scheduler_or_runner_delay")
        self.assertEqual(diagnose(pub,None,now)["state"],"unknown")

    @unittest.skipIf(os.getenv("AUTO_FAST_TESTS")=="1", "Full equivalence already checked in PR CI")
    def test_all_fields_reassemble_losslessly_and_v16d_validates(self):
        legacy=self.root/"legacy";assembled=self.root/"assembled"
        # Construct the original combined NPZ layout directly from the same raw fixture.
        for model,res,step in r.MODELS:
            for lead in range(6,55,step):
                for name in r.FIELDS[model]:fixture(self.root,r.Task(CYCLE,model,res,lead,name))
                for area in r.areas(model,res):
                    vals={};metadata={}
                    for name in r.FIELDS[model]:
                        t=r.Task(CYCLE,model,res,lead,name);x,y,z=field(t,area);vals[name]=z;metadata[name]=grib(t)
                    r.atomic_npz(legacy/model/r.stamp(CYCLE)/f"{area}_{res}_{lead:03}.npz",x=x,y=y,**vals,metadata=json.dumps(metadata))
        r.assemble(self.root,assembled,CYCLE)
        for file in legacy.rglob("*.npz"):
            with np.load(file) as old,np.load(assembled/file.relative_to(legacy)) as new:
                self.assertEqual(set(old.files),set(new.files))
                for k in old.files:np.testing.assert_array_equal(old[k],new[k])
        a=self.root/"legacy.json";b=self.root/"new.json"
        for src,dst in ((legacy,a),(assembled,b)):
            subprocess.run([sys.executable,str(REPO/"scripts/avisos_v16d.py"),r.stamp(CYCLE),str(src),str(dst)],cwd=REPO,check=True,timeout=180)
        self.assertEqual(a.read_bytes(),b.read_bytes())
        data=update.validate_output(b,CYCLE,REPO/"avisos_limites.json")
        self.assertEqual(len(data["values"]),328)
        self.assertTrue(any(v>0 for row in data["values"] for v in row))
        self.assertEqual(len(data["models"]["AIFS"]),296)
        # Wrong model on islands is rejected.
        island=next(i for i in data["models"]["IFS"] if i not in data["models"]["AIFS"])
        data["models"]["AIFS"][island]=data["models"]["IFS"][island]
        b.write_text(json.dumps(data))
        with self.assertRaises(ValueError):update.validate_output(b,CYCLE,REPO/"avisos_limites.json")


if __name__=="__main__":unittest.main()
