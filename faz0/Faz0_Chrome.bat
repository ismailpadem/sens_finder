@echo off
title Sens Bulucu - Faz 0 (Chrome)
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (python serve.py chrome) else (py -3 serve.py chrome)
if errorlevel 1 pause
