# JARVIS NA BANDEJA DO WINDOWS (ao lado do relógio)
# Clique no globo: abre a janelinha com Ligar, Desligar e Reiniciar. A bolinha mostra o estado:
#   verde ao lado de "Ligar JARVIS" = ligado · amarela = ligando · vermelha ao lado de "Desligar JARVIS" = desligado
# Fala com o agente (scripts\agente.mjs, porta 7780). Ligar não abre o painel no navegador.
# Botão direito no globo: sair da bandeja.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$mutex = New-Object System.Threading.Mutex($false, "Local\JarvisBandeja")
if (-not $mutex.WaitOne(0)) { exit }   # já está na bandeja

$raiz = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$agente = "http://127.0.0.1:7780"

function Pedir([string]$rota, [string]$corpo) {
  try {
    if ($corpo) { return Invoke-RestMethod -Uri "$agente$rota" -Method Post -ContentType "application/json" -Body $corpo -TimeoutSec 12 }
    return Invoke-RestMethod -Uri "$agente$rota" -TimeoutSec 2
  } catch { return $null }
}
function GarantirAgente {
  if (Pedir "/agente") { return $true }
  Start-Process -FilePath "node" -ArgumentList ('"' + (Join-Path $raiz "scripts\agente.mjs") + '"') -WorkingDirectory $raiz -WindowStyle Hidden
  for ($i = 0; $i -lt 24; $i++) { Start-Sleep -Milliseconds 250; if (Pedir "/agente") { return $true } }
  return $false
}

# ---------------- cores
$fundo   = [System.Drawing.Color]::FromArgb(14, 19, 31)
$cartao  = [System.Drawing.Color]::FromArgb(24, 31, 48)
$texto   = [System.Drawing.Color]::FromArgb(238, 241, 247)
$sutil   = [System.Drawing.Color]::FromArgb(139, 147, 167)
$verde   = [System.Drawing.Color]::FromArgb(59, 209, 111)
$amarelo = [System.Drawing.Color]::FromArgb(245, 197, 66)
$vermelho= [System.Drawing.Color]::FromArgb(229, 72, 77)

# ---------------- janelinha
$janela = New-Object System.Windows.Forms.Form
$janela.FormBorderStyle = "None"; $janela.ShowInTaskbar = $false; $janela.TopMost = $true
$janela.StartPosition = "Manual"; $janela.Size = New-Object System.Drawing.Size(250, 196); $janela.BackColor = $fundo
$janela.Font = New-Object System.Drawing.Font("Segoe UI", 10)

$titulo = New-Object System.Windows.Forms.Label
$titulo.Text = "J A R V I S"; $titulo.ForeColor = $texto; $titulo.Font = New-Object System.Drawing.Font("Segoe UI Semibold", 11)
$titulo.Location = New-Object System.Drawing.Point(16, 12); $titulo.AutoSize = $true
$janela.Controls.Add($titulo)
$estadoTxt = New-Object System.Windows.Forms.Label
$estadoTxt.ForeColor = $sutil; $estadoTxt.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$estadoTxt.Location = New-Object System.Drawing.Point(17, 34); $estadoTxt.Size = New-Object System.Drawing.Size(220, 18)
$janela.Controls.Add($estadoTxt)

function NovoBotao([string]$rotulo, [int]$y) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = "   $rotulo"; $b.TextAlign = "MiddleLeft"; $b.FlatStyle = "Flat"; $b.FlatAppearance.BorderSize = 0
  $b.FlatAppearance.MouseOverBackColor = [System.Drawing.Color]::FromArgb(36, 46, 70)
  $b.BackColor = $cartao; $b.ForeColor = $texto; $b.Cursor = "Hand"
  $b.Location = New-Object System.Drawing.Point(12, $y); $b.Size = New-Object System.Drawing.Size(226, 38)
  $janela.Controls.Add($b); return $b
}
$bLigar = NovoBotao "Ligar JARVIS" 60
$bDesligar = NovoBotao "Desligar JARVIS" 102
$bReiniciar = NovoBotao "Reiniciar JARVIS" 144

# bolinha de status (fica ao lado do botão que corresponde ao estado)
$bolinha = New-Object System.Windows.Forms.Panel
$bolinha.Size = New-Object System.Drawing.Size(10, 10)
$caminho = New-Object System.Drawing.Drawing2D.GraphicsPath; $caminho.AddEllipse(0, 0, 10, 10)
$bolinha.Region = New-Object System.Drawing.Region($caminho)
$janela.Controls.Add($bolinha); $bolinha.BringToFront()

