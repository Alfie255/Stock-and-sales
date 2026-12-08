# Stock & Sales v2

A free, self-hosted stock and sales app for a small team. **PocketBase + SQLite** backend (one executable, no account needed) with a mobile-friendly web UI served straight from the same server. Runs on Windows, macOS, and Linux.

```
pb_hooks/stock.pb.js   business logic (stock deductions, count corrections, user stamping)
pb_public/index.html   the whole app UI (no build step, no dependencies)
schema.json            database schema (import once through the admin UI)
```

## Quick start (any OS)

1. **Download PocketBase** (v0.40 or newer — the app is tested against v0.40.6) from [pocketbase.io](https://pocketbase.io/) and unzip it into this folder, next to `pb_hooks/` and `pb_public/`.

2. **Start the server**
   - macOS/Linux: `./pocketbase serve`
   - Windows: `pocketbase serve`
   First run prompts you to create an admin account for the dashboard at `http://127.0.0.1:8090/_/`.

3. **Import the schema** — in the admin dashboard: **Settings → Collections → Import collections**, paste the full contents of `schema.json`, and confirm.

4. **Create your 3 team accounts** — in the admin dashboard: **Collections → users → New record**. Fill in name, email, password (click "Set password"), and set `role` to `owner` for yourself and `staff` for the others.

5. **Open the app** at `http://127.0.0.1:8090`, sign in, and start by adding your products in the **Items** tab.

## Using it as a team

- Everyone opens the app in their phone or laptop browser and signs in with their own account. Every sale, expense, and count is stamped with who recorded it.
- **Staff** can record sales, stock-in, and expenses. **Owner** can additionally add/edit items, record damage/loss adjustments, and delete records.
- On the shop Wi-Fi, run the server with `./pocketbase serve --http 0.0.0.0:8090` (allow port 8090 through the firewall) and the team opens `http://<shop-pc-ip>:8090`.
- To reach it over the internet, put the server behind HTTPS (e.g. a free Cloudflare Tunnel or a Caddy reverse proxy) — don't expose plain HTTP publicly.

## Features

- **Dashboard** — today's sales, expenses, profit, stock value, low-stock alerts, recent activity with team member names.
- **Sell** — stock-checked sales (blocks overselling), auto-prices from the item's selling price, payment methods, notes.
- **Stock In** — goods received, auto-increments stock, updates the latest unit cost; owner-only damage/loss adjustments.
- **Expenses** — categorized daily expense log.
- **Stock count** — enter counted quantities against system stock; variances are logged and corrections applied atomically (single transaction).
- **Items** — product list with live stock levels and low-stock badges; owner can add items.
- **Reports** — any day's sales, cost of goods, expenses, net profit, and a per-staff sales breakdown.
- **Mobile-first UI** — bottom tab bar on phones, number keypads for qty/price fields, searchable item picker with live stock and price, dark mode, and PWA install ("Add to Home Screen").

## Data & backups

Everything lives in one SQLite file inside `pb_data/`. Back up by copying that folder (or use the built-in **Settings → Backups** in the admin dashboard). The admin dashboard is also a full spreadsheet-style data browser for ad-hoc queries and CSV export.

## Updating

- Editing `pb_hooks/stock.pb.js` or `pb_public/index.html` — hooks reload automatically; refresh the browser for UI changes.
- Upgrading PocketBase — replace the executable and restart; backups are respected across versions.
