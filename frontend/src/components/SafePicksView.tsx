import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Layers,
  Plus,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatGhs } from '../lib/quant';
import type { SafePick, SafePicksBundle } from '../types';

interface SafePicksViewProps {
  safePicks: SafePicksBundle | null;
  onLogBet: (payload: {
    matchId: string;
    fixture: string;
    league: string;
    market: string;
    bookmaker: string;
    oddsTaken: number;
    pTrue: number;
    evPct: number;
    stakeGhs: number;
    closingOdds: number;
  }) => Promise<void>;
  onToast: (msg: string) => void;
}

export const SafePicksView: React.FC<SafePicksViewProps> = ({
  safePicks,
  onLogBet,
  onToast,
}) => {
  const [scope, setScope] = useState<'TODAY' | 'ALL'>('TODAY');
  const [marketFilter, setMarketFilter] = useState<string>('ALL');
  const [minProb, setMinProb] = useState<number>(68);
  const [accaIds, setAccaIds] = useState<string[]>([]);
  const [accaStake, setAccaStake] = useState<number>(200);
  const [copied, setCopied] = useState<boolean>(false);

  const allPicks = safePicks?.picks || [];

  const filteredPicks = useMemo(() => {
    return allPicks.filter((p) => {
      if (scope === 'TODAY' && !p.isToday) return false;
      if (marketFilter !== 'ALL' && p.marketType !== marketFilter) return false;
      if (p.winProbPct < minProb) return false;
      return true;
    });
  }, [allPicks, scope, marketFilter, minProb]);

  const accaLegs = useMemo(() => {
    if (accaIds.length === 0) {
      return safePicks?.autoAcca?.legs || [];
    }
    return accaIds
      .map((id) => allPicks.find((p) => p.matchId === id))
      .filter((x): x is SafePick => Boolean(x));
  }, [accaIds, allPicks, safePicks]);

  const accaStats = useMemo(() => {
    if (accaLegs.length === 0) {
      return { odds: 0, winProbPct: 0, payout: 0, profit: 0, evPct: 0 };
    }
    let odds = 1.0;
    let prob = 1.0;
    for (const leg of accaLegs) {
      odds *= leg.odds;
      prob *= leg.winProbPct / 100.0;
    }
    const stake = Math.max(10, accaStake || 100);
    const payout = stake * odds;
    return {
      odds: Number(odds.toFixed(2)),
      winProbPct: Number((prob * 100).toFixed(1)),
      payout: Number(payout.toFixed(2)),
      profit: Number((payout - stake).toFixed(2)),
      evPct: Number(((prob * odds - 1) * 100).toFixed(2)),
    };
  }, [accaLegs, accaStake]);

  const toggleLeg = (matchId: string) => {
    setAccaIds((prev) => {
      const base = prev.length === 0 ? (safePicks?.autoAcca?.legs || []).map((l) => l.matchId) : prev;
      if (base.includes(matchId)) {
        return base.filter((id) => id !== matchId);
      }
      if (base.length >= 5) {
        onToast('Keep accumulators to 2–5 legs max to protect your win rate.');
        return base;
      }
      return [...base, matchId];
    });
  };

  const handleAutoBuild = (count: number) => {
    const pool = filteredPicks.length >= count ? filteredPicks : allPicks;
    const chosen = pool.slice(0, count).map((p) => p.matchId);
    setAccaIds(chosen);
    onToast(`Auto-built top ${chosen.length}-leg Football.com GH safe acca.`);
  };

  const handleCopySlip = async () => {
    const text = accaLegs
      .map((l) => `ID #${l.gameId} | ${l.fixture} — ${l.market} @ ${l.odds.toFixed(2)} (${l.winProbPct}% win prob)`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(
        `Football.com GH ${accaLegs.length}-Leg Safe Slip (Combined ${accaStats.odds.toFixed(2)} | True Win ${accaStats.winProbPct}%):\n${text}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onToast('Copied Football.com GH Game IDs slip to clipboard.');
    } catch {
      onToast('Could not access clipboard.');
    }
  };

  const handleLogAcca = async () => {
    if (accaLegs.length === 0) return;
    const label =
      accaLegs.length === 1
        ? accaLegs[0].fixture
        : `${accaLegs.length}-Leg Football.com GH Safe Acca (${accaLegs.map((l) => `#${l.gameId}`).join(', ')})`;
    const mkt =
      accaLegs.length === 1
        ? accaLegs[0].market
        : accaLegs.map((l) => `${l.fixture.split(' vs ')[0]}: ${l.marketType}`).join(' + ');

    await onLogBet({
      matchId: accaLegs[0].matchId,
      fixture: label,
      league: 'Football.com GH Safe Slip',
      market: mkt,
      bookmaker: 'Football.com GH',
      oddsTaken: accaStats.odds,
      pTrue: Math.max(0.05, Math.min(0.95, accaStats.winProbPct / 100)),
      evPct: accaStats.evPct,
      stakeGhs: Math.max(10, accaStake || 100),
      closingOdds: Number((1 / Math.max(0.05, accaStats.winProbPct / 100)).toFixed(2)),
    });
  };

  const tierStyle = (tier: SafePick['tier']) => {
    if (tier === 'SAFE A+') return 'bg-emerald-500 text-slate-950 font-extrabold';
    if (tier === 'SAFE A') return 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-bold';
    return 'bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold';
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* LEFT 8 COLS: HIGH WIN-RATE SAFE PICKS BOARD */}
      <div className="xl:col-span-8 space-y-4">
        <div className="bg-terminal-card border border-emerald-500/30 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h2 className="text-base font-bold text-white">
                  Football.com GH High Win-Rate Safe Picks (Double Chance, Over 1.5 &amp; Favorites)
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Scans today&apos;s live Football.com GH slate for plays with{' '}
                <strong className="text-emerald-300">≥ 68%–88% true win probability</strong> (Shin/Power de-vigged + real Dixon-Coles MLE) and low bookmaker vig.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-xs font-bold self-start shrink-0">
              {safePicks?.todaySafeCount || 0} SAFE TODAY / {safePicks?.totalSafePicks || 0} TOTAL
            </span>
          </div>

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setScope('TODAY')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  scope === 'TODAY'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'bg-slate-900 text-slate-300 border border-slate-800'
                }`}
              >
                🔥 Today Only ({safePicks?.todaySafeCount || 0})
              </button>
              <button
                onClick={() => setScope('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  scope === 'ALL'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'bg-slate-900 text-slate-300 border border-slate-800'
                }`}
              >
                All Upcoming ({safePicks?.totalSafePicks || 0})
              </button>

              {['ALL', 'Double Chance', 'Over 1.5 Goals', '1X2 Favorite'].map((mt) => (
                <button
                  key={mt}
                  onClick={() => setMarketFilter(mt)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono ${
                    marketFilter === mt
                      ? 'bg-sky-500 text-slate-950 font-bold'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                  }`}
                >
                  {mt === 'ALL' ? 'All Markets' : mt}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-slate-400">Min Win %:</span>
              <input
                type="range"
                min={68}
                max={85}
                step={1}
                value={minProb}
                onChange={(e) => setMinProb(parseInt(e.target.value, 10))}
                className="w-20"
              />
              <span className="text-emerald-400 font-bold">{minProb}%+</span>
            </div>
          </div>
        </div>

        {/* Safe Picks List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredPicks.map((p) => {
            const inAcca = accaLegs.some((l) => l.matchId === p.matchId);
            return (
              <div
                key={p.matchId}
                className={`bg-terminal-card rounded-xl p-3.5 border transition-all space-y-2.5 ${
                  inAcca ? 'border-emerald-500/70 bg-emerald-950/15' : 'border-terminal-border hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${tierStyle(p.tier)}`}>
                        {p.tier} • {p.winProbPct}% WIN
                      </span>
                      {p.isToday && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                          TODAY
                        </span>
                      )}
                      {p.mleReal && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                          REAL MLE
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-white leading-snug">{p.fixture}</h3>
                    <div className="text-[10px] font-mono text-slate-400">
                      {p.league} • {p.kickoff} • <span className="text-emerald-400">ID #{p.gameId}</span>
                    </div>
                  </div>

                  <div className="text-right font-mono shrink-0">
                    <div className="text-base font-extrabold text-emerald-400">@ {p.odds.toFixed(2)}</div>
                    <div className="text-[10px] text-slate-400">Sharp {p.sharpProbPct}%</div>
                  </div>
                </div>

                <div className="bg-slate-950/90 border border-slate-800/80 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-500">{p.marketType}</div>
                    <div className="text-xs font-semibold text-white">{p.market}</div>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-bold ${
                      p.evPct >= 0 ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {p.evPct >= 0 ? '+' : ''}
                    {p.evPct.toFixed(1)}% EV
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => toggleLeg(p.matchId)}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 ${
                      inAcca
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700'
                    }`}
                  >
                    {inAcca ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    {inAcca ? 'In Acca Slip' : 'Add to Acca'}
                  </button>

                  {p.url && (
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-1.5 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-[11px] font-mono font-bold"
                    >
                      Football.com ↗
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {filteredPicks.length === 0 && (
          <div className="bg-terminal-card border border-terminal-border rounded-xl p-10 text-center text-xs text-slate-400">
            Lower the Min Win % slider or switch to &quot;All Upcoming&quot; to view more safe Football.com GH picks.
          </div>
        )}
      </div>

      {/* RIGHT 4 COLS: INTERACTIVE FOOTBALL.COM GH ACCUMULATOR BUILDER */}
      <div className="xl:col-span-4 space-y-4">
        <div className="bg-terminal-card border border-amber-500/40 rounded-xl p-4 space-y-4 sticky top-20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Football.com GH Safe Acca Slip
              </h3>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
              {accaLegs.length} LEGS
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                onClick={() => handleAutoBuild(n)}
                className="flex-1 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-emerald-300 flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3 h-3" /> Best {n}-Leg
              </button>
            ))}
          </div>

          {/* Selected Legs */}
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {accaLegs.map((leg) => (
              <div
                key={leg.matchId}
                className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{leg.fixture}</div>
                  <div className="text-[11px] text-emerald-300">{leg.market}</div>
                  <div className="text-[10px] font-mono text-slate-500">
                    ID #{leg.gameId} • {leg.winProbPct}% win prob
                  </div>
                </div>
                <div className="text-right font-mono shrink-0 flex flex-col items-end gap-1">
                  <span className="font-bold text-white">@ {leg.odds.toFixed(2)}</span>
                  <button
                    onClick={() => toggleLeg(leg.matchId)}
                    className="text-slate-500 hover:text-rose-400"
                    title="Remove leg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Stake & Honest Combined Probability Math */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5 font-mono text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Your Stake (GHS):</span>
              <div className="relative">
                <span className="absolute left-2.5 top-1 text-emerald-400">₵</span>
                <input
                  type="number"
                  min={10}
                  step={50}
                  value={accaStake}
                  onChange={(e) => setAccaStake(parseFloat(e.target.value) || 100)}
                  className="w-28 pl-6 pr-2 py-1 bg-slate-900 border border-slate-700 rounded text-white font-bold text-right"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-400">Combined Football.com Odds:</span>
              <span className="text-base font-extrabold text-emerald-400">{accaStats.odds.toFixed(2)}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-400">Honest Combined Win Rate:</span>
              <span
                className={`font-bold ${
                  accaStats.winProbPct >= 50 ? 'text-sky-400' : 'text-amber-300'
                }`}
              >
                {accaStats.winProbPct.toFixed(1)}%
              </span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <span className="text-slate-300 font-semibold">Potential Return:</span>
              <span className="text-base font-bold text-white">{formatGhs(accaStats.payout)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleCopySlip}
              disabled={accaLegs.length === 0}
              className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy Game IDs'}
            </button>
            <button
              onClick={handleLogAcca}
              disabled={accaLegs.length === 0}
              className="py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Log to Ledger
            </button>
          </div>

          <p className="text-[10px] text-slate-500 leading-relaxed">
            Honest quant rule: each extra leg multiplies odds <em>and</em> multiplies risk (e.g., three 80% legs have a 51.2% combined win rate). Stick to <strong>2–3 legs</strong> for best consistency.
          </p>
        </div>
      </div>
    </div>
  );
};
