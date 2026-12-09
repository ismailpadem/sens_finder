@echo off
title Sens Bulucu - Faz 0 (Firefox)
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (python serve.py firefox) else (py -3 serve.py firefox)
if errorlevel 1 pause
