<#
  Share the locally running site with a free Cloudflare quick tunnel (HTTPS, no account).
  The server keeps listening on 127.0.0.1 only; cloudflared makes an outbound connection
  to Cloudflare, so no router ports need opening.

    winget install Cloudflare.cloudflared      # one time
    npm start                                  # in another window
    powershell -ExecutionPolicy Bypass -File scripts\share.ps1

  The https://<random>.trycloudflare.com address changes every time this runs.
  For a permanent address, see "Share with other devs" in README.md.
  Press Ctrl+C to stop sharing.
#>
param([int]$Port = 0)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

if ($Port -eq 0) {
  $line = Get-Content "$root\.env" -ErrorAction SilentlyContinue | Where-Object { $_ -match '^PORT=' }
  $Port = if ($line) { [int]($line -replace '^PORT=', '') } else { 25565 }
}

$cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cf) { $cf = 'C:\Program Files (x86)\cloudflared\cloudflared.exe' }
if (-not (Test-Path $cf)) { throw 'cloudflared not found. Install it with: winget install Cloudflare.cloudflared' }

$envText = Get-Content "$root\.env" -Raw -ErrorAction SilentlyContinue
if ($envText -notmatch '(?m)^TRUST_PROXY=true') {
  Write-Host 'Tip: set TRUST_PROXY=true in .env (and restart the server) so each visitor gets their own rate limit.' -ForegroundColor Yellow
}

try { Invoke-WebRequest "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 3 | Out-Null }
catch { throw "Nothing is answering on port $Port. Start the site first with: npm start" }

Write-Host "Sharing http://127.0.0.1:$Port - look for the https://...trycloudflare.com line below." -ForegroundColor Green
& $cf --no-autoupdate tunnel --url "http://127.0.0.1:$Port"
