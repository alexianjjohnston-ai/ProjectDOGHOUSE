<#
  Pull the latest code from GitHub and redeploy.
    powershell -ExecutionPolicy Bypass -File scripts\update.ps1
  Restarts the scheduled task if install-task.ps1 was used.
#>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw 'git pull failed (local changes or diverged branch?)' }
npm ci
if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
npm run build
if ($LASTEXITCODE -ne 0) { throw 'build failed' }
npm run migrate
if ($LASTEXITCODE -ne 0) { throw 'migrations failed' }

$task = Get-ScheduledTask -TaskName 'DoghouseServer' -ErrorAction SilentlyContinue
if ($task) {
  Stop-ScheduledTask -TaskName 'DoghouseServer'
  Start-ScheduledTask -TaskName 'DoghouseServer'
  Write-Host 'Restarted the DoghouseServer task.' -ForegroundColor Green
} else {
  Write-Host 'Updated. Restart the server (npm start) to load the new build.' -ForegroundColor Green
}
