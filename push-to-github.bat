@echo off
chcp 65001 >nul
title Push travel-expense-pwa to GitHub
cd /d "%~dp0"

echo ============================================
echo  Push travel-expense-pwa to GitHub
echo ============================================
echo.
echo  Repo: https://github.com/Jupiterlaw/travel-expense-pwa
echo  (will be created as PUBLIC)
echo.
echo  Make sure GitHub CLI is logged in first.
echo  If not logged in, it will open a browser to login.
echo.
pause

REM --- Ensure gh is logged in ---
gh auth status >nul 2>&1
if errorlevel 1 (
  echo Logging in to GitHub...
  gh auth login --web --git-protocol https --scopes repo,workflow
  if errorlevel 1 (
    echo [ERROR] GitHub login failed.
    pause
    exit /b 1
  )
)

REM --- Create repo (public) if not exists ---
echo Creating repository...
gh repo create Jupiterlaw/travel-expense-pwa --public --source=. --remote=origin --push 2>nul
if errorlevel 1 (
  echo Repo may already exist. Pushing to existing repo...
  git init
  git remote remove origin 2>nul
  git remote add origin https://github.com/Jupiterlaw/travel-expense-pwa.git
  git add -A
  git commit -m "Initial commit: offline-first travel expense PWA (sanitized)" 2>nul
  git branch -M main
  git push -u origin main
)

echo.
echo ============================================
echo  DONE
echo  https://github.com/Jupiterlaw/travel-expense-pwa
echo ============================================
pause
