"""Regression: candidate is independent; exact ICON-EU interval and safe fallback."""
import sys,json
from pathlib import Path
from tempfile import TemporaryDirectory
from datetime import datetime,timezone,timedelta
from unittest import TestCase
from unittest.mock import patch,Mock
from base64 import b64decode
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import convection26 as v
from legacy_convection_publication import publish_transition
import icon_eu_lpi as lpi
RUN=datetime(2026,12,30,12,tzinfo=timezone.utc)

def values(frame):return np.frombuffer(b64decode(frame["tcucb"]),dtype="u1").reshape(v.SHAPE)

class ThunderCandidateTests(TestCase):
    def test_candidate_lpi_handoff_exact_cohort_and_no_core_regression(self):
        for lag in (0,6):
            with self.subTest(lag=lag),TemporaryDirectory() as tmp,patch.object(v,"remap",return_value=lambda a:a.reshape(v.SHAPE)):
                root=Path(tmp);(root/"coordinates").mkdir()
                x,y=np.meshgrid(v.X,v.Y);x,y=x.ravel(),y.ravel()
                np.savez(root/"coordinates/grid.npz",x=x,y=y)
                digest=v.sha256(np.stack([x,y]).astype("<f4")).hexdigest()
                a=np.ones(v.SHAPE);runs={"ifs":RUN-timedelta(hours=lag),"gfs":RUN,"icon":RUN}
                for model,cycle in runs.items():
                    for h in range(6,55,3):
                        if model=="ifs":
                            v.save(root,cycle,"tp",h,a*.4*h)
                            if h>=9:
                                v.save(root,cycle,"profile",h,[a*40,a*65]);v.save(root,cycle,"mucape",h,a*80)
                        elif model=="gfs":
                            for name,m in [("APCP",.4),("ACPCP",.2)]:v.save(root,cycle,name,h,a*m*h)
                        else:
                            for name,m in [("TOT_PREC",.4),("RAIN_CON",.2)]:v.save(root,cycle,name,h,a.ravel()*m*h,digest)
                publish_transition(root)
                core=(root/v.FILE).read_bytes();prior=json.loads((root/v.THUNDER_FILE).read_text())
                self.assertEqual(len(prior["frames"]),14 if lag else 16)
                self.assertEqual(prior["frames"][0]["source"],"A+B" if lag else "V26:missing_previous")
                valid=np.zeros(v.SHAPE,bool);valid.ravel()[:35471]=True
                mean=np.where(valid,7,np.nan).astype("f4")
                h=12;path=lpi.filepath(root,RUN,h)
                # Invalid cycle must never influence radar/forecast scores.
                lpi.atomic(path,cycle="2026123006",lead=h,start=h-3,uuid=lpi.UUID,parameter="LPI_CON_MAX",mean=mean,valid=valid)
                publish_transition(root)
                wrong=json.loads((root/v.THUNDER_FILE).read_text())
                self.assertEqual(wrong["frames"],prior["frames"])
                lpi.atomic(path,cycle=RUN.strftime(lpi.STAMP),lead=h,start=h-3,uuid=lpi.UUID,parameter="LPI_CON_MAX",mean=mean,valid=valid)
                publish_transition(root)
                next=json.loads((root/v.THUNDER_FILE).read_text())
                self.assertEqual(core,(root/v.FILE).read_bytes())
                i=next["frames"].index(next["frames"][1]);old=values(prior["frames"][i]);new=values(next["frames"][i])
                self.assertTrue((new[valid]>=25).all());self.assertTrue((new[valid]>old[valid]).any())
                np.testing.assert_array_equal(new[~valid],old[~valid])
                self.assertEqual(next["icon_eu_run"],RUN.isoformat())
                self.assertIn("ICON-EU",next["frames"][i]["source"])
                self.assertEqual(next["frames"][0],prior["frames"][0])
                with patch.object(v,"build",side_effect=AssertionError("unnecessary rebuild")):
                    publish_transition(root)
                self.assertEqual(core,(root/v.FILE).read_bytes())

    def test_partial_group_only_retries_failed_hours(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            valid=np.zeros(v.SHAPE,bool);valid.ravel()[:35471]=True
            idx=np.arange(35471);bins=idx.copy();ns=np.bincount(bins,minlength=valid.size)
            def fail(c,p,h):
                if h==8:raise ValueError("unavailable")
                return np.full(768608,h,dtype="f4")
            with patch.object(lpi,"grid",return_value=(idx,bins,ns,valid)):
                survey=Mock(side_effect=fail)
                self.assertFalse(lpi.collect(root,RUN,survey,leads=(9,)))
                self.assertEqual([x.args[2] for x in survey.call_args_list],[7,8])
                retry=Mock(side_effect=lambda c,p,h:np.full(768608,h,dtype="f4"))
                self.assertTrue(lpi.collect(root,RUN,retry,leads=(9,)))
                self.assertEqual([x.args[2] for x in retry.call_args_list],[8,9])
                never=Mock(side_effect=AssertionError("duplicate"))
                self.assertTrue(lpi.collect(root,RUN,never,leads=(9,)))
                never.assert_not_called()
                mean,mask=lpi.load(lpi.filepath(root/"shared",RUN,9),RUN,9)
                self.assertEqual(float(mean[mask][0]),9.)

    def test_extended_lead_uses_exact_three_hour_max_without_extra_requests(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            valid=np.zeros(v.SHAPE,bool); valid.ravel()[:35471]=True
            idx=np.arange(35471);bins=idx.copy();ns=np.bincount(bins,minlength=valid.size)
            self.assertEqual([lpi.interval_start(x) for x in (47,48,51,54)],[46,47,48,51])
            for h in (49,50,52,53):
                with self.assertRaises(ValueError):lpi.interval_start(h)
            with patch.object(lpi,"grid",return_value=(idx,bins,ns,valid)):
                survey=Mock(side_effect=lambda c,p,h:np.full(768608,h,dtype="f4"))
                self.assertTrue(lpi.collect(root,RUN,survey,leads=(48,51,54)))
                self.assertEqual(sorted(x.args[2] for x in survey.call_args_list),[46,47,48,51,54])
                for lead in (48,51,54):
                    mean,mask=lpi.load(lpi.filepath(root/"shared",RUN,lead),RUN,lead)
                    self.assertEqual(float(mean[mask][0]),lead)
                survey.reset_mock();self.assertTrue(lpi.collect(root,RUN,survey,leads=(48,51,54)))
                survey.assert_not_called()
