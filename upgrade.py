"""One-time migration of a closed FrameLens installation into a new portable folder."""
import json, os, shutil, sqlite3, tempfile
from contextlib import closing
from pathlib import Path
from PySide6.QtCore import QLockFile
import catalog as db
import workspaces as ws
import personal

# Never copy media, vault contents, app locks, diagnostic logs or ephemeral SQLite shared memory.
FILES=('library.db','library.db-wal','library.db-journal','设置.json','审核进度.json',
       '视频收藏.json',personal.NAME)
ROOT_FILES=('工作区.json','全局扫描设置.json')

def migrate(source,dest,progress=lambda done,total:None):
    source,dest=Path(source),Path(dest)
    if source==dest or (dest/'library.db').is_file():return False
    if os.path.lexists(dest):
        raise ValueError(f'新数据目录已存在但缺少数据库，为避免覆盖，请核对后再启动。\n{dest}')
    if any(db.special(p) for p in (source,source.parent)):
        raise ValueError('旧版数据目录是链接，请手动复制实际的拾帧数据文件夹。')
    lock=QLockFile(str(source/'app.lock'))
    if not lock.tryLock(200):
        raise ValueError('请退出旧版帧析，确认旧版数据目录可读写后再启动。')
    try:
        spaces=ws.Spaces(source)
        folders={spaces.folder(k) for k in spaces.names}|{source}
        queue=[]
        for folder in folders:
            if folder!=source and (db.special(folder.parent) or db.special(folder)):
                raise ValueError('工作区目录是链接，请检查原数据目录。')
            if not (folder/'library.db').is_file():raise ValueError(f'旧工作区缺少数据库。\n{folder}')
            for name in FILES+(ROOT_FILES if folder==source else ()):
                path=folder/name
                try:size=path.stat().st_size
                except FileNotFoundError:continue
                if not path.is_file() or db.special(path):raise ValueError(f'不支持的数据文件。\n{path}')
                queue.append((path,size))
        total=sum(size for _,size in queue)
        if shutil.disk_usage(dest.parent).free<total+max(4*1024**2,sum(n for p,n in queue if p.name.endswith('-wal'))):
            raise ValueError(f'可用空间不足，旧版资料约为 {total/1024**3:.2f} GB。')
        with tempfile.TemporaryDirectory(dir=dest.parent,prefix='.framelens-upgrade-') as tmp:
            stage=Path(tmp)/'data'
            done=0
            for src,size in queue:
                dst=stage/src.relative_to(source)
                dst.parent.mkdir(parents=True,exist_ok=True)
                with src.open('rb') as reader,dst.open('xb') as writer:
                    while block:=reader.read(4*1024**2):
                        writer.write(block)
                        done+=len(block)
                        progress(done,total)
                    writer.flush()
                    os.fsync(writer.fileno())
                if dst.stat().st_size!=size:raise ValueError('复制时数据大小变化，请关闭旧版再试。')
            # Recovery and validation happen only in the private staging directory.
            for folder in folders:
                copy=stage/folder.relative_to(source)
                ws.settings(copy)
                personal.load(copy)
                with closing(sqlite3.connect(copy/'library.db')) as conn:
                    if conn.execute('pragma quick_check').fetchone()!=('ok',):
                        raise ValueError(f'工作区数据库校验失败。\n{folder}')
                    conn.execute('select path,sha from files limit 0')
                    conn.execute('pragma wal_checkpoint(truncate)')
            # On Windows, rename cannot replace an existing destination.
            stage.rename(dest)
        return True
    finally:lock.unlock()
