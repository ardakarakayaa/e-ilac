@echo off
setlocal
cd /d "%~dp0"
title e-Ilac
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\calistir.ps1"
if errorlevel 1 (
  echo.
  pause
)
