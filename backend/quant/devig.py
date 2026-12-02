"""
Institutional De-Vigging Engine (Shin's Method, Power Method, Multiplicative, Additive).
Corrects favorite-longshot bias in 2-way and 3-way sharp bookmaker odds to extract true probabilities.
"""

from __future__ import annotations

import math
from typing import Any


def _implied_probs(odds: list[float]) -> list[float]:
    return [1.0 / max(o, 1.001) for o in odds]


def devig_multiplicative(odds: list[float]) -> list[float]:
    imp = _implied_probs(odds)
    s = sum(imp)
    return [p / s for p in imp]


def devig_additive(odds: list[float]) -> list[float]:
    imp = _implied_probs(odds)
    n = len(imp)
    overround = sum(imp) - 1.0
    raw = [max(0.001, p - overround / n) for p in imp]
    s = sum(raw)
    return [p / s for p in raw]


def devig_power(odds: list[float]) -> tuple[list[float], float]:
    """
    Power Method: solves sum(p_i ** k) = 1 for exponent k >= 1 using bisection.
    Accounts for favorite-longshot bias by penalizing longshots proportionally more.
    """
    imp = _implied_probs(odds)
    s = sum(imp)
    if s <= 1.00001:
        return [p / s for p in imp], 1.0

    lo, hi = 1.0, 20.0
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        val = sum(p ** mid for p in imp)
        if val > 1.0:
            lo = mid
        else:
            hi = mid
    k = 0.5 * (lo + hi)
    probs = [p ** k for p in imp]
    ps = sum(probs)
    return [p / ps for p in probs], k


def devig_shin(odds: list[float]) -> tuple[list[float], float]:
    """
    Shin (1991, 1993) Method: models bookmaker pricing under insider-trading proportion z in [0, 1).
    Solves for z such that sum_i p_shin(i, z) = 1, where:
      p_i(z) = (sqrt(z^2 + 4*(1-z)*q_i^2 / S) - z) / (2*(1-z))
    Gold standard for 3-way football 1X2 markets.
    """
    imp = _implied_probs(odds)
    s = sum(imp)
    if s <= 1.00001:
        return [p / s for p in imp], 0.0

    def shin_probs(z: float) -> list[float]:
        denom = 2.0 * max(1e-9, 1.0 - z)
        out = []
        for q in imp:
            disc = z * z + 4.0 * (1.0 - z) * (q * q) / s
            out.append((math.sqrt(max(0.0, disc)) - z) / denom)
        return out

    lo, hi = 0.0, 0.45
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if sum(shin_probs(mid)) > 1.0:
            lo = mid
        else:
            hi = mid
    z = 0.5 * (lo + hi)
    probs = shin_probs(z)
    ps = sum(probs)
    return [p / ps for p in probs], z


def analyze_devig_market(odds: list[float], labels: list[str] | None = None) -> dict[str, Any]:
    """
    Run all 4 de-vigging methods on a 2-way or 3-way sharp market and return complete breakdown.
    """
    clean_odds = [max(1.01, float(o)) for o in odds]
    n = len(clean_odds)
    names = labels if labels and len(labels) == n else [f"Outcome {i+1}" for i in range(n)]

    imp = _implied_probs(clean_odds)
    overround_pct = (sum(imp) - 1.0) * 100.0

    mult_p = devig_multiplicative(clean_odds)
    add_p = devig_additive(clean_odds)
    pow_p, pow_k = devig_power(clean_odds)
    shin_p, shin_z = devig_shin(clean_odds)

    def fmt_rows(probs: list[float]) -> list[dict[str, Any]]:
        return [
            {
                "label": names[i],
                "rawOdds": round(clean_odds[i], 3),
                "impliedPct": round(imp[i] * 100.0, 2),
                "trueProb": round(probs[i], 4),
                "trueProbPct": round(probs[i] * 100.0, 2),
                "fairOdds": round(1.0 / max(probs[i], 0.001), 3),
            }
            for i in range(n)
        ]

    return {
        "overroundPct": round(overround_pct, 2),
        "powerK": round(pow_k, 4),
        "shinZ": round(shin_z, 5),
        "methods": {
            "shin": fmt_rows(shin_p),
            "power": fmt_rows(pow_p),
            "multiplicative": fmt_rows(mult_p),
            "additive": fmt_rows(add_p),
        },
        "recommended": "shin" if n >= 3 else "power",
    }
