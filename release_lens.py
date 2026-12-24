from pathlib import Path
import shutil, zipfile,sys
root=Path(__file__).resolve().parent
out=root/'帧析-FrameLens-2.0'
if 'stage' in sys.argv:
    shutil.copytree(root/'dist20'/'FrameLens',out)
    shutil.copy2(root/'帧析使用说明.md',out)
    licenses=root/'licenses'
    shutil.copytree(licenses,out/'licenses',ignore=shutil.ignore_patterns('*.xml'))
    print('STAGED')
if 'zip' in sys.argv:
    def archive(name,files):
        with zipfile.ZipFile(root/name,'w',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
            for p in files:
                if p.is_file():z.write(p,p.relative_to(root))
        with zipfile.ZipFile(root/name) as z:
            assert z.testzip() is None
            print(name,len(z.namelist()),(root/name).stat().st_size,flush=True)
    ui=root/'FrameLensUI'
    names='README.md .gitignore .gitattributes upgrade.py verify_upgrade.py verify_organize_ui.py 启动帧析源码版.cmd personal.py curation.py verify_personal.py verify_pick_filters.py video_library.py verify_library.py verify_global_ui.py verify_global.py scan_engine.py verify_speed.py verify_exit.py verify_scan.py verify_photo.py workspaces.py verify_workspaces.py discovery.py verify_discovery.py winfiles.py verify_fixes.py catalog.py vision.py preview.py framelens.py prepare_ui.py build_lens.ps1 framelens.ico requirements.txt verify_core.py verify_move.py verify_scale.py verify_web.cjs smoke_lens.py 帧析使用说明.md release_lens.py'
    archive('帧析-2.0-源码.zip',[root/n for n in names.split()]+[p for p in ui.iterdir() if p.suffix in ('.js','.css','.html')]+[p for p in (root/'licenses').rglob('*') if p.suffix!='.xml']+list((root/'docs'/'images').glob('*.png')))
    archive('帧析-2.0-Windows-x64.zip',[out/'FrameLens.exe',out/'帧析使用说明.md',*(out/'licenses').rglob('*'),*(out/'_internal').rglob('*')])
