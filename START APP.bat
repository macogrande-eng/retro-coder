@echo off
title RETRO CODER (local)
cd /d "%~dp0"
python --version >nul 2>nul
if errorlevel 1 (
  echo Python was not found. Run CHECK PYTHON.bat in the Python Expert folder first.
  pause
  exit /b 1
)
echo Starting Retro Coder at http://localhost:8000
echo Leave this window open while you play. Close it to stop.
start "" http://localhost:8000
python -m http.server 8000
