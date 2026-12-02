"""
Real Dixon-Coles (1997) Time-Decayed Maximum Likelihood Estimation (MLE) Trainer
& Walk-Forward Out-of-Sample Backtester powered by SciPy L-BFGS-B + NumPy.
"""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any

import numpy as np
from scipy.optimize import minimize

from .dixon_coles import dixon_coles_markets


def _days_between(d1: str, d2: str) -> float:
    try:
        dt1 = datetime.strptime(d1, "%Y-%m-%d")
        dt2 = datetime.strptime(d2, "%Y-%m-%d")
        return max(0.0, float((dt2 - dt1).days))
    except ValueError:
        return 0.0


def fit_dixon_coles_mle(
    matches: list[dict[str, Any]],
    xi_decay: float = 0.0022,
    l2_reg: float = 0.015,
) -> dict[str, Any]:
    """
    Fit Dixon-Coles parameters via Maximum Likelihood Estimation (L-BFGS-B):
      - attack[i] for each club i (identifiability constraint: mean(attack) = 0)
      - defense[i] for each club i
      - home_adv (gamma): league-specific home field advantage
      - intercept (mu): league base log scoring rate
      - rho: low-score correlation parameter (0-0, 1-0, 0-1, 1-1)
      - exponential time decay weight: w_m = exp(-xi_decay * days_ago)
    """
    if len(matches) < 15:
        raise ValueError("Need at least 15 historical matches to fit Dixon-Coles MLE.")

    teams = sorted({m["home"] for m in matches} | {m["away"] for m in matches})
    n_teams = len(teams)
    t_idx = {t: i for i, t in enumerate(teams)}

    ref_date = max(m["date"] for m in matches)
    h_idx = np.array([t_idx[m["home"]] for m in matches], dtype=np.int64)
    a_idx = np.array([t_idx[m["away"]] for m in matches], dtype=np.int64)
    hg = np.array([m["homeGoals"] for m in matches], dtype=np.int64)
    ag = np.array([m["awayGoals"] for m in matches], dtype=np.int64)
    days_ago = np.array([_days_between(m["date"], ref_date) for m in matches], dtype=np.float64)
    weights = np.exp(-max(0.0, xi_decay) * days_ago)

    # Precompute log(k!) for Poisson log-likelihood
    max_g = int(max(hg.max(), ag.max(), 1))
    log_fact = np.array([math.lgamma(k + 1) for k in range(max_g + 1)], dtype=np.float64)
    const_fact = log_fact[hg] + log_fact[ag]

    mask_00 = (hg == 0) & (ag == 0)
    mask_01 = (hg == 0) & (ag == 1)
    mask_10 = (hg == 1) & (ag == 0)
    mask_11 = (hg == 1) & (ag == 1)

    # Vector layout: [att (n_teams), def (n_teams), mu, home_adv, rho]
    x0 = np.zeros(2 * n_teams + 3, dtype=np.float64)
    x0[2 * n_teams] = math.log(max(0.4, float(np.mean(ag))))
    x0[2 * n_teams + 1] = 0.25
    x0[2 * n_teams + 2] = -0.10

    bounds = [(-1.8, 1.8)] * (2 * n_teams) + [(-1.5, 1.5), (-0.2, 1.2), (-0.24, 0.24)]

    def neg_log_likelihood(params: np.ndarray) -> float:
        att = params[:n_teams]
        att = att - np.mean(att)  # center identifiability
        dfn = params[n_teams : 2 * n_teams]
        dfn = dfn - np.mean(dfn)
        mu = params[2 * n_teams]
        home_adv = params[2 * n_teams + 1]
        rho = params[2 * n_teams + 2]

        log_lh = mu + home_adv + att[h_idx] + dfn[a_idx]
        log_la = mu + att[a_idx] + dfn[h_idx]
        lh = np.exp(np.clip(log_lh, -4.0, 3.0))
        la = np.exp(np.clip(log_la, -4.0, 3.0))

        # Low-score tau adjustment
        tau = np.ones_like(lh)
        if np.any(mask_00):
            tau[mask_00] = 1.0 - lh[mask_00] * la[mask_00] * rho
        if np.any(mask_01):
            tau[mask_01] = 1.0 + lh[mask_01] * rho
        if np.any(mask_10):
            tau[mask_10] = 1.0 + la[mask_10] * rho
        if np.any(mask_11):
            tau[mask_11] = 1.0 - rho

        if np.any(tau <= 1e-4):
            return 1e9

        ll = (
            hg * np.log(lh) - lh
            + ag * np.log(la) - la
            - const_fact
            + np.log(tau)
        )
        reg = l2_reg * (np.sum(att * att) + np.sum(dfn * dfn))
        return float(-np.sum(weights * ll) + reg)

    res = minimize(
        neg_log_likelihood,
        x0,
        method="L-BFGS-B",
        bounds=bounds,
        options={"maxiter": 250, "ftol": 1e-7},
    )

    p = res.x
    att_raw = p[:n_teams] - np.mean(p[:n_teams])
    def_raw = p[n_teams : 2 * n_teams] - np.mean(p[n_teams : 2 * n_teams])
    mu = float(p[2 * n_teams])
    home_adv = float(p[2 * n_teams + 1])
    rho = float(p[2 * n_teams + 2])

    team_ratings: list[dict[str, Any]] = []
    team_map: dict[str, dict[str, float]] = {}
    for i, t in enumerate(teams):
        a_val = float(att_raw[i])
        d_val = float(def_raw[i])
        # Lower defense parameter = fewer goals conceded -> higher defensive rating
        power_index = round((a_val - d_val) * 100.0, 1)
        entry = {
            "team": t,
            "attack": round(a_val, 4),
            "defense": round(d_val, 4),
            "powerIndex": power_index,
            "expHomeXg": round(math.exp(mu + home_adv + a_val), 2),
            "expAwayConcede": round(math.exp(mu + d_val), 2),
        }
        team_ratings.append(entry)
        team_map[t] = {"attack": a_val, "defense": d_val}

    team_ratings.sort(key=lambda r: r["powerIndex"], reverse=True)

    return {
        "converged": bool(res.success),
        "matchesUsed": len(matches),
        "teamsCount": n_teams,
        "xiDecay": xi_decay,
        "interceptMu": round(mu, 4),
        "homeAdvantage": round(home_adv, 4),
        "homeAdvantagePct": round((math.exp(home_adv) - 1.0) * 100.0, 1),
        "rho": round(rho, 4),
        "negLogLikelihood": round(float(res.fun), 2),
        "refDate": ref_date,
        "teamRatings": team_ratings,
        "teamMap": team_map,
    }


