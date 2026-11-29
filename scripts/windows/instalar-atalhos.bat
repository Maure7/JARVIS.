@echo off
title JARVIS - instalar atalhos
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-atalhos.ps1"
timeout /t 4 >nul
