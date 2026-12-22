@echo off
title DEPLOY RETRO CODER
cd /d "%~dp0"
set REPO=https://github.com/macogrande-eng/retro-coder.git

git --version >nul 2>nul
if errorlevel 1 (
  echo Git is not installed. Get it free from https://git-scm.com/download/win
  echo Use the default options, then run this file again.
  pause
  exit /b 1
)

echo [1/3] Checking lessons...
python check_lessons.py
if errorlevel 1 (
  echo Fix the problems above before publishing.
  pause
  exit /b 1
)

if not exist ".git" (
  echo First run: setting up git in this folder...
  git init -b main
  git remote add origin %REPO%
)

echo [2/3] Saving changes...
git add -A
git commit -m "Update %date% %time%"

echo [3/3] Uploading to GitHub...
git push -u origin main
if errorlevel 1 (
  echo Upload failed. Did you create the empty repo "retro-coder" on github.com first? See README.md.
  pause
  exit /b 1
)
echo.
echo Done. In 1-2 minutes the app is live at:
echo https://macogrande-eng.github.io/retro-coder/
pause
