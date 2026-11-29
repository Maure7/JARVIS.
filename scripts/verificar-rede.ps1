# VERIFICAR REDE DO JARVIS
# Mostra TODAS as conexões de rede abertas pelos processos do Jarvis (cérebro, voz, Claude Code)
# e diz, para cada uma, se é esperada ou se merece atenção. Não muda nada no PC: só lê.
# Uso:  npm run verificar-rede      (com o Jarvis rodando)

$ErrorActionPreference = "SilentlyContinue"
$raiz = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

# 1) Processos do Jarvis: os que rodam arquivos desta pasta + todos os "filhos" deles (ex.: Claude Code)
$todos = Get-CimInstance Win32_Process
$ids = New-Object System.Collections.Generic.HashSet[int]
foreach ($p in $todos) { if ($p.CommandLine -and $p.CommandLine -like "*$raiz*") { [void]$ids.Add([int]$p.ProcessId) } }
do {
  $antes = $ids.Count
  foreach ($p in $todos) { if ($ids.Contains([int]$p.ParentProcessId)) { [void]$ids.Add([int]$p.ProcessId) } }
} while ($ids.Count -gt $antes)

if ($ids.Count -eq 0) { Write-Host "Nenhum processo do Jarvis rodando. Rode 'npm run jarvis' e tente de novo." -ForegroundColor Yellow; exit }

function Avaliar($ip, $nome) {
  if ($ip -match '^(127\.|::1$|0\.0\.0\.0|::$)') { return @("este PC", "OK") }
  if ($ip -match '^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)') { return @("rede de casa (celular)", "OK") }
  if ($ip -match '^160\.79\.10[45]\.' -or $nome -match 'anthropic\.com|claude\.ai') { return @("Claude (sua assinatura Pro)", "OK - pedidos ao Claude") }
  if ($nome -match 'bing\.com|speech\.microsoft|msedge|azureedge|trafficmanager') { return @("Microsoft (voz edge-tts)", "OK - so o TEXTO da resposta") }
  if ($nome -match 'ifsul\.edu\.br') { return @("Moodle IFSul", "OK - leitura de prazos") }
  if ($nome -match 'huggingface|hf\.co') { return @("Hugging Face (download do Whisper)", "OK - so na 1a vez") }
  if ($nome -match 'npmjs|github') { return @("npm/GitHub", "ATENCAO - atualizacao? deveria estar desligada") }
  return @("desconhecido", "VERIFICAR")
}

$linhas = @()
foreach ($c in Get-NetTCPConnection -State Established | Where-Object { $ids.Contains([int]$_.OwningProcess) }) {
  $proc = ($todos | Where-Object ProcessId -eq $c.OwningProcess).Name
  $nome = (Resolve-DnsName $c.RemoteAddress -QuickTimeout -DnsOnly | Select-Object -First 1).NameHost
  $quem, $aval = Avaliar $c.RemoteAddress $nome
  $linhas += [pscustomobject]@{ Processo = $proc; PID = $c.OwningProcess; Destino = "$($c.RemoteAddress):$($c.RemotePort)"; Nome = $nome; Quem = $quem; Avaliacao = $aval }
}

Write-Host "`n=== Conexoes abertas agora pelo Jarvis ===" -ForegroundColor Cyan
if ($linhas.Count -eq 0) { Write-Host "Nenhuma conexao externa neste momento." -ForegroundColor Green }
else { $linhas | Sort-Object Avaliacao, Quem | Format-Table -AutoSize }

Write-Host "=== Portas que o Jarvis deixa abertas para receber ===" -ForegroundColor Cyan
Get-NetTCPConnection -State Listen | Where-Object { $ids.Contains([int]$_.OwningProcess) } |
  Select-Object @{n="Porta";e={$_.LocalPort}}, @{n="Endereco";e={$_.LocalAddress}},
    @{n="Para que";e={ switch ($_.LocalPort) { 7777 {"cerebro (painel e celular)"} 7779 {"voz do celular"} 47777 {"trava de instancia unica (so este PC)"} default {"?"} } }} |
  Format-Table -AutoSize
Get-NetUDPEndpoint | Where-Object { $ids.Contains([int]$_.OwningProcess) -and $_.LocalPort -eq 7778 } |
  ForEach-Object { Write-Host "UDP 7778 ($($_.LocalAddress)): descoberta do celular na rede de casa" }

$suspeitas = $linhas | Where-Object { $_.Avaliacao -like "VERIFICAR*" -or $_.Avaliacao -like "ATENCAO*" }
if ($suspeitas) { Write-Host "`n$($suspeitas.Count) conexao(oes) para verificar (acima)." -ForegroundColor Yellow }
else { Write-Host "`nTudo dentro do esperado." -ForegroundColor Green }
Write-Host "Regras do firewall do Jarvis:" -ForegroundColor Cyan
Get-NetFirewallRule -DisplayName "*Jarvis*" | Select-Object DisplayName, Enabled, Profile, Direction | Format-Table -AutoSize
