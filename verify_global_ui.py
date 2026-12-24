"""Run offscreen at QT_SCALE_FACTOR=1.5 with a disposable workspace."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
from PySide6.QtCore import QTimer
import framelens as fl

def exercise(temp):
    app=fl.QApplication([])
    fl.HOME=temp/'data'
    fl.HOME.mkdir()
    w=fl.Window()
    sizes=iter([720,850,1024,1191,1280,1440])
    script="""(async()=>{
      window.bounds=null;
      try{
        navigate('settings');
        const box=document.querySelector('#global-scan');
        const start=box.offsetHeight;
        for(const el of box.querySelectorAll('input')){
          el.click();
          await new Promise(done=>setTimeout(done,25));
          if(box.offsetHeight!==start)throw Error('height changed');
          for(const span of box.querySelectorAll('label span')){
            if(span.scrollWidth>span.clientWidth+1)throw Error('overflow '+span.textContent)
          }
        }
        if(document.documentElement.scrollWidth>innerWidth+1)throw Error('horizontal scrollbar');
        window.bounds='OK '+innerWidth+' x '+innerHeight+' scale '+devicePixelRatio
      }catch(e){window.bounds='FAIL '+innerWidth+' '+String(e)}
    })()"""
    def check(value):
        if not value:
            QTimer.singleShot(80,poll)
            return
        print(value,flush=True)
        if not value.startswith('OK'):app.exit(1)
        else:advance()
    def poll():w.page().runJavaScript("window.bounds",check)
    def run():w.page().runJavaScript(script);QTimer.singleShot(180,poll)
    def advance():
        width=next(sizes,None)
        if not width:
            w.close()
            app.exit(0)
            return
        w.resize(width,720)
        QTimer.singleShot(200,run)
    def ready():w.page().runJavaScript('!!window.ready',lambda ok:advance() if ok else QTimer.singleShot(100,ready))
    QTimer.singleShot(28000,lambda:app.exit(2))
    w.show()
    QTimer.singleShot(350,ready)
    return app.exec()

if __name__=='__main__':
    with TemporaryDirectory() as tmp:sys.exit(exercise(Path(tmp)))
