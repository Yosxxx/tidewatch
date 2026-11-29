# Tidewatch — Hyperliquid whale tracker

Track the open futures positions of Hyperliquid wallets, and get notified when a whale
**opens**, **closes**, **adds to / trims** a position, or **places limit orders**.

- Live positions on Hyperliquid's main perps market **and builder markets** (e.g. `xyz` stocks)
- Wallet CRUD: add, rename, recolor, mute and remove wallets
- Activity feed built from real fills and open orders, grouped into whale-sized events
- In-app toasts while the site is open, **Web Push** notifications when it's closed (PWA)
- Dark, shadcn-style neutral UI; responsive mobile website

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
```

Wallets, settings and push subscriptions are stored as JSON in `data/` (created on first write;
it starts with three example whales).

## Push notifications

Push needs a key pair and the **watcher**, a small always-on process that follows each wallet
over Hyperliquid's WebSocket and sends the notifications.

```bash
npm run vapid > .env.local   # once: generates the VAPID keys
npm run dev                  # in one terminal
npm run watcher              # in another (or: npm run watcher -- --dry to only print alerts)
```

Then open **Alerts → Turn on push alerts** in the browser and press **Send test**.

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

The Next.js app runs anywhere Node runs. The **watcher must run on an always-on host**
(a VPS, Railway, Fly.io, a home server…) because it keeps WebSocket connections open —
serverless platforms like Vercel can't do that. Run both on the same machine so they share
`data/`, or swap `lib/store.ts` for a database (it's the only file that touches storage).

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
lib/store.ts         JSON-file storage (wallets, settings, push subscriptions)
lib/push.ts          Web Push sender
public/sw.js         service worker: shows push notifications
scripts/watcher.ts   WebSocket watcher that sends push alerts
```

Not financial advice.
