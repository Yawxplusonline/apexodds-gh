"""
ApexOdds GH — Dedicated Under 2.5 Goals Quantitative Qualifier Engine.

Evaluates every fixture's Football.com GH Under 2.5 Goals line directly using
the same multi-pillar pass criteria that surfaced Toulouse 0-2 PSG (+17.42% EV),
Bologna 1-0 AS Roma (+3.55% EV), and Brentford 1-1 low-total spots:
  1. Real fitted Dixon-Coles MLE Under 2.5 probability (mleReal=True)
  2. Power de-vigged sharp/market consensus on O/U 2.5
  3. Positive +EV edge (evPct >= 1.5%) vs Football.com GH's Under 2.5 price
  4. Expected total goals xG ceiling (lambdaHome + lambdaAway <= 2.95)
"""

from __future__ import annotations

from typing import Any

from .devig import devig_power
from .dixon_coles import (
    blend_true_probability,
    calculate_ev_pct,
    calculate_kelly_stake,
    dixon_coles_markets,
)


def build_under25_picks(
    fixtures: list[dict[str, Any]],
    steam_alerts: list[dict[str, Any]] | None = None,
    bankroll_ghs: float = 10000.0,
    kelly_mult: float = 0.25,
    max_single_cap_pct: float = 3.0,
) -> dict[str, Any]:
    """
    Score and gate every live Football.com GH fixture specifically for
    Totals • Under 2.5 Goals, isolating today's verified passes.
    """
    steam_by_match: dict[str, list[dict[str, Any]]] = {}
    for st in steam_alerts or []:
        steam_by_match.setdefault(st["matchId"], []).append(st)

    today_picks: list[dict[str, Any]] = []
    near_miss_today: list[dict[str, Any]] = []

    for f in fixtures:
        if not f.get("isToday"):
            continue
        fc = f.get("footballCom")
        if not fc or not isinstance(fc.get("markets"), dict):
            continue

        ou25 = fc["markets"].get("ou25") or {}
        u_odd = ou25.get("under")
        o_odd = ou25.get("over")
        if not (u_odd and o_odd):
            continue

        u_odds = float(u_odd)
        o_odds = float(o_odd)
        if not (1.22 <= u_odds <= 4.50):
            continue

        devig_probs, power_k = devig_power([o_odds, u_odds])
        sharp_u = float(devig_probs[1])

        mle_real = bool(f.get("mleSourceReal"))
        lh = float(f.get("lambdaHome", 1.45))
        la = float(f.get("lambdaAway", 1.15))
        rho = float(f.get("rho", -0.10))
        expected_total = round(lh + la, 2)

        dc_full = dixon_coles_markets(lh, la, rho=rho)
        dc_u = float(dc_full["markets"]["under25"]["prob"])

        p_true = blend_true_probability(dc_u, sharp_u, dc_weight=0.55) if mle_real else sharp_u
        ev_pct = round(calculate_ev_pct(p_true, u_odds), 2)
        sharp_ev_pct = round(calculate_ev_pct(sharp_u, u_odds), 2)
        fair_odds = round(1.0 / max(p_true, 0.04), 2)

        # 5-Pillar Under 2.5 Score (0-100)
        s_edge = min(30.0, max(0.0, ev_pct * 2.4))
        prob_gap = abs(dc_u - sharp_u)
        consensus_base = max(0.0, 18.0 - prob_gap * 140.0)
        both_pos = 7.0 if (ev_pct > 2.5 and sharp_ev_pct > 0.5) else (3.0 if ev_pct > 1.5 else 0.0)
        s_consensus = min(25.0, consensus_base + both_pos)

        steams = steam_by_match.get(f["id"], [])
        s_steam = min(20.0, 14.0 + len(steams) * 2.5) if steams else 8.0
        s_gate = 15.0 if f.get("xiVerified") else (11.5 if expected_total <= 2.45 else 9.0)
        s_exec = 10.0

        score = round(min(100.0, s_edge + s_consensus + s_steam + s_gate + s_exec), 1)

        if score >= 80.0 and ev_pct >= 6.0:
            grade = "A+"
            tier_label = "ELITE UNDER 2.5"
        elif score >= 68.0 and ev_pct >= 4.0:
            grade = "A"
            tier_label = "STRONG UNDER 2.5"
        elif score >= 60.0 and ev_pct >= 2.0:
            grade = "STRONG B"
            tier_label = "BET NOW UNDER 2.5"
        elif ev_pct >= 1.5:
            grade = "WATCHLIST"
            tier_label = "VERIFIED +EV UNDER 2.5"
        else:
            grade = "PASS"
            tier_label = "BELOW PASS GATE"

        passes = bool(mle_real and ev_pct >= 1.5 and dc_u >= 0.44 and expected_total <= 2.95)

        ind_kelly = calculate_kelly_stake(
            p_true=p_true,
            decimal_odds=u_odds,
            bankroll=bankroll_ghs,
            kelly_multiplier=kelly_mult,
            cap_pct=max_single_cap_pct,
        )
        stake_scale = 1.0 if grade in ("A+", "A") else (0.5 if grade == "STRONG B" else 0.25)
        adj_pct = round(ind_kelly["finalStakePct"] * stake_scale, 2)
        adj_ghs = round((adj_pct / 100.0) * bankroll_ghs, 2)

        rationale = [
            f"Real Dixon-Coles MLE gives {(dc_u*100):.1f}% Under 2.5 (expected {expected_total:.2f} total xG: {lh:.2f} + {la:.2f})."
            if mle_real
            else "Fallback baseline xG (outside Top-5 EU / GPL real MLE leagues).",
            f"Blended P_true {(p_true*100):.1f}% (Fair {fair_odds:.2f}) vs Football.com GH @ {u_odds:.2f} yields {ev_pct:+.2f}% EV (Power k={power_k:.3f}).",
        ]
        if f.get("xiVerified"):
            rationale.append(f"T-60m Lineup Gate PASSED: {f.get('xiDetail', '')}.")
        else:
            rationale.append(f"Pre-kickoff Gate: Football.com GH Game #{fc.get('gameId', '')} (final XI T-60m).")

        item = {
            "matchId": f["id"],
            "fixture": f"{f['home']} vs {f['away']}",
            "league": f["league"],
            "kickoff": f["kickoff"],
            "isToday": True,
            "gameId": str(fc.get("gameId", "")),
            "url": fc.get("url", ""),
            "market": "Totals • Under 2.5 Goals",
            "bookmaker": "Football.com GH",
            "odds": round(u_odds, 2),
            "overOdds": round(o_odds, 2),
            "pTrue": round(p_true, 4),
            "fairOdds": fair_odds,
            "dcUnderProb": round(dc_u, 4),
            "sharpUnderProb": round(sharp_u, 4),
            "expectedTotalGoals": expected_total,
            "powerK": round(power_k, 4),
            "evPct": ev_pct,
            "score": score,
            "grade": grade,
            "tierLabel": tier_label,
            "mleReal": mle_real,
            "xiVerified": bool(f.get("xiVerified")),
            "slateStakePct": adj_pct,
            "slateStakeGhs": adj_ghs,
            "rationale": rationale,
        }

        if passes:
            today_picks.append(item)
        else:
            near_miss_today.append(item)

    today_picks.sort(key=lambda x: (x["score"], x["evPct"]), reverse=True)
    near_miss_today.sort(key=lambda x: (x["mleReal"], x["evPct"], x["score"]), reverse=True)

    strong_count = sum(1 for p in today_picks if p["score"] >= 60.0)
    return {
        "todayCount": len(today_picks),
        "strongCount": strong_count,
        "picks": today_picks,
        "watchlistContenders": near_miss_today[:3],
    }
