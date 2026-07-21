$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root 'frontend'
$logs = Join-Path $root 'logs'
$cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$cloudflaredConfig = Join-Path $env:USERPROFILE '.cloudflared\config.yml'

New-Item -ItemType Directory -Force -Path $logs | Out-Null

function Stop-PortProcess {
  param([int] $Port)

  $processIds = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique

  foreach ($processId in $processIds) {
    Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
  }
}

Stop-PortProcess -Port 5000
Stop-PortProcess -Port 5174

Start-Sleep -Seconds 2

$backendLog = Join-Path $logs 'backend-local.log'
$frontendLog = Join-Path $logs 'frontend-local.log'
$tunnelOutLog = Join-Path $logs 'cloudflared-monitorruminal.out.log'
$tunnelErrLog = Join-Path $logs 'cloudflared-monitorruminal.err.log'

Start-Process -FilePath 'powershell.exe' -ArgumentList @(
  '-NoProfile',
  '-ExecutionPolicy', 'Bypass',
  '-Command',
  "Set-Location -LiteralPath '$root'; `$env:PORT='5000'; `$env:RATE_LIMIT_ENABLED='false'; `$env:RATE_LIMIT_DISABLED='true'; npm start *> '$backendLog'"
) -WindowStyle Hidden | Out-Null

Start-Process -FilePath 'powershell.exe' -ArgumentList @(
  '-NoProfile',
  '-ExecutionPolicy', 'Bypass',
  '-Command',
  "Set-Location -LiteralPath '$frontend'; npm run dev -- --port 5174 *> '$frontendLog'"
) -WindowStyle Hidden | Out-Null

$runningTunnel = Get-CimInstance Win32_Process -Filter "name='cloudflared.exe'" |
  Where-Object { $_.CommandLine -like '*monitorruminal*' }

if (-not $runningTunnel) {
  Start-Process -FilePath $cloudflared -ArgumentList @(
    'tunnel',
    '--config',
    $cloudflaredConfig,
    'run',
    'monitorruminal'
  ) -WindowStyle Hidden -RedirectStandardOutput $tunnelOutLog -RedirectStandardError $tunnelErrLog | Out-Null
}

Start-Sleep -Seconds 6

Write-Host 'APIRuminal local iniciado.'
Write-Host 'API: https://api.monitorruminal.com'
Write-Host 'Frontend: https://app.monitorruminal.com'
Write-Host 'Health local: http://localhost:5000/health'
