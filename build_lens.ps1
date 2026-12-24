$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$py='.\.venv\Scripts\python.exe'
& $py prepare_ui.py
if ($LASTEXITCODE) {throw 'UI build failed'}
& $py -m PyInstaller --distpath dist20 --noconfirm --onedir --windowed --noupx --name FrameLens --icon framelens.ico --add-data 'framelens.ico;.' --add-data 'FrameLensUI;FrameLensUI' --collect-submodules av --collect-data av --log-level WARN framelens.py
if ($LASTEXITCODE) {throw 'Build failed'}
