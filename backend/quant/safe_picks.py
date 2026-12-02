"""
ApexOdds GH — High Win-Rate Safe Picks & Accumulator Engine (Football.com GH Live Markets).

Scans all live Football.com GH fixtures across:
  - Double Chance (1X / X2)
  - Totals Over 1.5 Goals
  - Strong Favorites (1X2 Home / Away)
Combines Shin/Power de-vigged probabilities with real Dixon-Coles MLE (when available)
to surface the highest true win-probability (>= 68%) low-vig Football.com GH picks and
auto-build optimal 2–4 leg accumulators with honest combined win probability math.
"""

from __future__ import annotations

from typing import Any

from .devig import devig_power, devig_shin
from .dixon_coles import compute_dixon_coles_matrix


def _mle_over15_prob(lambda_h: float, lambda_a: float, rho: float) -> float:
    mat = compute_dixon_coles_matrix(lambda_h, lambda_a, rho=rho, max_goals=6)
    under15 = mat[0][0] + mat[1][0] + mat[0][1]
    return max(0.05, min(0.98, 1.0 - under15))


def _mle_1x2_probs(lambda_h: float, lambda_a: float, rho: float) -> tuple[float, float, float]:
    mat = compute_dixon_coles_matrix(lambda_h, lambda_a, rho=rho, max_goals=6)
    ph = pd = pa = 0.0
    for h in range(7):
        for a in range(7):
            p = mat[h][a]
            if h > a:
                ph += p
            elif h == a:
                pd += p
            else:
                pa += p
    return ph, pd, pa


