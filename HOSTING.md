# Hosting (site owner only)

The live site runs only on the owner's Windows PC. Teammates edit code through GitHub pull requests and never host or deploy it.

## Deploy merged changes

On the host PC, after merging pull requests, run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\update.ps1
```

It pulls `main`, installs, builds, migrates the database and restarts the server.

## Server-side checks

Run these on the host PC before deploying changes to the server or database:

```powershell
npm test
npm run calibrate
```

`npm test` needs `TEST_DATABASE_URL` in `.env`. Run `npm run calibrate` after any slot change.

## Set up the host PC

```powershell
winget install OpenJS.NodeJS.LTS PostgreSQL.PostgreSQL.17 Git.Git
git clone https://github.com/alexianjjohnston-ai/ProjectDOGHOUSE.git
cd ProjectDOGHOUSE
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
npm start
```

Then open http://localhost:25565.

- **Become admin:** register on the site, then run `npm run cli --workspace apps/server -- make-admin <username>`.
- **Start at boot:** in an elevated PowerShell, run `scripts\install-task.ps1`. This registers a scheduled task that restarts the server if it crashes.
- **Update from GitHub:** run `scripts\update.ps1`. It pulls, installs, builds, migrates and restarts.

The server listens on `127.0.0.1` only. To let the team reach it, see *Share the live site* below.

## Share the live site (Cloudflare Tunnel, free)

The site runs on the host PC and Cloudflare gives it a public `https://` address. The server stays on `127.0.0.1`, and no router ports need opening.

**Quick share** (no account needed; the address changes on every run):

```powershell
winget install Cloudflare.cloudflared
npm start
powershell -ExecutionPolicy Bypass -File scripts\share.ps1
```

Run `share.ps1` in a second window while `npm start` is running, then send devs the `https://<random>.trycloudflare.com` address it prints.

Also set `TRUST_PROXY=true` in `.env` and restart the server, so each visitor gets their own rate limit. That's safe only because the server listens on loopback.

**Permanent address:** you need a free Cloudflare account and a domain added to it. Then run:

```powershell
cloudflared tunnel login
cloudflared tunnel create doghouse
cloudflared tunnel route dns doghouse play.example.com
cloudflared tunnel run --url http://127.0.0.1:25565 doghouse
```

After that, set `PUBLIC_ORIGIN=http://localhost:25565,https://play.example.com` and `COOKIE_SECURE=true`.

Anyone with the link can open the site, and payments run in sandbox mode with free credits. Teammates edit through GitHub (see README); they do not run their own copy.
