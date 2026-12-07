@echo off
setlocal
cd /d "%~dp0"

echo ==============================================================
echo   Mehan Studio - Local 60fps Procedural 3D Film Studio
echo   Opening http://127.0.0.1:4321 in your default browser...
echo ==============================================================

if not exist "packages\cli\dist\bin.js" (
  echo [Mehan Studio] First-time build needed, compiling workspace...
  call pnpm build
)

start "" cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:4321"
node packages\cli\dist\bin.js dev
