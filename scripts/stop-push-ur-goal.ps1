$ErrorActionPreference = "SilentlyContinue"

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
$projectMarker = $root.ToLower()

$processes = @(Get-CimInstance Win32_Process)
$byId = @{}
foreach ($process in $processes) {
  $byId[[int]$process.ProcessId] = $process
}

$targets = New-Object System.Collections.Generic.HashSet[int]

function Add-Tree([int]$ProcessId) {
  if ($ProcessId -le 4) { return }
  if (-not $targets.Add($ProcessId)) { return }
  foreach ($child in $processes) {
    if ([int]$child.ParentProcessId -eq $ProcessId -and [int]$child.ProcessId -ne $ProcessId) {
      Add-Tree ([int]$child.ProcessId)
    }
  }
}

# Processes launched by the desktop starter record their process IDs.
foreach ($pidFile in @("server.pid", "client.pid")) {
  $path = Join-Path $logDir $pidFile
  if (Test-Path $path) {
    $saved = 0
    if ([int]::TryParse((Get-Content $path -Raw).Trim(), [ref]$saved)) {
      $savedProcess = $byId[$saved]
      if ($savedProcess -and $savedProcess.Name -eq "node.exe") {
        Add-Tree $saved
      }
    }
  }
}

# Development servers started from this project include its folder in the command line.
foreach ($process in $processes) {
  $commandLine = [string]$process.CommandLine
  if ($process.Name -in @("node.exe", "cmd.exe") -and $commandLine.ToLower().Contains($projectMarker)) {
    if ($commandLine -match "concurrently|vite|push-ur-goal\\server|push-ur-goal\\client") {
      Add-Tree ([int]$process.ProcessId)
    }
  }
}

function Add-ListenerTree([int]$Port, [scriptblock]$Matches) {
  $listeners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
  foreach ($listener in $listeners) {
    $process = $byId[[int]$listener.OwningProcess]
    if (-not $process -or $process.Name -ne "node.exe") { continue }
    if (-not (& $Matches $process)) { continue }

    $top = [int]$process.ProcessId
    $cursor = $process
    for ($i = 0; $i -lt 8; $i++) {
      $parent = $byId[[int]$cursor.ParentProcessId]
      if (-not $parent) { break }
      $parentCommand = [string]$parent.CommandLine
      $belongsToDevRun = $parent.Name -in @("node.exe", "cmd.exe") -and (
        $parentCommand -match "--watch\s+index\.js" -or
        $parentCommand -match "npm-cli\.js.*run dev" -or
        $parentCommand -match "npm run dev" -or
        $parentCommand -match "concurrently" -or
        $parentCommand -match "/c vite" -or
        $parentCommand.ToLower().Contains($projectMarker)
      )
      if (-not $belongsToDevRun) { break }
      $top = [int]$parent.ProcessId
      $cursor = $parent
    }
    Add-Tree $top
  }
}

Add-ListenerTree 5173 {
  param($process)
  $commandLine = ([string]$process.CommandLine).ToLower()
  return $commandLine.Contains($projectMarker) -and $commandLine.Contains("vite")
}

$apiIsThisApp = $false
try {
  $health = Invoke-RestMethod -Uri "http://localhost:3001/api/health" -TimeoutSec 2
  $profile = Invoke-RestMethod -Uri "http://localhost:3001/api/profile" -TimeoutSec 2
  $apiIsThisApp = ($health.ok -eq $true) -and ($null -ne $profile.total_score -or $null -ne $profile.name)
} catch {
  $apiIsThisApp = $false
}

if ($apiIsThisApp) {
  Add-ListenerTree 3001 {
    param($process)
    $commandLine = [string]$process.CommandLine
    return $commandLine -match "index\.js"
  }
}

foreach ($target in @($targets)) {
  $process = $byId[$target]
  if ($process -and $process.Name -notin @("node.exe", "cmd.exe")) {
    [void]$targets.Remove($target)
  }
}

foreach ($target in @($targets)) {
  if (Get-Process -Id $target -ErrorAction SilentlyContinue) {
    & taskkill.exe /PID $target /T /F | Out-Null
  }
}

Remove-Item (Join-Path $logDir "server.pid") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $logDir "client.pid") -Force -ErrorAction SilentlyContinue

Start-Sleep -Milliseconds 800

$stillRunning = @(Get-NetTCPConnection -LocalPort 3001, 5173 -State Listen -ErrorAction SilentlyContinue)
Add-Type -AssemblyName PresentationFramework
if ($stillRunning.Count -gt 0) {
  [System.Windows.MessageBox]::Show(
    "Push Ur Goal is still using port 3001 or 5173. Close the terminal that started it, or stop those Node.js processes in Task Manager.",
    "Push Ur Goal"
  ) | Out-Null
} else {
  [System.Windows.MessageBox]::Show(
    "Push Ur Goal has stopped.",
    "Push Ur Goal"
  ) | Out-Null
}
