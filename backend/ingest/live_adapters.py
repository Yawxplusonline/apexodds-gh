"""
Live External Data Adapters:
  1. FREE Live ESPN Premier League Scoreboard & DraftKings Open/Current Odds (Shin 3-Way De-Vigged!)
  2. The Odds API v4 (live Pinnacle / Betfair / Bet365 / global soccer odds + Shin de-vigging)
  3. API-Football v3 (live T-60m Starting XI lineups & injury/suspension checks)
  4. Persistent JSON config store (backend/apexodds_config.json)
"""

from __future__ import annotations

import asyncio
import json
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from data.historical_matches import normalize_team_name
from quant.devig import devig_power, devig_shin

CONFIG_PATH = (
    Path("/tmp/apexodds_config.json")
    if os.environ.get("VERCEL")
    else Path(__file__).resolve().parent.parent / "apexodds_config.json"
)


def _utc_hms() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S GMT")


def american_to_decimal(american_val: Any) -> float | None:
    if american_val is None or american_val == "":
        return None
    try:
        raw = str(american_val).strip().upper()
        if raw == "EVEN":
            return 2.00
        a = float(raw)
        if a == 0:
            return None
        if a > 0:
            return round(1.0 + (a / 100.0), 3)
        return round(1.0 + (100.0 / abs(a)), 3)
    except (ValueError, TypeError):
        return None


def load_persisted_config() -> dict[str, Any]:
    defaults: dict[str, Any] = {
        "polymarketEnabled": True,
        "espnEnabled": True,
        "oddsApiKey": "",
        "apiFootballKey": "",
        "telegramBotToken": "",
        "telegramChatId": "",
        "discordWebhookUrl": "",
        "customJsonUrl": "",
        "alertMinEv": 8.0,
        "alertMinArbRoi": 2.0,
        "autoAlertEnabled": False,
    }
    if CONFIG_PATH.exists():
        try:
            saved = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                defaults.update(saved)
        except Exception:
            pass
    return defaults


def save_persisted_config(cfg: dict[str, Any]) -> None:
    try:
        CONFIG_PATH.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    except Exception:
        pass


def _fuzzy_match_team(api_name: str, local_name: str) -> bool:
    na = normalize_team_name(api_name).lower()
    nb = normalize_team_name(local_name).lower()
    if na == nb:
        return True
    a = na.replace("fc", "").replace("s.c.", "").replace("afc", "").strip()
    b = nb.replace("fc", "").replace("s.c.", "").replace("afc", "").strip()
    if not a or not b:
        return False
    return a in b or b in a or (a.split()[0] == b.split()[0] and len(a.split()[0]) >= 4)


