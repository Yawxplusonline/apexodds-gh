import React, { useMemo, useState } from 'react';
import { Award, BellRing, CheckCircle2, ExternalLink, PlusCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { formatGhs } from '../lib/quant';
import type { ConsensusTip, TipsBundle } from '../types';

interface TipsEngineViewProps {
  tipsBundle: TipsBundle | null;
  bankroll: number;
  kellyMultiplier: number;
  onOpenMatch: (matchId: string) => void;
  onLogTip: (tip: ConsensusTip, stakeGhs: number) => Promise<void>;
  onPushAlert: (matchId: string) => Promise<void>;
}

export const TipsEngineView: React.FC<TipsEngineViewProps> = ({
  tipsBundle,
  bankroll,
  kellyMultiplier,
  onOpenMatch,
  onLogTip,
  onPushAlert,
}) => {
  const [gradeFilter, setGradeFilter] = useState<'ALL_QUALIFIED' | 'A+'>('ALL_QUALIFIED');
  const [maxSlatePct, setMaxSlatePct] = useState<number>(15.0);
  const [pushingId, setPushingId] = useState<string | null>(null);

  // Dynamically scale correlated slate stakes for TODAY's qualified A+ (80+) and A (68+) tips
  const scaled = useMemo(() => {
    const rawTips = (tipsBundle?.tips || []).filter(
      (t) => Boolean(t.isToday) && (t.grade === 'A+' || t.grade === 'A')
    );
    const kellyRatio = kellyMultiplier / 0.25;

    const recalced = rawTips.map((t) => {
      const scaledSinglePct = Math.min(3.0, t.rawKellyPct * kellyRatio);
      return { ...t, scaledSinglePct };
    });

    const totalRawPct = recalced.reduce((s, t) => s + t.scaledSinglePct, 0);
    const scaleFactor = totalRawPct > maxSlatePct && totalRawPct > 0 ? maxSlatePct / totalRawPct : 1.0;

    const finalTips = recalced.map((t) => {
      const adjPct = Number((t.scaledSinglePct * scaleFactor).toFixed(2));
      return {
        ...t,
        slateStakePct: adjPct,
        slateStakeGhs: Number(((adjPct / 100) * bankroll).toFixed(2)),
      };
    });

    const totalActionableGhs = finalTips.reduce((s, t) => s + t.slateStakeGhs, 0);

    return { finalTips, scaleFactor, totalRawPct, totalActionableGhs };
  }, [tipsBundle, bankroll, kellyMultiplier, maxSlatePct]);

  const todayAPlusCount = useMemo(
    () => scaled.finalTips.filter((t) => t.grade === 'A+').length,
    [scaled.finalTips]
  );

  const todayACount = useMemo(
    () => scaled.finalTips.filter((t) => t.grade === 'A').length,
    [scaled.finalTips]
  );

  const todayTotalCount = useMemo(
    () => (tipsBundle?.tips || []).filter((t) => Boolean(t.isToday)).length,
    [tipsBundle]
  );

  const closestTodayContenders = useMemo(() => {
    return (tipsBundle?.tips || [])
      .filter((t) => Boolean(t.isToday) && t.grade !== 'A+' && t.grade !== 'A')
      .sort((a, b) => b.score - a.score || b.evPct - a.evPct)
      .slice(0, 3);
  }, [tipsBundle]);

  const visibleTips = useMemo(() => {
    return scaled.finalTips.filter((t) => {
      if (gradeFilter === 'A+') return t.grade === 'A+';
      return true;
    });
  }, [scaled.finalTips, gradeFilter]);

  const handlePush = async (matchId: string) => {
    setPushingId(matchId);
    try {
      await onPushAlert(matchId);
    } finally {
      setPushingId(null);
    }
  };

  const gradeBadge = (grade: ConsensusTip['grade']) => {
    if (grade === 'A+') {
      return 'bg-emerald-500 text-slate-950 font-extrabold shadow-lg shadow-emerald-950/60';
    }
    if (grade === 'A') {
      return 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-bold';
    }
    if (grade === 'B') {
      return 'bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold';
    }
    return 'bg-slate-800 text-slate-400 border border-slate-700';
  };

  return (
    <div className="space-y-5">
      {/* TOP CONSENSUS HEADER & CORRELATED SLATE KELLY BAR */}
      <div className="bg-terminal-card border border-emerald-500/30 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Award className="w-5 h-5 text-emerald-400" />
              <h2 className="text-base font-bold text-white">
                Multi-Signal A+ Consensus Tip Sheet &amp; Correlated Slate Kelly
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                5-PILLAR QUANT FILTER
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Grades every match 0–100 across Fitted Dixon-Coles MLE, Power/Shin De-Vigged Sharp Consensus, Active Steam, XI Gate/Spine, and GCG Liquidity — auto-scaling stakes to protect matchday bankroll.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[10px] text-slate-400">Max Slate Cap</div>
              <div className="flex items-center gap-2 mt-0.5">
                <input
                  type="range"
                  min={5}
                  max={30}
                  step={1}
                  value={maxSlatePct}
                  onChange={(e) => setMaxSlatePct(parseFloat(e.target.value))}
                  className="w-24"
                />
                <span className="text-emerald-400 font-bold">{maxSlatePct}%</span>
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[10px] text-slate-400">A+/A Slate Allocation</div>
              <div className="text-sm font-bold text-white mt-0.5">
                {formatGhs(scaled.totalActionableGhs)}{' '}
                <span className="text-[10px] text-emerald-400">
                  ({(scaled.scaleFactor * 100).toFixed(0)}% scale)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Grade Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL_QUALIFIED' as const, label: `🏆 Today's Qualified (A+ & A: ${scaled.finalTips.length})` },
              { id: 'A+' as const, label: `A+ Elite Only (${todayAPlusCount})` },
            ].map((pill) => (
              <button
                key={pill.id}
                onClick={() => setGradeFilter(pill.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  gradeFilter === pill.id
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-emerald-400 font-bold">TODAY A+: {todayAPlusCount}</span>
            <span className="text-sky-400 font-bold">TODAY A: {todayACount}</span>
            <span className="text-slate-400">SCANNED TODAY: {todayTotalCount}</span>
          </div>
        </div>
      </div>

      {/* TIP CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visibleTips.map((tip) => (
          <div
            key={tip.matchId}
            className={`bg-terminal-card rounded-xl p-4 border transition-all space-y-3.5 ${
              tip.grade === 'A+'
                ? 'border-emerald-500/60 shadow-lg shadow-emerald-950/40'
                : tip.grade === 'A'
                  ? 'border-sky-500/40'
                  : 'border-terminal-border'
            }`}
          >
            {/* Card Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <span className={`px-2 py-0.5 rounded text-xs font-mono ${gradeBadge(tip.grade)}`}>
                    {tip.grade} • {tip.score}/100
                  </span>
                  {tip.isToday && (
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                      TODAY
                    </span>
                  )}
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                    {tip.league}
                  </span>
                  {tip.mleCalibrated && (
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                        tip.mleSourceReal
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 font-bold'
                          : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                      }`}
                    >
                      {tip.mleSourceReal ? 'REAL MLE' : 'MLE Fitted'}
                    </span>
                  )}
                  {tip.liveMarketSource && tip.liveMarketSource.startsWith('LIVE') && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/40 font-bold">
                      {tip.footballCom ? `LIVE FOOTBALL.COM • ID ${tip.footballCom.gameId}` : 'LIVE SHIN ODDS'}
                    </span>
                  )}
                  {tip.xiVerified && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                      <ShieldCheck className="w-3 h-3" /> XI Gate
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-white">{tip.fixture}</h3>
                <div className="text-[11px] font-mono text-slate-400">
                  {tip.kickoff} • {tip.venue}
                </div>
              </div>

              <div className="text-right font-mono shrink-0">
                <div className="text-lg font-extrabold text-emerald-400">
                  {tip.evPct >= 0 ? '+' : ''}
                  {tip.evPct.toFixed(2)}% EV
                </div>
                <div className="text-[11px] text-slate-300 font-semibold">
                  {tip.bookmaker} @ <span className="text-white">{tip.odds.toFixed(2)}</span>
                </div>
                <div className="text-[10px] text-slate-500">Fair: {tip.fairOdds.toFixed(2)}</div>
              </div>
            </div>

            {/* Market + Stake Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-950/90 border border-slate-800/80 rounded-lg p-3">
              <div>
                <div className="text-[10px] font-mono uppercase text-slate-500">Recommended Pick</div>
                <div className="text-xs font-bold text-white mt-0.5">{tip.market}</div>
                <div className="text-[10px] font-mono text-sky-400 mt-0.5">
                  P_true {(tip.pTrue * 100).toFixed(1)}% • Sharp De-Vig {(tip.sharpDevigProb * 100).toFixed(1)}% (k={tip.powerK.toFixed(2)})
                </div>
              </div>
              <div className="sm:text-right font-mono">
                <div className="text-[10px] uppercase text-slate-500">Slate-Adjusted Kelly Stake</div>
                <div className="text-base font-bold text-emerald-400 mt-0.5">
                  {formatGhs(tip.slateStakeGhs)}
                </div>
                <div className="text-[10px] text-slate-400">
                  {tip.slateStakePct.toFixed(2)}% of bankroll (raw {tip.rawKellyPct.toFixed(2)}%)
                </div>
              </div>
            </div>

            {/* Live Football.com GH Multi-Market Quote Strip */}
            {tip.footballCom?.markets && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 rounded-lg bg-emerald-950/35 border border-emerald-500/25 font-mono text-[10px] text-slate-300">
                <span className="text-emerald-400 font-bold">FOOTBALL.COM GH LIVE:</span>
                {tip.footballCom.markets['1x2']?.home && (
                  <span>
                    1X2:{' '}
                    <strong className="text-white">
                      {tip.footballCom.markets['1x2'].home.toFixed(2)} /{' '}
                      {(tip.footballCom.markets['1x2'].draw || 0).toFixed(2)} /{' '}
                      {(tip.footballCom.markets['1x2'].away || 0).toFixed(2)}
                    </strong>
                  </span>
                )}
                {tip.footballCom.markets.ou25?.over && (
                  <span>
                    O/U 2.5:{' '}
                    <strong className="text-sky-300">
                      {tip.footballCom.markets.ou25.over.toFixed(2)} /{' '}
                      {(tip.footballCom.markets.ou25.under || 0).toFixed(2)}
                    </strong>
                  </span>
                )}
                {tip.footballCom.markets.btts?.yes && (
                  <span>
                    GG/NG:{' '}
                    <strong className="text-amber-300">
                      {tip.footballCom.markets.btts.yes.toFixed(2)} /{' '}
                      {(tip.footballCom.markets.btts.no || 0).toFixed(2)}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {/* 5-Signal Mini Bars */}
            <div className="grid grid-cols-5 gap-1.5 text-[10px] font-mono">
              {[
                { label: 'Model', val: tip.signals.modelEdge, max: 30, color: 'bg-emerald-500' },
                { label: 'Sharp', val: tip.signals.sharpConsensus, max: 25, color: 'bg-sky-500' },
                { label: 'Steam', val: tip.signals.steamConfirm, max: 20, color: 'bg-amber-500' },
                { label: 'XI/Spine', val: tip.signals.lineupSpine, max: 15, color: 'bg-purple-500' },
                { label: 'GCG Liq', val: tip.signals.liquidity, max: 10, color: 'bg-teal-500' },
              ].map((sig) => (
                <div key={sig.label} className="bg-slate-950 border border-slate-800/70 rounded p-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>{sig.label}</span>
                    <span className="text-slate-200 font-bold">{sig.val}</span>
                  </div>
                  <div className="w-full h-1 bg-slate-800 rounded-full mt-1 overflow-hidden">
                    <div
                      className={`h-full ${sig.color}`}
                      style={{ width: `${Math.min(100, (sig.val / sig.max) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Quant Rationale Bullets */}
            <ul className="space-y-1 text-[11px] text-slate-300">
              {tip.rationale.map((line, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <Sparkles className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
              <button
                onClick={() => void onLogTip(tip, Math.max(10, tip.slateStakeGhs || 100))}
                className="flex-1 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors flex items-center justify-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Log {formatGhs(Math.max(10, tip.slateStakeGhs || 100))}
              </button>

              <button
                onClick={() => void handlePush(tip.matchId)}
                disabled={pushingId === tip.matchId}
                className="px-3 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 font-semibold text-xs transition-colors flex items-center gap-1.5"
                title="Dispatch this tip immediately to Telegram / Discord webhook"
              >
                <BellRing className="w-3.5 h-3.5" />
                {pushingId === tip.matchId ? 'Pushing...' : 'Push Alert'}
              </button>

              {tip.footballCom?.url && (
                <a
                  href={tip.footballCom.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 font-bold text-xs transition-colors flex items-center gap-1"
                  title="Open this exact fixture on Football.com GH"
                >
                  Bet on Football.com ↗
                </a>
              )}

              <button
                onClick={() => onOpenMatch(tip.matchId)}
                className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-mono flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                1,940 Books
              </button>
            </div>
          </div>
        ))}
      </div>

      {visibleTips.length === 0 && (
        <div className="bg-terminal-card border border-terminal-border rounded-xl p-6 space-y-4">
          <div className="text-center text-xs text-slate-400 space-y-1.5">
            <CheckCircle2 className="w-6 h-6 text-slate-500 mx-auto" />
            <div className="text-sm font-bold text-white">
              0 today games currently qualify for {gradeFilter === 'A+' ? 'A+ Elite (80+)' : 'A+ / A Consensus Tips (68+)'}
            </div>
            <div>
              Scanned <strong>{todayTotalCount}</strong> fixtures kicking off today. Tips only appear here once verified Dixon-Coles / sharp consensus reaches ≥ 68 score.
            </div>
          </div>

          {closestTodayContenders.length > 0 && (
            <div className="border-t border-slate-800 pt-4 space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Closest Today Contenders (Watchlist Only — Below 68-pt A-Grade Threshold)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {closestTodayContenders.map((c) => (
                  <div
                    key={c.matchId}
                    onClick={() => onOpenMatch(c.matchId)}
                    className="bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl p-3 cursor-pointer transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-bold">
                        {c.grade} {c.score}/100
                      </span>
                      <span className={c.evPct >= 0 ? 'text-emerald-400' : 'text-slate-400'}>
                        {c.evPct >= 0 ? '+' : ''}
                        {c.evPct.toFixed(1)}% EV
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white truncate">{c.fixture}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {c.market} • {c.bookmaker} @ {c.odds.toFixed(2)} • {c.kickoff}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
