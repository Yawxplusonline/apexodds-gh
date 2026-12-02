import React, { useCallback, useEffect, useState } from 'react';
import { BookOpenCheck, Camera, CheckCircle2, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { formatGhs } from '../lib/quant';
import type { BetRecord, LedgerSummary } from '../types';

interface MissionLedgerViewProps {
  onToast: (msg: string) => void;
  refreshSignal: number;
}

export const MissionLedgerView: React.FC<MissionLedgerViewProps> = ({ onToast, refreshSignal }) => {
  const [bets, setBets] = useState<BetRecord[]>([]);
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [snapshotting, setSnapshotting] = useState<boolean>(false);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/bets');
      if (res.ok) {
        const data = await res.json();
        setBets(data.bets || []);
        setSummary(data.summary || null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger, refreshSignal]);

  const handleSnapshotClv = async () => {
    setSnapshotting(true);
    try {
      const res = await fetch('/api/v1/bets/snapshot-clv', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setBets(data.bets || []);
        setSummary(data.summary || null);
        onToast(`Snapshotted live sharp closing lines for ${data.updated} open ticket(s).`);
      }
    } finally {
      setSnapshotting(false);
    }
  };

  const settleBet = async (bet: BetRecord, status: 'WON' | 'LOST' | 'VOID' | 'OPEN') => {
    const res = await fetch(`/api/v1/bets/${bet.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = await res.json();
      setSummary(data.summary);
      setBets((prev) => prev.map((b) => (b.id === bet.id ? data.bet : b)));
      onToast(`Bet #${bet.id} settled as ${status} (auto-closing line snapshotted).`);
    }
  };

  const deleteBet = async (id: number) => {
    const res = await fetch(`/api/v1/bets/${id}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      setSummary(data.summary);
      setBets((prev) => prev.filter((b) => b.id !== id));
      onToast(`Removed bet #${id} from Mission Ledger.`);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 font-mono">
          <div className="text-[10px] uppercase text-slate-400">Open Exposure (GHS)</div>
          <div className="text-xl font-bold text-white mt-1">
            {formatGhs(summary?.openExposureGhs || 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{summary?.openCount || 0} active tickets</div>
        </div>

        <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 font-mono">
          <div className="text-[10px] uppercase text-slate-400">Realized P&amp;L (GHS)</div>
          <div
            className={`text-xl font-bold mt-1 ${
              (summary?.realizedPnlGhs || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {(summary?.realizedPnlGhs || 0) >= 0 ? '+' : ''}
            {formatGhs(summary?.realizedPnlGhs || 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            ROI: {(summary?.roiPct || 0).toFixed(2)}% • Win: {(summary?.winRatePct || 0).toFixed(1)}%
          </div>
        </div>

        <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 font-mono">
          <div className="text-[10px] uppercase text-slate-400">Expected EV Profit</div>
          <div className="text-xl font-bold text-sky-400 mt-1">
            +{formatGhs(summary?.expectedProfitGhs || 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Theoretical edge banked</div>
        </div>

        <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 font-mono">
          <div className="text-[10px] uppercase text-slate-400">Average Captured EV</div>
          <div className="text-xl font-bold text-emerald-400 mt-1">
            +{(summary?.avgEvPct || 0).toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Across {summary?.totalBets || 0} tickets</div>
        </div>

        <div className="bg-terminal-card border border-purple-500/30 rounded-xl p-4 font-mono col-span-2 lg:col-span-1">
          <div className="text-[10px] uppercase text-slate-400">Avg CLV / Beat Rate</div>
          <div className="text-xl font-bold text-purple-300 mt-1">
            {(summary?.avgClvPct || 0) >= 0 ? '+' : ''}
            {(summary?.avgClvPct || 0).toFixed(2)}%
          </div>
          <div className="text-[11px] text-emerald-400 mt-0.5">
            Beat Closing Line: {(summary?.beatClvRatePct || 0).toFixed(0)}%
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-terminal-card border border-terminal-border rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-900/80 border-b border-terminal-border flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Persistent GHS Execution Ledger &amp; Auto-CLV Tracker (SQLite)
            </h2>
          </div>
          <button
            onClick={handleSnapshotClv}
            disabled={snapshotting}
            className="px-3 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 text-xs font-mono font-semibold flex items-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5" />
            {snapshotting ? 'Snapshotting...' : 'Snapshot Live Closing Lines (CLV)'}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950/70 border-b border-terminal-border text-[10px] uppercase tracking-wider text-slate-400 font-mono">
                <th className="py-3 px-4">Ticket / Time</th>
                <th className="py-3 px-4">Fixture &amp; Market</th>
                <th className="py-3 px-4">Bookmaker</th>
                <th className="py-3 px-4 text-right">Taken / EV%</th>
                <th className="py-3 px-4 text-right">Closing / CLV%</th>
                <th className="py-3 px-4 text-right">Stake (GHS)</th>
                <th className="py-3 px-4 text-right">P&amp;L (GHS)</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Settle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-terminal-border/70">
              {bets.map((b) => (
                <tr key={b.id} className="hover:bg-terminal-hover transition-colors">
                  <td className="py-3 px-4 font-mono">
                    <div className="font-bold text-slate-200">#{b.id}</div>
                    <div className="text-[10px] text-slate-500">{b.createdAt}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-white">{b.fixture}</div>
                    <div className="text-[11px] text-slate-400">{b.market}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-emerald-300 font-semibold">{b.bookmaker}</td>
                  <td className="py-3 px-4 text-right font-mono">
                    <div className="text-white font-bold">{b.oddsTaken.toFixed(2)}</div>
                    <div className="text-[10px] text-emerald-400">+{b.evPct.toFixed(2)}% EV</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono">
                    <div className="text-slate-300">{b.closingOdds.toFixed(2)}</div>
                    <div className={`text-[10px] font-bold ${b.clvPct >= 0 ? 'text-purple-300' : 'text-rose-400'}`}>
                      {b.clvPct >= 0 ? '+' : ''}
                      {b.clvPct.toFixed(2)}% CLV
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-white font-semibold">
                    {formatGhs(b.stakeGhs)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono font-bold ${
                      b.pnlGhs > 0
                        ? 'text-emerald-400'
                        : b.pnlGhs < 0
                          ? 'text-rose-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {b.pnlGhs > 0 ? '+' : ''}
                    {formatGhs(b.pnlGhs)}
                  </td>
                  <td className="py-3 px-4 text-center font-mono">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        b.status === 'WON'
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : b.status === 'LOST'
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            : b.status === 'VOID'
                              ? 'bg-slate-800 text-slate-300 border-slate-700'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {b.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => settleBet(b, 'WON')}
                        title="Mark Won"
                        className="p-1.5 rounded bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => settleBet(b, 'LOST')}
                        title="Mark Lost"
                        className="p-1.5 rounded bg-rose-500/10 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => settleBet(b, 'VOID')}
                        title="Mark Void"
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteBet(b.id)}
                        title="Delete"
                        className="p-1.5 rounded bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!loading && bets.length === 0 && (
          <div className="py-12 px-4 text-center text-xs text-slate-400">
            No tickets logged yet. Use <span className="font-mono text-emerald-400">Log</span> on any A+ Tip or
            Odds Matrix row to record live GHS executions and track Closing Line Value.
          </div>
        )}
      </div>
    </div>
  );
};
