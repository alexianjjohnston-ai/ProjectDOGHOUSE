<#
  Register a Windows scheduled task that starts the site at boot and restarts it if it
  crashes. Uses only built-in Windows tooling. Run in an elevated PowerShell:
    powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$node = (Get-Command node).Source
New-Item -ItemType Directory -Force -Path "$root\logs" | Out-Null

$action = New-ScheduledTaskAction -Execute 'cmd.exe' -WorkingDirectory "$root\apps\server" `
  -Argument "/c `"`"$node`" --env-file=`"$root\.env`" --enable-source-maps dist\server.js >> `"$root\logs\server.log`" 2>&1`""
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType S4U -RunLevel Limited

Register-ScheduledTask -TaskName 'DoghouseServer' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName 'DoghouseServer'
Write-Host "Task 'DoghouseServer' registered and started. Logs: $root\logs\server.log" -ForegroundColor Green