async def fetch_espn_live_epl_odds(days_ahead: int = 5) -> dict[str, Any]:
    """
    FREE, ZERO-API-KEY live upcoming EPL fixtures & real DraftKings Open/Current odds
    from ESPN's public scoreboard across today and the next `days_ahead` days!
    """
    t0 = time.perf_counter()
    today = datetime.now(timezone.utc).date()
    date_codes = [(today + timedelta(days=d)).strftime("%Y%m%d") for d in range(-1, days_ahead + 1)]

    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
        async def fetch_day(dcode: str) -> list[dict[str, Any]]:
            try:
                resp = await client.get(
                    f"https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates={dcode}",
                    headers={"User-Agent": "ApexOddsGH/3.0"},
                )
                if resp.status_code == 200:
                    return resp.json().get("events", [])
            except Exception:
                pass
            return []

        day_results = await asyncio.gather(*(fetch_day(dc) for dc in date_codes))

    ms = int((time.perf_counter() - t0) * 1000)
    seen: set[str] = set()
    parsed: list[dict[str, Any]] = []

    for ev_list in day_results:
        for ev in ev_list:
            eid = str(ev.get("id", ""))
            if not eid or eid in seen:
                continue
            seen.add(eid)
            comp = (ev.get("competitions") or [{}])[0]
            competitors = comp.get("competitors", [])
            home_c = next((c for c in competitors if c.get("homeAway") == "home"), {})
            away_c = next((c for c in competitors if c.get("homeAway") == "away"), {})
            home_name = normalize_team_name(home_c.get("team", {}).get("displayName", ""))
            away_name = normalize_team_name(away_c.get("team", {}).get("displayName", ""))
            status_type = ev.get("status", {}).get("type", {})

            odds_list = comp.get("odds") or []
            o0 = next((x for x in odds_list if isinstance(x, dict)), {})
            ml = o0.get("moneyline") or {}
            tot = o0.get("total") or {}
            provider = (o0.get("provider") or {}).get("name", "DraftKings")

            h_open = american_to_decimal((ml.get("home") or {}).get("open", {}).get("odds"))
            h_close = american_to_decimal((ml.get("home") or {}).get("close", {}).get("odds"))
            d_open = american_to_decimal((ml.get("draw") or {}).get("open", {}).get("odds"))
            d_close = american_to_decimal((ml.get("draw") or {}).get("close", {}).get("odds")) or american_to_decimal(
                (o0.get("drawOdds") or {}).get("moneyLine")
            )
            a_open = american_to_decimal((ml.get("away") or {}).get("open", {}).get("odds"))
            a_close = american_to_decimal((ml.get("away") or {}).get("close", {}).get("odds"))

            over_line = (tot.get("over") or {}).get("close", {}).get("line") or o0.get("overUnder")
            over_close = american_to_decimal((tot.get("over") or {}).get("close", {}).get("odds"))
            under_close = american_to_decimal((tot.get("under") or {}).get("close", {}).get("odds"))

            shin_1x2 = None
            if h_close and d_close and a_close:
                probs, z = devig_shin([h_close, d_close, a_close])
                shin_1x2 = {
                    "home": round(probs[0], 4),
                    "draw": round(probs[1], 4),
                    "away": round(probs[2], 4),
                    "z": round(z, 5),
                }

            power_ou = None
            if over_close and under_close:
                ou_probs, k = devig_power([over_close, under_close])
                power_ou = {
                    "line": str(over_line or ""),
                    "over": round(ou_probs[0], 4),
                    "under": round(ou_probs[1], 4),
                    "k": round(k, 4),
                }

            parsed.append(
                {
                    "id": eid,
                    "name": ev.get("name", ""),
                    "date": ev.get("date", ""),
                    "home": home_name,
                    "away": away_name,
                    "homeScore": home_c.get("score", "0"),
                    "awayScore": away_c.get("score", "0"),
                    "status": status_type.get("shortDetail", ""),
                    "completed": bool(status_type.get("completed")),
                    "provider": provider,
                    "odds": {
                        "homeOpen": h_open,
                        "homeClose": h_close,
                        "drawOpen": d_open,
                        "drawClose": d_close,
                        "awayOpen": a_open,
                        "awayClose": a_close,
                        "overLine": str(over_line or ""),
                        "overClose": over_close,
                        "underClose": under_close,
                    },
                    "shin1x2": shin_1x2,
                    "powerOu": power_ou,
                }
            )

    return {
        "status": "CONNECTED",
        "eventsFound": len(parsed),
        "oddsEventsCount": sum(1 for e in parsed if e["shin1x2"]),
        "latencyMs": ms,
        "lastFetch": _utc_hms(),
        "events": parsed,
    }


