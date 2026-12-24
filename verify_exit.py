"""Close a paused Qt window, reopen its temporary library and finish the scan."""
from pathlib import Path
import json, tempfile, threading, time
from PySide6.QtCore import QTimer
import framelens as fl
from verify_workspaces import bridge
from verify_core import Image,gen

def check(base):
    fl.HOME=base/'data'
    fl.HOME.mkdir()
    folder=base/'素材'
    folder.mkdir()
    for i in range(10):Image.fromarray(gen(i*25)).save(folder/f'{i}.png')
    app=fl.QApplication([])
    window=fl.Window()
    ready=threading.Event()
    started=False
    original=fl.db.index_one
    count=0
    def hold(p,info,stop,tick=None,engine=None):
        nonlocal count
        count+=1
        if count>4:
            ready.set()
            while True:
                fl.db.check(stop)
                time.sleep(.025)
        return original(p,info,stop,tick,engine)
    fl.db.index_one=hold
    def begin(ok):
        nonlocal started
        if ok and not started:
            started=True
            window.bridge.startScan(json.dumps(dict(roots=[str(folder)],vault=str(base))))
    def poll():
        if not started:window.page().runJavaScript('!!window.ready',begin)
        elif ready.is_set():
            timer.stop()
            window.bridge.scanCommand('pause')
            window.close()
    timer=QTimer(window)
    timer.timeout.connect(poll)
    timer.start(100)
    QTimer.singleShot(18000,window.close)
    window.show()
    app.exec()
    fl.db.index_one=original
    assert started and ready.is_set() and not window.bridge.scan_thread.is_alive()
    with bridge(fl.HOME) as b:
        state=b.handle('init',{})
        assert state['resume']['cached']==4,state['resume']
        state=b.handle('scan',state['selection'])
        assert state['count']==10 and not state['resume']
        print('WINDOW CLOSE PASS',state['msg'])

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:check(Path(tmp))