# ---------------- estado
$script:estado = "desligado"
function AtualizarEstado {
  $r = Pedir "/agente"
  if (-not $r) { $novo = "desligado"; $det = "Desligado (agente fechado)" }
  elseif ($r.cerebro.online) { $novo = "ligado"; $det = "Ligado · voz " + ($(if ($r.voz.rodando) { "ligada" } else { "desligada" })) }
  elseif ($r.cerebro.peloAgente) { $novo = "ligando"; $det = "Ligando…" }
  else { $novo = "desligado"; $det = "Desligado" }
  if ($script:acao) { $novo = "ligando"; $det = $script:acao }
  $script:estado = $novo
  $estadoTxt.Text = $det
  $icone.Text = "JARVIS · " + $det
  switch ($novo) {
    "ligado"    { $bolinha.BackColor = $verde;    $bolinha.Location = New-Object System.Drawing.Point(220, 74) }
    "ligando"   { $bolinha.BackColor = $amarelo;  $bolinha.Location = New-Object System.Drawing.Point(220, 74) }
    default     { $bolinha.BackColor = $vermelho; $bolinha.Location = New-Object System.Drawing.Point(220, 116) }
  }
}

$script:acao = $null
function Ocupado([string]$texto) { $script:acao = $texto; $bLigar.Enabled = $false; $bDesligar.Enabled = $false; $bReiniciar.Enabled = $false; AtualizarEstado; [System.Windows.Forms.Application]::DoEvents() }
function Livre { $script:acao = $null; $bLigar.Enabled = $true; $bDesligar.Enabled = $true; $bReiniciar.Enabled = $true; AtualizarEstado }

$bLigar.Add_Click({
  Ocupado "Ligando…"
  if (GarantirAgente) { Pedir "/agente/ligar" '{"alvo":"tudo"}' | Out-Null }
  Livre
})
$bDesligar.Add_Click({
  Ocupado "Desligando…"
  Pedir "/agente/desligar" '{"alvo":"tudo"}' | Out-Null
  Livre
})
# Reiniciar: desliga, espera 3 s (sem travar a janela) e liga de novo
$religar = New-Object System.Windows.Forms.Timer; $religar.Interval = 3000
$religar.Add_Tick({ $religar.Stop(); if (GarantirAgente) { Pedir "/agente/ligar" '{"alvo":"tudo"}' | Out-Null }; Livre })
$bReiniciar.Add_Click({
  Ocupado "Reiniciando…"
  Pedir "/agente/desligar" '{"alvo":"tudo"}' | Out-Null
  $religar.Start()
})

$janela.Add_Deactivate({ $janela.Hide() })

# ---------------- ícone na bandeja
$icone = New-Object System.Windows.Forms.NotifyIcon
$icone.Icon = New-Object System.Drawing.Icon((Join-Path $PSScriptRoot "jarvis-branco.ico"), 32, 32)
$icone.Text = "JARVIS"; $icone.Visible = $true
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$sair = $menu.Items.Add("Sair da bandeja")
$icone.ContextMenuStrip = $menu
$ctx = New-Object System.Windows.Forms.ApplicationContext
$sair.Add_Click({ $icone.Visible = $false; $icone.Dispose(); $ctx.ExitThread() })

$icone.Add_MouseUp({
  param($s, $e)
  if ($e.Button -ne [System.Windows.Forms.MouseButtons]::Left) { return }
  if ($janela.Visible) { $janela.Hide(); return }
  AtualizarEstado
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $p = [System.Windows.Forms.Cursor]::Position
  $x = [Math]::Min([Math]::Max($area.Left + 8, $p.X - [int]($janela.Width / 2)), $area.Right - $janela.Width - 8)
  $y = $area.Bottom - $janela.Height - 8
  $janela.Location = New-Object System.Drawing.Point($x, $y)
  $janela.Show(); $janela.Activate()
})

$vigia = New-Object System.Windows.Forms.Timer; $vigia.Interval = 3000
$vigia.Add_Tick({ if (-not $script:acao) { AtualizarEstado } })
$vigia.Start()
AtualizarEstado
[System.Windows.Forms.Application]::Run($ctx)
