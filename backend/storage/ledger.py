"""
SQLite persistent Mission Ledger for GHS Bet Execution, Realized P&L & Auto-Closing Line Value (CLV) tracking.
"""

from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class MissionLedger:
    def __init__(self, db_path: Path | None = None) -> None:
        if db_path is not None:
            self.db_path = db_path
        elif os.environ.get("VERCEL"):
            self.db_path = Path("/tmp/apexodds.db")
        else:
            self.db_path = Path(__file__).resolve().parent.parent / "apexodds.db"
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS bets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    created_at TEXT NOT NULL,
                    match_id TEXT NOT NULL,
                    fixture TEXT NOT NULL,
                    league TEXT NOT NULL,
                    market TEXT NOT NULL,
                    bookmaker TEXT NOT NULL,
                    odds_taken REAL NOT NULL,
                    p_true REAL NOT NULL,
                    ev_pct REAL NOT NULL,
                    stake_ghs REAL NOT NULL,
                    closing_odds REAL,
                    status TEXT NOT NULL DEFAULT 'OPEN',
                    pnl_ghs REAL NOT NULL DEFAULT 0.0,
                    notes TEXT DEFAULT ''
                )
                """
            )
            conn.commit()

    def list_bets(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM bets ORDER BY id DESC").fetchall()
        return [self._row_to_dict(r) for r in rows]

    def create_bet(self, payload: dict[str, Any]) -> dict[str, Any]:
        now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S GMT")
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO bets (
                    created_at, match_id, fixture, league, market, bookmaker,
                    odds_taken, p_true, ev_pct, stake_ghs, closing_odds, status, pnl_ghs, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', 0.0, ?)
                """,
                (
                    now,
                    payload["matchId"],
                    payload["fixture"],
                    payload["league"],
                    payload["market"],
                    payload["bookmaker"],
                    float(payload["oddsTaken"]),
                    float(payload["pTrue"]),
                    float(payload["evPct"]),
                    float(payload["stakeGhs"]),
                    float(payload.get("closingOdds") or payload["oddsTaken"]),
                    payload.get("notes", ""),
                ),
            )
            bet_id = cur.lastrowid
            row = conn.execute("SELECT * FROM bets WHERE id = ?", (bet_id,)).fetchone()
            conn.commit()
        return self._row_to_dict(row)

    def update_bet_status(
        self, bet_id: int, status: str, closing_odds: float | None = None
    ) -> dict[str, Any] | None:
        status_upper = status.upper()
        if status_upper not in {"OPEN", "WON", "LOST", "VOID"}:
            raise ValueError("Invalid bet status")

        with self._connect() as conn:
            row = conn.execute("SELECT * FROM bets WHERE id = ?", (bet_id,)).fetchone()
            if not row:
                return None

            stake = float(row["stake_ghs"])
            odds = float(row["odds_taken"])
            c_odds = float(closing_odds) if closing_odds is not None else float(row["closing_odds"] or odds)

            if status_upper == "WON":
                pnl = round(stake * (odds - 1.0), 2)
            elif status_upper == "LOST":
                pnl = round(-stake, 2)
            else:
                pnl = 0.0

            conn.execute(
                "UPDATE bets SET status = ?, pnl_ghs = ?, closing_odds = ? WHERE id = ?",
                (status_upper, pnl, c_odds, bet_id),
            )
            updated = conn.execute("SELECT * FROM bets WHERE id = ?", (bet_id,)).fetchone()
            conn.commit()
        return self._row_to_dict(updated)

    def snapshot_closing_lines(self, closing_odds_by_match: dict[str, float]) -> int:
        """
        Update closing_odds for all OPEN tickets using the latest sharp/fair benchmark prices
        so real Closing Line Value (CLV%) updates automatically before kickoff.
        """
        updated_count = 0
        with self._connect() as conn:
            open_rows = conn.execute("SELECT id, match_id FROM bets WHERE status = 'OPEN'").fetchall()
            for r in open_rows:
                mid = r["match_id"]
                if mid in closing_odds_by_match and closing_odds_by_match[mid] > 1.01:
                    conn.execute(
                        "UPDATE bets SET closing_odds = ? WHERE id = ?",
                        (round(float(closing_odds_by_match[mid]), 3), int(r["id"])),
                    )
                    updated_count += 1
            conn.commit()
        return updated_count

    def delete_bet(self, bet_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM bets WHERE id = ?", (bet_id,))
            conn.commit()
            return cur.rowcount > 0

    def summary(self) -> dict[str, Any]:
        bets = self.list_bets()
        total = len(bets)
        open_bets = [b for b in bets if b["status"] == "OPEN"]
        settled = [b for b in bets if b["status"] in ("WON", "LOST")]
        open_exposure = sum(b["stakeGhs"] for b in open_bets)
        realized_pnl = sum(b["pnlGhs"] for b in settled)
        staked_settled = sum(b["stakeGhs"] for b in settled)
        expected_profit = sum(b["stakeGhs"] * (b["evPct"] / 100.0) for b in bets)
        avg_ev = (sum(b["evPct"] for b in bets) / total) if total else 0.0
        avg_clv = (sum(b["clvPct"] for b in bets) / total) if total else 0.0
        beat_clv = sum(1 for b in bets if b["clvPct"] > 0)
        beat_clv_rate = (beat_clv / total * 100.0) if total else 0.0
        roi = (realized_pnl / staked_settled * 100.0) if staked_settled > 0 else 0.0
        wins = sum(1 for b in settled if b["status"] == "WON")
        win_rate = (wins / len(settled) * 100.0) if settled else 0.0

        return {
            "totalBets": total,
            "openCount": len(open_bets),
            "settledCount": len(settled),
            "openExposureGhs": round(open_exposure, 2),
            "realizedPnlGhs": round(realized_pnl, 2),
            "expectedProfitGhs": round(expected_profit, 2),
            "avgEvPct": round(avg_ev, 2),
            "avgClvPct": round(avg_clv, 2),
            "beatClvRatePct": round(beat_clv_rate, 1),
            "roiPct": round(roi, 2),
            "winRatePct": round(win_rate, 1),
        }

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
        odds_taken = float(row["odds_taken"])
        closing_odds = float(row["closing_odds"] or odds_taken)
        clv_pct = ((odds_taken / max(closing_odds, 1.01)) - 1.0) * 100.0
        return {
            "id": int(row["id"]),
            "createdAt": row["created_at"],
            "matchId": row["match_id"],
            "fixture": row["fixture"],
            "league": row["league"],
            "market": row["market"],
            "bookmaker": row["bookmaker"],
            "oddsTaken": round(odds_taken, 2),
            "pTrue": round(float(row["p_true"]), 4),
            "evPct": round(float(row["ev_pct"]), 2),
            "stakeGhs": round(float(row["stake_ghs"]), 2),
            "closingOdds": round(closing_odds, 3),
            "clvPct": round(clv_pct, 2),
            "status": row["status"],
            "pnlGhs": round(float(row["pnl_ghs"]), 2),
            "notes": row["notes"] or "",
        }
