<#
  First-time setup on a Windows PC or server.
  Needs: Git, Node.js 22+ and PostgreSQL 17 (winget install OpenJS.NodeJS.LTS PostgreSQL.PostgreSQL.17).

  Creates a least-privilege database role + database, writes .env with fresh random
  secrets, installs dependencies, builds, and applies migrations.
  Run from the repo root:   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#>
param(
  [int]$Port = 25565,
  [string]$PgBin = 'C:\Program Files\PostgreSQL\17\bin',
  [string]$DbName = 'doghouse'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

function New-Secret([int]$len = 32) {
  $chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  $bytes = New-Object byte[] $len
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

if (Test-Path .env) {
  Write-Host '.env already exists; keeping it.' -ForegroundColor Yellow
} else {
  $appPw = New-Secret 32
  Write-Host 'Creating database role and database. Enter the PostgreSQL superuser (postgres) password when asked.'
  $sql = @"
CREATE ROLE doghouse_app LOGIN PASSWORD '$appPw';
CREATE DATABASE $DbName OWNER doghouse_app;
REVOKE ALL ON DATABASE $DbName FROM PUBLIC;
"@
  $sql | & "$PgBin\psql.exe" -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q
  if ($LASTEXITCODE -ne 0) { throw 'Database setup failed.' }
  @"
NODE_ENV=production
HOST=127.0.0.1
PORT=$Port
PUBLIC_ORIGIN=http://localhost:$Port
DATABASE_URL=postgres://doghouse_app:$appPw@127.0.0.1:5432/$DbName
COOKIE_SECURE=false
# 'sandbox' credits deposits for free (testing only). Production refuses it unless
# ALLOW_SANDBOX_IN_PRODUCTION=true. Use 'disabled' until a licensed provider is wired in.
PAYMENTS_PROVIDER=sandbox
ALLOW_SANDBOX_IN_PRODUCTION=true
"@ | Set-Content -Path .env -Encoding ascii
  # Only the current user (and SYSTEM/Administrators) may read the secrets file.
  icacls .env /inheritance:r /grant:r "$($env:USERNAME):(R,W)" "SYSTEM:(F)" "Administrators:(F)" | Out-Null
  Write-Host 'Wrote .env' -ForegroundColor Green
}

npm ci
if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
npm run build
if ($LASTEXITCODE -ne 0) { throw 'build failed' }
npm run migrate
if ($LASTEXITCODE -ne 0) { throw 'migrations failed' }

Write-Host ''
Write-Host "Done. Start the site with:  npm start   (then open http://localhost:$Port)" -ForegroundColor Green
Write-Host 'Make yourself an admin after registering:  npm run cli --workspace apps/server -- make-admin <username>'
Write-Host 'Run at boot:  powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1  (as Administrator)'
