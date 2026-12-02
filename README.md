# ProjectDOGHOUSE

A casino platform base: provably fair house games, 100 original slots, a double-entry wallet built so a payment provider can be plugged in, responsible-gaming controls and an admin back office. It runs on Windows, pulled straight from this repo.

The site's working brand is **Kennel**; change it in [`apps/web/src/brand.ts`](apps/web/src/brand.ts).

> **Before taking real money:** operating real-money gambling requires a licence in each place you accept players (e.g. Curaçao, Malta MGA, Isle of Man), KYC/AML checks, a licensed payment processor, and usually independent certification of the game maths (GLI, iTech Labs, BMM). This codebase has the hooks for those, but the only payment provider it ships with is a **sandbox**, and nothing in it moves real money.

## What's inside

| Part | Tech | Where |
|---|---|---|
| Game maths + provably fair engine (shared by server and browser) | TypeScript | [`packages/shared`](packages/shared) |
| API server | Node.js 22+, Fastify 5, PostgreSQL 17 | [`apps/server`](apps/server) |
| Web app | React 19, Vite, React Router | [`apps/web`](apps/web) |

**Games**
- 7 originals at 99% RTP: Dice, Limbo, Plinko, Mines, Keno, Wheel, Coinflip. The payout tables are generated from exact probabilities and checked by the tests.
- 100 original slots, all run by one data-driven engine ([`slots/engine.ts`](packages/shared/src/slots/engine.ts)). Each slot has its own theme, symbols, palette, frame, tile shape and font, plus a different mix of mechanics:
  - grids of 3×3, 5×3, 5×4, 6×4, 6×5 and 7×7;
  - paylines, ways (243–4,096) or pay-anywhere with tumbles;
  - wild multipliers, sticky wilds, multiplier orbs and free spins with retriggers;
  - four volatility levels, with a max win of 2,500× to 25,000×.
- Every slot is calibrated to a 96% target RTP by Monte Carlo simulation (`npm run calibrate`, 1–6 million spins per pass). The measured values are stored in [`calibration.ts`](packages/shared/src/slots/calibration.ts) and shown in each slot's paytable.

**Provable fairness.** Each bet uses `HMAC_SHA256(serverSeed, clientSeed:nonce:round)`. The SHA-256 hash of the server seed is shown before play, players can set their own client seed, and rotating the seeds reveals the old server seed. Any bet can be recomputed in the browser on the Fairness page, which runs the same code the server uses. The full outcome of a slot spin, free spins included, comes from a single nonce.

**Security**
- Passwords are hashed with scrypt (N=2¹⁷).
- Sessions are opaque random tokens stored hashed, in `HttpOnly` + `SameSite=Strict` cookies.
- Every state-changing request needs both a CSRF token and an Origin check.
- Strict CSP and Helmet headers are set, and auth, bets and payments are rate-limited.
- Accounts lock out after repeated failed logins, and timing doesn't reveal whether a username exists.
- Request bodies are validated with zod.
- Money is stored as integer cents (`BIGINT`/`bigint`), never as floats.
- Every bet runs in one transaction that row-locks the wallet. Balances can't go negative, and every change is written to an append-only ledger.
- Admin actions are recorded in an audit log, and secrets live in `.env`, which is never committed.
- The server refuses to start in production with the sandbox payment provider unless that's explicitly allowed.

**Responsible gaming.** There are daily deposit and loss limits. Lowering a limit takes effect at once; raising one waits 24 hours. Players can self-exclude for anywhere from 24 hours to 10 years, and must confirm they are 18+ at sign-up.

**Admin** (`/admin`). Approve or reject withdrawals (a rejection refunds the player), review KYC, see 30-day GGR and actual RTP per game, and read the audit log.

## Run it on Windows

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

The server listens on `127.0.0.1` only. To let other people reach it, see *Share with other devs* below.

## Share with other devs (Cloudflare Tunnel, free)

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

Anyone with the link can open the site, and payments run in sandbox mode with free credits. To work on the code, devs clone this repo and run their own copy (see *Develop*).

## Develop

```powershell
npm install
npm run dev:server   # API on :25565 with reload
npm run dev:web      # Vite on :5173, proxies /api
npm test             # shared maths + API tests (needs TEST_DATABASE_URL)
npm run typecheck
npm run calibrate    # re-run after changing any slot
```

Add a slot by adding a line to `THEMES` in [`catalog.ts`](packages/shared/src/slots/catalog.ts), then run `npm run calibrate`.

Add a payment provider by implementing `PaymentProvider` in [`payments.ts`](apps/server/src/lib/payments.ts). Deposits then complete through the provider's signed webhook rather than instantly.
