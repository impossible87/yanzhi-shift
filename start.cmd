@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" src/server.py --open
) else (
  python src/server.py --open
)
if errorlevel 1 pause