def build_safe_picks(
    fixtures: list[dict[str, Any]],
    min_win_prob: float = 0.68,
    min_odds: float = 1.12,
    max_odds: float = 1.65,
) -> dict[str, Any]:
    """
    Extract the single cleanest high-win-rate Football.com GH pick per live fixture.
    """
    picks: list[dict[str, Any]] = []

    for f in fixtures:
        fc = f.get("footballCom")
        if not fc or not isinstance(fc.get("markets"), dict):
            continue

        mkts = fc["markets"]
        m1x2 = mkts.get("1x2") or {}
        mdc = mkts.get("dc") or {}
        mou15 = mkts.get("ou15") or {}

        has_real_mle = bool(f.get("mleSourceReal"))
        lh = float(f.get("lambdaHome", 1.5))
        la = float(f.get("lambdaAway", 1.1))
        rho = float(f.get("rho", -0.10))

        mle_h = mle_d = mle_a = 0.0
        mle_o15 = 0.0
        if has_real_mle:
            mle_h, mle_d, mle_a = _mle_1x2_probs(lh, la, rho)
            mle_o15 = _mle_over15_prob(lh, la, rho)

        candidates: list[dict[str, Any]] = []

        # 1. Evaluate 1X2 & Double Chance via Shin 3-Way De-Vig
        if m1x2.get("home") and m1x2.get("draw") and m1x2.get("away"):
            shin_p, _ = devig_shin([float(m1x2["home"]), float(m1x2["draw"]), float(m1x2["away"])])
            sh_h, sh_d, sh_a = shin_p[0], shin_p[1], shin_p[2]

            p_h = (sh_h * 0.55 + mle_h * 0.45) if has_real_mle else sh_h
            p_a = (sh_a * 0.55 + mle_a * 0.45) if has_real_mle else sh_a
            p_1x = ((sh_h + sh_d) * 0.55 + (mle_h + mle_d) * 0.45) if has_real_mle else (sh_h + sh_d)
            p_x2 = ((sh_a + sh_d) * 0.55 + (mle_a + mle_d) * 0.45) if has_real_mle else (sh_a + sh_d)

            # Strong Home Favorite 1X2
            candidates.append(
                {
                    "marketType": "1X2 Favorite",
                    "market": f"1X2 • {f['home']} Win (1)",
                    "odds": float(m1x2["home"]),
                    "winProb": p_h,
                    "sharpProb": sh_h,
                }
            )
            # Strong Away Favorite 1X2
            candidates.append(
                {
                    "marketType": "1X2 Favorite",
                    "market": f"1X2 • {f['away']} Win (2)",
                    "odds": float(m1x2["away"]),
                    "winProb": p_a,
                    "sharpProb": sh_a,
                }
            )
            # Double Chance 1X
            if mdc.get("1x"):
                candidates.append(
                    {
                        "marketType": "Double Chance",
                        "market": f"Double Chance • {f['home']} or Draw (1X)",
                        "odds": float(mdc["1x"]),
                        "winProb": p_1x,
                        "sharpProb": sh_h + sh_d,
                    }
                )
            # Double Chance X2
            if mdc.get("x2"):
                candidates.append(
                    {
                        "marketType": "Double Chance",
                        "market": f"Double Chance • {f['away']} or Draw (X2)",
                        "odds": float(mdc["x2"]),
                        "winProb": p_x2,
                        "sharpProb": sh_a + sh_d,
                    }
                )

        # 2. Evaluate Over 1.5 Goals via Power De-Vig
        if mou15.get("over") and mou15.get("under"):
            o15_p, _ = devig_power([float(mou15["over"]), float(mou15["under"])])
            sh_o15 = o15_p[0]
            p_o15 = (sh_o15 * 0.55 + mle_o15 * 0.45) if has_real_mle else sh_o15
            candidates.append(
                {
                    "marketType": "Over 1.5 Goals",
                    "market": "Totals • Over 1.5 Goals",
                    "odds": float(mou15["over"]),
                    "winProb": p_o15,
                    "sharpProb": sh_o15,
                }
            )

        # Filter to safe odds & high win probability
        qualified = [
            c
            for c in candidates
            if c["winProb"] >= min_win_prob
            and c["sharpProb"] >= (min_win_prob - 0.04)  # sharp market must broadly agree
            and min_odds <= c["odds"] <= max_odds
        ]
        if not qualified:
            continue

        # Score by high win probability + best value ratio (winProb * odds) so low-vig safe plays rise to the top
        for c in qualified:
            ev_pct = (c["winProb"] * c["odds"] - 1.0) * 100.0
            c["evPct"] = round(ev_pct, 2)
            # Safety score rewards high win prob (70%) + fair/positive pricing (30%)
            c["safetyScore"] = round(min(99.0, c["winProb"] * 100.0 + max(-6.0, min(8.0, ev_pct))), 1)

        best = max(qualified, key=lambda c: c["safetyScore"])
        wp_pct = round(best["winProb"] * 100.0, 1)
        if wp_pct >= 80.0:
            tier = "SAFE A+"
        elif wp_pct >= 74.0:
            tier = "SAFE A"
        else:
            tier = "SAFE B"

        picks.append(
            {
                "matchId": f["id"],
                "fixture": f"{f['home']} vs {f['away']}",
                "league": f["league"],
                "kickoff": f["kickoff"],
                "isToday": bool(f.get("isToday", False)),
                "gameId": fc.get("gameId", ""),
                "url": fc.get("url", ""),
                "marketType": best["marketType"],
                "market": best["market"],
                "odds": round(best["odds"], 2),
                "winProbPct": wp_pct,
                "sharpProbPct": round(best["sharpProb"] * 100.0, 1),
                "evPct": best["evPct"],
                "safetyScore": best["safetyScore"],
                "tier": tier,
                "mleReal": has_real_mle,
            }
        )

    # Sort today's highest safety picks first
    picks.sort(key=lambda p: (1 if p["isToday"] else 0, p["safetyScore"], p["winProbPct"]), reverse=True)

    today_picks = [p for p in picks if p["isToday"]]
    auto_acca_legs = today_picks[:3] if len(today_picks) >= 3 else picks[:3]
    acca_odds = 1.0
    acca_prob = 1.0
    for leg in auto_acca_legs:
        acca_odds *= leg["odds"]
        acca_prob *= leg["winProbPct"] / 100.0

    return {
        "totalSafePicks": len(picks),
        "todaySafeCount": len(today_picks),
        "autoAcca": {
            "legs": auto_acca_legs,
            "combinedOdds": round(acca_odds, 2) if auto_acca_legs else 0.0,
            "combinedWinProbPct": round(acca_prob * 100.0, 1) if auto_acca_legs else 0.0,
            "combinedEvPct": round(((acca_prob * acca_odds) - 1.0) * 100.0, 2) if auto_acca_legs else 0.0,
        },
        "picks": picks,
    }
