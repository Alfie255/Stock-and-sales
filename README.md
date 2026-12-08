# Stock & Sales v2

A free, self-hosted stock and sales app for a small team. **PocketBase + SQLite** backend (one executable, no account needed) with a mobile-friendly web UI served straight from the same server. Runs on Windows, macOS, and Linux.

```
pb_hooks/stock.pb.js   business logic (stock deductions, count corrections, user stamping)
pb_public/index.html   the whole app UI (no build step, no dependencies)
schema.json            database schema (import once through the admin UI)
stock-and-sales.service  optional: auto-start at boot (Linux systemd)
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
- Users can change their own password from the app (header → **Password**); only the owner can change anyone's role, and only from a different account.

## Sharing with your team

### Use case 1 — everyone on the shop Wi-Fi (free, private)

1. Start the server so other devices can reach it:
   ```bash
   ./pocketbase serve --http 0.0.0.0:8090
   ```
2. Find the server computer's IP address and open the port if you run a firewall:
   ```bash
   hostname -I          # e.g. 192.168.1.20
   sudo ufw allow 8090  # only if ufw is enabled
   ```
3. Share the address with the team, e.g. `http://192.168.1.20:8090` (WhatsApp the link). Each person signs in and then uses the browser's **Add to Home Screen** (Android: ⋮ menu; iPhone: Share → Add to Home Screen) so it opens fullscreen like an installed app.
4. Give the server computer a **static IP or DHCP reservation** in your router settings, so the address survives router reboots.
5. Keep the server machine switched on. To start the app automatically at boot and restart it after crashes, use the included systemd unit (Linux):
   ```bash
   sudo cp stock-and-sales.service /etc/systemd/system/   # edit User= and paths first
   sudo systemctl daemon-reload
   sudo systemctl enable --now stock-and-sales
   ```

Plain HTTP inside your own Wi-Fi network is fine for a trusted shop. Don't port-forward this address to the internet — use one of the options below instead.

### Use case 2 — access from anywhere (owner at home, multiple branches)

**Option A: Tailscale (easiest, no domain needed, still private)**

1. Create a free account at [tailscale.com](https://tailscale.com/).
2. Install Tailscale on the server machine (`curl -fsSL https://tailscale.com/install.sh | sh`, then `sudo tailscale up`) and sign in.
3. Install the Tailscale app on each phone/laptop that needs access and sign in to the same account.
4. The team now uses the server's Tailscale name, e.g. `http://shop-server:8090`, from anywhere in the world. Traffic is end-to-end encrypted and nothing is exposed to the public internet.

**Option B: Cloudflare Tunnel (real HTTPS URL, needs a domain)**

1. Add your domain to Cloudflare (free plan is enough).
2. Install `cloudflared` on the server and log in: `cloudflared tunnel login`.
3. Create and route a tunnel, then point it at PocketBase:
   ```bash
   cloudflared tunnel create stock-sales
   cloudflared tunnel route dns stock-sales stock.yourdomain.com
   cloudflared tunnel run --url http://localhost:8090 stock-sales
   ```
4. The team opens `https://stock.yourdomain.com` from anywhere — HTTPS, valid certificate, no open ports on the server.

With HTTPS in front, PocketBase can also serve directly: `./pocketbase serve --https yourdomain.com:443` is an alternative if you'd rather not run a tunnel.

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
