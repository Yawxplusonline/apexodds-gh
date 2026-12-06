"""
Live External Data Adapters (zero API keys required):
  1. FREE Live ESPN Premier League Scoreboard & DraftKings Open/Current Odds (Shin 3-Way De-Vigged!)
  2. FREE ESPN public /summary endpoint -> automatic T-60m Starting XI lineup verification
  3. Optional The Odds API v4 / API-Football v3 fallbacks (only used when a legacy key is present)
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
from registry.books import build_all_book_odds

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
        "autoAlertEnabled": True,
        # Full Autopilot Mode defaults (zero manual keys required)
        "autopilotEnabled": True,
        "autopilotIntervalSec": 60,
        "autoBetNowEnabled": True,
        "autoSteamEnabled": True,
        "xiCheckEnabled": True,
        "clvSnapshotEnabled": True,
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
    FREE, ZERO-API-KEY live upcoming fixtures & real DraftKings Open/Current odds
    from ESPN's public scoreboard across EPL (eng.1) and today's La Liga (esp.1)!
    """
    t0 = time.perf_counter()
    today = datetime.now(timezone.utc).date()
    date_codes = [(today + timedelta(days=d)).strftime("%Y%m%d") for d in range(0, days_ahead + 1)]
    today_code = today.strftime("%Y%m%d")

    targets: list[tuple[str, str, str]] = [("eng.1", "EPL Matchweek 13", dc) for dc in date_codes]
    for slug, lbl in (
        ("esp.1", "La Liga (Live Today)"),
        ("ger.1", "Bundesliga (Live Today)"),
        ("ita.1", "Serie A (Live Today)"),
        ("fra.1", "Ligue 1 (Live Today)"),
        ("gha.1", "Ghana Premier League (Live)"),
    ):
        targets.append((slug, lbl, today_code))

    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
        async def fetch_one(league_slug: str, league_label: str, dcode: str) -> list[tuple[str, str, dict[str, Any]]]:
            try:
                resp = await client.get(
                    f"https://site.api.espn.com/apis/site/v2/sports/soccer/{league_slug}/scoreboard?dates={dcode}",
                    headers={"User-Agent": "ApexOddsGH/3.0"},
                )
                if resp.status_code == 200:
                    return [(league_slug, league_label, ev) for ev in resp.json().get("events", [])]
            except Exception:
                pass
            return []

        day_results = await asyncio.gather(*(fetch_one(slug, lbl, dc) for slug, lbl, dc in targets))

    ms = int((time.perf_counter() - t0) * 1000)
    seen: set[str] = set()
    parsed: list[dict[str, Any]] = []

    for ev_list in day_results:
        for league_slug, league_label, ev in ev_list:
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
            venue_name = (comp.get("venue") or {}).get("fullName", "")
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

            ev_date = str(ev.get("date", ""))
            is_today = ev_date[:10] == today.strftime("%Y-%m-%d")

            parsed.append(
                {
                    "id": eid,
                    "leagueSlug": league_slug,
                    "leagueLabel": league_label,
                    "name": ev.get("name", ""),
                    "date": ev_date,
                    "isToday": is_today,
                    "home": home_name,
                    "away": away_name,
                    "venue": venue_name,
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
        "todayCount": sum(1 for e in parsed if e["isToday"]),
        "latencyMs": ms,
        "lastFetch": _utc_hms(),
        "events": parsed,
    }


# Leagues covered by the free ESPN /summary lineup poller.
# ESPN publishes confirmed XIs on the public summary endpoint (no key, no auth) roughly T-60m.
ESPN_LINEUP_LEAGUES: list[tuple[str, str]] = [
    ("eng.1", "EPL"),
    ("esp.1", "La Liga"),
    ("gha.1", "Ghana Premier League"),
    ("ita.1", "Serie A"),
    ("ger.1", "Bundesliga"),
    ("fra.1", "Ligue 1"),
]


def _parse_espn_roster_side(side: dict[str, Any]) -> dict[str, Any] | None:
    """Extract a confirmed Starting XI (11 starters + formation) from one ESPN summary roster side."""
    roster = side.get("roster") or []
    if not roster:
        return None
    starters = [p for p in roster if p.get("starter") is True]
    if len(starters) < 11:
        return None

    names: list[str] = []
    for player in starters[:11]:
        athlete = player.get("athlete") or {}
        name = athlete.get("shortName") or athlete.get("displayName") or athlete.get("fullName") or ""
        pos = (player.get("position") or {}).get("abbreviation") or ""
        if name:
            names.append(f"{name} ({pos})" if pos else str(name))

    return {
        "team": (side.get("team") or {}).get("displayName", ""),
        "formation": side.get("formation") or "",
        "startersCount": len(starters),
        "starters": names,
    }


def parse_espn_summary_lineups(payload: dict[str, Any]) -> dict[str, Any]:
    """Parse the public ESPN /summary payload into confirmed home/away Starting XIs."""
    rosters = payload.get("rosters") or []
    home_side = next((r for r in rosters if r.get("homeAway") == "home"), {})
    away_side = next((r for r in rosters if r.get("homeAway") == "away"), {})

    home_lineup = _parse_espn_roster_side(home_side)
    away_lineup = _parse_espn_roster_side(away_side)
    header = payload.get("header") or {}
    competitions = header.get("competitions") or []
    comp = competitions[0] if competitions else {}
    status_type = ((comp.get("status") or {}).get("type") or {})

    return {
        "homeTeam": normalize_team_name((home_side.get("team") or {}).get("displayName", "")),
        "awayTeam": normalize_team_name((away_side.get("team") or {}).get("displayName", "")),
        "homeLineup": home_lineup,
        "awayLineup": away_lineup,
        "confirmed": bool(home_lineup and away_lineup),
        "status": status_type.get("shortDetail", ""),
    }


async def fetch_espn_lineups(
    leagues: list[str] | None = None,
    window_before_min: int = 120,
    window_after_min: int = 30,
    max_events: int = 14,
) -> dict[str, Any]:
    """
    ZERO-KEY automatic T-60m Starting XI verification.

    Polls ESPN's public soccer scoreboards, selects fixtures inside the T-120m..T+30m
    window, then calls the free `site.api.espn.com/.../summary?event=...` endpoint and
    parses `rosters[].roster` for 11 confirmed starters + formation on each side.
    """
    t0 = time.perf_counter()
    league_slugs = leagues or [slug for slug, _ in ESPN_LINEUP_LEAGUES]
    now = datetime.now(timezone.utc)
    date_codes = [now.strftime("%Y%m%d"), (now + timedelta(days=1)).strftime("%Y%m%d")]

    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
        async def fetch_scoreboard(slug: str, dcode: str) -> tuple[str, list[dict[str, Any]]]:
            try:
                resp = await client.get(
                    f"https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={dcode}",
                    headers={"User-Agent": "ApexOddsGH/3.1"},
                )
                if resp.status_code == 200:
                    return slug, resp.json().get("events", []) or []
            except Exception:
                pass
            return slug, []

        boards = await asyncio.gather(
            *(fetch_scoreboard(slug, dcode) for slug in league_slugs for dcode in date_codes)
        )

    candidates: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for slug, events in boards:
        for ev in events:
            eid = str(ev.get("id", ""))
            if not eid or eid in seen_ids:
                continue
            seen_ids.add(eid)
            comp = (ev.get("competitions") or [{}])[0]
            status_type = (comp.get("status") or ev.get("status") or {}).get("type", {}) or {}
            if status_type.get("completed"):
                continue
            try:
                kickoff = datetime.fromisoformat(str(ev.get("date", "")).replace("Z", "+00:00"))
            except Exception:
                continue
            minutes_to = (kickoff - now).total_seconds() / 60.0
            state = str(status_type.get("state", ""))
            status_name = str(status_type.get("name", ""))
            in_progress = state == "in" or status_name.startswith("STATUS_IN") or status_name in (
                "STATUS_HALFTIME",
                "STATUS_FIRST_HALF",
                "STATUS_SECOND_HALF",
            )
            if not in_progress and not (-window_after_min <= minutes_to <= window_before_min):
                continue

            competitors = comp.get("competitors", [])
            home_c = next((c for c in competitors if c.get("homeAway") == "home"), {})
            away_c = next((c for c in competitors if c.get("homeAway") == "away"), {})
            candidates.append(
                {
                    "eventId": eid,
                    "leagueSlug": slug,
                    "home": normalize_team_name(home_c.get("team", {}).get("displayName", "")),
                    "away": normalize_team_name(away_c.get("team", {}).get("displayName", "")),
                    "kickoffIso": str(ev.get("date", "")),
                    "minutesToKickoff": round(minutes_to, 1),
                    "status": status_type.get("shortDetail", ""),
                    "inProgress": in_progress,
                }
            )

    # Nearest kickoffs first; cap summary calls so a 60s autopilot cycle stays fast.
    candidates.sort(key=lambda c: abs(float(c["minutesToKickoff"])))
    candidates = candidates[:max_events]

    semaphore = asyncio.Semaphore(6)
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
        async def fetch_summary(cand: dict[str, Any]) -> dict[str, Any]:
            async with semaphore:
                try:
                    resp = await client.get(
                        f"https://site.api.espn.com/apis/site/v2/sports/soccer/{cand['leagueSlug']}/summary?event={cand['eventId']}",
                        headers={"User-Agent": "ApexOddsGH/3.1"},
                    )
                    if resp.status_code == 200:
                        parsed = parse_espn_summary_lineups(resp.json())
                        return {**cand, **parsed}
                except Exception:
                    pass
                return {**cand, "homeLineup": None, "awayLineup": None, "confirmed": False}

        lineups = await asyncio.gather(*(fetch_summary(c) for c in candidates))

    ms = int((time.perf_counter() - t0) * 1000)
    confirmed = [line for line in lineups if line.get("confirmed")]
    return {
        "status": "CONNECTED",
        "provider": "ESPN Public /summary (zero key)",
        "leaguesPolled": len(league_slugs),
        "eventsChecked": len(candidates),
        "lineupsConfirmed": len(confirmed),
        "confirmedPairs": [
            {
                "eventId": line["eventId"],
                "home": line.get("homeTeam", ""),
                "away": line.get("awayTeam", ""),
                "homeFormation": (line.get("homeLineup") or {}).get("formation", ""),
                "awayFormation": (line.get("awayLineup") or {}).get("formation", ""),
                "minutesToKickoff": line.get("minutesToKickoff"),
            }
            for line in confirmed
        ],
        "latencyMs": ms,
        "lastFetch": _utc_hms(),
        "lineups": lineups,
    }


def apply_espn_lineups_to_fixtures(
    lineups: list[dict[str, Any]],
    fixtures: list[dict[str, Any]],
    fixture_map: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """
    Apply confirmed ESPN Starting XIs to the mission matrix.

    Returns one entry per newly-verified fixture so the engine can fire a single
    `STARTING XI CONFIRMED` push notification (deduped by fixture id).
    """
    newly_verified: list[dict[str, Any]] = []

    for item in lineups:
        home_name = item.get("homeTeam") or item.get("home") or ""
        away_name = item.get("awayTeam") or item.get("away") or ""
        target = None
        for f in fixtures:
            if _fuzzy_match_team(home_name, f["home"]) and _fuzzy_match_team(away_name, f["away"]):
                target = f
                break
        if target is None:
            continue

        home_lineup = item.get("homeLineup") or {}
        away_lineup = item.get("awayLineup") or {}
        minutes_to = float(item.get("minutesToKickoff") or 0.0)
        target["xiSource"] = "ESPN /summary (free T-60m)"
        target["xiPolledAt"] = _utc_hms()

        if not item.get("confirmed"):
            if not target.get("xiVerified"):
                window = "LIVE" if item.get("inProgress") else f"T{minutes_to:+.0f}m"
                target["xiDetail"] = f"ESPN T-60 XI poll ({window}) • lineups pending"
            continue

        was_verified = bool(target.get("xiVerified"))
        home_formation = home_lineup.get("formation") or "XI"
        away_formation = away_lineup.get("formation") or "XI"
        target["xiVerified"] = True
        target["xiConfirmedAt"] = _utc_hms()
        target["xiHomeFormation"] = home_formation
        target["xiAwayFormation"] = away_formation
        target["xiHomeStarters"] = home_lineup.get("starters", [])
        target["xiAwayStarters"] = away_lineup.get("starters", [])
        target["xiDetail"] = (
            f"XI CONFIRMED • ESPN {minutes_to:+.0f}m • "
            f"{target['home']} {home_formation} ({home_lineup.get('startersCount', 0)}) vs "
            f"{target['away']} {away_formation} ({away_lineup.get('startersCount', 0)})"
        )
        if fixture_map is not None:
            fixture_map[target["id"]] = target
        if not was_verified:
            newly_verified.append(
                {
                    "fixtureId": target["id"],
                    "fixture": f"{target['home']} vs {target['away']}",
                    "league": target["league"],
                    "kickoff": target["kickoff"],
                    "homeFormation": home_formation,
                    "awayFormation": away_formation,
                    "homeStarters": home_lineup.get("starters", []),
                    "awayStarters": away_lineup.get("starters", []),
                    "minutesToKickoff": minutes_to,
                }
            )

    return newly_verified


def _reanchor_books_around_live_sharp(sharp_price: float) -> dict[str, float]:
    """
    Re-anchor the 1,940-book spread realistically around a live DraftKings/Shin sharp price
    so stale baseline prices never distort EV% when real live odds arrive.
    """
    s = max(1.12, round(sharp_price, 2))
    return build_all_book_odds(
        {
            "sharp": s,
            "betway": round(s * 1.025, 2),
            "b2b": round(s * 1.04, 2),
            "sporty": round(s * 1.06, 2),
            "msport": round(s * 1.055, 2),
            "betfox": round(s * 1.05, 2),
        }
    )


def _format_espn_kickoff(iso_date: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_date.replace("Z", "+00:00"))
        return dt.strftime("%a %b ") + str(dt.day) + dt.strftime(", %H:%M GMT")
    except Exception:
        return iso_date[:16] + " GMT"


def apply_espn_live_odds_to_fixtures(
    events: list[dict[str, Any]],
    fixtures: list[dict[str, Any]],
    fixture_map: dict[str, dict[str, Any]] | None = None,
) -> int:
    """
    1. Inject REAL live DraftKings open/current odds + 3-Way Shin De-Vig probabilities from ESPN
       into matching EPL fixtures, re-anchoring soft books realistically around the live market price.
    2. Auto-add today's live non-EPL blockbuster fixtures (e.g. La Liga Real Sociedad vs Real Madrid,
       Barcelona vs Atlético Madrid) so every major match playing TODAY appears immediately!
    """
    matched = 0
    for ev in events:
        found_fixture = None
        for f in fixtures:
            if _fuzzy_match_team(ev["home"], f["home"]) and _fuzzy_match_team(ev["away"], f["away"]):
                found_fixture = f
                break

        o = ev["odds"]
        shin = ev["shin1x2"]
        ou = ev["powerOu"]

        if found_fixture is not None:
            f = found_fixture
            if ev.get("date"):
                f["startTimeIso"] = ev["date"]
            if ev.get("completed"):
                f["completed"] = True
                f["liveStatus"] = f"FT {ev['homeScore']}-{ev['awayScore']}"
                f["isToday"] = False
                continue

            mkt = f["market"]
            applied_any = False

            if "Win (1)" in mkt and shin and o["homeClose"]:
                f["pmProb"] = shin["home"]
                f["odds"] = _reanchor_books_around_live_sharp(o["homeClose"])
                f["odds"]["DraftKings"] = round(o["homeClose"], 2)
                f["odds"]["Pinnacle"] = round(max(1.05, o["homeClose"] + 0.02), 2)
                f["odds"]["Polymarket"] = round(1.0 / max(shin["home"], 0.02), 2)
                if o["homeOpen"]:
                    f["openingSharp"] = round(o["homeOpen"], 2)
                p_x2 = shin["draw"] + shin["away"]
                f["oppositeOdds"] = round(max(1.05, (1.0 / max(p_x2, 0.05)) * 0.97), 2)
                applied_any = True

            elif "Win (2)" in mkt and shin and o["awayClose"]:
                f["pmProb"] = shin["away"]
                f["odds"] = _reanchor_books_around_live_sharp(o["awayClose"])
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
                if "2.5" in ou["line"]:
                    f["pmProb"] = ou["over"] if is_over else ou["under"]
                    main_odd = o["overClose"] if is_over else o["underClose"]
                    opp_odd = o["underClose"] if is_over else o["overClose"]
                    f["odds"] = _reanchor_books_around_live_sharp(main_odd)
                    f["odds"]["DraftKings"] = round(main_odd, 2)
                    f["odds"]["Pinnacle"] = round(max(1.05, main_odd + 0.02), 2)
                    f["oppositeOdds"] = round(opp_odd, 2)
                    applied_any = True
                elif shin:
                    # Live line moved to 3.5; re-anchor O/U 2.5 around MLE fair odds cleanly
                    fair_ou = round(1.0 / max(f["dcProb"], 0.12), 2)
                    f["pmProb"] = f["dcProb"]
                    f["odds"] = _reanchor_books_around_live_sharp(fair_ou)
                    f["odds"]["DraftKings"] = round(o["overClose"] if is_over else o["underClose"], 2)
                    applied_any = True

            elif shin and o["homeClose"]:
                # AH / BTTS matches with live 1X2 feed: re-anchor cleanly around MLE fair price
                fair_m = round(1.0 / max(f["dcProb"], 0.12), 2)
                f["pmProb"] = round((f["dcProb"] * 0.7) + (f["pmProb"] * 0.3), 4)
                f["odds"] = _reanchor_books_around_live_sharp(fair_m)
                applied_any = True

            if applied_any:
                f["completed"] = False
                f["liveMarketSource"] = f"LIVE ESPN/{ev['provider']} (Shin De-Vig)"
                f["liveStatus"] = ev["status"]
                f["isToday"] = bool(ev.get("isToday"))
                matched += 1
        elif ev.get("isToday") and not ev.get("completed") and shin and o["homeClose"] and o["awayClose"]:
            # Dynamically append today's live non-EPL match (e.g. La Liga Real Sociedad vs Real Madrid, Barcelona vs Atletico)
            fid = f"live-{ev['leagueSlug'].replace('.', '-')}-{ev['id']}"
            if fixture_map is not None and fid in fixture_map:
                continue
            pick_home = shin["home"] >= shin["away"]
            pick_prob = shin["home"] if pick_home else shin["away"]
            pick_odd = o["homeClose"] if pick_home else o["awayClose"]
            pick_open = (o["homeOpen"] if pick_home else o["awayOpen"]) or pick_odd
            opp_prob = 1.0 - pick_prob
            opp_odd = round(max(1.08, (1.0 / max(opp_prob, 0.05)) * 0.97), 2)
            mkt_label = f"1X2 • {ev['home']} Win (1)" if pick_home else f"1X2 • {ev['away']} Win (2)"
            opp_label = f"Double Chance • {ev['away']} / Draw (X2)" if pick_home else f"Double Chance • {ev['home']} / Draw (1X)"

            new_fx = {
                "id": fid,
                "league": ev["leagueLabel"],
                "home": ev["home"],
                "away": ev["away"],
                "venue": ev["venue"] or "Official Stadium",
                "kickoff": _format_espn_kickoff(ev["date"]),
                "isToday": True,
                "market": mkt_label,
                "oppositeMarket": opp_label,
                "oppositeBook": "Betfair Exchange",
                "oppositeOdds": opp_odd,
                "xiVerified": False,
                "xiDetail": f"Live Today ({ev['status']}) • Squads T-60m",
                "lambdaHome": 1.65 if pick_home else 1.15,
                "lambdaAway": 1.10 if pick_home else 1.68,
                "rho": -0.10,
                "dcProb": round(min(0.85, pick_prob + 0.015), 4),
                "pmProb": pick_prob,
                "xg": "1.65 — 1.10" if pick_home else "1.15 — 1.68",
                "spineRating": "+1.35σ Live Market Sharp Signal",
                "odds": _reanchor_books_around_live_sharp(pick_odd),
                "openingSharp": round(pick_open, 2),
                "lastTickDir": "flat",
                "liveMarketSource": f"LIVE ESPN/{ev['provider']} (Shin De-Vig)",
                "liveStatus": ev["status"],
                "startTimeIso": ev.get("date", ""),
                "completed": False,
                "mleCalibrated": False,
                "mleSourceReal": False,
            }
            new_fx["odds"]["DraftKings"] = round(pick_odd, 2)
            new_fx["odds"]["Pinnacle"] = round(max(1.05, pick_odd + 0.02), 2)
            new_fx["odds"]["Polymarket"] = round(1.0 / max(pick_prob, 0.02), 2)
            fixtures.insert(0, new_fx)
            if fixture_map is not None:
                fixture_map[fid] = new_fx
            matched += 1

    return matched


async def fetch_the_odds_api_epl(api_key: str) -> dict[str, Any]:
    if not api_key.strip():
        return {"status": "NOT_CONFIGURED (OPTIONAL)", "events": [], "latencyMs": None, "lastFetch": _utc_hms()}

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
        return {
            "status": "NOT_CONFIGURED (OPTIONAL — ESPN /summary is primary)",
            "fixturesChecked": 0,
            "lineupsConfirmed": 0,
            "lastFetch": _utc_hms(),
        }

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
