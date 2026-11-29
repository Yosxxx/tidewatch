# Tidewatch: Hyperliquid whale tracker

@AGENTS.md

Next.js app that tracks the futures positions of chosen Hyperliquid wallets ("whales") and notifies when they
open, close or resize a position, or place limit orders. Desktop is a website; on phones it is a PWA
(installable, Web Push). Dark neutral UI matching the **v2** Figma design.

## Commands

```bash
npm run dev          # http://localhost:3000
npm run build        # production build (also type-checks route files)
npm run typecheck    # tsc --noEmit — run after every change
npm run watcher      # long-running push sender (WebSocket); `npm run watcher -- --dry` only prints alerts
npm run poll         # one once-a-minute check by hand (what /api/cron/check runs); `-- --dry` prints only
npm run vapid        # print a VAPID key pair for .env.local
npm run icons        # regenerate public/icons/*.png from scripts/gen-icons.mjs
npm run user -- add <name>   # create an owner / change anyone's password (also writes JWT_SECRET if missing)
npm run user -- promote <name>   # make a signed-up member an owner (demote does the reverse)
npm run user -- remove <name> | list
npm run db:import    # copy data/*.json into the Postgres database (DATABASE_URL)
```

There is no test suite. Verify changes with `npm run typecheck`, `npm run build`, and by loading the pages
(desktop ≥1024px and phone 375px) against live data.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript 6 · Tailwind CSS v4 (CSS-first `@theme`, no config
file) · Geist / Geist Mono (`geist` package) · lucide-react icons · lightweight-charts v5 (TradingView, Apache-2.0)
· web-push v4 (ESM, named exports only: `import { sendNotification, setVapidDetails } from "web-push"`).

## Layout

```
app/
  layout.tsx              shell: Nav, <main> (max-w 1184 = 1120 column + 32px padding), footer, InstallPrompt, ScrollThumb
  page.tsx                Overview: headline, Summary card, latest activity, wallet rows, exposure by asset
  wallets/page.tsx        Manage wallets (CRUD) → components/wallet-manager.tsx; `?add=1` opens the add dialog
  wallets/[address]/      Wallet detail: summary, positions (inline chart on desktop, bottom sheet on phones),
                          builder markets (HIP-3, e.g. xyz), recent activity
  alerts/page.tsx         Feed + notification settings → components/alerts-view.tsx
  login/page.tsx          Log in  ┐ both → AuthForm in components/login-form.tsx (noindex);
  signup/page.tsx         Sign up ┘ header (nav.tsx) has Log in / Sign up, or "Hello, <name>" + Log out
  manifest.ts             PWA manifest
  api/                    wallets (GET/POST, PUT = reorder), wallets/[address] (PATCH/DELETE), activity, settings (GET/PUT),
                          candles, fills, push/subscribe (POST/DELETE), push/test, me/muted (PUT), cron/check (GET, CRON_SECRET), auth/login, auth/signup, auth/logout
components/               client + server UI (see "UI conventions"); owner.tsx = OwnerProvider/useOwner/
                          useUsername + visitor pop-up prefs; price-track.tsx = entry/mark/liquidation bar
lib/
  hyperliquid.ts          Info API client + in-memory cache (positions, fills, open orders, candles, perp dexes)
  events.ts               fills/orders → WhaleEvent; notification rules; feed text (describe) and push text
                          (pushMessage: title "🟢 LONG · BTC" / "🟩 LIMIT LONG · BTC", body = wallet label + one line; triggers
                          carry tp/sl). Wording avoids bid/ask: limit buy = "limit long", limit sell = "limit short"
  data.ts                 server-only aggregation: getSnapshot(s), getActivity
  store.ts                the only storage layer: JSON docs (wallets, settings, subscriptions, users) in Neon
                          Postgres table `tidewatch_docs` when DATABASE_URL is set, else files in data/
  push.ts                 Web Push sender (VAPID from env) + wantsAlert (which device gets which event)
  alerts.ts               deliverEvents: filters, cooldowns, per-device push — shared by watcher and poller
  poller.ts               runPoll: once-a-minute check (userFillsByTime since a cursor + new resting orders),
                          state in the store doc `poller`
  auth.ts                 server-only: credentials check, JWT session (jose), getSession/isOwner/requireOwner
  password.ts             scrypt hash/verify (no Next imports, shared with scripts/user.ts)
  rules.ts                account input rules (username/password ≥3 chars), shared by forms, API and CLI
  metrics.ts, format.ts, types.ts, http.ts
public/sw.js              service worker: shows pushes, focuses/opens the app on click
scripts/watcher.ts        WebSocket watcher → push notifications (run on an always-on host)
scripts/user.ts           user management + db:import (tsx; no top-level await — package is CJS)
scripts/poll.ts           runs runPoll once by hand (`npm run poll`)
data/                     runtime JSON (git-ignored); seeded with three example whales on first read
```

