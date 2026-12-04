# ApexOdds GH — Real-Time Dixon-Coles MLE, +EV Arbitrage & Odds Mission Machine

An institutional quantitative football betting terminal built for Ghanaian & global sportsbooks (**1,940 mapped bookmakers, exchanges, and prediction markets** including all **32 Gaming Commission of Ghana (GCG) licensed operators**).

## Key Capabilities
- **Real-Time Dixon-Coles MLE Engine (`scipy` L-BFGS-B):** Automatically downloads and calibrates on **500 real EPL matches** (Football-Data.co.uk `2627/E0.csv` + `2526/E0.csv`) and **281 real Ghana Premier League matches** (ESPN `gha.1`), plus Walk-Forward Out-of-Sample Backtesting (Brier Score, Log-Loss, Quarter-Kelly Equity Curve) and custom CSV uploads.
- **Shin & Power De-Vigging + Zero-Key Live Odds Adapters:** Strips favorite-longshot bias from 2-way and 3-way markets; auto-ingests live ESPN/DraftKings open & current lines, Football.com GH prices and Polymarket CLOB, with automatic **T-60m Starting XI verification from ESPN's free public `/summary` endpoint** — no API keys required. (Legacy The Odds API v4 / API-Football v3 keys remain optional.)
- **5-Signal A+ Consensus Tip Sheet & Correlated Slate Kelly:** Grades matches 0–100 (`A+` / `A` / `B` / `PASS`) and auto-scales simultaneous matchday exposure in GHS (₵).
- **Guaranteed Cross-Book Arbitrage & Steam Radar:** Real-time surebet stake splitter + sharp steam move detector.
- **Persistent SQLite Mission Ledger & Auto-CLV Snapshots:** Tracks GHS exposure, P&L, ROI%, and Closing Line Value (CLV%).
- **Instant Push Alerts:** Telegram Bot API & Discord Webhook dispatcher with cooldown deduplication.
- **Full Autopilot Mode (zero keys):** Continuous 60s background scheduler auto-refreshes Football.com GH + ESPN DraftKings odds, verifies T-60m Starting XIs, snapshots CLV on every open ticket, and dispatches Bet Now & Steam alerts. Fully controllable from the API tab (`/api/v1/autopilot`).

## Quick Local Start
```powershell
.\start-mission-machine.ps1
```
Or run manually:
- Backend: `cd backend && python -m uvicorn main:app --port 8000`
- Frontend: `cd frontend && npm run dev`

## Full Autopilot Mode (Zero API Keys)
The backend starts a continuous **60-second Autopilot Scheduler** automatically on local/dedicated hosts. Each cycle:
1. Refreshes **Football.com GH** prices and **ESPN / DraftKings** lines (free public feeds).
2. Polls **ESPN's public `/summary` endpoint** for confirmed **T-60m Starting XIs** across EPL, La Liga, GPL, Serie A, Bundesliga and Ligue 1.
3. Re-polls **Polymarket Gamma CLOB** and runs a live mission tick with sharp-steam detection.
4. Auto-snapshots **CLV** for every `OPEN` ledger ticket using current sharp fair odds.
5. Auto-dispatches **Bet Now** and **Steam** alerts (Telegram / Discord when configured, otherwise in-app).

Control it from the **API & Alerts** tab or directly:
- `GET /api/v1/autopilot` — status, cycle counters, feed health and toggles.
- `POST /api/v1/autopilot/run` — execute one cycle immediately.
- `POST /api/v1/autopilot/control` — `{ "enabled": true, "intervalSec": 60, "autoBetNowEnabled": true, "autoSteamEnabled": true, "xiCheckEnabled": true, "clvSnapshotEnabled": true }`.

Legacy The Odds API v4 / API-Football v3 keys remain optional and are never required.
