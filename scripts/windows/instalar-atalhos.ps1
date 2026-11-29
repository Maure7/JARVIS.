# JARVIS: cria o atalho "Ligar JARVIS" (com o globo) na area de trabalho e poe o agente para abrir junto com o Windows.
# Rodar uma vez: clique duas vezes em scripts\windows\instalar-atalhos.bat
$ErrorActionPreference = "Stop"
$raiz = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$icone = Join-Path $raiz "scripts\windows\jarvis-branco.ico"
$sh = New-Object -ComObject WScript.Shell

# reinstalando: desliga o JARVIS pelo agente antigo e fecha agente e bandeja antigos (abrem de novo no fim)
try { Invoke-RestMethod -Uri "http://127.0.0.1:7780/agente/desligar" -Method Post -ContentType "application/json" -Body '{"alvo":"tudo"}' -TimeoutSec 10 | Out-Null } catch {}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*scripts\agente.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*bandeja.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1

$mesa = [Environment]::GetFolderPath("Desktop")
$a = $sh.CreateShortcut((Join-Path $mesa "Ligar JARVIS.lnk"))
$a.TargetPath = Join-Path $raiz "Ligar JARVIS.bat"
$a.WorkingDirectory = $raiz
$a.IconLocation = "$icone,0"
$a.WindowStyle = 7
$a.Description = "Liga o cerebro e a voz do JARVIS e abre o painel"
$a.Save()
Write-Host "Atalho criado: $mesa\Ligar JARVIS.lnk"

$inicio = [Environment]::GetFolderPath("Startup")
$b = $sh.CreateShortcut((Join-Path $inicio "JARVIS Agente.lnk"))
$b.TargetPath = Join-Path $env:WINDIR "System32\wscript.exe"
$b.Arguments = '"' + (Join-Path $raiz "scripts\windows\agente-oculto.vbs") + '"'
$b.WorkingDirectory = $raiz
$b.IconLocation = "$icone,0"
$b.Description = "Agente do JARVIS (liga e desliga pelo celular)"
$b.Save()
Write-Host "Agente configurado para abrir com o Windows: $inicio\JARVIS Agente.lnk"

$c = $sh.CreateShortcut((Join-Path $inicio "JARVIS Bandeja.lnk"))
$c.TargetPath = Join-Path $env:WINDIR "System32\wscript.exe"
$c.Arguments = '"' + (Join-Path $raiz "scripts\windows\bandeja-oculta.vbs") + '"'
$c.WorkingDirectory = $raiz
$c.IconLocation = "$icone,0"
$c.Description = "Icone do JARVIS na bandeja (ligar, desligar, reiniciar)"
$c.Save()
Write-Host "Icone da bandeja configurado para abrir com o Windows."
Start-Process -FilePath (Join-Path $env:WINDIR "System32\wscript.exe") -ArgumentList ('"' + (Join-Path $raiz "scripts\windows\bandeja-oculta.vbs") + '"')

# abre o agente agora (sem janela); se ja estiver aberto, ele mesmo percebe e sai
Start-Process -FilePath (Join-Path $env:WINDIR "System32\wscript.exe") -ArgumentList ('"' + (Join-Path $raiz "scripts\windows\agente-oculto.vbs") + '"')
Write-Host "Pronto."