def predict_from_mle(model: dict[str, Any], home: str, away: str) -> dict[str, Any] | None:
    """
    Predict Dixon-Coles lambdas and all markets for a fixture using fitted MLE parameters.
    """
    tmap = model.get("teamMap", {})
    if home not in tmap or away not in tmap:
        return None
    mu = model["interceptMu"]
    gamma = model["homeAdvantage"]
    rho = model["rho"]
    lh = math.exp(mu + gamma + tmap[home]["attack"] + tmap[away]["defense"])
    la = math.exp(mu + tmap[away]["attack"] + tmap[home]["defense"])
    return dixon_coles_markets(lh, la, rho=rho)


def run_walk_forward_backtest(
    matches: list[dict[str, Any]],
    xi_decay: float = 0.0022,
    min_ev_pct: float = 3.0,
    bankroll_ghs: float = 10000.0,
    kelly_mult: float = 0.25,
) -> dict[str, Any]:
    """
    True Out-of-Sample Walk-Forward Backtest:
    1. Trains Dixon-Coles MLE strictly on the first 60% of chronological matches.
    2. Evaluates on the remaining 40% out-of-sample matches (refitting mid-way).
    3. Measures Log-Loss, 3-way Brier Score, +EV Bet Hit Rate, Flat ROI%, and Quarter-Kelly Equity Curve.
    """
    ordered = sorted(matches, key=lambda m: m["date"])
    n = len(ordered)
    if n < 30:
        raise ValueError("Need at least 30 matches for a walk-forward backtest.")

    split1 = int(n * 0.60)
    split2 = int(n * 0.80)

    model_a = fit_dixon_coles_mle(ordered[:split1], xi_decay=xi_decay)
    model_b = fit_dixon_coles_mle(ordered[:split2], xi_decay=xi_decay)

    log_losses: list[float] = []
    brier_scores: list[float] = []
    equity = bankroll_ghs
    flat_profit = 0.0
    flat_staked = 0.0
    total_bets = 0
    wins = 0
    equity_curve: list[dict[str, Any]] = [{"step": 0, "date": ordered[split1]["date"], "equity": round(equity, 2)}]

    market_stats: dict[str, dict[str, Any]] = {
        "Home Win (1)": {"bets": 0, "wins": 0, "staked": 0.0, "profit": 0.0},
        "Draw (X)": {"bets": 0, "wins": 0, "staked": 0.0, "profit": 0.0},
        "Away Win (2)": {"bets": 0, "wins": 0, "staked": 0.0, "profit": 0.0},
    }

    for idx in range(split1, n):
        m = ordered[idx]
        active_model = model_a if idx < split2 else model_b
        pred = predict_from_mle(active_model, m["home"], m["away"])
        if not pred:
            continue

        ph = pred["markets"]["homeWin"]["prob"]
        pd = pred["markets"]["draw"]["prob"]
        pa = pred["markets"]["awayWin"]["prob"]

        hg, ag = m["homeGoals"], m["awayGoals"]
        y_h = 1.0 if hg > ag else 0.0
        y_d = 1.0 if hg == ag else 0.0
        y_a = 1.0 if hg < ag else 0.0

        actual_p = max(1e-6, ph if y_h else (pd if y_d else pa))
        log_losses.append(-math.log(actual_p))
        brier_scores.append((ph - y_h) ** 2 + (pd - y_d) ** 2 + (pa - y_a) ** 2)

        # Check best +EV 1X2 side
        candidates = [
            ("Home Win (1)", ph, m["oddsHome"], y_h == 1.0),
            ("Draw (X)", pd, m["oddsDraw"], y_d == 1.0),
            ("Away Win (2)", pa, m["oddsAway"], y_a == 1.0),
        ]
        best_side = max(candidates, key=lambda c: (c[1] * c[2] - 1.0))
        label, prob, odds, won = best_side
        ev_pct = (prob * odds - 1.0) * 100.0

        if ev_pct >= min_ev_pct and odds <= 6.5:
            total_bets += 1
            flat_stake = 100.0
            flat_staked += flat_stake

            b = odds - 1.0
            full_k = max(0.0, (b * prob - (1.0 - prob)) / b) if b > 0 else 0.0
            frac_k = min(0.03, full_k * kelly_mult)
            k_stake = max(25.0, equity * frac_k)

            if won:
                wins += 1
                fp = flat_stake * (odds - 1.0)
                flat_profit += fp
                equity += k_stake * (odds - 1.0)
                market_stats[label]["wins"] += 1
                market_stats[label]["profit"] += fp
            else:
                flat_profit -= flat_stake
                equity = max(100.0, equity - k_stake)
                market_stats[label]["profit"] -= flat_stake

            market_stats[label]["bets"] += 1
            market_stats[label]["staked"] += flat_stake

            equity_curve.append(
                {
                    "step": total_bets,
                    "date": m["date"],
                    "match": f"{m['home']} vs {m['away']}",
                    "pick": label,
                    "odds": odds,
                    "evPct": round(ev_pct, 2),
                    "won": won,
                    "equity": round(equity, 2),
                }
            )

    avg_log_loss = sum(log_losses) / max(1, len(log_losses))
    avg_brier = sum(brier_scores) / max(1, len(brier_scores))
    flat_roi = (flat_profit / flat_staked * 100.0) if flat_staked > 0 else 0.0
    kelly_roi = ((equity - bankroll_ghs) / bankroll_ghs * 100.0) if bankroll_ghs > 0 else 0.0
    hit_rate = (wins / total_bets * 100.0) if total_bets > 0 else 0.0

    # Format market breakdown
    breakdown = []
    for k, st in market_stats.items():
        roi_m = (st["profit"] / st["staked"] * 100.0) if st["staked"] > 0 else 0.0
        breakdown.append(
            {
                "market": k,
                "bets": st["bets"],
                "wins": st["wins"],
                "hitRatePct": round((st["wins"] / st["bets"] * 100.0) if st["bets"] else 0.0, 1),
                "roiPct": round(roi_m, 2),
            }
        )

    return {
        "outOfSampleMatches": len(log_losses),
        "trainMatches": split1,
        "logLoss": round(avg_log_loss, 4),
        "brierScore": round(avg_brier, 4),
        "totalBets": total_bets,
        "wins": wins,
        "hitRatePct": round(hit_rate, 1),
        "flatRoiPct": round(flat_roi, 2),
        "kellyStartGhs": round(bankroll_ghs, 2),
        "kellyEndGhs": round(equity, 2),
        "kellyRoiPct": round(kelly_roi, 2),
        "marketBreakdown": breakdown,
        "equityCurve": equity_curve[-50:],
    }
