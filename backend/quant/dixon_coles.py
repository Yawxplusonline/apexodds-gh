"""
ApexOdds GH — Quantitative Dixon-Coles Bivariate Poisson, De-Vig, EV%, Kelly & Arbitrage Engine.
"""

from __future__ import annotations

import math
from typing import Any


def _poisson_pmf(k: int, lam: float) -> float:
    if lam <= 0:
        return 1.0 if k == 0 else 0.0
    return math.exp(-lam) * (lam ** k) / math.factorial(k)


def _dixon_coles_tau(x: int, y: int, lam_h: float, lam_a: float, rho: float) -> float:
    """
    Dixon & Coles (1997) low-score correlation adjustment factor tau(x, y).
    Corrects independent Poisson underestimation of 0-0 / 1-1 draws and low-scoring outcomes.
    """
    if x == 0 and y == 0:
        return max(0.01, 1.0 - lam_h * lam_a * rho)
    if x == 0 and y == 1:
        return max(0.01, 1.0 + lam_h * rho)
    if x == 1 and y == 0:
        return max(0.01, 1.0 + lam_a * rho)
    if x == 1 and y == 1:
        return max(0.01, 1.0 - rho)
    return 1.0


def compute_dixon_coles_matrix(
    lambda_home: float,
    lambda_away: float,
    rho: float = -0.11,
    max_goals: int = 7,
) -> list[list[float]]:
    """
    Compute normalized (max_goals+1) x (max_goals+1) joint scoreline probability matrix.
    """
    lh = max(0.15, float(lambda_home))
    la = max(0.15, float(lambda_away))
    # Clamp rho to ensure non-negative probabilities
    max_rho = min(0.25, 1.0 / max(lh * la, 1.0))
    min_rho = max(-0.25, -1.0 / max(lh, la, 1.0))
    r = max(min_rho, min(max_rho, float(rho)))

    matrix: list[list[float]] = []
    total = 0.0
    for h in range(max_goals + 1):
        row: list[float] = []
        p_h = _poisson_pmf(h, lh)
        for a in range(max_goals + 1):
            p_a = _poisson_pmf(a, la)
            tau = _dixon_coles_tau(h, a, lh, la, r)
            prob = p_h * p_a * tau
            row.append(prob)
            total += prob
        matrix.append(row)

    if total > 0:
        matrix = [[p / total for p in row] for row in matrix]
    return matrix


def dixon_coles_markets(
    lambda_home: float,
    lambda_away: float,
    rho: float = -0.11,
    spine_shift: float = 0.0,
    max_goals: int = 7,
) -> dict[str, Any]:
    """
    Derive all primary football market probabilities + top scorelines + 6x6 heatmap
    from the Dixon-Coles bivariate Poisson distribution with optional 14-pillar spine shift.
    """
    # Apply subtle 14-pillar spine shift (positive favors home, negative favors away)
    adj_h = max(0.2, lambda_home * (1.0 + spine_shift * 0.04))
    adj_a = max(0.2, lambda_away * (1.0 - spine_shift * 0.03))

    matrix = compute_dixon_coles_matrix(adj_h, adj_a, rho=rho, max_goals=max_goals)

    home_win = 0.0
    draw = 0.0
    away_win = 0.0
    over_25 = 0.0
    under_25 = 0.0
    btts_yes = 0.0
    ah_home_m15 = 0.0
    ah_away_p15 = 0.0

    scorelines: list[dict[str, Any]] = []

    for h in range(max_goals + 1):
        for a in range(max_goals + 1):
            p = matrix[h][a]
            if h > a:
                home_win += p
            elif h == a:
                draw += p
            else:
                away_win += p

            if (h + a) > 2.5:
                over_25 += p
            else:
                under_25 += p

            if h > 0 and a > 0:
                btts_yes += p

            if (h - a) >= 2:
                ah_home_m15 += p
            else:
                ah_away_p15 += p

            if h <= 5 and a <= 5:
                scorelines.append({"home": h, "away": a, "score": f"{h}-{a}", "prob": round(p, 5)})

    scorelines.sort(key=lambda s: s["prob"], reverse=True)
    heatmap_6x6 = [[round(matrix[h][a], 5) for a in range(6)] for h in range(6)]

    def fair(p: float) -> float:
        return round(1.0 / max(p, 0.001), 3)

    return {
        "lambdaHome": round(adj_h, 3),
        "lambdaAway": round(adj_a, 3),
        "rho": round(rho, 3),
        "markets": {
            "homeWin": {"prob": round(home_win, 4), "fairOdds": fair(home_win)},
            "draw": {"prob": round(draw, 4), "fairOdds": fair(draw)},
            "awayWin": {"prob": round(away_win, 4), "fairOdds": fair(away_win)},
            "over25": {"prob": round(over_25, 4), "fairOdds": fair(over_25)},
            "under25": {"prob": round(under_25, 4), "fairOdds": fair(under_25)},
            "bttsYes": {"prob": round(btts_yes, 4), "fairOdds": fair(btts_yes)},
            "bttsNo": {"prob": round(1.0 - btts_yes, 4), "fairOdds": fair(1.0 - btts_yes)},
            "ahHomeM15": {"prob": round(ah_home_m15, 4), "fairOdds": fair(ah_home_m15)},
            "ahAwayP15": {"prob": round(ah_away_p15, 4), "fairOdds": fair(ah_away_p15)},
        },
        "topScorelines": scorelines[:8],
        "heatmap": heatmap_6x6,
    }


