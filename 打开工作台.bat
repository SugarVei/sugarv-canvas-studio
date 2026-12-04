@echo off
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 goto standalone
node "%~dp0scripts\local-studio.cjs"
if errorlevel 1 pause
exit /b
:standalone
start "" "%~dp0dist\index.html"