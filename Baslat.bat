@echo off
rem CS2 Sens Bulucu: builds the app when needed, serves it on 127.0.0.1 and opens it in Chrome.
chcp 65001 >nul
title CS2 Sens Bulucu
cd /d "%~dp0"
where node >nul 2>nul
if not errorlevel 1 goto run
if not exist "%ProgramFiles%\nodejs\node.exe" goto nonode
set "PATH=%ProgramFiles%\nodejs;%PATH%"
:run
node scripts\start.mjs %*
if errorlevel 1 pause
exit /b
:nonode
echo HATA: Node.js bulunamadi. nodejs.org adresinden LTS surumunu kurup yeniden dene.
pause
exit /b 1
