"""Publish derived tiles to an isolated rolling ref, then attach immutable pointer.
Failure never prevents the existing six-city forecast from being published.
"""
from datetime import datetime
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
from skewt_grid import verify
BRANCH='refs/heads/meteofox-skewt-grid'

def publish(folder, target):
    data=json.loads(target.read_text())
    cycle=datetime.fromisoformat(data['run_utc'])
    verify(folder,cycle)
    root=Path.cwd()
    def git(*args,env=None,input=None):
        return subprocess.check_output(['git',*args],cwd=root,env=env,input=input,text=True).strip()
    prior=git('ls-remote','origin',BRANCH).split()
    previous_branch='refs/heads/meteofox-skewt-grid-previous'
    previous=git('ls-remote','origin',previous_branch).split()
    old=json.loads(git('show','HEAD:produtos_experimentais/previsao_ecmwf.json')).get('regional_soundings',{}).get('ref')
    # Preserve the snapshot still referenced by main until the new main data
    # are published. Shallow runner may not have the old orphan object.
    if old:
        import re
        if not re.fullmatch(r'[0-9a-f]{40}',old):raise ValueError('Referência anterior inválida')
        git('fetch','--no-tags','--depth=1','origin',old)

    with tempfile.TemporaryDirectory() as d:
        env=dict(os.environ,GIT_INDEX_FILE=str(Path(d)/'index'),GIT_WORK_TREE=str(folder.resolve()),GIT_AUTHOR_NAME='github-actions[bot]',GIT_AUTHOR_EMAIL='41898282+github-actions[bot]@users.noreply.github.com',GIT_COMMITTER_NAME='github-actions[bot]',GIT_COMMITTER_EMAIL='41898282+github-actions[bot]@users.noreply.github.com')
        git('read-tree','--empty',env=env)
        git('add','-f','-A','--',str(folder.resolve()),env=env)
        tree=git('write-tree',env=env)
        commit=git('commit-tree',tree,'-m',f'Skew-T regional {data["run_utc"]}',env=env)
        expected=prior[0] if prior else ''
        args=['push','--atomic','origin',f'--force-with-lease={BRANCH}:{expected}',f'{commit}:{BRANCH}']
        if old:
            args.extend([f'--force-with-lease={previous_branch}:{previous[0] if previous else ""}',f'{old}:{previous_branch}'])
        git(*args)
        assert git('ls-remote','origin',BRANCH).split()[0]==commit
    data['regional_soundings']={'schema':1,'run_utc':data['run_utc'],'ref':commit,'manifest_sha256':hashlib.sha256((folder/'manifest.json').read_bytes()).hexdigest()}
    tmp=target.with_suffix('.regional.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False))
    tmp.replace(target)
    print(f'Skew-T regional publicado: {commit}')
if __name__=='__main__':
    try:publish(Path(sys.argv[1]),Path(sys.argv[2]))
    except Exception as e:
        print(f'::warning::Skew-T regional não publicado; seis localidades preservadas: {type(e).__name__}: {e}')
