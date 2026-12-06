import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpenCheck,
  Calculator,
  CheckCircle2,
  Coins,
  Flame,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Table2,
  Target,
  TrendingUp,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ArchitectureView } from './components/ArchitectureView';
import { ArbSteamRadarView } from './components/ArbSteamRadarView';
import { BetNowView } from './components/BetNowView';
import { DixonColesLabView } from './components/DixonColesLabView';
import { MatchDeepDiveModal } from './components/MatchDeepDiveModal';
import { MissionLedgerView } from './components/MissionLedgerView';
import { OddsMatrixView } from './components/OddsMatrixView';
import { SafePicksView } from './components/SafePicksView';
import { TipsEngineView } from './components/TipsEngineView';
import { Under25View } from './components/Under25View';
import { useMissionStream } from './hooks/useMissionStream';
import { playAlertPing } from './lib/audio';
import { analyzeFixture, formatGhs } from './lib/quant';
import type { AnalyzedFixture, ConsensusTip, Under25Pick } from './types';

type TabId = 'betnow' | 'tips' | 'under25' | 'safe' | 'matrix' | 'radar' | 'lab' | 'ledger' | 'architecture';

const FEATURED_BOOK_OPTIONS = [
  'Football.com GH',
  'SportyBet GH',
  'MSport GH',
  'BetFox GH',
  'Betika GH',
  'betPawa GH',
  'Betway GH',
  'Betwinner GH',
  '1xBet GH',
  'Melbet GH',
  '22Bet GH',
  'Soccabet',
  '1957Bet',
  'Premier Bet GH',
  'Pinnacle',
  'Betfair Exchange',
  'Polymarket',
  'Kalshi',
  'Bet365',
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('betnow');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  // Risk & Filter controls
  const [bankroll, setBankroll] = useState<number>(10000);
  const [kellyMultiplier, setKellyMultiplier] = useState<number>(0.25);
  const [capActive, setCapActive] = useState<boolean>(true);
  const [minEv, setMinEv] = useState<number>(0.0);
  const [targetBookFilter, setTargetBookFilter] = useState<string>('Football.com GH');
  const [xiGateOnly, setXiGateOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedLeague, setSelectedLeague] = useState<string>('TODAY');
  const [showAllMatrixLines, setShowAllMatrixLines] = useState<boolean>(true);

  const [activeModalMatchId, setActiveModalMatchId] = useState<string | null>(null);
  const [ledgerRefreshSignal, setLedgerRefreshSignal] = useState<number>(0);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [toastVisible, setToastVisible] = useState<boolean>(false);
  const [clockGmt, setClockGmt] = useState<string>(new Date().toUTCString().split(' ')[4] + ' GMT');
  const [syncSpinning, setSyncSpinning] = useState<boolean>(false);

  const stream = useMissionStream(soundEnabled);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockGmt(new Date().toUTCString().split(' ')[4] + ' GMT');
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    window.clearTimeout((window as unknown as { __toastT?: number }).__toastT);
    (window as unknown as { __toastT?: number }).__toastT = window.setTimeout(() => {
      setToastVisible(false);
    }, 3600);
  };

  const analyzedAll = useMemo(() => {
    return stream.fixtures.map((f) =>
      analyzeFixture(f, targetBookFilter, bankroll || 10000, kellyMultiplier, capActive)
    );
  }, [stream.fixtures, targetBookFilter, bankroll, kellyMultiplier, capActive]);

  const gradeByMatchId = useMemo(() => {
    const map: Record<string, { grade: string; score: number }> = {};
    for (const t of stream.tips?.tips || []) {
      map[t.matchId] = { grade: t.grade, score: t.score };
    }
    return map;
  }, [stream.tips]);

  const filteredFixturesBase = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return analyzedAll
      .filter((m) => {
        if (selectedLeague === 'TODAY' && !m.isToday) return false;
        if (selectedLeague === 'Premier League (Football.com GH)' && !m.league.includes('Premier League') && !m.league.includes('EPL')) return false;
        if (selectedLeague === 'LaLiga (Football.com GH)' && !m.league.toLowerCase().includes('laliga') && !m.league.toLowerCase().includes('la liga')) return false;
        if (selectedLeague === 'UEFA Champions League' && !m.league.includes('Champions League')) return false;
        if (selectedLeague === 'Ghana Premier League (MD13)' && !m.league.includes('Ghana')) return false;
        if (xiGateOnly && !m.xiVerified) return false;
        if (q) {
          const hay = `${m.home} ${m.away} ${m.venue} ${m.league} ${m.market} ${m.selectedBook}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.evPct - a.evPct);
  }, [analyzedAll, selectedLeague, xiGateOnly, searchQuery]);

  const filteredFixtures = useMemo(
    () => filteredFixturesBase.filter((m) => m.evPct >= minEv),
    [filteredFixturesBase, minEv]
  );

  const matrixDisplayedFixtures = useMemo(
    () => (showAllMatrixLines ? filteredFixturesBase : filteredFixtures),
    [showAllMatrixLines, filteredFixturesBase, filteredFixtures]
  );

  const topEdge = filteredFixtures[0] || null;
  const totalRecommendedStake = useMemo(
    () => filteredFixtures.reduce((acc, item) => acc + item.stakeGhs, 0),
    [filteredFixtures]
  );
  const bankrollExposurePct = bankroll > 0 ? (totalRecommendedStake / bankroll) * 100 : 0;

  const kellyLabel =
    kellyMultiplier === 0.25
      ? 'Quarter-Kelly (0.25x)'
      : kellyMultiplier === 0.125
        ? 'Eighth-Kelly (0.125x)'
        : 'Half-Kelly (0.50x)';

  const handleForceSync = async () => {
    setSyncSpinning(true);
    await stream.triggerSync();
    window.setTimeout(() => setSyncSpinning(false), 450);
    showToast(`Forced live tick burst across ${stream.health?.totalBooks?.toLocaleString() || '1,940'} books.`);
  };

  const handleLogBet = async (payload: {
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
  }) => {
    const res = await fetch('/api/v1/bets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      if (soundEnabled) playAlertPing('exec');
      setLedgerRefreshSignal((n) => n + 1);
      showToast(
        `Logged ${formatGhs(payload.stakeGhs)} on ${payload.fixture} @ ${payload.oddsTaken.toFixed(2)} (${payload.bookmaker}).`
      );
    }
  };

  const handleQuickLogBet = (m: AnalyzedFixture) => {
    void handleLogBet({
      matchId: m.id,
      fixture: `${m.home} vs ${m.away}`,
      league: m.league,
      market: m.market,
      bookmaker: m.selectedBook,
      oddsTaken: m.selectedOdds,
      pTrue: m.pTrue,
      evPct: m.evPct,
      stakeGhs: Math.max(10, Number(m.stakeGhs.toFixed(2)) || 100),
      closingOdds: m.fairOdds,
    });
  };

  const handleLogTip = async (tip: ConsensusTip, stakeGhs: number) => {
    await handleLogBet({
      matchId: tip.matchId,
      fixture: tip.fixture,
      league: tip.league,
      market: tip.market,
      bookmaker: tip.bookmaker,
      oddsTaken: tip.odds,
      pTrue: tip.pTrue,
      evPct: tip.evPct,
      stakeGhs,
      closingOdds: tip.fairOdds,
    });
  };

  const todayAPlusCount = useMemo(
    () => (stream.tips?.tips || []).filter((t) => Boolean(t.isToday) && t.grade === 'A+').length,
    [stream.tips]
  );
  const todayACount = useMemo(
    () => (stream.tips?.tips || []).filter((t) => Boolean(t.isToday) && t.grade === 'A').length,
    [stream.tips]
  );

  const handleSendBetNowDigest = async (onlyRealLive: boolean) => {
    const res = await fetch('/api/v1/alerts/bet-now-digest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bankrollGhs: bankroll || 10000, onlyRealLive }),
    });
    const data = await res.json();
    await stream.refreshHealth();
    if (data.dispatch?.mode === 'LOCAL_ONLY') {
      showToast(`Bet Now notification triggered for ${data.count} picks (add Telegram/Discord in API & Alerts for mobile push).`);
    } else if (data.dispatch?.sent) {
      showToast(`Bet Now notification DELIVERED for ${data.count} picks to Telegram / Discord!`);
    } else {
      showToast(`Bet Now notification logged (${data.count} picks).`);
    }
  };

  const handleLogUnder25 = async (pick: Under25Pick, stakeGhs: number) => {
    await handleLogBet({
      matchId: pick.matchId,
      fixture: pick.fixture,
      league: pick.league,
      market: pick.market,
      bookmaker: pick.bookmaker,
      oddsTaken: pick.odds,
      pTrue: pick.pTrue,
      evPct: pick.evPct,
      stakeGhs,
      closingOdds: pick.fairOdds,
    });
  };

  const handlePushUnder25Alert = async (matchId: string) => {
    const res = await fetch('/api/v1/under25-picks/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, bankrollGhs: bankroll || 10000 }),
    });
    const data = await res.json();
    await stream.refreshHealth();
    if (data.dispatch?.mode === 'LOCAL_ONLY') {
      showToast('Under 2.5 alert logged in-app (configure Telegram/Discord in API & Alerts for external push).');
    } else if (data.dispatch?.sent) {
      showToast('Under 2.5 alert pushed to your Telegram / Discord channel!');
    } else {
      showToast('Alert push failed — check your Telegram / Discord credentials in API & Alerts.');
    }
  };

  const handlePushTipAlert = async (matchId: string) => {
    const res = await fetch('/api/v1/tips/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, bankrollGhs: bankroll || 10000 }),
    });
    const data = await res.json();
    await stream.refreshHealth();
    if (data.dispatch?.mode === 'LOCAL_ONLY') {
      showToast('Tip alert logged in-app (configure Telegram/Discord in API & Alerts tab for external push).');
    } else if (data.dispatch?.sent) {
      showToast('Tip alert pushed to your Telegram / Discord channel!');
    } else {
      showToast('Alert push failed — check your Telegram / Discord credentials in API & Alerts.');
    }
  };

  const handlePollExternal = async () => {
    await fetch('/api/v1/autopilot/run', { method: 'POST' });
    await stream.refreshHealth();
  };

  const secondsAgo = Math.max(0, Math.floor((Date.now() - stream.lastTickTs) / 1000));
  const actionableTipsCount = useMemo(
    () =>
      (stream.tips?.tips || []).filter(
        (t) => Boolean(t.isToday) && (t.grade === 'A+' || t.grade === 'A')
      ).length,
    [stream.tips]
  );
  const betNowCount = useMemo(
    () =>
      (stream.tips?.tips || []).filter(
        (t) =>
          Boolean(t.isToday) &&
          (t.grade === 'A+' || t.grade === 'A' || (t.grade === 'B' && t.score >= 60))
      ).length,
    [stream.tips]
  );

  const under25Count = useMemo(
    () => (stream.under25Picks?.picks || []).filter((p) => Boolean(p.isToday)).length,
    [stream.under25Picks]
  );

  const navigateToSection = (tabId: TabId) => {
    setActiveTab(tabId);
    window.requestAnimationFrame(() => {
      document.getElementById('section-workspace')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-terminal-bg text-slate-100 overflow-x-hidden">
      {/* TOP REAL-TIME MISSION TELEMETRY STRIP */}
      <div className="bg-emerald-950/50 border-b border-emerald-500/30 px-4 sm:px-6 py-2">
        <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-2 text-emerald-300 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                stream.connected ? 'bg-emerald-400 animate-pulse-dot' : 'bg-rose-500'
              }`}
            />
            <span className="font-bold">
              {stream.connected ? 'LIVE WS ENGINE ONLINE' : 'RECONNECTING WS...'}
            </span>
            <span className="text-slate-500">|</span>
            <span className="truncate max-w-full">
              {stream.health?.realDataStatus?.footballComLiveFixtures
                ? `LIVE FOOTBALL.COM GH FUSED (${stream.health.realDataStatus.footballComLiveFixtures} Live Games • ${stream.health.realDataStatus.todayFixtures || 0} Today) + ${stream.health.realDataStatus.eplMatchesCount} EPL & ${stream.health.realDataStatus.gplMatchesCount} GPL Real MLE`
                : 'Syncing Live Football.com GH Odds + Real 2026/27 EPL & GPL MLE...'}
            </span>
            <span className="text-slate-500 hidden sm:inline">|</span>
            <span className="text-sky-300 hidden sm:inline">
              Tick #{stream.tickCount} • {stream.latencyMs !== null ? `${stream.latencyMs}ms RTT` : 'Syncing'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="text-slate-400">
              Kumasi / GMT: <span className="text-slate-100 font-semibold">{clockGmt}</span>
            </span>

            <div className="inline-flex items-center rounded bg-slate-900/90 border border-slate-700 overflow-hidden">
              {[
                { label: '0.8s', val: 0.8 },
                { label: '2s', val: 2.0 },
                { label: '5s', val: 5.0 },
              ].map((sp) => (
                <button
                  key={sp.label}
                  onClick={() => stream.setSpeed(sp.val)}
                  className={`px-2 py-0.5 text-[10px] transition-colors ${
                    Math.abs(stream.tickIntervalSec - sp.val) < 0.2
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            <button
              onClick={stream.togglePause}
              className={`px-2 py-0.5 rounded border flex items-center gap-1 transition-colors ${
                stream.paused
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-emerald-500/40'
              }`}
            >
              {stream.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              {stream.paused ? 'Paused' : 'Live'}
            </button>

            <button
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playAlertPing('exec');
                showToast(next ? 'Steam & Arbitrage audio pings enabled.' : 'Audio alerts muted.');
              }}
              className={`px-2 py-0.5 rounded border flex items-center gap-1 transition-colors ${
                soundEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900/80 text-slate-400 border-slate-700 hover:text-slate-200'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              Audio
            </button>
          </div>
        </div>
      </div>

      {/* TWO-ROW STICKY HEADER: ROW 1 = BRAND & TELEMETRY, ROW 2 = FULL-WIDTH SECTION NAV */}
      <header className="sticky top-0 z-30 bg-terminal-surface/95 backdrop-blur-md border-b border-terminal-border">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 space-y-2.5">
          {/* Header Row 1: Brand + Live Telemetry + Sync Burst */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-950/50 border border-emerald-400/30 shrink-0">
                <TrendingUp className="w-5 h-5 text-slate-950 stroke-[2.5]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                    ApexOdds <span className="text-emerald-400">GH</span>
                  </h1>
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-emerald-300 border border-emerald-500/30">
                    Quant v3.0
                  </span>
                </div>
                <p className="text-xs text-slate-400 hidden sm:block">
                  Dixon-Coles MLE • A+ Consensus Tips • 1,940-Book Arbitrage Machine
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/90 border border-slate-800 text-xs font-mono">
                <span
                  className={`w-2 h-2 rounded-full ${
                    stream.connected ? 'bg-emerald-400 animate-pulse-dot' : 'bg-rose-400'
                  }`}
                />
                <span className="text-emerald-400 font-semibold">{stream.fixtures.length || 21} Fixtures</span>
                <span className="text-slate-600">•</span>
                <span className="text-slate-300">
                  {(stream.health?.totalBooks || 1940).toLocaleString()} Books
                </span>
                <span className="text-slate-600 hidden sm:inline">•</span>
                <span className="text-slate-400 hidden sm:inline">{secondsAgo}s ago</span>
              </div>

              <button
                onClick={handleForceSync}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-medium transition-all flex items-center gap-1.5 active:scale-95 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncSpinning ? 'animate-spin' : ''}`} />
                <span>Sync Burst</span>
              </button>
            </div>
          </div>

          {/* Header Row 2: Full-Width Wrapping Section Bar (Every Section Always Visible) */}
          <nav
            aria-label="Mission sections"
            className="pt-2 border-t border-terminal-border/70 flex flex-wrap items-center gap-1.5"
          >
            {[
              { id: 'betnow' as TabId, label: 'Bet Now', icon: Zap, badge: betNowCount, highlight: true },
              { id: 'tips' as TabId, label: 'A+ Tips', icon: Award, badge: actionableTipsCount },
              { id: 'under25' as TabId, label: 'Under 2.5 Goals', icon: Target, badge: under25Count },
              { id: 'safe' as TabId, label: 'Safe Picks', icon: ShieldCheck, badge: stream.safePicks?.todaySafeCount },
              { id: 'matrix' as TabId, label: '+EV Matrix', icon: Table2, badge: matrixDisplayedFixtures.length },
              { id: 'radar' as TabId, label: 'Arb & Steam', icon: Flame, badge: stream.arbitrage.length },
              { id: 'lab' as TabId, label: 'MLE & Backtest', icon: Calculator },
              { id: 'ledger' as TabId, label: 'CLV Ledger', icon: BookOpenCheck, badge: stream.ledgerSummary?.openCount },
              { id: 'architecture' as TabId, label: 'API & Alerts', icon: Server, badge: '5/5' },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => navigateToSection(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap border ${
                    active
                      ? tab.highlight
                        ? 'bg-emerald-500 text-slate-950 font-extrabold border-emerald-400 shadow-sm shadow-emerald-950/60'
                        : 'bg-slate-800 text-white border-slate-600 shadow-sm'
                      : tab.highlight
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20 font-semibold'
                        : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active && tab.highlight
                        ? 'text-slate-950'
                        : active || tab.highlight
                          ? 'text-emerald-400'
                          : 'text-slate-400'
                    }`}
                  />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] leading-none font-mono rounded ${
                        active && tab.highlight
                          ? 'bg-slate-950/20 text-slate-950 font-bold'
                          : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* QUANTITATIVE RISK & FILTER CONTROL BAR */}
      <div className="bg-slate-950/80 border-b border-terminal-border">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-12 gap-3 items-center">
          <div className="xl:col-span-2 flex flex-col gap-1">
            <label className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Bankroll (GHS)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-xs font-mono font-semibold text-emerald-400">₵</span>
              <input
                type="number"
                min={100}
                step={100}
                value={bankroll}
                onChange={(e) => setBankroll(parseFloat(e.target.value) || 10000)}
                className="w-full pl-7 pr-3 py-1.5 bg-slate-900 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg text-sm font-mono text-white transition-colors"
              />
            </div>
          </div>

          <div className="xl:col-span-2 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Kelly Criterion
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={capActive}
                  onChange={(e) => setCapActive(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-7 h-4 bg-slate-800 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-400 peer-checked:after:bg-slate-950 after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-500 relative" />
                <span className="text-[10px] font-mono text-slate-300">3% Cap</span>
              </label>
            </div>
            <select
              value={kellyMultiplier}
              onChange={(e) => setKellyMultiplier(parseFloat(e.target.value))}
              className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg text-xs font-mono text-slate-200"
            >
              <option value={0.25}>Quarter-Kelly (0.25x)</option>
              <option value={0.125}>Eighth-Kelly (0.125x)</option>
              <option value={0.5}>Half-Kelly (0.50x)</option>
            </select>
          </div>

          <div className="xl:col-span-2 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Min Edge
              </label>
              <span className="text-xs font-mono font-bold text-emerald-400">+{minEv.toFixed(1)}% EV</span>
            </div>
            <div className="flex items-center gap-2 py-1">
              <input
                type="range"
                min={0}
                max={15}
                step={0.5}
                value={minEv}
                onChange={(e) => setMinEv(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          <div className="xl:col-span-2 flex flex-col gap-1">
            <label className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Target Bookmaker (1,940)
            </label>
            <select
              value={targetBookFilter}
              onChange={(e) => setTargetBookFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg text-xs font-mono text-slate-200"
            >
                <option value="Football.com GH">⚽ Football.com GH (Primary Live Feed)</option>
                <option value="ALL_BEST">Best Price (All 1,936 Books)</option>
                <option value="GCG_ONLY">🇬🇭 GCG Licensed Books Only (33)</option>
                <option value="SHARP_ONLY">⚡ Sharp &amp; Exchanges Only (42)</option>
                <option value="PREDICTION_ONLY">🔮 Prediction Markets Only (48)</option>
              <optgroup label="Flagship Operators">
                {FEATURED_BOOK_OPTIONS.map((bk) => (
                  <option key={bk} value={bk}>
                    {bk}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="xl:col-span-2 flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Lineup Verification
            </span>
            <label className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg cursor-pointer hover:border-slate-700 transition-colors">
              <span className="text-xs text-slate-200 font-medium">XI Gate (45-60m)</span>
              <input
                type="checkbox"
                checked={xiGateOnly}
                onChange={(e) => setXiGateOnly(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-8 h-4 bg-slate-800 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-400 peer-checked:after:bg-slate-950 after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-500 relative" />
            </label>
          </div>

          <div className="xl:col-span-2 flex flex-col gap-1">
            <label className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Team / Venue / Book
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Kotoko, SportyBet, Anfield..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg text-xs text-white placeholder-slate-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* MAIN WORKSPACE */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* KPI SUMMARY STRIP */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                Today&apos;s A+ / A Consensus Tips
              </p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-white">
                  {todayAPlusCount} A+
                </span>
                <span className="text-xs font-mono text-sky-400">
                  + {todayACount} A Strong
                </span>
              </div>
              <p className="mt-1 text-[11px] text-emerald-400 font-mono">
                {filteredFixtures.length} edges ≥ +{minEv.toFixed(1)}% • {stream.arbitrage.length} arbs
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                Highest Edge Detected
              </p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-emerald-400">
                  {topEdge ? `+${topEdge.evPct.toFixed(2)}%` : '+0.00%'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400 truncate max-w-[240px]">
                {topEdge
                  ? `${topEdge.home} vs ${topEdge.away} (${topEdge.selectedBook})`
                  : 'No edges above threshold'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Zap className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                Sharp Baseline Model
              </p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-lg font-bold font-mono text-slate-100">DC MLE + Shin/Power</span>
              </div>
              <p className="mt-1 text-[11px] text-sky-400 font-mono">
                55% L-BFGS-B MLE / 45% De-Vigged Sharp
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400">
              <BarChart3 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                Recommended Exposure
              </p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-white">
                  {formatGhs(totalRecommendedStake)}
                </span>
                <span className="text-xs font-mono text-emerald-400">
                  ({bankrollExposurePct.toFixed(1)}%)
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400 font-mono">
                {kellyLabel} • {capActive ? '3% Cap Active' : 'Uncapped'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400">
              <Coins className="w-5 h-5" />
            </div>
          </div>
        </section>

        {/* ACTIVE TAB VIEW */}
        <div id="section-workspace" className="scroll-mt-28">
        {activeTab === 'betnow' && (
          <BetNowView
            tipsBundle={stream.tips}
            bankroll={bankroll || 10000}
            kellyMultiplier={kellyMultiplier}
            onOpenMatch={(id) => setActiveModalMatchId(id)}
            onLogTip={handleLogTip}
            onPushSingleAlert={handlePushTipAlert}
            onSendDigest={handleSendBetNowDigest}
            onToast={showToast}
          />
        )}

        {activeTab === 'tips' && (
          <TipsEngineView
            tipsBundle={stream.tips}
            bankroll={bankroll || 10000}
            kellyMultiplier={kellyMultiplier}
            onOpenMatch={(id) => setActiveModalMatchId(id)}
            onLogTip={handleLogTip}
            onPushAlert={handlePushTipAlert}
          />
        )}

        {activeTab === 'under25' && (
          <Under25View
            under25Bundle={stream.under25Picks}
            bankroll={bankroll || 10000}
            kellyMultiplier={kellyMultiplier}
            onOpenMatch={(id) => setActiveModalMatchId(id)}
            onLogUnder25={handleLogUnder25}
            onPushAlert={handlePushUnder25Alert}
            onToast={showToast}
          />
        )}

        {activeTab === 'safe' && (
          <SafePicksView
            safePicks={stream.safePicks}
            onLogBet={handleLogBet}
            onToast={showToast}
          />
        )}

        {activeTab === 'matrix' && (
          <OddsMatrixView
            fixtures={matrixDisplayedFixtures}
            gradeByMatchId={gradeByMatchId}
            totalCount={stream.fixtures.length || 21}
            selectedLeague={selectedLeague}
            onSelectLeague={setSelectedLeague}
            showAllLines={showAllMatrixLines}
            onToggleShowAllLines={setShowAllMatrixLines}
            changedIds={stream.changedIds}
            tickCount={stream.tickCount}
            onOpenModal={(id) => setActiveModalMatchId(id)}
            onQuickLogBet={handleQuickLogBet}
          />
        )}

        {activeTab === 'radar' && (
          <ArbSteamRadarView
            arbitrage={stream.arbitrage}
            steamAlerts={stream.steamAlerts}
            onOpenMatch={(id) => setActiveModalMatchId(id)}
          />
        )}

        {activeTab === 'lab' && (
          <DixonColesLabView fixtures={stream.fixtures} onToast={showToast} />
        )}

        {activeTab === 'ledger' && (
          <MissionLedgerView onToast={showToast} refreshSignal={ledgerRefreshSignal} />
        )}

        {activeTab === 'architecture' && (
          <ArchitectureView
            health={stream.health}
            workerLogs={stream.workerLogs}
            onPollExternal={handlePollExternal}
            onRefreshHealth={stream.refreshHealth}
            onToast={showToast}
          />
        )}
        </div>
      </main>

      {/* 1,940-BOOK MATCH DEEP-DIVE MODAL */}
      <MatchDeepDiveModal
        matchId={activeModalMatchId}
        bankroll={bankroll || 10000}
        kellyMultiplier={kellyMultiplier}
        capActive={capActive}
        onClose={() => setActiveModalMatchId(null)}
        onLogBet={handleLogBet}
      />

      {/* TOAST */}
      <div
        className={`fixed bottom-4 right-4 z-50 transition-all duration-300 bg-slate-900 border border-emerald-500/40 text-slate-100 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 text-xs font-medium ${
          toastVisible ? 'translate-y-0 opacity-100' : 'translate-y-16 opacity-0 pointer-events-none'
        }`}
      >
        <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>{toastMsg}</span>
      </div>
    </div>
  );
}
