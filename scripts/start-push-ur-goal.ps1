$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Test-Url([string]$Url) {
  try {
    $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Wait-Url([string]$Url, [int]$Seconds) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-Url $Url) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

$apiUrl = "http://localhost:3001/api/health"
$appUrl = "http://localhost:5173/"

if (-not (Test-Url $apiUrl)) {
  $serverProcess = Start-Process -FilePath "node" `
    -ArgumentList "index.js" `
    -WorkingDirectory (Join-Path $root "server") `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logDir "server.log") `
    -RedirectStandardError (Join-Path $logDir "server-error.log") `
    -PassThru
  Set-Content -Path (Join-Path $logDir "server.pid") -Value $serverProcess.Id
}

if (-not (Test-Url $appUrl)) {
  $vite = Join-Path $root "client\node_modules\vite\bin\vite.js"
  $clientProcess = Start-Process -FilePath "node" `
    -ArgumentList "`"$vite`" --port 5173 --strictPort" `
    -WorkingDirectory (Join-Path $root "client") `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logDir "client.log") `
    -RedirectStandardError (Join-Path $logDir "client-error.log") `
    -PassThru
  Set-Content -Path (Join-Path $logDir "client.pid") -Value $clientProcess.Id
}

$apiReady = Wait-Url $apiUrl 30
$appReady = Wait-Url $appUrl 30

if (-not $apiReady -or -not $appReady) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show(
    "Push Ur Goal could not start. Check the log files in:`n$logDir",
    "Push Ur Goal"
  ) | Out-Null
  exit 1
}

Start-Process $appUrl
