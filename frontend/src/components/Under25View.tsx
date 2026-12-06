import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  Copy,
  ExternalLink,
  PlusCircle,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { playAlertPing } from '../lib/audio';
import { formatGhs } from '../lib/quant';
import type { Under25Bundle, Under25Pick } from '../types';

interface Under25ViewProps {
  under25Bundle: Under25Bundle | null;
  bankroll: number;
  kellyMultiplier: number;
  onOpenMatch: (matchId: string) => void;
  onLogUnder25: (pick: Under25Pick, stakeGhs: number) => Promise<void>;
  onPushAlert: (matchId: string) => Promise<void>;
  onToast: (msg: string) => void;
}

export const Under25View: React.FC<Under25ViewProps> = ({
  under25Bundle,
  bankroll,
  kellyMultiplier,
  onOpenMatch,
  onLogUnder25,
  onPushAlert,
  onToast,
}) => {
  const [filterMode, setFilterMode] = useState<'ALL' | 'STRONG'>('ALL');
  const [pushingId, setPushingId] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const scaledPicks = useMemo(() => {
    const raw = (under25Bundle?.picks || []).filter((p) => Boolean(p.isToday));
    const kellyRatio = kellyMultiplier / 0.25;
    return raw.map((p) => {
      const adjPct = Number(Math.min(3.0, p.slateStakePct * kellyRatio).toFixed(2));
      const adjGhs = Number(((adjPct / 100) * bankroll).toFixed(2));
      return {
        ...p,
        slateStakePct: adjPct,
        slateStakeGhs: adjGhs,
      };
    });
  }, [under25Bundle, bankroll, kellyMultiplier]);

  const strongCount = useMemo(
    () => scaledPicks.filter((p) => p.score >= 60).length,
    [scaledPicks]
  );

  const visiblePicks = useMemo(() => {
    if (filterMode === 'STRONG') {
      return scaledPicks.filter((p) => p.score >= 60);
    }
    return scaledPicks;
  }, [scaledPicks, filterMode]);

  const watchlistContenders = useMemo(
    () => under25Bundle?.watchlistContenders || [],
    [under25Bundle]
  );

  const gradeBadge = (grade: Under25Pick['grade']) => {
    if (grade === 'A+') return 'bg-emerald-500 text-slate-950 font-extrabold shadow-lg shadow-emerald-950/60';
    if (grade === 'A') return 'bg-sky-500 text-slate-950 font-extrabold';
    if (grade === 'STRONG B') return 'bg-amber-400 text-slate-950 font-extrabold';
    return 'bg-teal-500/20 text-teal-200 border border-teal-500/40 font-bold';
  };

  const handleCopyAll = async () => {
    const lines = visiblePicks.map(
      (p) =>
        `${p.gameId ? `ID #${p.gameId} | ` : ''}[${p.grade} ${p.score}] ${p.fixture} — Under 2.5 Goals @ ${p.odds.toFixed(2)} (${p.bookmaker}, +${p.evPct.toFixed(1)}% EV, xG ${p.expectedTotalGoals.toFixed(2)}) | Stake ${formatGhs(Math.max(10, p.slateStakeGhs || 100))}`
    );
    try {
      await navigator.clipboard.writeText(`⚽ APEXODDS GH — UNDER 2.5 GOALS PASS SLIP:\n${lines.join('\n')}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onToast(`Copied ${visiblePicks.length} Under 2.5 Goals passes!`);
    } catch {
      onToast('Could not copy Under 2.5 slip.');
    }
  };

  const handlePushOne = async (pick: Under25Pick) => {
    setPushingId(pick.matchId);
    try {
      playAlertPing('exec');
      await onPushAlert(pick.matchId);
    } finally {
      setPushingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="bg-gradient-to-br from-teal-950/60 via-terminal-card to-terminal-card border border-teal-500/40 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-400 text-slate-950 text-xs font-mono font-extrabold tracking-wide">
                <Target className="w-3.5 h-3.5" /> UNDER 2.5 GOALS — TODAY ONLY
              </span>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-teal-500/15 text-teal-300 border border-teal-500/30 font-bold">
                {scaledPicks.length} PASSED TODAY
              </span>
              {strongCount > 0 && (
                <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                  ★ {strongCount} STRONG +EV (SCORE ≥ 60)
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white mt-2">
              Verified Low-Total Under 2.5 Goals Passes (Dixon-Coles MLE + Live GH Edge)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Same quant gate behind <strong>Toulouse 0–2 PSG</strong>, <strong>Bologna 1–0 AS Roma</strong>, and <strong>Brentford 1–1</strong>: evaluates every today fixture&apos;s Football.com GH <strong>Under 2.5</strong> price against <strong>Real Dixon-Coles MLE (≥ 44% under prob)</strong>, <strong>expected total xG ≤ 2.95</strong>, and <strong>+EV ≥ +1.5%</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={handleCopyAll}
              disabled={visiblePicks.length === 0}
              className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-mono font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy Under 2.5 Slip'}
            </button>
          </div>
        </div>

        {/* FILTER PILLS */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-teal-500/20">
          {[
            { id: 'ALL' as const, label: `All Passed Today (${scaledPicks.length})` },
            { id: 'STRONG' as const, label: `★ Strong +EV (Score ≥ 60: ${strongCount})` },
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => setFilterMode(pill.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filterMode === pill.id
                  ? 'bg-teal-400 text-slate-950 shadow-sm'
                  : 'bg-slate-950/80 text-slate-300 border border-slate-800 hover:border-teal-500/40'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* PASSED UNDER 2.5 CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visiblePicks.map((p) => (
          <div
            key={p.matchId}
            className={`bg-terminal-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 border transition-all ${
              p.score >= 60
                ? 'border-emerald-500/60 shadow-lg shadow-emerald-950/40'
                : 'border-teal-500/40 shadow-md shadow-teal-950/20'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <span className={`px-2 py-0.5 rounded text-[11px] font-mono ${gradeBadge(p.grade)}`}>
                      {p.grade} • {p.score}/100
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                      TODAY
                    </span>
                    {p.mleReal && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold">
                        REAL MLE
                      </span>
                    )}
                    {p.gameId && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-900 text-emerald-400 border border-slate-700">
                        FC #{p.gameId}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-white leading-snug">{p.fixture}</h3>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    {p.league} • {p.kickoff}
                  </div>
                </div>

                <div className="text-right font-mono shrink-0">
                  <div className="text-lg font-extrabold text-emerald-400">+{p.evPct.toFixed(2)}% EV</div>
                  <div className="text-xs font-bold text-white">
                    {p.bookmaker} @ {p.odds.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Win {(p.pTrue * 100).toFixed(1)}% • Fair {p.fairOdds.toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Pick & Stake Callout */}
              <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    QUALIFIED PICK • {p.tierLabel}
                  </div>
                  <div className="text-sm font-extrabold text-white mt-0.5">{p.market}</div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-[10px] text-slate-400">RECOMMENDED STAKE</div>
                  <div className="text-sm font-extrabold text-emerald-400">
                    {formatGhs(Math.max(10, p.slateStakeGhs || 50))}
                  </div>
                  <div className="text-[10px] text-slate-500">{p.slateStakePct.toFixed(2)}% bankroll</div>
                </div>
              </div>

              {/* Under 2.5 Quantitative Breakdown */}
              <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
                  <div className="text-[9px] text-slate-400">DC MLE P(U2.5)</div>
                  <div className="font-bold text-sky-300 mt-0.5">{(p.dcUnderProb * 100).toFixed(1)}%</div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
                  <div className="text-[9px] text-slate-400">SHARP DE-VIG</div>
                  <div className="font-bold text-slate-200 mt-0.5">{(p.sharpUnderProb * 100).toFixed(1)}%</div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
                  <div className="text-[9px] text-slate-400">EXPECTED xG</div>
                  <div className="font-bold text-teal-300 mt-0.5">{p.expectedTotalGoals.toFixed(2)} gls</div>
                </div>
              </div>

              {/* Quant Rationale */}
              <ul className="space-y-1 text-[11px] text-slate-300">
                {p.rationale.map((line, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
              {p.url && (
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  Bet Under 2.5 @ Football.com ↗
                </a>
              )}

              <button
                onClick={() => void onLogUnder25(p, Math.max(10, p.slateStakeGhs || 50))}
                className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/30 font-bold text-xs flex items-center gap-1"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Log
              </button>

              <button
                onClick={() => void handlePushOne(p)}
                disabled={pushingId === p.matchId}
                className="py-2.5 px-3 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 font-semibold text-xs flex items-center gap-1"
              >
                <BellRing className="w-3.5 h-3.5" />
                {pushingId === p.matchId ? '...' : 'Notify'}
              </button>

              <button
                onClick={() => onOpenMatch(p.matchId)}
                className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-mono flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Books
              </button>
            </div>
          </div>
        ))}
      </div>

      {visiblePicks.length === 0 && (
        <div className="bg-terminal-card border border-terminal-border rounded-xl p-6 space-y-4">
          <div className="text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 text-xs font-mono font-bold">
              0 QUALIFIED UNDER 2.5 TODAY
            </div>
            <h3 className="text-sm font-bold text-white">
              No remaining today games clear the Under 2.5 Goals pass gate (+1.5% EV, Real MLE, xG ≤ 2.95).
            </h3>
            <p className="text-xs text-slate-400 max-w-2xl mx-auto">
              Only games with genuine model + market value on Under 2.5 appear here (exact pass rules as Toulouse 0–2 PSG and Bologna 1–0 AS Roma).
            </p>
          </div>

          {watchlistContenders.length > 0 && (
            <div className="border-t border-slate-800 pt-4 space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Closest Today Under 2.5 Watchlist (Below Pass Threshold)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {watchlistContenders.map((c) => (
                  <div
                    key={c.matchId}
                    onClick={() => onOpenMatch(c.matchId)}
                    className="bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl p-3 cursor-pointer transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-bold">
                        {c.mleReal ? 'REAL MLE' : 'SHARP'} • xG {c.expectedTotalGoals.toFixed(2)}
                      </span>
                      <span className={c.evPct >= 0 ? 'text-emerald-400' : 'text-slate-400'}>
                        {c.evPct >= 0 ? '+' : ''}
                        {c.evPct.toFixed(1)}% EV
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white truncate">{c.fixture}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      U2.5 @ {c.odds.toFixed(2)} • DC {(c.dcUnderProb * 100).toFixed(0)}% • {c.kickoff}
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
