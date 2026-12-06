"""
ApexOdds GH — Real-Time Mission Machine Backend (FastAPI + WebSockets + Dixon-Coles MLE + A+ Tips + Live Adapters).
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from ingest import RealtimeMissionEngine
from quant import analyze_devig_market, dixon_coles_markets
from registry import ARCHITECTURE_GROUPS, BOOK_REGISTRY, GCG_LICENSED_BOOKS, SHARP_AND_EXCHANGE_BOOKS
from storage import MissionLedger

engine = RealtimeMissionEngine()
ledger = MissionLedger()
engine.attach_ledger(ledger)
IS_VERCEL = bool(os.environ.get("VERCEL"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not IS_VERCEL:
        await engine.start()
    yield
    if not IS_VERCEL:
        await engine.stop()


app = FastAPI(
    title="ApexOdds GH — Real-Time Dixon-Coles MLE, A+ Tips & Arbitrage Mission Machine",
    version="3.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Pydantic Request Models
# ---------------------------------------------------------------------------
class QuantCalcRequest(BaseModel):
    lambdaHome: float = Field(1.68, ge=0.15, le=6.0)
    lambdaAway: float = Field(1.12, ge=0.15, le=6.0)
    rho: float = Field(-0.11, ge=-0.25, le=0.25)
    spineShift: float = Field(0.0, ge=-3.0, le=3.0)


class DevigRequest(BaseModel):
    odds: list[float] = Field(..., min_length=2, max_length=6)
    labels: list[str] | None = None


class TrainMleRequest(BaseModel):
    league: str = Field("EPL")
    xiDecay: float = Field(0.0022, ge=0.0, le=0.02)
    minEvPct: float = Field(3.0, ge=0.0, le=20.0)
    applyToMatrix: bool = True


class ImportFootballDataRequest(BaseModel):
    seasonCode: str = Field("2627")
    xiDecay: float = Field(0.0022, ge=0.0, le=0.02)


class UploadCsvRequest(BaseModel):
    league: str = Field("EPL")
    csvText: str
    xiDecay: float = Field(0.0022, ge=0.0, le=0.02)


class CreateBetRequest(BaseModel):
    matchId: str
    fixture: str
    league: str
    market: str
    bookmaker: str
    oddsTaken: float = Field(..., gt=1.0)
    pTrue: float = Field(..., gt=0.0, lt=1.0)
    evPct: float
    stakeGhs: float = Field(..., gt=0.0)
    closingOdds: float | None = None
    notes: str = ""


class UpdateBetRequest(BaseModel):
    status: str
    closingOdds: float | None = None


class StreamControlRequest(BaseModel):
    paused: bool | None = None
    tickIntervalSec: float | None = Field(None, ge=0.5, le=15.0)


class ConnectorConfigRequest(BaseModel):
    customJsonUrl: str | None = None
    polymarketEnabled: bool | None = None
    espnEnabled: bool | None = None
    oddsApiKey: str | None = None
    apiFootballKey: str | None = None
    telegramBotToken: str | None = None
    telegramChatId: str | None = None
    discordWebhookUrl: str | None = None
    alertMinEv: float | None = None
    alertMinArbRoi: float | None = None
    autoAlertEnabled: bool | None = None
    # Full Autopilot Mode controls
    autopilotEnabled: bool | None = None
    autopilotIntervalSec: float | None = Field(None, ge=15.0, le=3600.0)
    autoBetNowEnabled: bool | None = None
    autoSteamEnabled: bool | None = None
    xiCheckEnabled: bool | None = None
    clvSnapshotEnabled: bool | None = None


class PushTipAlertRequest(BaseModel):
    matchId: str
    bankrollGhs: float = 10000.0


class BetNowDigestRequest(BaseModel):
    bankrollGhs: float = 10000.0
    onlyRealLive: bool = False


class AutopilotControlRequest(BaseModel):
    enabled: bool | None = None
    intervalSec: float | None = Field(None, ge=15.0, le=3600.0)
    autoBetNowEnabled: bool | None = None
    autoSteamEnabled: bool | None = None
    xiCheckEnabled: bool | None = None
    clvSnapshotEnabled: bool | None = None


# ---------------------------------------------------------------------------
# WebSocket Real-Time Mission Stream
# ---------------------------------------------------------------------------
@app.websocket("/ws/stream")
async def websocket_mission_stream(ws: WebSocket):
    await ws.accept()
    engine.clients.add(ws)
    engine.log("WS", "MISSION-HUB", f"Terminal client connected ({len(engine.clients)} active).")
    try:
        snapshot = engine.get_matrix_snapshot()
        await ws.send_json(
            {
                "type": "snapshot",
                "fixtures": snapshot,
                "arbitrage": engine.get_arbitrage_opportunities(),
                "tips": engine.get_consensus_tips(),
                "safePicks": engine.get_safe_picks(),
                "under25Picks": engine.get_under25_picks(),
                "steamAlerts": list(engine.steam_alerts),
                "workerLogs": list(engine.worker_logs)[:50],
                "health": engine.get_health_telemetry(),
                "ledgerSummary": ledger.summary(),
            }
        )
        while True:
            msg = await ws.receive_json()
            action = msg.get("action")
            if action == "ping":
                await ws.send_json({"type": "pong", "clientTs": msg.get("clientTs")})
            elif action == "sync":
                await engine.execute_tick_burst(manual=True)
            elif action == "pause":
                engine.paused = bool(msg.get("paused", False))
                await engine.broadcast({"type": "control", "paused": engine.paused, "tickIntervalSec": engine.tick_interval_sec})
            elif action == "speed":
                sec = float(msg.get("tickIntervalSec", 2.0))
                engine.tick_interval_sec = max(0.5, min(15.0, sec))
                await engine.broadcast({"type": "control", "paused": engine.paused, "tickIntervalSec": engine.tick_interval_sec})
    except WebSocketDisconnect:
        engine.clients.discard(ws)
    except Exception:
        engine.clients.discard(ws)


# ---------------------------------------------------------------------------
# Unified Mission State Endpoint (Instant Hydration + Vercel Serverless Live Stream)
# ---------------------------------------------------------------------------
@app.get("/api/v1/mission-state")
async def get_mission_state(tick: bool = Query(False)) -> dict[str, Any]:
    if IS_VERCEL and not engine._real_bootstrapped:
        await engine.ensure_real_data_loaded()
    if IS_VERCEL:
        await engine.maybe_run_autopilot()
    changed_ids: list[str] = []
    new_steam = None
    if tick and not engine.paused:
        burst = await engine.execute_tick_burst(manual=False)
        changed_ids = burst.get("changedIds", [])
        new_steam = burst.get("newSteam")
    return {
        "tickCount": engine.tick_count,
        "changedIds": changed_ids,
        "newSteam": new_steam,
        "fixtures": engine.get_matrix_snapshot(),
        "arbitrage": engine.get_arbitrage_opportunities(),
        "tips": engine.get_consensus_tips(),
        "safePicks": engine.get_safe_picks(),
        "under25Picks": engine.get_under25_picks(),
        "steamAlerts": list(engine.steam_alerts),
        "workerLogs": list(engine.worker_logs)[:50],
        "health": engine.get_health_telemetry(),
        "ledgerSummary": ledger.summary(),
    }


# ---------------------------------------------------------------------------
# A+ Consensus Tip Engine & Push Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/v1/safe-picks")
async def get_safe_picks(min_win_prob: float = Query(0.68, ge=0.55, le=0.92)) -> dict[str, Any]:
    if IS_VERCEL and not engine._real_bootstrapped:
        await engine.ensure_real_data_loaded()
    return engine.get_safe_picks(min_win_prob=min_win_prob)


@app.get("/api/v1/under25-picks")
async def get_under25_picks(
    bankroll: float = Query(10000.0, ge=100.0),
    kelly_mult: float = Query(0.25, ge=0.05, le=1.0),
) -> dict[str, Any]:
    if IS_VERCEL and not engine._real_bootstrapped:
        await engine.ensure_real_data_loaded()
    return engine.get_under25_picks(bankroll_ghs=bankroll, kelly_mult=kelly_mult)


@app.post("/api/v1/under25-picks/push")
async def push_under25_alert(req: PushTipAlertRequest) -> dict[str, Any]:
    u25_data = engine.get_under25_picks(bankroll_ghs=req.bankrollGhs)
    pick = next((p for p in u25_data["picks"] if p["matchId"] == req.matchId), None)
    if not pick:
        raise HTTPException(status_code=404, detail="Under 2.5 pick not found")

    res = await engine.notifier.dispatch_alert(
        title=f"[UNDER 2.5 {pick['grade']} • Score {pick['score']}/100] {pick['fixture']}",
        body_lines=[
            f"League: {pick['league']} ({pick['kickoff']})",
            f"Pick: {pick['market']} @ {pick['odds']:.2f} ({pick['bookmaker']} #{pick['gameId']})",
            f"Edge: +{pick['evPct']:.2f}% EV | P_true: {pick['pTrue']*100:.1f}% (DC MLE {pick['dcUnderProb']*100:.1f}%, xG {pick['expectedTotalGoals']:.2f})",
            f"Kelly Stake: GHS ₵{pick['slateStakeGhs']:.2f} ({pick['slateStakePct']:.2f}%)",
        ],
        config=engine.external_config,
        force=True,
    )
    engine.log("ALERT", "NOTIFIER", f"Dispatched Under 2.5 alert for {pick['fixture']} ({res.get('mode') or ('DELIVERED' if res.get('sent') else 'FAILED')}).")
    return {"ok": True, "dispatch": res, "alertHistory": list(engine.notifier.history)[:25]}


@app.get("/api/v1/tips")
async def get_consensus_tips(
    bankroll: float = Query(10000.0, ge=100.0),
    kelly_mult: float = Query(0.25, ge=0.05, le=1.0),
    max_single_cap: float = Query(3.0, ge=0.5, le=10.0),
    max_slate_exposure: float = Query(15.0, ge=3.0, le=50.0),
) -> dict[str, Any]:
    return engine.get_consensus_tips(
        bankroll_ghs=bankroll,
        kelly_mult=kelly_mult,
        max_single_cap_pct=max_single_cap,
        max_slate_exposure_pct=max_slate_exposure,
    )


@app.post("/api/v1/tips/push")
async def push_tip_alert(req: PushTipAlertRequest) -> dict[str, Any]:
    tips_data = engine.get_consensus_tips(bankroll_ghs=req.bankrollGhs)
    tip = next((t for t in tips_data["tips"] if t["matchId"] == req.matchId), None)
    if not tip:
        raise HTTPException(status_code=404, detail="Tip not found")

    res = await engine.notifier.dispatch_alert(
        title=f"[{tip['grade']} TIP • Score {tip['score']}/100] {tip['fixture']}",
        body_lines=[
            f"League: {tip['league']} ({tip['kickoff']})",
            f"Pick: {tip['market']} @ {tip['odds']:.2f} ({tip['bookmaker']})",
            f"Edge: +{tip['evPct']:.2f}% EV | P_true: {tip['pTrue']*100:.1f}% (Fair {tip['fairOdds']:.2f})",
            f"Slate-Adjusted Kelly Stake: GHS ₵{tip['slateStakeGhs']:.2f} ({tip['slateStakePct']:.2f}%)",
        ],
        config=engine.external_config,
        force=True,
    )
    engine.log("ALERT", "NOTIFIER", f"Dispatched {tip['grade']} Tip alert for {tip['fixture']} ({res.get('mode') or ('DELIVERED' if res.get('sent') else 'FAILED')}).")
    return {"ok": True, "dispatch": res, "alertHistory": list(engine.notifier.history)[:25]}


# ---------------------------------------------------------------------------
# Dixon-Coles MLE Calibration, Walk-Forward Backtest & Shin/Power De-Vig
# ---------------------------------------------------------------------------
@app.post("/api/v1/quant/dixon-coles")
async def run_dixon_coles_lab(req: QuantCalcRequest) -> dict[str, Any]:
    return dixon_coles_markets(
        lambda_home=req.lambdaHome,
        lambda_away=req.lambdaAway,
        rho=req.rho,
        spine_shift=req.spineShift,
    )


@app.post("/api/v1/quant/devig")
async def run_devig_calculator(req: DevigRequest) -> dict[str, Any]:
    return analyze_devig_market(odds=req.odds, labels=req.labels)


@app.get("/api/v1/quant/mle/status")
async def get_mle_status() -> dict[str, Any]:
    return engine.get_mle_status()


@app.post("/api/v1/quant/mle/train")
async def train_mle(req: TrainMleRequest) -> dict[str, Any]:
    try:
        res = engine.train_mle_for_league(
            league_key=req.league,
            xi_decay=req.xiDecay,
            min_ev_pct=req.minEvPct,
            apply_to_matrix=req.applyToMatrix,
        )
        await engine.execute_tick_burst(manual=True)
        return res
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/quant/mle/import-football-data")
async def import_football_data(req: ImportFootballDataRequest) -> dict[str, Any]:
    try:
        res = await engine.import_football_data_epl(season_code=req.seasonCode, xi_decay=req.xiDecay)
        await engine.execute_tick_burst(manual=True)
        return res
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/quant/mle/import-espn-gpl")
async def import_espn_gpl(xi_decay: float = Query(0.0022, ge=0.0, le=0.02)) -> dict[str, Any]:
    try:
        res = await engine.import_espn_gpl_history(xi_decay=xi_decay)
        await engine.execute_tick_burst(manual=True)
        return res
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/real-data/sync-all")
async def sync_all_real_free_data() -> dict[str, Any]:
    res = await engine.sync_all_real_free_data()
    return {"ok": True, "summary": res, "health": engine.get_health_telemetry()}


@app.post("/api/v1/quant/mle/upload-csv")
async def upload_historical_csv(req: UploadCsvRequest) -> dict[str, Any]:
    try:
        res = engine.import_custom_csv(league_key=req.league, csv_text=req.csvText, xi_decay=req.xiDecay)
        await engine.execute_tick_burst(manual=True)
        return res
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ---------------------------------------------------------------------------
# Core Odds Matrix, Books, Arbitrage & Steam REST Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/v1/odds-matrix")
async def get_odds_matrix() -> dict[str, Any]:
    return {
        "epoch": "Dec 1–6, 2026",
        "totalBooks": len(BOOK_REGISTRY),
        "tickCount": engine.tick_count,
        "fixtures": engine.get_matrix_snapshot(),
    }


@app.get("/api/v1/books/catalog")
async def get_books_catalog() -> dict[str, Any]:
    return {
        "total": len(BOOK_REGISTRY),
        "gcgCount": len(GCG_LICENSED_BOOKS),
        "sharpCount": len(SHARP_AND_EXCHANGE_BOOKS),
        "groups": ARCHITECTURE_GROUPS,
        "gcgBooks": sorted(GCG_LICENSED_BOOKS),
        "sharpBooks": sorted(SHARP_AND_EXCHANGE_BOOKS),
        "featuredBooks": [b["name"] for b in BOOK_REGISTRY[:120]],
    }


@app.get("/api/v1/matches/{match_id}/books")
async def get_match_books(
    match_id: str,
    group: str = Query("ALL"),
    search: str = Query(""),
    page: int = Query(1, ge=1),
    page_size: int = Query(48, ge=12, le=200),
) -> dict[str, Any]:
    result = engine.get_match_books_page(
        match_id=match_id,
        group=group,
        search=search,
        page=page,
        page_size=page_size,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Match not found")
    return result


@app.get("/api/v1/arbitrage")
async def get_arbitrage(stake: float = Query(1000.0, ge=50.0, le=1_000_000.0)) -> dict[str, Any]:
    return {"stakeGhs": stake, "opportunities": engine.get_arbitrage_opportunities(stake_ghs=stake)}


@app.get("/api/v1/steam-alerts")
async def get_steam_alerts() -> dict[str, Any]:
    return {"alerts": list(engine.steam_alerts)}


@app.post("/api/v1/sync")
async def trigger_manual_sync() -> dict[str, Any]:
    tick = await engine.execute_tick_burst(manual=True)
    return {"ok": True, "tickCount": tick["tickCount"], "changedIds": tick["changedIds"]}


@app.post("/api/v1/stream/control")
async def control_stream(req: StreamControlRequest) -> dict[str, Any]:
    if req.paused is not None:
        engine.paused = req.paused
    if req.tickIntervalSec is not None:
        engine.tick_interval_sec = req.tickIntervalSec
    await engine.broadcast({"type": "control", "paused": engine.paused, "tickIntervalSec": engine.tick_interval_sec})
    return {"paused": engine.paused, "tickIntervalSec": engine.tick_interval_sec}


# ---------------------------------------------------------------------------
# Persistent GHS Mission Bet Ledger & Auto-CLV Snapshots
# ---------------------------------------------------------------------------
@app.get("/api/v1/bets")
async def list_bets() -> dict[str, Any]:
    return {"bets": ledger.list_bets(), "summary": ledger.summary()}


@app.post("/api/v1/bets")
async def create_bet(req: CreateBetRequest) -> dict[str, Any]:
    bet = ledger.create_bet(req.model_dump())
    summary = ledger.summary()
    engine.log(
        "EXEC",
        "LEDGER",
        f"Logged GHS ₵{bet['stakeGhs']:.2f} on {bet['fixture']} @ {bet['oddsTaken']:.2f} ({bet['bookmaker']}) | +{bet['evPct']:.2f}% EV",
    )
    await engine.broadcast({"type": "ledger", "ledgerSummary": summary, "latestLog": engine.worker_logs[0]})
    return {"bet": bet, "summary": summary}


@app.post("/api/v1/bets/snapshot-clv")
async def snapshot_open_clv() -> dict[str, Any]:
    closing_map = engine.get_closing_odds_map()
    updated = ledger.snapshot_closing_lines(closing_map)
    summary = ledger.summary()
    engine.log("CLV", "LEDGER", f"Snapshotted live sharp/fair closing lines for {updated} open ticket(s). Avg CLV: {summary['avgClvPct']:+.2f}%.")
    await engine.broadcast({"type": "ledger", "ledgerSummary": summary, "latestLog": engine.worker_logs[0]})
    return {"updated": updated, "bets": ledger.list_bets(), "summary": summary}


@app.patch("/api/v1/bets/{bet_id}")
async def update_bet(bet_id: int, req: UpdateBetRequest) -> dict[str, Any]:
    # If closingOdds not provided, snapshot current sharp fair odds automatically on settlement
    c_odds = req.closingOdds
    if c_odds is None:
        bets_now = ledger.list_bets()
        target = next((b for b in bets_now if b["id"] == bet_id), None)
        if target:
            c_odds = engine.get_closing_odds_map().get(target["matchId"])
    try:
        bet = ledger.update_bet_status(bet_id, req.status, c_odds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not bet:
        raise HTTPException(status_code=404, detail="Bet not found")
    summary = ledger.summary()
    await engine.broadcast({"type": "ledger", "ledgerSummary": summary})
    return {"bet": bet, "summary": summary}


@app.delete("/api/v1/bets/{bet_id}")
async def delete_bet(bet_id: int) -> dict[str, Any]:
    ok = ledger.delete_bet(bet_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Bet not found")
    summary = ledger.summary()
    await engine.broadcast({"type": "ledger", "ledgerSummary": summary})
    return {"deleted": True, "summary": summary}


# ---------------------------------------------------------------------------
# Health, Architecture, Live Connectors & Alert Testing Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/v1/health")
async def get_health() -> dict[str, Any]:
    return {
        **engine.get_health_telemetry(),
        "workerLogs": list(engine.worker_logs)[:50],
    }


@app.post("/api/v1/connectors/poll")
async def poll_connectors_now() -> dict[str, Any]:
    connectors = await engine.poll_external_connectors()
    return {"ok": True, "liveConnectors": connectors}


# ---------------------------------------------------------------------------
# Full Autopilot Scheduler: status, manual cycle & live controls
# ---------------------------------------------------------------------------
@app.get("/api/v1/autopilot")
async def get_autopilot_status() -> dict[str, Any]:
    return {
        "ok": True,
        "autopilot": engine.get_autopilot_telemetry(),
        "liveConnectors": engine.live_connectors,
    }


@app.post("/api/v1/autopilot/run")
async def run_autopilot_now() -> dict[str, Any]:
    if IS_VERCEL and not engine._real_bootstrapped:
        await engine.ensure_real_data_loaded()
    summary = await engine.run_autopilot_cycle(force=True)
    return {
        "ok": True,
        "summary": summary,
        "autopilot": engine.get_autopilot_telemetry(),
        "health": engine.get_health_telemetry(),
    }


@app.post("/api/v1/autopilot/control")
async def control_autopilot(req: AutopilotControlRequest) -> dict[str, Any]:
    updates: dict[str, Any] = {}
    data = req.model_dump(exclude_none=True)
    if "enabled" in data:
        updates["autopilotEnabled"] = data["enabled"]
    if "intervalSec" in data:
        updates["autopilotIntervalSec"] = data["intervalSec"]
    for key in ("autoBetNowEnabled", "autoSteamEnabled", "xiCheckEnabled", "clvSnapshotEnabled"):
        if key in data:
            updates[key] = data[key]
    engine.update_config(updates)
    engine.log(
        "AUTO",
        "SCHEDULER",
        f"Autopilot controls updated: {', '.join(f'{k}={v}' for k, v in updates.items()) or 'no changes'}.",
    )
    return {"ok": True, "autopilot": engine.get_autopilot_telemetry(), "health": engine.get_health_telemetry()}


@app.post("/api/v1/connectors/config")
async def update_connectors_config(req: ConnectorConfigRequest) -> dict[str, Any]:
    updates = req.model_dump(exclude_none=True)
    custom_url = updates.pop("customJsonUrl", None)
    engine.update_config(updates)

    custom_result = None
    if custom_url:
        try:
            custom_result = await engine.ingest_custom_json_url(custom_url)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Custom JSON endpoint error: {exc}")

    return {"ok": True, "customResult": custom_result, "health": engine.get_health_telemetry()}


@app.post("/api/v1/alerts/bet-now-digest")
async def send_bet_now_digest(req: BetNowDigestRequest) -> dict[str, Any]:
    if IS_VERCEL and not engine._real_bootstrapped:
        await engine.ensure_real_data_loaded()
    tips_data = engine.get_consensus_tips(bankroll_ghs=req.bankrollGhs)
    qualified = [
        t
        for t in tips_data["tips"]
        if t["grade"] in ("A+", "A") or (t["grade"] == "B" and t["score"] >= 62.0)
    ]
    if req.onlyRealLive:
        qualified = [t for t in qualified if t.get("mleSourceReal") and t.get("footballCom")]

    # Prioritize REAL MLE + LIVE FOOTBALL.COM first, then grade & score
    qualified.sort(
        key=lambda t: (
            1 if (t.get("mleSourceReal") and t.get("footballCom")) else 0,
            1 if t.get("footballCom") else 0,
            1 if t.get("isToday") else 0,
            t["score"],
        ),
        reverse=True,
    )

    if not qualified:
        lines = ["No A+, A, or strong B games currently pass all 5 checkpoints."]
    else:
        lines = []
        for idx, t in enumerate(qualified[:8], start=1):
            fc = t.get("footballCom") or {}
            gid = f" [FC ID #{fc['gameId']}]" if fc.get("gameId") else ""
            tags = " ★REAL MLE+LIVE FC" if (t.get("mleSourceReal") and fc) else (" • LIVE FC" if fc else "")
            lines.append(
                f"{idx}. [{t['grade']} {t['score']}] {t['fixture']}{gid}{tags} — {t['market']} @ {t['odds']:.2f} (+{t['evPct']:.1f}% EV) | Stake ₵{t['slateStakeGhs']:.2f}"
            )

    res = await engine.notifier.dispatch_alert(
        title=f"BET NOW DIGEST ({len(qualified)} Qualified Football.com GH Picks)",
        body_lines=lines,
        config=engine.external_config,
        force=True,
    )
    engine.log(
        "ALERT",
        "BET-NOW",
        f"Dispatched Bet Now notification for {len(qualified)} qualified picks ({res.get('mode') or ('DELIVERED' if res.get('sent') else 'FAILED')}).",
    )
    return {
        "ok": True,
        "count": len(qualified),
        "picks": qualified[:10],
        "dispatch": res,
        "alertHistory": list(engine.notifier.history)[:25],
    }


@app.post("/api/v1/alerts/test")
async def send_test_alert() -> dict[str, Any]:
    res = await engine.notifier.dispatch_alert(
        title="ApexOdds GH Mission Machine — Connection Verified",
        body_lines=[
            "Real-Time Dixon-Coles MLE + A+ Consensus Tip Engine is ONLINE.",
            "Configured alert channels will now receive A+ Tips, Sharp Steam, and Arbitrage pings.",
        ],
        config=engine.external_config,
        force=True,
    )
    engine.log("ALERT", "TEST", f"Sent test alert ({res.get('mode') or ('DELIVERED' if res.get('sent') else 'FAILED')}).")
    return {"ok": True, "dispatch": res, "alertHistory": list(engine.notifier.history)[:25]}


@app.get("/api/v1/alerts/history")
async def get_alert_history() -> dict[str, Any]:
    return {"history": list(engine.notifier.history)}


# ---------------------------------------------------------------------------
# Serve Built Frontend (Production Mode)
# ---------------------------------------------------------------------------
_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _DIST_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(_DIST_DIR / "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        target = _DIST_DIR / full_path
        if full_path and target.exists() and target.is_file():
            return FileResponse(str(target))
        return FileResponse(str(_DIST_DIR / "index.html"))
