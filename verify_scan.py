"""Real background scanner, temporary workspaces, deterministic cancellation boundaries."""
from pathlib import Path
from threading import Event, Lock
from tempfile import TemporaryDirectory
from contextlib import closing
from unittest.mock import patch
import json
from verify_workspaces import bridge
import framelens as fl
import catalog as db
from verify_core import produce, Image, gen

def check_scanner(base):
    home=base/'home'
    old=base/'old'
    old.mkdir()
    produce(old/'video.mp4',0,3,False)
    ref=old/'reference.png'
    Image.fromarray(gen(24)).save(ref)
    new=base/'new'
    new.mkdir()
    for n in range(12):Image.fromarray(gen(n*30)).save(new/f'{n}.png')
    choice=dict(roots=[str(old),str(new)],vault=str(base))
    raw=json.dumps(choice)
    original=db.index_one
    called=[]
    mutex=Lock()
    waiting=Event()
    release=Event()
    def hold(p,info,stop,progress,engine=None):
        with mutex:
            called.append(p)
            should_wait=len(called)>4
        if should_wait:
            waiting.set()
            release.wait(8)
            db.check(stop)
        return original(p,info,stop,progress,engine)
    def finish(b):
        b.scan_thread.join(12)
        assert not b.scan_thread.is_alive(),'scanner did not exit'
        assert not b.scan_control
    def foreground(b):
        with b.state_lock:
            q=b.handle('source',dict(path=str(ref)))
            results=b.handle('query',dict(ref=q['id'],mode='photo'))
            assert len(results['hits'])==1 and results['hits'][0]['isSelf']
            assert b.handle('discover',dict(scope='all',limit=6,reset=True))['total']==1
            for op in ('restore','move','switchSpace','createSpace','selection','scan','importIndex'):
                try:b.handle(op,{})
                except ValueError as e:assert '扫描' in str(e)
                else:raise AssertionError(f'conflicting write {op}')
    with bridge(home) as b:
        b.handle('init',{})
        snap=b.handle('scan',dict(roots=[str(old)],vault=str(base)))
        assert snap['count']==2
        with patch.object(db,'index_one',hold):
            b.startScan(raw)
            try:
                assert waiting.wait(8)
                assert b.scanCommand('pause')
                foreground(b)
                assert b.scanCommand('stop')
            finally:
                release.set()
                finish(b)
        with closing(db.connect(home)) as c:
            cached=[r[0] for r in c.execute('select path from staging')]
            assert len(cached)==4,cached
            assert c.execute('select count(*) from files').fetchone()[0]==2
        assert len(b.files)==2
    print('PASS background search, random playback list, write guard, stop while paused, 4/12 cached')
    with bridge(home) as b:
        state=b.handle('init',{})
        assert state['resume']['cached']==4 and state['selection']['roots']==choice['roots']
        Image.fromarray(gen(500)).resize((72,60)).save(cached[0])
        visited=[]
        def spy(p,*args):
            visited.append(p)
            return original(p,*args)
        building=Event()
        resume_build=Event()
        real_duplicates=fl.duplicates
        def hold_build(*args,**kw):
            building.set()
            resume_build.wait(8)
            db.check(args[2])
            return real_duplicates(*args,**kw)
        with patch.object(db,'index_one',spy),patch.object(fl,'duplicates',hold_build):
            b.startScan(raw)
            try:
                assert building.wait(10),'did not reach grouping'
                assert b.scanCommand('pause')
                resume_build.set()
                foreground(b)
                assert b.scan_thread.is_alive()
                assert b.scanCommand('resume')
            finally:
                resume_build.set()
                if b.scan_control and not b.scan_control.gate.is_set():b.scanCommand('stop')
                finish(b)
        assert len(visited)==9 and cached[0] in visited and not set(cached[1:]).intersection(visited)
        assert len(b.files)==14 and b.resume_info() is None
        assert b.config['roots']==choice['roots']
        with closing(db.connect(home)) as c:
            assert c.execute('select count(*) from staging').fetchone()[0]==0
        print('PASS restart and resume, changed file re-indexed, reads during grouping, atomic publication')
    with bridge(home) as b:
        assert b.handle('init',{})['count']==14 and not b.resume_info()

if __name__=='__main__':
    with TemporaryDirectory() as d:check_scanner(Path(d))