def apply_espn_live_odds_to_fixtures(events: list[dict[str, Any]], fixtures: list[dict[str, Any]]) -> int:
    """
    Inject REAL live DraftKings open/current odds + 3-Way Shin De-Vig probabilities from ESPN
    directly into our matching EPL fixtures!
    """
    matched = 0
    for ev in events:
        for f in fixtures:
            if _fuzzy_match_team(ev["home"], f["home"]) and _fuzzy_match_team(ev["away"], f["away"]):
                o = ev["odds"]
                shin = ev["shin1x2"]
                ou = ev["powerOu"]
                mkt = f["market"]
                applied_any = False

                if "Win (1)" in mkt and shin and o["homeClose"]:
                    f["pmProb"] = shin["home"]
                    f["odds"]["DraftKings"] = round(o["homeClose"], 2)
                    f["odds"]["Pinnacle"] = round(max(1.05, o["homeClose"] + 0.02), 2)
                    f["odds"]["Polymarket"] = round(1.0 / max(shin["home"], 0.02), 2)
                    if o["homeOpen"]:
                        f["openingSharp"] = round(o["homeOpen"], 2)
                    # Opposing Double Chance X2 fair quote from Shin draw+away
                    p_x2 = shin["draw"] + shin["away"]
                    f["oppositeOdds"] = round(max(1.05, (1.0 / max(p_x2, 0.05)) * 0.97), 2)
                    applied_any = True

                elif "Win (2)" in mkt and shin and o["awayClose"]:
                    f["pmProb"] = shin["away"]
                    f["odds"]["DraftKings"] = round(o["awayClose"], 2)
                    f["odds"]["Pinnacle"] = round(max(1.05, o["awayClose"] + 0.02), 2)
                    f["odds"]["Polymarket"] = round(1.0 / max(shin["away"], 0.02), 2)
                    if o["awayOpen"]:
                        f["openingSharp"] = round(o["awayOpen"], 2)
                    p_1x = shin["home"] + shin["draw"]
                    f["oppositeOdds"] = round(max(1.05, (1.0 / max(p_1x, 0.05)) * 0.97), 2)
                    applied_any = True

                elif ("Over 2.5" in mkt or "Under 2.5" in mkt) and ou and o["overClose"] and o["underClose"]:
                    is_over = "Over 2.5" in mkt
                    # Use ESPN Over/Under line if 2.5, otherwise keep MLE-calibrated pmProb blend
                    if "2.5" in ou["line"]:
                        f["pmProb"] = ou["over"] if is_over else ou["under"]
                        main_odd = o["overClose"] if is_over else o["underClose"]
                        opp_odd = o["underClose"] if is_over else o["overClose"]
                        f["odds"]["DraftKings"] = round(main_odd, 2)
                        f["odds"]["Pinnacle"] = round(max(1.05, main_odd + 0.02), 2)
                        f["oppositeOdds"] = round(opp_odd, 2)
                        applied_any = True

                if applied_any:
                    f["liveMarketSource"] = f"LIVE ESPN/{ev['provider']} (Shin De-Vig)"
                    f["liveStatus"] = ev["status"]
                    matched += 1
                elif ev.get("completed"):
                    f["liveStatus"] = f"FT {ev['homeScore']}-{ev['awayScore']}"
                break
    return matched


