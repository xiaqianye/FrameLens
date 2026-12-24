import time, threading
from pathlib import Path
import av
import numpy as np
from PySide6.QtCore import Qt, QThread, Signal
from PySide6.QtGui import QImage,QPixmap
from PySide6.QtWidgets import QWidget,QLabel,QVBoxLayout,QHBoxLayout,QPushButton,QSlider,QSizePolicy
from vision import picture,rotate

def stamp(t):
    return f'{int(t//3600):02d}:{int(t//60)%60:02d}:{t%60:04.1f}'

def image(rgb):
    rgb=np.ascontiguousarray(rgb)
    h,w=rgb.shape[:2]
    return QImage(rgb.data,w,h,rgb.strides[0],QImage.Format_RGB888).copy()

class Decoder(QThread):
    frame=Signal(int,QImage,float)
    failed=Signal(int,str)
    def __init__(self,parent):
        super().__init__(parent)
        self.go=threading.Event()
        self.job=None
        self.leaving=False
    def request(self,job):
        self.job=job
        self.go.set()
    def run(self):
        while True:
            self.go.wait()
            self.go.clear()
            if self.leaving: return
            job=self.job
            if not job: continue
            key,path,video,pos,playing=job
            try:
                if not video:
                    self.frame.emit(key,image(picture(path)),0)
                    continue
                with av.open(path,options={'protocol_whitelist':'file'}) as c:
                    s=c.streams.video[0]
                    start=float((s.start_time or 0)*s.time_base)
                    if pos>.01:
                        c.seek(int((start+pos)/s.time_base),stream=s,backward=True)
                    wall=None
                    last=None
                    for f in c.decode(s):
                        if self.go.is_set(): break
                        t=f.time-start if f.time is not None else pos
                        last=f
                        if t<pos-.035: continue
                        if wall is None: wall=time.monotonic()-t
                        if self.go.wait(max(0,wall+t-time.monotonic())): break
                        self.send(key,f,t)
                        last=None
                        if not playing: break
                        pos=t+.08
                    else:
                        if last is not None: self.send(key,last,t)
                        self.failed.emit(key,'')
            except Exception as e:
                self.failed.emit(key,str(e))
    def send(self,key,f,t):
        ratio=min(1,960/max(f.width,f.height))
        rgb=f.reformat(width=max(1,int(f.width*ratio)),height=max(1,int(f.height*ratio)),format='rgb24').to_ndarray()
        self.frame.emit(key,image(rotate(rgb,f)),max(0,t))

class Preview(QWidget):
    def __init__(self):
        super().__init__()
        self.serial=0
        self.worker=Decoder(self)
        self.worker.frame.connect(self.receive)
        self.worker.failed.connect(self.end)
        self.worker.start()
        self.row=None
        self.pic=QLabel("选择文件预览")
        self.pic.setObjectName("screen")
        self.pic.setAlignment(Qt.AlignCenter)
        self.pic.setMinimumSize(120,110)
        self.pic.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Ignored)
        self.play=QPushButton("播放")
        self.play.clicked.connect(self.toggle)
        self.slider=QSlider(Qt.Horizontal)
        self.slider.sliderReleased.connect(lambda:self.seek(self.slider.value()/1000))
        self.slider.sliderPressed.connect(self.pause)
        self.clock=QLabel("静音预览")
        self.title=QLabel(" ")
        self.title.setTextFormat(Qt.PlainText)
        self.title.setTextInteractionFlags(Qt.TextSelectableByMouse)
        self.title.setMinimumWidth(0)
        self.title.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred)
        self.img=None
        lay=QVBoxLayout(self)
        lay.setContentsMargins(0,0,0,0)
        lay.addWidget(self.pic,1)
        bar=QHBoxLayout()
        for o in (self.play,self.slider,self.clock):bar.addWidget(o)
        lay.addLayout(bar)
        lay.addWidget(self.title)
        self.load(None)
    def load(self,row):
        self.serial+=1
        self.worker.request(None)
        self.img=None
        self.pic.setText("选择文件预览" if not row else "载入画面…")
        self.row=row
        self.playing=False
        self.play.setText("播放")
        video=bool(row and row['kind']=='视频')
        self.play.setEnabled(video)
        self.slider.setEnabled(video)
        self.slider.setRange(0,int(row['duration']*1000) if video else 0)
        self.clock.setText('静音预览' if video else '静态图')
        path=row['path'] if row else ''
        self.title.setText(Path(path).name)
        self.title.setToolTip(path)
        if row: self.seek(row.get('time',0))
    def pause(self):
        if not self.playing:return
        self.playing=False
        self.play.setText('播放')
        self.serial+=1
        self.worker.request(None)
    def toggle(self):
        if self.playing: self.pause()
        else:
            self.playing=True
            self.play.setText("暂停")
            self.seek(0 if self.slider.maximum()-self.slider.value()<120 else self.slider.value()/1000)
    def seek(self,t):
        if not self.row:return
        self.serial+=1
        self.worker.request((self.serial,self.row['path'],self.row['kind']=='视频',t,self.playing))
    def receive(self,key,img,t):
        if key!=self.serial:return
        self.img=img
        self.paint()
        if self.row['kind']=='视频':
            self.clock.setText(stamp(t))
            self.slider.setValue(round(t*1000))
    def end(self,key,error):
        if key!=self.serial:return
        self.playing=False
        self.play.setText('播放')
        if error:
            self.img=None
            self.pic.setText("预览失败，请检查文件")
            self.pic.setToolTip(error)
    def paint(self):
        if self.img is not None:
            self.pic.setPixmap(QPixmap.fromImage(self.img).scaled(self.pic.size(),Qt.KeepAspectRatio,Qt.SmoothTransformation))
    def resizeEvent(self,e):
        super().resizeEvent(e)
        self.paint()
    def shutdown(self):
        self.worker.leaving=True
        self.worker.go.set()
        self.worker.wait()
