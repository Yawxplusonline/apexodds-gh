# ApexOdds GH — Real-Time Dixon-Coles MLE, +EV Arbitrage & Odds Mission Machine

An institutional quantitative football betting terminal built for Ghanaian & global sportsbooks (**1,940 mapped bookmakers, exchanges, and prediction markets** including all **32 Gaming Commission of Ghana (GCG) licensed operators**).

## Key Capabilities
- **Real-Time Dixon-Coles MLE Engine (`scipy` L-BFGS-B):** Automatically downloads and calibrates on **500 real EPL matches** (Football-Data.co.uk `2627/E0.csv` + `2526/E0.csv`) and **281 real Ghana Premier League matches** (ESPN `gha.1`), plus Walk-Forward Out-of-Sample Backtesting (Brier Score, Log-Loss, Quarter-Kelly Equity Curve) and custom CSV uploads.
- **Shin & Power De-Vigging + Live Odds Adapters:** Strips favorite-longshot bias from 2-way and 3-way markets; auto-ingests live ESPN/DraftKings open & current lines plus optional **The Odds API v4** and **API-Football v3** keys.
- **5-Signal A+ Consensus Tip Sheet & Correlated Slate Kelly:** Grades matches 0–100 (`A+` / `A` / `B` / `PASS`) and auto-scales simultaneous matchday exposure in GHS (₵).
- **Guaranteed Cross-Book Arbitrage & Steam Radar:** Real-time surebet stake splitter + sharp steam move detector.
- **Persistent SQLite Mission Ledger & Auto-CLV Snapshots:** Tracks GHS exposure, P&L, ROI%, and Closing Line Value (CLV%).
- **Instant Push Alerts:** Telegram Bot API & Discord Webhook dispatcher with cooldown deduplication.

## Quick Local Start
```powershell
.\start-mission-machine.ps1
```
Or run manually:
- Backend: `cd backend && python -m uvicorn main:app --port 8000`
- Frontend: `cd frontend && npm run dev`
