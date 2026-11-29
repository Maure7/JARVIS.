@echo off
chcp 65001 >nul
title JARVIS
cd /d "%~dp0"
node scripts\ligar.mjs --desligar
timeout /t 2 >nul