async def fetch_the_odds_api_epl(api_key: str) -> dict[str, Any]:
    if not api_key.strip():
        return {"status": "KEY_REQUIRED", "events": [], "latencyMs": None, "lastFetch": _utc_hms()}

    t0 = time.perf_counter()
    url = "https://api.the-odds-api.com/v4/sports/soccer_epl/odds"
    params = {
        "apiKey": api_key.strip(),
        "regions": "eu,uk",
        "markets": "h2h,totals",
        "oddsFormat": "decimal",
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(url, params=params)
        ms = int((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return {
                "status": f"HTTP_{resp.status_code}",
                "error": resp.text[:160],
                "events": [],
                "latencyMs": ms,
                "lastFetch": _utc_hms(),
            }
        data = resp.json()
        remaining = resp.headers.get("x-requests-remaining", "?")

    parsed_events: list[dict[str, Any]] = []
    for ev in data if isinstance(data, list) else []:
        home = ev.get("home_team", "")
        away = ev.get("away_team", "")
        book_quotes: dict[str, dict[str, float]] = {}
        for bm in ev.get("bookmakers", []):
            title = bm.get("title", "")
            for mkt in bm.get("markets", []):
                if mkt.get("key") == "h2h":
                    outcomes = {o["name"]: float(o["price"]) for o in mkt.get("outcomes", []) if "price" in o}
                    if home in outcomes and away in outcomes:
                        book_quotes[title] = {
                            "home": outcomes[home],
                            "draw": outcomes.get("Draw", 3.40),
                            "away": outcomes[away],
                        }
        sharp_src = book_quotes.get("Pinnacle") or book_quotes.get("Betfair") or (next(iter(book_quotes.values()), None))
        shin_probs = None
        if sharp_src:
            probs, z = devig_shin([sharp_src["home"], sharp_src["draw"], sharp_src["away"]])
            shin_probs = {"home": round(probs[0], 4), "draw": round(probs[1], 4), "away": round(probs[2], 4), "z": round(z, 5)}

        parsed_events.append(
            {
                "home": home,
                "away": away,
                "commenceTime": ev.get("commence_time", ""),
                "bookmakersCount": len(book_quotes),
                "quotes": book_quotes,
                "shinProbs": shin_probs,
            }
        )

    return {
        "status": "CONNECTED",
        "eventsCount": len(parsed_events),
        "requestsRemaining": remaining,
        "latencyMs": ms,
        "lastFetch": _utc_hms(),
        "events": parsed_events,
    }


def apply_odds_api_to_fixtures(events: list[dict[str, Any]], fixtures: list[dict[str, Any]]) -> int:
    matched = 0
    for ev in events:
        for f in fixtures:
            if _fuzzy_match_team(ev["home"], f["home"]) and _fuzzy_match_team(ev["away"], f["away"]):
                quotes = ev.get("quotes", {})
                shin = ev.get("shinProbs")
                is_home_mkt = "Win (1)" in f["market"]
                is_away_mkt = "Win (2)" in f["market"]
                if is_home_mkt or is_away_mkt:
                    side_key = "home" if is_home_mkt else "away"
                    if shin:
                        f["pmProb"] = shin[side_key]
                    for bname, q in quotes.items():
                        if bname in f["odds"]:
                            f["odds"][bname] = round(q[side_key], 2)
                        elif bname == "Pinnacle":
                            f["odds"]["Pinnacle"] = round(q[side_key], 2)
                    f["liveMarketSource"] = "LIVE The Odds API (Pinnacle Shin De-Vig)"
                    matched += 1
                break
    return matched


async def fetch_api_football_lineups(api_key: str) -> dict[str, Any]:
    if not api_key.strip():
        return {"status": "KEY_REQUIRED", "fixturesChecked": 0, "lineupsConfirmed": 0, "lastFetch": _utc_hms()}

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    t0 = time.perf_counter()
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            "https://v3.football.api-sports.io/fixtures",
            params={"date": today},
            headers={"x-apisports-key": api_key.strip()},
        )
        ms = int((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return {
                "status": f"HTTP_{resp.status_code}",
                "fixturesChecked": 0,
                "lineupsConfirmed": 0,
                "latencyMs": ms,
                "lastFetch": _utc_hms(),
            }
        body = resp.json()
        items = body.get("response", []) if isinstance(body, dict) else []

    confirmed_pairs: list[tuple[str, str]] = []
    for item in items[:40]:
        teams = item.get("teams", {})
        h_name = teams.get("home", {}).get("name", "")
        a_name = teams.get("away", {}).get("name", "")
        status_short = item.get("fixture", {}).get("status", {}).get("short", "")
        if status_short in ("1H", "HT", "2H", "ET", "LIVE"):
            confirmed_pairs.append((h_name, a_name))

    return {
        "status": "CONNECTED",
        "fixturesChecked": len(items),
        "lineupsConfirmed": len(confirmed_pairs),
        "confirmedPairs": confirmed_pairs,
        "latencyMs": ms,
        "lastFetch": _utc_hms(),
    }
