# Tidewatch — Hyperliquid whale tracker

Track the open futures positions of Hyperliquid wallets ("whales"), and get notified when a whale
**opens**, **closes**, **adds to / trims** a position, or **places limit orders**.

- Live positions on Hyperliquid's main perps market **and builder markets** (e.g. `xyz` stocks)
- A price track per position: entry, mark and liquidation on one bar
- Activity feed built from real fills and open orders, grouped into whale-sized events
- Pop-ups while the site is open, **push notifications** on your phone when it's closed (installable web app)
- Accounts: anyone can sign up; only owners can change the tracked wallets and alert settings
- Dark, neutral UI; desktop website and phone web app

Not financial advice.

---

## Contents

1. [Run it on your computer](#run-it-on-your-computer)
2. [Accounts](#accounts)
3. [Put it online (Vercel + Neon)](#put-it-online-vercel--neon)
4. [Push notifications](#push-notifications)
5. [Get alerts on your iPhone](#get-alerts-on-your-iphone)
6. [What triggers an alert](#what-triggers-an-alert)
7. [Environment variables](#environment-variables)
8. [Commands](#commands)
9. [Troubleshooting](#troubleshooting)
10. [Limits](#limits)
11. [Project layout](#project-layout)

---

## Run it on your computer

```bash
npm install
npm run user -- add <username>   # once: create your owner account (asks for a password)
npm run dev                      # http://localhost:3000
```

Without `DATABASE_URL`, everything (wallets, settings, push subscriptions, users) is stored as JSON files in `data/`,
which starts with three example whales. With `DATABASE_URL` set, it all goes to Postgres instead.

---

## Accounts

The site is **public to view**. Anyone can **sign up** (header → **Sign up**) with a username and password
(at least 3 characters each, no email needed), but only **owners** can change anything:

| | Visitors | Members (signed up) | Owners |
|---|---|---|---|
| Overview, wallet pages, charts, activity feed | ✅ | ✅ | ✅ |
| "Hello, <name>" in the header | – | ✅ | ✅ |
| Add / edit / remove wallets, alert settings | ❌ | ❌ | ✅ |
| Push notifications on their devices | ❌ | ✅ every alert the feed shows, minus wallets they switched off | ✅ what the alert settings allow |
| Pop-ups while the site is open | ✅ own switch + per-wallet mute, saved in the browser | ✅ same, wallet switches saved to the account | ✅ |

Owners are managed from the terminal (on your computer, with `DATABASE_URL` in `.env.local` pointing at the live
database):

```bash
npm run user -- add <username>       # create an owner, or change anyone's password
npm run user -- promote <username>   # turn a signed-up member into an owner
npm run user -- demote <username>    # turn an owner back into a member
npm run user -- remove <username>    # delete an account (signs it out everywhere)
npm run user -- list                 # everyone, with their role
```

- **Sessions** last 90 days (a signed cookie). Changing a password or removing a user signs them out everywhere.
- **Protection:** 5 wrong passwords lock that network out for 15 minutes; one network can create 3 accounts per hour.
- **Enforced on the server:** anything that changes data answers `401` to visitors and `403` to members,
  so hidden buttons are only cosmetic.

---

## Put it online (Vercel + Neon)

The website runs on **Vercel** (free). Data lives in **Neon** Postgres (free), because Vercel can't keep files.

1. **Import the repo** on [vercel.com](https://vercel.com) (New Project → your GitHub repo). Defaults are fine.
2. **Database:** Vercel → your project → **Storage** → create a **Neon** database and connect it to the project.
   In the connect dialog, set the **custom prefix to `DATABASE`** (so the variable is called `DATABASE_URL`, which
   is what the app reads), and leave "Create database branch" unchecked.
3. **Copy `DATABASE_URL`** (the pooled one) into your local `.env.local`, then:
   ```bash
   npm run db:import                 # optional: copy your local data/*.json into the database
   npm run user -- add <username>    # create your owner account in the database
   ```
   The table is created automatically on first use.
4. **Add the other variables** in Vercel → Settings → Environment Variables (Production and Preview):
   `JWT_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`
   (see [Environment variables](#environment-variables) for how to make each one).
5. **Redeploy** (Deployments → latest → ⋯ → Redeploy). Variables only apply to new deployments.
6. **Set up the once-a-minute check** for push notifications: see
   [Option A](#option-a-once-a-minute-check-free-no-server) below.

Every push to `main` deploys automatically. Pull requests get their own preview links.

---

## Push notifications

Push notifications reach your phone even when Tidewatch is closed and the phone is locked. Something has to watch
the whales while nobody has the site open. There are two ways; **use one, not both**, or every alert arrives twice.

| | A. Once-a-minute check (recommended) | B. WebSocket watcher |
|---|---|---|
| How | A free cron service calls your site every minute; it checks what's new and pushes it | A program stays connected to Hyperliquid and hears trades instantly |
| Alert delay | ~1–2 minutes after the trade | ~15–60 seconds |
| Needs | Nothing extra (Vercel + a free cron-job.org account) | An always-on computer or server (Railway, EC2, a home PC…) |
| Cost | Free | Free on your own PC; ~$5/month on Railway |

Both send exactly the same alerts to the same devices, using the same settings.

### Option A: once-a-minute check (free, no server)

1. **Make a secret:** any long random string, saved as `CRON_SECRET` in `.env.local` **and** in Vercel's
   Environment Variables (then redeploy). For example:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
2. **Create the job** on [cron-job.org](https://cron-job.org) (free account) → **Create cronjob**:
   - **URL:** `https://<your-site>/api/cron/check`
   - **Schedule:** every **1 minute**
   - **Advanced → Headers → Add:** key `Authorization`, value `Bearer <your CRON_SECRET>`
     (the word `Bearer`, one space, then the secret)
   - **Advanced → Requires HTTP authentication: off.** If it's on, it replaces your header and every run fails with 401.
   - **Request method:** GET
3. **Save, then check the job's History** after a couple of minutes:
   - **200** with something like `{"checked":3,"events":0,"alerts":0,…}` means it works.
   - The first run only records where each whale stands and sends nothing; from the second run on, new trades alert.

Run a check by hand from your computer: `npm run poll` (sends pushes) or `npm run poll -- --dry` (only prints).

### Option B: WebSocket watcher (faster, needs an always-on machine)

```bash
npm run watcher          # sends pushes; stop it with Ctrl+C
npm run watcher -- --dry # only prints the alerts it would send
```

It needs the same `DATABASE_URL` and VAPID keys as the website. It only connects outward, so it needs no public
address or open ports. It stops when the machine sleeps or shuts down; nothing is sent while it's off, and missed
trades are not sent later. To run it 24/7, put it on Railway (start command `npm run watcher`), an EC2 / Oracle Cloud
/ Google Cloud VM (with `pm2`), or any always-on PC. **Disable the cron job if you use this**, or alerts arrive twice.

---

## Get alerts on your iPhone

iOS only allows push notifications for web apps added to the Home Screen (iOS 16.4 or later).

1. Open your Tidewatch site in **Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open Tidewatch **from the Home Screen icon** (not from Safari).
4. **Log in** (any account: owner or member).
5. Go to **Alerts** → **Turn on push alerts** → **Allow**.
6. Tap **Send test**. A notification should arrive within seconds. (Send test only reaches your own devices.)

Android, and desktop Chrome / Edge / Firefox / Safari (macOS 13+), work straight from the browser: log in,
then **Alerts → Turn on push alerts**.

Notifications look like **"Whale 01: Opened BTC short · 25.00 BTC"** with the details underneath. Tapping one opens
that whale's page. A newer alert for the same wallet and coin replaces the previous one instead of stacking.

---

## What triggers an alert

Owners set this on the **Alerts** page (saved in the database):

| Event | Default |
| --- | --- |
| Opens a position (from zero) | on |
| Closes a position (to zero, with realized PnL) | on |
| Adds to / trims / flips a position | on |
| Places limit orders (incl. reduce-only take-profit ladders) | on |
| Sets TP / SL trigger orders | off |
| Minimum size | $250,000 notional |
| Group bursts | fills within 5 minutes = one alert |

- **Owners** get these, for wallets whose alert switch is on.
- **Members** get every alert that passes these settings, minus the wallets they switched off under **Your alerts**.
- Limit-order alerts have a **30-minute cooldown** per wallet + coin + side, because market makers re-post their
  ladders every minute.

---

## Environment variables

Keep them in `.env.local` (never committed). The website, the watcher and the scripts all read it. On Vercel, add
the same ones under Settings → Environment Variables.

| Variable | Needed for | How to make it |
|---|---|---|
| `DATABASE_URL` | Storage (required on Vercel) | Neon connection string (Vercel → Storage → Neon, custom prefix `DATABASE`). Leave empty locally to use `data/` files. |
| `JWT_SECRET` | Logging in | Any random string of 32+ characters. `npm run user -- add` writes one if missing. Changing it signs everyone out. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Push | `npm run vapid >> .env.local` (makes both keys) |
| `VAPID_PRIVATE_KEY` | Push | (made with the public key; keep it secret) |
| `VAPID_SUBJECT` | Push | Your site's URL (e.g. `https://your-site.vercel.app`) or a `mailto:` address. Not a placeholder: Apple can reject those. |
| `CRON_SECRET` | Once-a-minute check | Any long random string; the same value goes in the cron job's `Authorization: Bearer …` header. |
| `DATA_DIR` | Optional | Use a different folder than `data/` for file storage. |

---

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the site locally at http://localhost:3000 |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run typecheck` | Check the code for type errors |
| `npm run user -- add \| promote \| demote \| remove <name>`, `list` | Manage accounts (see [Accounts](#accounts)) |
| `npm run db:import` | Copy local `data/*.json` into the database |
| `npm run poll` (`-- --dry`) | Run one once-a-minute check by hand |
| `npm run watcher` (`-- --dry`) | Run the WebSocket watcher |
| `npm run vapid` | Print a new push key pair |
| `npm run icons` | Regenerate the app icons |

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| cron-job.org shows **401** | The header doesn't match `CRON_SECRET` on Vercel (check for missing characters or spaces; it's `Bearer <secret>`), or "Requires HTTP authentication" is on: turn it off. |
| cron-job.org shows **404** | The site running doesn't have `/api/cron/check` yet: merge and deploy the latest `main`. |
| cron-job.org shows **503** | `CRON_SECRET` or the VAPID keys are missing on Vercel. Add them and redeploy. |
| No **Turn on push alerts** button | You're not logged in (visitors see a Sign up prompt), or on iPhone you opened the site in Safari instead of from the Home Screen icon. |
| "Push isn't configured on the server yet" | The VAPID variables are missing on Vercel, or you haven't redeployed since adding them. |
| Send test works but no whale alerts | Nothing is checking the whales: the cron job is off or failing, or the watcher isn't running. Also check the Alerts settings (minimum size, event types) and, for members, that the wallet isn't switched off. |
| Every alert arrives twice | Both the cron job and the watcher are running. Stop one. |
| Can't edit wallets after logging in | Your account is a member. Run `npm run user -- promote <name>`. |
| Notifications stopped after moving the site to a new address | Push subscriptions belong to one site address. Re-add the app to the Home Screen from the new address and turn push on again. |

---

## Limits

- **10 wallets at most.** Hyperliquid allows live WebSocket updates for 10 wallets per IP address.
- **Rate limit:** Hyperliquid allows ~1,200 request-weight per minute per IP. The site caches responses
  (positions 10 s, fills 60 s) and shows the last good answer if a request is refused. The once-a-minute check uses
  roughly 40–60 weight per whale.
- **Mark price** is derived as position value ÷ size.

---

## Project layout

```
app/                   pages (overview, wallets, wallet detail, alerts, log in, sign up) and API routes
app/api/cron/check/    the once-a-minute check (protected by CRON_SECRET)
components/            UI (positions table, price track, dialogs, toasts, push controls…)
lib/hyperliquid.ts     Hyperliquid API client
lib/events.ts          fills/orders → events, alert rules, alert text
lib/alerts.ts          who gets which alert, cooldowns, sending (shared by the check and the watcher)
lib/poller.ts          the once-a-minute check
lib/push.ts            push sender
lib/store.ts           storage: Neon Postgres (DATABASE_URL) or JSON files in data/
lib/auth.ts            accounts, login sessions, permission checks
public/sw.js           service worker: shows push notifications
scripts/watcher.ts     the WebSocket watcher
scripts/user.ts        account management and db:import
scripts/poll.ts        run the once-a-minute check by hand
```

---

## Contributors

- **[Yos](https://github.com/Yosxxx)**: owner, product direction and design decisions
- **Claude** ([Anthropic](https://www.anthropic.com)), via [Claude Code](https://claude.com/claude-code): pair-programmed
  most of the code, design and docs. Commits carry a `Co-Authored-By: Claude …` trailer, so GitHub lists Claude as a
  co-author on each one.
