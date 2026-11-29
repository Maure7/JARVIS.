@echo off
chcp 65001 >nul
title JARVIS - modo reserva no celular
cd /d "%~dp0..\.."
echo.
echo  JARVIS - modo reserva no Galaxy A15
echo  -----------------------------------
echo  Precisa: celular no cabo USB do PC, com "Depuracao USB" ligada e o aviso
echo  "Permitir depuracao USB?" aceito na tela do celular.
echo.
set ADB="%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
%ADB% devices
if not defined JAVA_HOME set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
echo  1/2 instalando a versao nova do app Jarvis Ponte...
call apps\mobile\gradlew.bat -p apps\mobile :app:installDebug -q
echo  2/2 instalando o Termux e a copia do cerebro (5 a 10 min)...
node scripts\reserva\instalar-celular.mjs
echo.
echo  Detalhes em .jarvis\testes\reserva-instalacao.txt
pause
