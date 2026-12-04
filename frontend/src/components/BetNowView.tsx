import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Award,
  Bell,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  Flame,
  PlusCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Table2,
  Zap,
} from 'lucide-react';
import { playAlertPing } from '../lib/audio';
import { formatGhs } from '../lib/quant';
import type {
  AnalyzedFixture,
  ArbitrageOpportunity,
  ConsensusTip,
  SafePick,
  SafePicksBundle,
  TipsBundle,
} from '../types';

interface BetNowViewProps {
  tipsBundle: TipsBundle | null;
  safePicks: SafePicksBundle | null;
  todayMatrixFixtures: AnalyzedFixture[];
  arbitrage: ArbitrageOpportunity[];
  bankroll: number;
  kellyMultiplier: number;
  onOpenMatch: (matchId: string) => void;
  onNavigateTab: (tab: 'tips' | 'safe' | 'matrix' | 'radar') => void;
  onLogTip: (tip: ConsensusTip, stakeGhs: number) => Promise<void>;
  onLogSafePick: (pick: SafePick, stakeGhs: number) => Promise<void>;
  onPushSingleAlert: (matchId: string) => Promise<void>;
  onSendDigest: (onlyRealLive: boolean) => Promise<void>;
  onToast: (msg: string) => void;
}

export const BetNowView: React.FC<BetNowViewProps> = ({
  tipsBundle,
  safePicks,
  todayMatrixFixtures,
  arbitrage,
  bankroll,
  kellyMultiplier,
  onOpenMatch,
  onNavigateTab,
  onLogTip,
  onLogSafePick,
  onPushSingleAlert,
  onSendDigest,
  onToast,
}) => {
  const [filterMode, setFilterMode] = useState<'ALL_QUALIFIED' | 'REAL_LIVE' | 'TODAY'>('ALL_QUALIFIED');
  const [sendingDigest, setSendingDigest] = useState<boolean>(false);
  const [pushingId, setPushingId] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [browserNotifyPerm, setBrowserNotifyPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const seenNotifiedIdsRef = useRef<Set<string>>(new Set());

  // Collect all A+, A, and Strong B (score >= 60) cards, prioritizing REAL MLE + LIVE FOOTBALL.COM
  const qualifiedPicks = useMemo(() => {
    const raw = tipsBundle?.tips || [];
    const kellyRatio = kellyMultiplier / 0.25;

    const qualified = raw
      .filter((t) => t.grade === 'A+' || t.grade === 'A' || (t.grade === 'B' && t.score >= 60))
      .map((t) => {
        const isPriorityVerified = Boolean(t.mleSourceReal && t.footballCom);
        const adjPct = Number(
          Math.min(3.0, t.rawKellyPct * kellyRatio * (t.grade === 'B' ? 0.5 : 1.0)).toFixed(2)
        );
        const adjGhs = Number(((adjPct / 100) * bankroll).toFixed(2));
        return {
          ...t,
          isPriorityVerified,
          slateStakePct: adjPct,
          slateStakeGhs: adjGhs,
        };
      });

    qualified.sort((a, b) => {
      if (a.isPriorityVerified !== b.isPriorityVerified) return a.isPriorityVerified ? -1 : 1;
      if (Boolean(a.footballCom) !== Boolean(b.footballCom)) return a.footballCom ? -1 : 1;
      if (Boolean(a.isToday) !== Boolean(b.isToday)) return a.isToday ? -1 : 1;
      return b.score - a.score;
    });

    return qualified;
  }, [tipsBundle, bankroll, kellyMultiplier]);

  const visiblePicks = useMemo(() => {
    return qualifiedPicks.filter((t) => {
      if (filterMode === 'REAL_LIVE') return t.isPriorityVerified;
      if (filterMode === 'TODAY') return Boolean(t.isToday);
      return true;
    });
  }, [qualifiedPicks, filterMode]);

  const priorityCount = useMemo(
    () => qualifiedPicks.filter((t) => t.isPriorityVerified).length,
    [qualifiedPicks]
  );
  const todayCount = useMemo(
    () => qualifiedPicks.filter((t) => t.isToday).length,
    [qualifiedPicks]
  );

  // Today's verified SAFE A+ Football.com GH picks with REAL MLE as bonus safe execution options
  const verifiedSafeToday = useMemo(() => {
    return (safePicks?.picks || [])
      .filter((p) => p.isToday && p.tier === 'SAFE A+')
      .sort((a, b) => (b.mleReal ? 1 : 0) - (a.mleReal ? 1 : 0) || b.winProbPct - a.winProbPct)
      .slice(0, 6);
  }, [safePicks]);

  const fireBrowserNotification = (title: string, body: string) => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body, tag: 'apexodds-bet-now' });
      } catch {
        // ignore OS notification restriction
      }
    }
  };

  // Auto-notify via Browser Notification + audio ping whenever a NEW priority Bet Now game appears
  useEffect(() => {
    if (browserNotifyPerm !== 'granted' || qualifiedPicks.length === 0) return;
    const newPriority = qualifiedPicks.filter(
      (p) => (p.isPriorityVerified || p.grade === 'A+') && !seenNotifiedIdsRef.current.has(p.matchId)
    );
    if (newPriority.length > 0) {
      for (const p of newPriority) seenNotifiedIdsRef.current.add(p.matchId);
      const top = newPriority[0];
      playAlertPing('steam');
      fireBrowserNotification(
        `⚡ BET NOW [${top.grade} ${top.score}] ${top.fixture}`,
        `${top.market} @ ${top.odds.toFixed(2)} (${top.bookmaker}) • +${top.evPct.toFixed(1)}% EV • Stake ${formatGhs(top.slateStakeGhs)}`
      );
    }
  }, [qualifiedPicks, browserNotifyPerm]);

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onToast('Browser notifications are not supported on this device; use Telegram/Discord in API & Alerts.');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserNotifyPerm(perm);
    if (perm === 'granted') {
      playAlertPing('exec');
      const top = visiblePicks[0];
      fireBrowserNotification(
        '⚡ ApexOdds GH — Bet Now Notifications Active',
        top
          ? `Top Ready Pick: [${top.grade}] ${top.fixture} — ${top.market} @ ${top.odds.toFixed(2)} (+${top.evPct.toFixed(1)}% EV)`
          : 'You will be alerted instantly when A+, A, or Strong B Football.com GH games fire.'
      );
      onToast('Browser push notifications enabled! Sent live confirmation notification.');
    } else {
      onToast('Notification permission declined in browser settings.');
    }
  };

  const handleSendAllNotifications = async () => {
    setSendingDigest(true);
    try {
      playAlertPing('steam');
      if (browserNotifyPerm === 'granted' && visiblePicks.length > 0) {
        const top = visiblePicks[0];
        fireBrowserNotification(
          `🔥 BET NOW (${visiblePicks.length} Ready Picks)`,
          `Top: [${top.grade}] ${top.fixture} — ${top.market} @ ${top.odds.toFixed(2)} (+${top.evPct.toFixed(1)}% EV)`
        );
      }
      await onSendDigest(filterMode === 'REAL_LIVE');
    } finally {
      setSendingDigest(false);
    }
  };

  const handleCopyAll = async () => {
    const lines = visiblePicks.map(
      (t) =>
        `${t.footballCom?.gameId ? `ID #${t.footballCom.gameId} | ` : ''}[${t.grade} ${t.score}] ${t.fixture} — ${t.market} @ ${t.odds.toFixed(2)} (${t.bookmaker}, +${t.evPct.toFixed(1)}% EV) | Stake ${formatGhs(Math.max(10, t.slateStakeGhs || 100))}`
    );
    try {
      await navigator.clipboard.writeText(`⚡ APEXODDS GH — BET NOW SLIP:\n${lines.join('\n')}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onToast(`Copied ${visiblePicks.length} Bet Now picks & Football.com GH Game IDs!`);
    } catch {
      onToast('Could not copy to clipboard.');
    }
  };

  const handlePushOne = async (tip: ConsensusTip) => {
    setPushingId(tip.matchId);
    try {
      playAlertPing('exec');
      if (browserNotifyPerm === 'granted') {
        fireBrowserNotification(
          `⚡ BET NOW [${tip.grade}] ${tip.fixture}`,
          `${tip.market} @ ${tip.odds.toFixed(2)} (${tip.bookmaker}) • +${tip.evPct.toFixed(1)}% EV`
        );
      }
      await onPushSingleAlert(tip.matchId);
    } finally {
      setPushingId(null);
    }
  };

  const gradeBadge = (grade: ConsensusTip['grade']) => {
    if (grade === 'A+') return 'bg-emerald-500 text-slate-950 font-extrabold shadow-lg shadow-emerald-950/60';
    if (grade === 'A') return 'bg-sky-500 text-slate-950 font-extrabold';
    return 'bg-amber-400 text-slate-950 font-extrabold';
  };

  return (
    <div className="space-y-5">
      {/* HERO BET NOW ACTION HEADER */}
      <div className="bg-gradient-to-br from-emerald-950/70 via-terminal-card to-terminal-card border border-emerald-500/50 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500 text-slate-950 text-xs font-mono font-extrabold tracking-wide">
                <Flame className="w-3.5 h-3.5" /> BET NOW QUEUE
              </span>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                {qualifiedPicks.length} ACTIONABLE (A+ / A / STRONG B)
              </span>
              {priorityCount > 0 && (
                <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-purple-500/20 text-purple-200 border border-purple-400/40 font-bold">
                  ★ {priorityCount} REAL MLE + LIVE FOOTBALL.COM
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white mt-2">
              Ready-to-Place Value Picks on Football.com GH
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Automatically collects only qualified <strong>A+</strong>, <strong>A</strong>, and <strong>Strong B</strong> cards — ranking games verified by both <strong>REAL MLE (781 played matches)</strong> and <strong>LIVE FOOTBALL.COM GH odds</strong> at the very top.
            </p>
          </div>

          {/* Notification & Slip Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={requestBrowserNotifications}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                browserNotifyPerm === 'granted'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 hover:bg-slate-800 text-amber-300 border-amber-500/40'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              {browserNotifyPerm === 'granted' ? 'Browser Alerts ON' : 'Enable Browser Alerts'}
            </button>

            <button
              onClick={handleSendAllNotifications}
              disabled={sendingDigest}
              className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-950/50 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingDigest ? 'Sending...' : 'Send Notification Now'}
            </button>

            <button
              onClick={handleCopyAll}
              disabled={visiblePicks.length === 0}
              className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-mono font-semibold flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy All IDs'}
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-emerald-500/20">
          {[
            { id: 'ALL_QUALIFIED' as const, label: `All Ready Now (${qualifiedPicks.length})` },
            { id: 'REAL_LIVE' as const, label: `★ REAL MLE + LIVE FOOTBALL.COM (${priorityCount})` },
            { id: 'TODAY' as const, label: `🔥 Kicking Off Today (${todayCount})` },
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => setFilterMode(pill.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filterMode === pill.id
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'bg-slate-950/80 text-slate-300 border border-slate-800 hover:border-emerald-500/40'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* BET NOW ACTIONABLE CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visiblePicks.map((tip) => (
          <div
            key={tip.matchId}
            className={`bg-terminal-card rounded-2xl p-4 border transition-all space-y-3.5 ${
              tip.isPriorityVerified
                ? 'border-emerald-400/70 shadow-xl shadow-emerald-950/40 ring-1 ring-emerald-500/25'
                : 'border-slate-700/80'
            }`}
          >
            {/* Priority Banner if BOTH REAL MLE + LIVE FOOTBALL.COM */}
            {tip.isPriorityVerified && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-mono text-emerald-300 font-bold">
                <span className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-emerald-400" />
                  PRIORITY VERIFIED • REAL MLE + LIVE FOOTBALL.COM GH
                </span>
                {tip.footballCom?.gameId && <span>ID #{tip.footballCom.gameId}</span>}
              </div>
            )}

            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <span className={`px-2 py-0.5 rounded text-xs font-mono ${gradeBadge(tip.grade)}`}>
                    {tip.grade === 'B' ? 'STRONG B' : tip.grade} • {tip.score}/100
                  </span>
                  {tip.isToday && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                      TODAY
                    </span>
                  )}
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                    {tip.league}
                  </span>
                  {!tip.isPriorityVerified && tip.mleSourceReal && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold">
                      REAL MLE
                    </span>
                  )}
                  {!tip.isPriorityVerified && tip.footballCom && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 font-bold">
                      LIVE FC • ID #{tip.footballCom.gameId}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-white">{tip.fixture}</h3>
                <div className="text-[11px] font-mono text-slate-400">{tip.kickoff}</div>
              </div>

              <div className="text-right font-mono shrink-0">
                <div className="text-lg font-extrabold text-emerald-400">+{tip.evPct.toFixed(2)}% EV</div>
                <div className="text-xs font-bold text-white">
                  {tip.bookmaker} @ <span className="text-emerald-300">{tip.odds.toFixed(2)}</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  Win {(tip.pTrue * 100).toFixed(1)}% • Fair {tip.fairOdds.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Pick + Stake Callout */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono uppercase text-slate-500">Exact Pick to Place</div>
                <div className="text-sm font-bold text-white mt-0.5">{tip.market}</div>
              </div>
              <div className="sm:text-right font-mono">
                <div className="text-[10px] uppercase text-slate-500">Recommended Stake</div>
                <div className="text-base font-extrabold text-emerald-400">
                  {formatGhs(Math.max(10, tip.slateStakeGhs || 100))}
                </div>
                <div className="text-[10px] text-slate-400">{tip.slateStakePct.toFixed(2)}% of bankroll</div>
              </div>
            </div>

            {/* Sharp Warning if Sharp Score is Low */}
            {tip.signals.sharpConsensus < 6 && (
              <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 font-mono">
                ⚠ Note: Sharp Consensus ({tip.signals.sharpConsensus}/25) shows the market is more cautious than the goal model — size smaller or wait for T-60m lineups.
              </div>
            )}

            {/* Execution Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {tip.footballCom?.url ? (
                <a
                  href={tip.footballCom.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Bet Now on Football.com ↗
                </a>
              ) : (
                <button
                  onClick={() => onOpenMatch(tip.matchId)}
                  className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Inspect &amp; Place
                </button>
              )}

              <button
                onClick={() => void onLogTip(tip, Math.max(10, tip.slateStakeGhs || 100))}
                className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/30 font-bold text-xs flex items-center gap-1"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Log
              </button>

              <button
                onClick={() => void handlePushOne(tip)}
                disabled={pushingId === tip.matchId}
                className="py-2.5 px-3 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 font-semibold text-xs flex items-center gap-1"
              >
                <BellRing className="w-3.5 h-3.5" />
                {pushingId === tip.matchId ? '...' : 'Notify'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {visiblePicks.length === 0 && (
        <div className="bg-terminal-card border border-terminal-border rounded-xl p-10 text-center text-xs text-slate-400">
          No games currently match this Bet Now filter. Switch to &quot;All Ready Now&quot; or check back 45–60 minutes before kickoff when Starting XIs drop.
        </div>
      )}

      {/* LIVE GAMES ACROSS ALL SECTIONS OVERVIEW BOARD */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              Live Games Across Every Section (At-a-Glance Directory)
            </h3>
            <p className="text-xs text-slate-400">
              See the exact live matches inside <strong>A+ Tips</strong>, <strong>Safe Picks</strong>, <strong>+EV Matrix (Today)</strong>, and <strong>Arb &amp; Steam</strong> right here — click any match to inspect or bet.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* PANEL 1: A+ & A CONSENSUS TIPS */}
          <div className="bg-terminal-card border border-emerald-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  A+ &amp; A Consensus Tips
                </h4>
              </div>
              <button
                onClick={() => onNavigateTab('tips')}
                className="text-[11px] font-mono text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
              >
                Open A+ Tips <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2">
              {(tipsBundle?.tips || [])
                .filter((t) => t.grade === 'A+' || t.grade === 'A')
                .slice(0, 6)
                .map((t) => (
                  <div
                    key={t.matchId}
                    onClick={() => onOpenMatch(t.matchId)}
                    className="bg-slate-950 border border-slate-800/80 hover:border-emerald-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${gradeBadge(t.grade)}`}>
                          {t.grade} {t.score}
                        </span>
                        {t.mleSourceReal && (
                          <span className="text-[9px] font-mono px-1 rounded bg-sky-500/20 text-sky-300">REAL MLE</span>
                        )}
                        {t.footballCom && (
                          <span className="text-[9px] font-mono text-emerald-400">FC #{t.footballCom.gameId}</span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-white truncate">{t.fixture}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {t.market} • {t.kickoff}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="text-xs font-bold text-emerald-400">
                        {t.bookmaker} @ {t.odds.toFixed(2)}
                      </div>
                      <div className="text-[10px] text-emerald-300">+{t.evPct.toFixed(1)}% EV</div>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* PANEL 2: TODAY'S SAFE PICKS */}
          <div className="bg-terminal-card border border-sky-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  Safe Picks Today ({safePicks?.todaySafeCount || 0})
                </h4>
              </div>
              <button
                onClick={() => onNavigateTab('safe')}
                className="text-[11px] font-mono text-sky-400 hover:text-sky-300 flex items-center gap-1"
              >
                Open Safe Picks &amp; Acca <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2">
              {verifiedSafeToday.map((p) => (
                <div
                  key={p.matchId}
                  className="bg-slate-950 border border-slate-800/80 hover:border-sky-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-bold">
                        {p.winProbPct}% WIN
                      </span>
                      {p.mleReal && (
                        <span className="text-[9px] font-mono px-1 rounded bg-sky-500/20 text-sky-300">REAL MLE</span>
                      )}
                      <span className="text-[10px] font-mono text-emerald-400">ID #{p.gameId}</span>
                    </div>
                    <div className="text-xs font-bold text-white truncate">{p.fixture}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {p.market} • {p.league}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right font-mono">
                      <div className="text-xs font-bold text-white">@ {p.odds.toFixed(2)}</div>
                    </div>
                    {p.url && (
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[10px]"
                      >
                        Bet ↗
                      </a>
                    )}
                    <button
                      onClick={() => void onLogSafePick(p, 100)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px]"
                    >
                      Log
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PANEL 3: TODAY'S +EV MATRIX SLATE */}
          <div className="bg-terminal-card border border-purple-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Table2 className="w-4 h-4 text-purple-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  +EV Matrix — Live Games Today ({todayMatrixFixtures.length})
                </h4>
              </div>
              <button
                onClick={() => onNavigateTab('matrix')}
                className="text-[11px] font-mono text-purple-300 hover:text-purple-200 flex items-center gap-1"
              >
                Open Full +EV Matrix <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2">
              {todayMatrixFixtures.slice(0, 6).map((m) => (
                <div
                  key={m.id}
                  onClick={() => onOpenMatch(m.id)}
                  className="bg-slate-950 border border-slate-800/80 hover:border-purple-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                        TODAY
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 truncate">{m.league}</span>
                      {m.footballCom?.gameId && (
                        <span className="text-[9px] font-mono text-emerald-400">ID #{m.footballCom.gameId}</span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-white truncate">
                      {m.home} vs {m.away}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {m.market} • {m.kickoff}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="text-xs font-bold text-white">
                      {m.selectedBook} @ {m.selectedOdds.toFixed(2)}
                    </div>
                    <div className={`text-[10px] font-bold ${m.evPct >= 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {m.evPct >= 0 ? '+' : ''}
                      {m.evPct.toFixed(1)}% EV
                    </div>
                  </div>
                </div>
              ))}
              {todayMatrixFixtures.length === 0 && (
                <div className="text-xs text-slate-500 py-4 text-center">
                  Loading today&apos;s live Football.com GH games...
                </div>
              )}
            </div>
          </div>

          {/* PANEL 4: ARB & STEAM RADAR */}
          <div className="bg-terminal-card border border-amber-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-amber-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  Arb &amp; Steam — Active Surebets ({arbitrage.length})
                </h4>
              </div>
              <button
                onClick={() => onNavigateTab('radar')}
                className="text-[11px] font-mono text-amber-300 hover:text-amber-200 flex items-center gap-1"
              >
                Open Arb &amp; Steam <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2">
              {arbitrage.slice(0, 6).map((a) => (
                <div
                  key={a.id}
                  onClick={() => onOpenMatch(a.matchId)}
                  className="bg-slate-950 border border-slate-800/80 hover:border-amber-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-bold">
                        +{a.roiPct.toFixed(2)}% ROI
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 truncate">{a.league}</span>
                    </div>
                    <div className="text-xs font-bold text-white truncate">{a.fixture}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {a.sideA.book} ({a.sideA.odds.toFixed(2)}) ↔ {a.sideB.book} ({a.sideB.odds.toFixed(2)})
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="text-xs font-bold text-emerald-400">
                      +{formatGhs(a.guaranteedProfitGhs)}
                    </div>
                    <div className="text-[10px] text-slate-500">per ₵{a.totalStakeGhs}</div>
                  </div>
                </div>
              ))}
              {arbitrage.length === 0 && (
                <div className="text-xs text-slate-500 py-4 text-center">
                  Scanning 1,940 books for cross-book surebets...
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
