@echo off
chcp 65001 >nul
title JARVIS - Tailscale (acesso pelo iPhone)
echo.
echo  JARVIS - acesso pelo iPhone (Tailscale)
echo  ----------------------------------------
echo  1) Instala o Tailscale (o Windows vai pedir permissao de administrador: clique em Sim)
echo  2) Abre o navegador para voce entrar com a MESMA conta Google do iPhone
echo  3) Publica o painel do JARVIS SO na sua rede Tailscale (ninguem de fora ve)
echo.
set TS="C:\Program Files\Tailscale\tailscale.exe"
if not exist %TS% (
  winget install -e --id Tailscale.Tailscale --accept-package-agreements --accept-source-agreements
)
if not exist %TS% ( echo. & echo  Nao consegui instalar. Baixe em https://tailscale.com/download/windows e rode este arquivo de novo. & pause & exit /b 1 )
echo.
echo  Entrando na sua conta (abre o navegador)...
%TS% up
echo.
echo  Publicando o painel do JARVIS na sua rede Tailscale...
%TS% serve --bg --http=80 http://127.0.0.1:7777
echo.
%TS% status
echo.
for /f "delims=" %%n in ('hostname') do set NOME=%%n
echo  PRONTO. No iPhone (com o Tailscale ligado), abra no Safari:
echo      http://%NOME%/
echo  Senha: a mesma do Protocolo Zero. Depois: Compartilhar ^> Adicionar a Tela de Inicio.
echo.
pause
