@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".venv\Scripts\pythonw.exe" (
  echo Missing .venv. See the local setup guide.
  pause
  exit /b 1
)
".venv\Scripts\pythonw.exe" "framelens.py" %*
