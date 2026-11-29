# Tidewatch — Hyperliquid whale tracker

Track the open futures positions of Hyperliquid wallets, and get notified when a whale
**opens**, **closes**, **adds to / trims** a position, or **places limit orders**.

- Live positions on Hyperliquid's main perps market **and builder markets** (e.g. `xyz` stocks)
- Accounts (sign up / log in): the owner edits wallets; members and visitors get a read-only view
- Activity feed built from real fills and open orders, grouped into whale-sized events
- In-app toasts while the site is open, **Web Push** notifications when it's closed (PWA)
- Dark, shadcn-style neutral UI; responsive mobile website

## Run it

```bash
npm install
npm run user -- add <username>   # once: create your owner account (see "Accounts")
npm run dev                      # http://localhost:3000
```

Without `DATABASE_URL`, wallets, settings, push subscriptions and users are stored as JSON in `data/`
(created on first write; it starts with three example whales). With `DATABASE_URL` they go to Postgres.

## Accounts

The site is **public to view**. Anyone can **sign up** (header → Sign up) with a username and password,
but only **owners** can change anything:

| | Visitors | Members (signed up) | Owners |
|---|---|---|---|
| Overview, wallet pages, charts, activity feed | ✅ | ✅ | ✅ |
| "Hello, <name>" in the header | – | ✅ | ✅ |
| Add / edit / remove wallets, alert settings | ❌ | ❌ | ✅ |
| Push notifications (Turn on / Send test) | ❌ | ✅ for the wallets they haven't muted | ✅ by the alert settings |
| Pop-ups while the site is open | ✅ own switch + per-wallet mute, saved in the browser | ✅ same, mutes saved to the account | ✅ |

- **Owners** are made from the terminal: `npm run user -- add <username>` (also changes anyone's password),
  `npm run user -- promote <username>` turns a member into an owner, `demote` the reverse,
  `remove` deletes an account, `list` shows everyone with their role.
- **Sessions:** a JWT (HS256, signed with `JWT_SECRET`) in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in
  production) that lasts 90 days. Changing a password or removing a user signs them out everywhere.
  5 wrong passwords lock that IP out for 15 minutes; one IP can create 3 accounts per hour.
- **Enforcement is on the server:** every route that changes something returns `401` for visitors and
  `403` for members, so hiding the buttons is only cosmetic.

## Push notifications

Push needs a key pair (`npm run vapid >> .env.local`) and something that checks the whales while the site is closed.
Pick **one** of these (running both sends every alert twice):

**A. Once a minute on Vercel (free, no server).** Set `CRON_SECRET` (any long random string) on Vercel, then create a
free job at [cron-job.org](https://cron-job.org) that calls `https://<your-site>/api/cron/check` every minute with the
header `Authorization: Bearer <CRON_SECRET>`. Alerts arrive about 1–2 minutes after the trade.
Try it by hand with `npm run poll` (or `npm run poll -- --dry` to only print).

**B. The WebSocket watcher (~15–60 s alerts, needs an always-on host).**

```bash
npm run watcher              # or: npm run watcher -- --dry to only print alerts
```

Then log in (owner or member), open **Alerts → Turn on push alerts** and press **Send test** (it only pings your own devices).
Owners get what the alert settings allow; members get everything the feed shows except wallets they switched off.

- **Android / desktop Chrome, Edge, Firefox, Safari (macOS 13+):** works in the browser.
- **iPhone / iPad (iOS 16.4+):** add the site to the Home Screen first (Share → Add to Home Screen),
  open it from there, then turn on alerts. iOS only allows web push for installed web apps.
- Push requires HTTPS in production (`localhost` is fine for development).

### What triggers an alert

Configured on the Alerts page (stored in `data/settings.json`):

| Event | Default |
| --- | --- |
| Opens a position (from zero) | on |
| Closes a position (to zero, with realized PnL) | on |
| Adds to / trims / flips a position | on |
| Places limit orders (incl. reduce-only take-profit ladders) | on |
| Sets TP / SL trigger orders | off |
| Minimum size | $250,000 notional |
| Group bursts | fills within 5 min = one alert |

Limit-order alerts have a 30-minute cooldown per wallet + coin + side, because market makers
re-post their ladders every minute. Wallets can be muted individually.

## Deploying

**Vercel (or any serverless host):**

1. Vercel → your project → **Storage** → create a **Neon** Postgres database and connect it. This adds
   `DATABASE_URL` to the project. Copy it into your local `.env.local` too.
2. Locally: `npm run db:import` (optional: copies your `data/*.json` wallets, settings and users into the
   database), then `npm run user -- add <username>` to create your login in the database.
3. Add `JWT_SECRET` (from `.env.local`) and the VAPID keys to Vercel's Environment Variables, then redeploy.

The table (`tidewatch_docs`) is created automatically on first use.

**Push:** the **watcher must run on an always-on host** (a VPS, Railway, Fly.io, a home server…) because it
keeps WebSocket connections open, which serverless platforms can't do. Give it the same `DATABASE_URL`
and VAPID keys so it reads the same wallets and subscriptions.

**One server instead:** run `npm run build && npm start` plus `npm run watcher` on the same machine;
without `DATABASE_URL` both share `data/`.

## Limits

- Hyperliquid allows live WebSocket updates for **10 wallets per IP**, so the app caps tracking at 10.
- The REST API allows ~1200 request-weight per minute per IP. Responses are cached
  (positions 10 s, fills 60 s) and the last good answer is served if a request is rate-limited.
- Mark price is derived as position value ÷ size.

## Project layout

```
app/                 pages (dashboard, wallets, wallet detail, alerts) and API routes
components/          UI (positions table, dialogs, toasts, push controls…)
lib/hyperliquid.ts   Hyperliquid info API client
lib/events.ts        fills/orders → events, notification rules, alert text
lib/store.ts         storage: Neon Postgres (DATABASE_URL) or JSON files in data/
lib/auth.ts          sign-in: users, JWT session cookie, write-route guard
lib/push.ts          Web Push sender
public/sw.js         service worker: shows push notifications
scripts/watcher.ts   WebSocket watcher that sends push alerts
```

Not financial advice.