def blend_true_probability(dc_prob: float, pm_prob: float, dc_weight: float = 0.55) -> float:
    """
    Blend 55% Dixon-Coles 14-Pillar probability with 45% de-vigged crowd/sharp liquidity.
    """
    return max(0.01, min(0.99, (dc_prob * dc_weight) + (pm_prob * (1.0 - dc_weight))))


def calculate_ev_pct(p_true: float, decimal_odds: float) -> float:
    """
    EV% = ((P_true * Decimal_Odds) - 1) * 100
    """
    return ((p_true * decimal_odds) - 1.0) * 100.0


def calculate_kelly_stake(
    p_true: float,
    decimal_odds: float,
    bankroll: float,
    kelly_multiplier: float = 0.25,
    cap_pct: float | None = 3.0,
) -> dict[str, Any]:
    b = decimal_odds - 1.0
    q = 1.0 - p_true
    full_kelly = max(0.0, ((b * p_true) - q) / b) if b > 0 else 0.0
    raw_frac_pct = full_kelly * kelly_multiplier * 100.0
    is_capped = cap_pct is not None and raw_frac_pct > cap_pct
    final_pct = min(cap_pct, raw_frac_pct) if cap_pct is not None else raw_frac_pct
    stake_ghs = (final_pct / 100.0) * bankroll
    return {
        "fullKellyPct": round(full_kelly * 100.0, 3),
        "rawFractionalPct": round(raw_frac_pct, 3),
        "finalStakePct": round(final_pct, 3),
        "stakeGhs": round(stake_ghs, 2),
        "isCapped": is_capped,
    }


def detect_two_way_arbitrage(
    side_a_label: str,
    side_a_book: str,
    side_a_odds: float,
    side_b_label: str,
    side_b_book: str,
    side_b_odds: float,
    total_stake_ghs: float = 1000.0,
) -> dict[str, Any] | None:
    """
    Detect a guaranteed 2-way cross-book arbitrage (surebet) when (1/Oa + 1/Ob) < 1.0.
    Returns exact stake splits in GHS and guaranteed profit.
    """
    if side_a_odds <= 1.01 or side_b_odds <= 1.01:
        return None
    inv_sum = (1.0 / side_a_odds) + (1.0 / side_b_odds)
    if inv_sum >= 1.0:
        return None
    roi_pct = ((1.0 / inv_sum) - 1.0) * 100.0
    stake_a = total_stake_ghs * ((1.0 / side_a_odds) / inv_sum)
    stake_b = total_stake_ghs * ((1.0 / side_b_odds) / inv_sum)
    payout = stake_a * side_a_odds
    guaranteed_profit = payout - total_stake_ghs
    return {
        "marginSum": round(inv_sum * 100.0, 2),
        "roiPct": round(roi_pct, 2),
        "sideA": {
            "label": side_a_label,
            "book": side_a_book,
            "odds": round(side_a_odds, 2),
            "stakeGhs": round(stake_a, 2),
        },
        "sideB": {
            "label": side_b_label,
            "book": side_b_book,
            "odds": round(side_b_odds, 2),
            "stakeGhs": round(stake_b, 2),
        },
        "totalStakeGhs": round(total_stake_ghs, 2),
        "guaranteedPayoutGhs": round(payout, 2),
        "guaranteedProfitGhs": round(guaranteed_profit, 2),
    }
