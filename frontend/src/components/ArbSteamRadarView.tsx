import React, { useMemo, useState } from 'react';
import { Flame, ArrowRightLeft, ShieldCheck, Zap, ExternalLink } from 'lucide-react';
import { formatGhs } from '../lib/quant';
import type { ArbitrageOpportunity, SteamAlert } from '../types';

interface ArbSteamRadarViewProps {
  arbitrage: ArbitrageOpportunity[];
  steamAlerts: SteamAlert[];
  onOpenMatch: (matchId: string) => void;
}

export const ArbSteamRadarView: React.FC<ArbSteamRadarViewProps> = ({
  arbitrage,
  steamAlerts,
  onOpenMatch,
}) => {
  const [arbStakeGhs, setArbStakeGhs] = useState<number>(1000);

  const scaledArbs = useMemo(() => {
    const stake = Math.max(50, arbStakeGhs || 1000);
    return arbitrage.map((a) => {
      const invSum = 1 / a.sideA.odds + 1 / a.sideB.odds;
      const stakeA = stake * (1 / a.sideA.odds / invSum);
      const stakeB = stake * (1 / a.sideB.odds / invSum);
      const payout = stakeA * a.sideA.odds;
      const profit = payout - stake;
      return {
        ...a,
        totalStakeGhs: stake,
        sideA: { ...a.sideA, stakeGhs: stakeA },
        sideB: { ...a.sideB, stakeGhs: stakeB },
        guaranteedPayoutGhs: payout,
        guaranteedProfitGhs: profit,
      };
    });
  }, [arbitrage, arbStakeGhs]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* LEFT 7 COLS: GUARANTEED 2-WAY ARBITRAGE SCANNER */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-terminal-card border border-emerald-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Live Cross-Book Guaranteed Arbitrage Radar
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                {scaledArbs.length} ACTIVE SUREBETS
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Pairing lagging Ghana GCG-licensed lines against sharp global exchange lay/opposite markets.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label className="text-[11px] font-mono text-slate-400">Arb Stake:</label>
            <div className="relative">
              <span className="absolute left-2.5 top-1.5 text-xs font-mono text-emerald-400">₵</span>
              <input
                type="number"
                min={50}
                step={100}
                value={arbStakeGhs}
                onChange={(e) => setArbStakeGhs(parseFloat(e.target.value) || 1000)}
                className="w-28 pl-6 pr-2 py-1 bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none rounded-lg font-mono text-xs text-white"
              />
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {scaledArbs.length === 0 ? (
            <div className="bg-terminal-card border border-terminal-border rounded-xl p-10 text-center text-xs text-slate-400">
              Scanning 1,940 books in real time for 2-way cross-book margin inversions (&lt; 100% hold)...
            </div>
          ) : (
            scaledArbs.map((arb) => (
              <div
                key={arb.id}
                className="bg-terminal-card border border-terminal-border hover:border-emerald-500/40 rounded-xl p-4 transition-all space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-900 text-sky-300 border border-slate-800">
                        {arb.league}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">{arb.kickoff}</span>
                      {arb.xiVerified && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                          <ShieldCheck className="w-3 h-3" /> XI Gate
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-white mt-1">{arb.fixture}</h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-right font-mono">
                      <div className="text-base font-bold text-emerald-400">+{arb.roiPct.toFixed(2)}% ROI</div>
                      <div className="text-[10px] text-slate-400">
                        Risk-Free Profit: <span className="text-emerald-300 font-semibold">{formatGhs(arb.guaranteedProfitGhs)}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => onOpenMatch(arb.matchId)}
                      className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                      title="Inspect all 1,940 books"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Split legs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase">
                      <span className="text-emerald-300 font-semibold">LEG A • {arb.sideA.book} (GCG)</span>
                      <span className="text-slate-400">Hold {arb.marginSum}%</span>
                    </div>
                    <div className="text-xs text-slate-200 mt-1 truncate">{arb.sideA.label}</div>
                    <div className="flex items-baseline justify-between mt-2 font-mono">
                      <span className="text-base font-bold text-emerald-400">@ {arb.sideA.odds.toFixed(2)}</span>
                      <span className="text-xs text-white font-semibold">
                        Stake {formatGhs(arb.sideA.stakeGhs)}
                      </span>
                    </div>
                  </div>

                  <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg p-3">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase">
                      <span className="text-purple-300 font-semibold">LEG B • {arb.sideB.book}</span>
                      <span className="text-slate-400">Sharp Hedge</span>
                    </div>
                    <div className="text-xs text-slate-200 mt-1 truncate">{arb.sideB.label}</div>
                    <div className="flex items-baseline justify-between mt-2 font-mono">
                      <span className="text-base font-bold text-purple-300">@ {arb.sideB.odds.toFixed(2)}</span>
                      <span className="text-xs text-white font-semibold">
                        Stake {formatGhs(arb.sideB.stakeGhs)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* RIGHT 5 COLS: REAL-TIME STEAM MOVE & GCG LAG FEED */}
      <div className="xl:col-span-5 space-y-4">
        <div className="bg-terminal-card border border-amber-500/30 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Sharp Steam &amp; GCG Lag Feed
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-amber-300">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse-dot" />
              LIVE STREAM ({steamAlerts.length})
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Fires immediately when Pinnacle, Betfair, or Polymarket drops while Ghanaian books hold stale prices.
          </p>
        </div>

        <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
          {steamAlerts.map((alert) => (
            <div
              key={alert.id}
              onClick={() => onOpenMatch(alert.matchId)}
              className="bg-terminal-card border border-terminal-border hover:border-amber-500/40 rounded-xl p-3.5 cursor-pointer transition-all space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <Zap className="w-3 h-3" /> {alert.tag}
                </span>
                <span className="text-[10px] font-mono text-slate-500">{alert.timestamp}</span>
              </div>

              <div>
                <div className="text-xs font-bold text-white">{alert.fixture}</div>
                <div className="text-[11px] text-slate-400">{alert.market}</div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-xs">
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
                  <div className="text-[10px] text-slate-500">{alert.sharpBook} Steam</div>
                  <div className="text-rose-400 font-bold">
                    {alert.sharpOld.toFixed(2)} → {alert.sharpNew.toFixed(2)}{' '}
                    <span className="text-[10px]">(-{alert.sharpDeltaPct}%)</span>
                  </div>
                </div>

                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2">
                  <div className="text-[10px] text-emerald-300">{alert.laggingBook} Stale</div>
                  <div className="text-emerald-400 font-bold">
                    {alert.laggingOdds.toFixed(2)}{' '}
                    <span className="text-[10px] text-white">(+{alert.evPct.toFixed(1)}% EV)</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