## Data flow

- **Positions**: `clearinghouseState` for the main market plus every builder dex (`perpDexs`, e.g. `xyz`).
  Builder dexes have **separate margin accounts**, so the UI shows them in their own "Builder markets" section and
  never adds them to the main-market totals on the wallet page (the Overview sums everything).
  Mark price = `positionValue / |szi|`.
- **Activity** (`getActivity`): `userFills` (newest 2000) + `frontendOpenOrders` (main + each dex the wallet trades)
  → `fillsToEvents` / `ordersToEvents` → `ActivityItem` (adds wallet name/colour, `notable` = passes the site's
  filters, and `notify` = `notable` and the wallet's alerts are on). Public feeds use `notable`; the owner's
  pop-ups and push use `notify`. Fills on the same coin and direction within `groupWindowSec` become one event.
- **Event types**: opened, increased, reduced, closed, flipped, limit, trigger. Classification uses the position
  before/after the group; `before` is the min (buys) / max (sells) `startPosition`, because many fills share a
  timestamp and arrive out of order.
- **In-app toasts**: `ActivityProvider` (components/activity.tsx) polls `/api/activity` every 30s, toasts new
  events that pass filters, tracks unread via `localStorage` (`tw:lastSeen`, `tw:toasted`, `tw:cooldown`).
  Owner: `notify` + the settings' pop-up switch. Visitors: `notable` minus wallets they muted, with their own
  switch, stored in `localStorage` `tw:visitor` (`useVisitorPrefs`).
- **Accounts**: the site is public read-only. Users have a `role`: **owner** (created with `npm run user`, or users
  saved before roles existed) can write; **member** (made on `/signup`, `/api/auth/signup`, 3 per IP per hour) is
  only greeted by name and otherwise read-only. `useOwner()`/`isOwner()` mean owner; `useUsername()` is any
  signed-in user. `requireOwner()` returns 401 for visitors, 403 for members. Promote with `npm run user -- promote`.
  `/api/auth/login` checks the scrypt hash (dummy hash for unknown users) and sets the
  `tw_session` cookie: an HS256 JWT (`JWT_SECRET`, `sub` = username, `pv` = fingerprint of the password hash, 90 days;
  HttpOnly, SameSite=Lax, Secure in prod). Each check re-reads the user, so a changed password or removed user is
  signed out. 5 bad attempts/IP → 15-min lock (in memory, per instance). **Every write route starts with
  `const denied = await requireOwner(); if (denied) return denied;`** — hiding buttons via `useOwner()` /
  `isOwner()` is cosmetic. GET routes stay public. Push works for any signed-in user (`requireUser()`).
- **Push, two ways (run one, not both, or alerts arrive twice)**:
  - **Polling (production)**: cron-job.org calls `GET /api/cron/check` every minute with
    `Authorization: Bearer $CRON_SECRET`. `runPoll` fetches fills since each wallet's cursor (uncached, not via
    `info()`), holds a burst until 20s quiet / 100s old, diffs resting order ids, then `deliverEvents`. First sight
    of a wallet only seeds state. Alerts arrive ~1–2 min after the trade; no always-on host needed.
  - **WebSocket watcher** (`npm run watcher`, needs an always-on host): the watcher opens **one WebSocket per wallet** (`orderUpdates` messages don't include the user),
  buffers fills/orders, flushes after 15s quiet or 60s max, keeps only orders still resting (checked via REST),
  then sends Web Push per device (`wantsAlert` in lib/push.ts): each subscription stores the `username` that
  turned it on; owners (and old subscriptions without one) get `notify`, members get `notable` minus their
  `muted` wallets (saved on the user via `PUT /api/me/muted`), deleted accounts get nothing. Send test only
  reaches the caller's own devices.
- **Charts**: `/api/candles` (`candleSnapshot`, ~400 bars) and `/api/fills` (wallet's fills on one coin) feed
  `components/position-chart.tsx`.

## Hyperliquid API gotchas (learned the hard way)

- Rate limit ≈ 1200 weight/min per IP; `userFills` costs extra weight per item. Everything goes through `info()` in
  lib/hyperliquid.ts, which caches, de-duplicates in-flight requests and **serves the last good value on errors**
  (429s happen). Don't bypass it; don't shorten TTLs casually (positions 10s, fills 60s, orders 30s, candles 20–60s).
- `userFillsByTime` returns the **oldest** 2000 in range — wrong for busy wallets' history. Use `userFills` for the
  feed. The poller is the exception: it asks only for fills since its cursor (a minute or two), and if it gets a full
  page of 2000 it processes them and continues from the newest next run.
- The poller calls Hyperliquid directly (`post()` in lib/poller.ts, `cache: "no-store"`), not through `info()`: the
  cache would hide new fills for up to a minute. Budget: ~40–60 weight per whale per run.
- Builder-dex data needs `dex` in the request (`clearinghouseState`, `frontendOpenOrders`). Coins look like `xyz:META`.
- Full builder-dex scans are cached per wallet for 10 min (`DEX_SCAN_MS` in lib/data.ts).
- WebSocket user subscriptions are limited to **10 unique users per IP** → `MAX_WALLETS = 10`.
- Market makers (e.g. Whale 03) re-post limit ladders every minute: limit/trigger alerts have a 30-min cooldown per
  wallet+coin+side (`ORDER_COOLDOWN_MS`), applied in the toaster and in `deliverEvents` (watcher and poller; the
  poller keeps its cooldowns in the `poller` doc).
- Coin logos: `https://app.hyperliquid.xyz/coins/<coin>.svg` (works for `xyz:` coins). Unknown coins return HTML,
  so `CoinIcon` falls back to a neutral glyph — never show a letter/ticker as a logo.

## UI conventions (v2 design)

Figma: "Hyperliquid Whale Tracker" file → page **v2 · Redesign** (sections 01 Foundations, 02 Desktop, 03 Phone PWA).
Tokens live in `app/globals.css` `@theme` and mirror the Figma "Tidewatch v2" variables:

| Tailwind | Value | Figma |
| --- | --- | --- |
| `bg-bg` / `bg-card` / `bg-muted` / `bg-hover` | #0A0A0A / #121212 / #191919 / #1E1E1E | bg/page, surface, raised, hover |
| `border-line-subtle` / `border-line` | #1C1C1C / #262626 | border/subtle, default |
| `text-fg` / `text-fg-2` / `text-fg-3` | #EDEDED / #A1A1A1 / #6E6E6E | text/primary, secondary, tertiary |
| `long`, `short`, `warn`, `blue` (links/info), `limit` (violet) + `-soft` backgrounds | | accent/* |

- **Colour only where it means something**: long/short/PnL, liquidation risk (warn), event types. No gradients,
  no decorative colour. Wallet colours (`w-*`) only for identicons.
- **Readability**: body 16px, labels 13px sentence case (no uppercase/tracked labels), numbers in `.num`
  (Geist Mono, tabular). Generous spacing: sections ~88px apart on desktop, 48px on phones.
- **Hover = neutral background change** (`hover:bg-hover`/`bg-muted`). No scale/translate/rotate effects,
  no cursor-following effects.
- Shared pieces in `components/ui.tsx`: `Card`, `Summary` (one card, columns with dividers, 2×2 on phones),
  `SectionHeading`, `buttonClass(variant, size)` (44px tall), `Toggle` (44×26), `SidePill`, `Tag`,
  `WalletAvatar` (identicon from address — pass `address`, not a label).
- `EventItem` is the single event row (overview, wallet page, alerts feed, toasts via `stacked`).
- Responsive: desktop table rows vs phone cards; desktop inline chart vs phone `PositionChartSheet`.
  **Don't put `hidden md:inline-flex` on an element whose own classes include `inline-flex`** (e.g. `buttonClass`
  output, `WalletAvatar`) — the base display wins. Wrap it: `<div className="hidden md:block">…</div>`.
- Scrollbars: page uses the overlay `ScrollThumb` (native page scrollbar hidden on fine pointers); dialogs use
  `.no-scrollbar`. `html`/`body` have `overscroll-behavior: none` and a dark background (no white bounce).
- PWA: header pads `env(safe-area-inset-top)`, footer/sheets pad `env(safe-area-inset-bottom)`;
  `InstallPrompt` shows iOS "Add to Home Screen" steps or the native `beforeinstallprompt` button.

## Next.js 16 notes

- Route handlers may only export HTTP methods/config — shared helpers go in `lib/` (see `lib/http.ts`).
- Dynamic route `params` and page `searchParams` are **Promises** (`const { address } = await params`).
- Pages that read live data use `export const dynamic = "force-dynamic"` plus `<AutoRefresh seconds={30} />`.
- `lib/data.ts` imports `server-only`; client components may import its **types** only.
- `next dev` regenerates `AGENTS.md`; leave it.

## Environment

`.env.local` (git-ignored): `DATABASE_URL` (optional, Neon Postgres), `JWT_SECRET` (≥32 chars),
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`npm run vapid >> .env.local`; the subject must be
a real URL or mailto — Apple can reject placeholders like `you@example.com`), `CRON_SECRET` (≥16 chars, guards
`/api/cron/check`). Password hashes
use `:` separators (`scrypt:N:r:p:salt:hash`), never `$` (Next expands `$NAME` in .env values). The watcher and
scripts/user.ts read the same file. `DATA_DIR` overrides the `data/` location. Push needs HTTPS in production (localhost is fine);
iOS needs the PWA installed to the Home Screen (iOS 16.4+).

## Production setup (as deployed)

- **Website:** Vercel project `tidewatch` (linked locally via `.vercel/`, git-ignored), production URL
  `https://tidewatch-three.vercel.app`. Every merge to `main` deploys production; PR branches get preview URLs that
  are behind Vercel Authentication (use `vercel curl`, see below).
- **Database:** Neon via the Vercel Storage integration, created with custom prefix `DATABASE` → the app reads
  `DATABASE_URL` (pooled). The integration also adds ~17 other `DATABASE_*` vars; ignore them. Same DB locally:
  `DATABASE_URL` is in `.env.local`, so `npm run user`, `npm run poll` and local dev all hit production data.
- **Vercel env vars (Production + Preview):** `DATABASE_URL`, `JWT_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (= the production URL), `CRON_SECRET`. `JWT_SECRET` is intentionally not in the
  Development env so `vercel env pull` can't overwrite the local one. Env changes need a redeploy.
- **Push sender:** a cron-job.org job (owned by the user) calls `GET https://tidewatch-three.vercel.app/api/cron/check`
  every minute with `Authorization: Bearer <CRON_SECRET>`; its "Requires HTTP authentication" toggle must stay **off**
  (it replaces the header → 401). 200 = ok, 401 = secret mismatch, 503 = env missing, 404 = route not deployed.
- **The WebSocket watcher is not deployed.** Don't run it while the cron job is active (double alerts). If moving to it:
  Railway/EC2/Oracle VM with the same `DATABASE_URL` + VAPID vars, start command `npm run watcher`, then disable the job.
- Vercel can't host the watcher (functions die after the request) and its Hobby cron is daily only, hence cron-job.org.
- Push subscriptions are tied to the site's origin: changing the domain means users re-add the Home Screen app and
  turn push on again.

## Working in this repo

- **Credit Claude:** every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, and every PR
  description ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)` (`.github/pull_request_template.md`
  pre-fills it). The README has a Contributors section; keep it current.
- **Git flow:** work on a feature branch, open a PR into `main`, the user merges. `gh` is installed
  (`C:\Program Files\GitHub CLI\gh.exe`) but may not be logged in — then give the compare URL
  `https://github.com/Yosxxx/tidewatch/compare/main...<branch>?expand=1`.
- **GitGuardian** scans every commit in a PR and flags "Generic Password" on code that puts a string literal next to a
  name containing "password" (a normalize call with a literal form name, a typeof check against a type name,
  example shell commands that echo a password in comments). Name such values `secret`/`value`, or move the literal into a constant. Rewording
  doesn't clear old commits: squash the branch (`git reset --soft main` + one commit) and `--force-with-lease`.
- **Vercel CLI:** `npx vercel@latest …` (already logged in and linked). Add env vars with
  `printf '%s' "$VALUE" | npx vercel@latest env add NAME production --sensitive --yes` (repeat for `preview`).
  Redeploying production needs the user's explicit OK. Protected previews: `vercel curl <url>/api/...`; in Git Bash
  prefix `MSYS_NO_PATHCONV=1` or `/api/...` paths get rewritten to `C:/Program Files/Git/api/...`.
- **Secrets:** never print values from `.env.local`; read them into shell variables (`grep '^NAME=' .env.local | cut -d= -f2-`).
- **Scripts:** the package is CommonJS, so tsx scripts can't use top-level await — wrap in `main()`. One-off `.cts`
  helper scripts must sit in the repo folder to resolve `node_modules`; delete them afterwards.
- **Dev server:** `next dev` refuses to start if another one runs for this folder (the error names its port/PID) —
  reuse that one or stop it; a server started before `.env.local` changed may still use old env (e.g. files, not Neon).
- **Testing against live data:** create throwaway accounts (`/api/auth/signup` or `npm run user -- add`) and fake push
  subscriptions, then remove them (`npm run user -- remove`, `removeSubscription`) — local runs use the production DB.
  `npm run poll -- --dry` doesn't save the poller state; a real `npm run poll` advances it exactly like the cron job.

## Testing tips

- Claude's built-in browser pane can't register service workers; test push in real Chrome
  (Alerts → Turn on push alerts → Send test).
- Don't commit `data/` or `.env.local`.
