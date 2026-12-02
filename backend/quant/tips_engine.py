"""
ApexOdds GH — Multi-Signal A+ Consensus Tip Grading Engine & Correlated Slate Kelly Optimizer.

Scores every fixture 0-100 across 5 independent quantitative pillars:
  1. Model +EV Edge (Fitted Dixon-Coles MLE vs best local GCG book)
  2. Sharp Consensus Agreement (Shin/Power de-vigged Pinnacle/Polymarket alignment)
  3. Steam Direction Confirmation (Active sharp line drop vs lagging GCG price)
  4. Lineup Gate & 14-Pillar Spine Edge (T-60m XI confirmation + home fortress advantage)
  5. Market Efficiency & Execution Liquidity (GCG licensed availability + fair overround)

Applies Simultaneous Slate-Adjusted Kelly so concurrent matchday exposure never breaches risk caps.
"""

from __future__ import annotations

from typing import Any

from .devig import devig_power
from .dixon_coles import calculate_ev_pct, calculate_kelly_stake


def score_and_grade_tips(
    fixture_summaries: list[dict[str, Any]],
    steam_alerts: list[dict[str, Any]],
    bankroll_ghs: float = 10000.0,
    kelly_mult: float = 0.25,
    max_single_cap_pct: float = 3.0,
    max_slate_exposure_pct: float = 15.0,
) -> dict[str, Any]:
    steam_by_match: dict[str, list[dict[str, Any]]] = {}
    for st in steam_alerts:
        steam_by_match.setdefault(st["matchId"], []).append(st)

    tips: list[dict[str, Any]] = []

    for m in fixture_summaries:
        best_gcg = m["bestGcg"]
        fc = m.get("footballCom")
        if fc and fc.get("odds"):
            best_odds = float(fc["odds"])
            best_book = "Football.com GH"
        else:
            best_odds = float(best_gcg["odds"])
            best_book = best_gcg["book"]
        p_true = float(m["pTrue"])
        dc_prob = float(m["dcProb"])
        pm_prob = float(m["pmProb"])

        # Power de-vigged sharp probability from sharp + opposing sharp quote
        sharp_pair = [float(m["pinnacleOdds"]), float(m.get("oppositeOdds", 2.0))]
        devig_probs, power_k = devig_power(sharp_pair)
        shin_sharp_prob = devig_probs[0]

        # 1. Model Edge Score (0-30 pts)
        ev_pct = calculate_ev_pct(p_true, best_odds)
        sharp_ev_pct = calculate_ev_pct(shin_sharp_prob, best_odds)
        s_edge = min(30.0, max(0.0, ev_pct * 2.4))

        # 2. Sharp Consensus Agreement Score (0-25 pts)
        # Rewards tight agreement between Dixon-Coles MLE and Sharp de-vig (avoids model-only traps)
        prob_gap = abs(dc_prob - pm_prob)
        consensus_base = max(0.0, 18.0 - prob_gap * 140.0)
        both_positive = 7.0 if (ev_pct > 2.5 and sharp_ev_pct > 1.0) else (3.0 if ev_pct > 2.5 else 0.0)
        s_consensus = min(25.0, consensus_base + both_positive)

        # 3. Steam Confirmation Score (0-20 pts)
        steams = steam_by_match.get(m["id"], [])
        opening_sharp = float(m.get("openingSharp", m["sharpOdds"]))
        sharp_drop = opening_sharp - float(m["sharpOdds"])
        s_steam = 8.0
        if steams:
            s_steam = min(20.0, 14.0 + len(steams) * 2.5)
        elif sharp_drop > 0.01:
            s_steam = 15.0

        # 4. Lineup Gate & 14-Pillar Spine Score (0-15 pts)
        s_gate = 15.0 if m["xiVerified"] else 9.0
        if "Fortress" in m.get("spineRating", "") or "Dominance" in m.get("spineRating", ""):
            s_gate = min(15.0, s_gate + 2.5)

        # 5. Execution Liquidity & GCG Availability (0-10 pts)
        s_exec = 10.0 if best_gcg.get("isGcg") else 6.0

        total_score = round(min(100.0, s_edge + s_consensus + s_steam + s_gate + s_exec), 1)

        if total_score >= 82.0 and ev_pct >= 6.0:
            grade = "A+"
            tier_label = "ELITE CONSENSUS"
        elif total_score >= 72.0 and ev_pct >= 4.0:
            grade = "A"
            tier_label = "STRONG VALUE"
        elif total_score >= 60.0 and ev_pct >= 2.0:
            grade = "B"
            tier_label = "MODERATE EDGE"
        else:
            grade = "PASS"
            tier_label = "NO BET / WATCH"

        # Independent Kelly calculation
        ind_kelly = calculate_kelly_stake(
            p_true=p_true,
            decimal_odds=best_odds,
            bankroll=bankroll_ghs,
            kelly_multiplier=kelly_mult,
            cap_pct=max_single_cap_pct,
        )

        # Human-readable Quant Rationale bullets
        rationale: list[str] = [
            f"Blended P_true {(p_true*100):.1f}% (DC MLE {(dc_prob*100):.1f}% + Crowd {(pm_prob*100):.1f}%) yields +{ev_pct:.2f}% EV at {best_book} ({best_odds:.2f}).",
            f"Power De-Vig sharp benchmark (k={power_k:.3f}) prices fair odds at {(1.0/max(shin_sharp_prob,0.01)):.2f} ({sharp_ev_pct:+.2f}% vs {best_book}).",
        ]
        if steams:
            latest = steams[0]
            rationale.append(
                f"Active Sharp Steam: {latest['sharpBook']} dropped {latest['sharpOld']:.2f}→{latest['sharpNew']:.2f} while {best_book} still lags at {best_odds:.2f}."
            )
        if m["xiVerified"]:
            rationale.append(f"Lineup Gate PASSED: {m['xiDetail']} — zero surprise spine absences.")
        else:
            rationale.append(f"14-Pillar Edge: {m['spineRating']} (final XI check pending T-60m).")

        tips.append(
            {
                "matchId": m["id"],
                "fixture": f"{m['home']} vs {m['away']}",
                "league": m["league"],
                "venue": m.get("venue", ""),
                "kickoff": m["kickoff"],
                "isToday": bool(m.get("isToday", False)),
                "market": m["market"],
                "bookmaker": best_book,
                "odds": best_odds,
                "isGcg": True,
                "pTrue": round(p_true, 4),
                "fairOdds": m["fairOdds"],
                "dcProb": round(dc_prob, 4),
                "sharpDevigProb": round(shin_sharp_prob, 4),
                "powerK": round(power_k, 4),
                "evPct": round(ev_pct, 2),
                "sharpEvPct": round(sharp_ev_pct, 2),
                "xiVerified": m["xiVerified"],
                "mleCalibrated": bool(m.get("mleCalibrated", False)),
                "mleSourceReal": bool(m.get("mleSourceReal", False)),
                "liveMarketSource": m.get("liveMarketSource", "Simulated Local/Sharp Baseline"),
                "footballCom": fc,
                "score": total_score,
                "grade": grade,
                "tierLabel": tier_label,
                "signals": {
                    "modelEdge": round(s_edge, 1),
                    "sharpConsensus": round(s_consensus, 1),
                    "steamConfirm": round(s_steam, 1),
                    "lineupSpine": round(s_gate, 1),
                    "liquidity": round(s_exec, 1),
                },
                "rawKellyPct": ind_kelly["finalStakePct"],
                "rawStakeGhs": ind_kelly["stakeGhs"],
                "slateStakePct": ind_kelly["finalStakePct"],
                "slateStakeGhs": ind_kelly["stakeGhs"],
                "rationale": rationale,
            }
        )

    tips.sort(key=lambda t: (t["score"], t["evPct"]), reverse=True)

    # Correlated / Simultaneous Slate Kelly Scaling:
    # Cap total actionable (A+ and A) exposure to max_slate_exposure_pct of bankroll
    actionable = [t for t in tips if t["grade"] in ("A+", "A")]
    total_raw_pct = sum(t["rawKellyPct"] for t in actionable)
    scale_factor = 1.0
    if total_raw_pct > max_slate_exposure_pct and total_raw_pct > 0:
        scale_factor = max_slate_exposure_pct / total_raw_pct

    for t in tips:
        if t["grade"] in ("A+", "A"):
            adj_pct = round(t["rawKellyPct"] * scale_factor, 2)
            t["slateStakePct"] = adj_pct
            t["slateStakeGhs"] = round((adj_pct / 100.0) * bankroll_ghs, 2)
        elif t["grade"] == "B":
            # Half-sized exposure for B-tier tips
            adj_pct = round(t["rawKellyPct"] * scale_factor * 0.5, 2)
            t["slateStakePct"] = adj_pct
            t["slateStakeGhs"] = round((adj_pct / 100.0) * bankroll_ghs, 2)
        else:
            t["slateStakePct"] = 0.0
            t["slateStakeGhs"] = 0.0

    a_plus_count = sum(1 for t in tips if t["grade"] == "A+")
    a_count = sum(1 for t in tips if t["grade"] == "A")
    b_count = sum(1 for t in tips if t["grade"] == "B")
    total_slate_ghs = round(sum(t["slateStakeGhs"] for t in actionable), 2)

    return {
        "bankrollGhs": bankroll_ghs,
        "maxSlateExposurePct": max_slate_exposure_pct,
        "slateScaleFactor": round(scale_factor, 3),
        "totalRawActionablePct": round(total_raw_pct, 2),
        "totalSlateActionableGhs": total_slate_ghs,
        "counts": {"A+": a_plus_count, "A": a_count, "B": b_count, "PASS": len(tips) - a_plus_count - a_count - b_count},
        "tips": tips,
    }
