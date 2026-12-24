"""Windows file transactions. Keep write/delete denial until the final handle operation."""
import ctypes as C
from ctypes import wintypes as W
from contextlib import contextmanager
import msvcrt
import os
from pathlib import Path
import stat

kernel=C.WinDLL("kernel32",use_last_error=True)
create=kernel.CreateFileW
create.argtypes=[W.LPCWSTR,W.DWORD,W.DWORD,W.LPVOID,W.DWORD,W.DWORD,W.HANDLE]
create.restype=W.HANDLE
info=kernel.SetFileInformationByHandle
info.argtypes=[W.HANDLE,C.c_int,W.LPVOID,W.DWORD]
info.restype=W.BOOL
settime=kernel.SetFileTime
settime.argtypes=[W.HANDLE,W.LPVOID,W.LPVOID,W.LPVOID]
settime.restype=W.BOOL
close=kernel.CloseHandle
close.argtypes=[W.HANDLE]

def longpath(p):
    s=str(Path(p).absolute())
    if s.startswith('\\\\?\\'):return s
    if s.startswith('\\\\'):return '\\\\?\\UNC\\'+s[2:]
    return '\\\\?\\'+s

@contextmanager
def held(path,moving=False,new=False):
    # FILE_SHARE_READ only. OPEN_REPARSE_POINT prevents following a substituted link.
    access=0x80000000 | (0x10000 if moving or new else 0) | (0x40000000 if new else 0)
    h=create(longpath(path),access,1,None,1 if new else 3,0x00200080,None)
    if h==C.c_void_p(-1).value:raise C.WinError(C.get_last_error())
    try:
        fd=msvcrt.open_osfhandle(h,os.O_BINARY|(os.O_RDWR if new else os.O_RDONLY))
    except BaseException:
        close(h)
        raise
    with os.fdopen(fd,'r+b' if new else 'rb',buffering=0) as f:
        s=os.fstat(fd)
        if not stat.S_ISREG(s.st_mode) or s.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError('仅支持普通文件')
        yield f

def handle(f):
    return msvcrt.get_osfhandle(f.fileno())

class RenameInfo(C.Structure):
    _fields_=[('flags',W.DWORD),('root',W.HANDLE),('length',W.DWORD),('name',W.WCHAR)]

def publish(f,dest):
    """Rename the already verified file, without replacing an existing target."""
    name=longpath(dest).encode('utf-16-le')
    buf=C.create_string_buffer(C.sizeof(RenameInfo)+len(name))
    header=RenameInfo.from_buffer(buf)
    header.length=len(name)
    C.memmove(C.addressof(buf)+RenameInfo.name.offset,name,len(name))
    if not info(handle(f),3,buf,len(buf)):raise C.WinError(C.get_last_error())

def remove_held(f):
    flag=W.BOOL(1)
    if not info(handle(f),4,C.byref(flag),C.sizeof(flag)):raise C.WinError(C.get_last_error())

def set_modified(f,ns):
    stamp=C.c_longlong(ns//100+116444736000000000)
    if not settime(handle(f),None,None,C.byref(stamp)):raise C.WinError(C.get_last_error())
