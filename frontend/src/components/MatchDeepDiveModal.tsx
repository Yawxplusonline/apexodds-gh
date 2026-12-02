import React, { useCallback, useEffect, useState } from 'react';
import { PlusCircle, X } from 'lucide-react';
import { computeKelly, formatGhs } from '../lib/quant';
import type { MatchBooksResponse } from '../types';

interface MatchDeepDiveModalProps {
  matchId: string | null;
  bankroll: number;
  kellyMultiplier: number;
  capActive: boolean;
  onClose: () => void;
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
}

export const MatchDeepDiveModal: React.FC<MatchDeepDiveModalProps> = ({
  matchId,
  bankroll,
  kellyMultiplier,
  capActive,
  onClose,
  onLogBet,
}) => {
  const [data, setData] = useState<MatchBooksResponse | null>(null);
  const [group, setGroup] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);

  const [calcProb, setCalcProb] = useState<number>(50);
  const [calcOdds, setCalcOdds] = useState<number>(2.0);
  const [calcBook, setCalcBook] = useState<string>('SportyBet GH');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const fetchBooks = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        group,
        search,
        page: String(page),
        page_size: '48',
      });
      const res = await fetch(`/api/v1/matches/${encodeURIComponent(matchId)}/books?${qs}`);
      if (res.ok) {
        const json: MatchBooksResponse = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [matchId, group, search, page]);

  useEffect(() => {
    setGroup('ALL');
    setSearch('');
    setPage(1);
  }, [matchId]);

  useEffect(() => {
    void fetchBooks();
  }, [fetchBooks]);

  // Initialize sandbox inputs when a new match loads
  useEffect(() => {
    if (data?.match) {
      setCalcProb(Number((data.match.pTrue * 100).toFixed(2)));
      setCalcOdds(Number(data.match.bestAll.odds.toFixed(2)));
      setCalcBook(data.match.bestAll.book);
    }
  }, [data?.match.id]);

  // Close on Escape
  useEffect(() => {
    if (!matchId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [matchId, onClose]);

  if (!matchId) return null;

  const m = data?.match;
  const p = Math.max(0.01, Math.min(0.99, calcProb / 100));
  const evPct = (p * calcOdds - 1) * 100;
  const kelly = computeKelly(p, calcOdds, bankroll, kellyMultiplier, capActive);

  const handleLogExecution = async () => {
    if (!m) return;
    setSubmitting(true);
    try {
      await onLogBet({
        matchId: m.id,
        fixture: `${m.home} vs ${m.away}`,
        league: m.league,
        market: m.market,
        bookmaker: calcBook,
        oddsTaken: calcOdds,
        pTrue: p,
        evPct,
        stakeGhs: Math.max(10, Number(kelly.stakeGhs.toFixed(2)) || 100),
        closingOdds: m.fairOdds,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-terminal-surface border border-slate-800 rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {m?.league || 'Loading...'}
              </span>
              <span className="text-xs font-mono text-slate-400">{m?.kickoff}</span>
              <span className="text-xs font-mono text-sky-400">{m?.venue}</span>
              {m && (
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                    m.xiVerified
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                  }`}
                >
                  {m.xiVerified ? '✓ Starting XI Gate Verified' : '⏳ Pending 45m Window'}
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white mt-1">
              {m ? `${m.home} vs ${m.away}` : 'Loading 1,940-Book Deep-Dive...'}
            </h2>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-6">
          {m && (
            <>
              {/* Top Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left 7 Cols: Decomposition + Top Scorelines */}
                <div className="lg:col-span-7 bg-terminal-card border border-slate-800 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Sharp Baseline Decomposition (<span className="font-mono">P<sub>true</sub></span>)
                    </h3>
                    <span className="text-xs font-mono font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 rounded-md">
                      {m.market}
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">Dixon-Coles Poisson + 14-Pillar Model (55%)</span>
                        <span className="font-mono font-semibold text-sky-400">
                          {(m.dcProb * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden">
                        <div className="h-full bg-sky-500 rounded-full" style={{ width: `${m.dcProb * 100}%` }} />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">Polymarket / Kalshi Crowd De-Vig (45%)</span>
                        <span className="font-mono font-semibold text-purple-400">
                          {(m.pmProb * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden">
                        <div className="h-full bg-purple-500 rounded-full" style={{ width: `${m.pmProb * 100}%` }} />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800">
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-semibold text-white">
                          Blended True Probability (<span className="font-mono">P<sub>true</sub></span>) &amp; Fair Odds
                        </span>
                        <span className="font-mono font-bold text-emerald-400">
                          {(m.pTrue * 100).toFixed(2)}% (Fair: {m.fairOdds.toFixed(3)})
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${m.pTrue * 100}%` }} />
                      </div>
                    </div>
                  </div>

                  {/* Top Exact Scorelines Mini Strip */}
                  {data?.dixonColes?.topScorelines && (
                    <div className="pt-2 border-t border-slate-800">
                      <div className="text-[10px] font-mono uppercase text-slate-500 mb-2">
                        Dixon-Coles Top Exact Scorelines (λ={m.lambdaHome}–{m.lambdaAway}, ρ={m.rho})
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 font-mono text-[11px]">
                        {data.dixonColes.topScorelines.slice(0, 6).map((sc) => (
                          <div
                            key={sc.score}
                            className="bg-slate-950 border border-slate-800 rounded-md px-2 py-1 text-center"
                          >
                            <div className="text-white font-bold">{sc.score}</div>
                            <div className="text-emerald-400 text-[10px]">{(sc.prob * 100).toFixed(1)}%</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div className="bg-slate-900/90 border border-slate-800/80 rounded-lg p-2.5">
                      <span className="text-[10px] uppercase text-slate-500 block">Expected Goals (xG)</span>
                      <span className="text-xs font-mono font-semibold text-slate-200">{m.xg}</span>
                    </div>
                    <div className="bg-slate-900/90 border border-slate-800/80 rounded-lg p-2.5">
                      <span className="text-[10px] uppercase text-slate-500 block">14-Pillar Spine</span>
                      <span className="text-xs font-mono font-semibold text-emerald-400">{m.spineRating}</span>
                    </div>
                    <div className="bg-slate-900/90 border border-slate-800/80 rounded-lg p-2.5 col-span-2 sm:col-span-1">
                      <span className="text-[10px] uppercase text-slate-500 block">XI Gate Status</span>
                      <span className="text-xs font-mono font-semibold text-slate-200">{m.xiDetail}</span>
                    </div>
                  </div>
                </div>

                {/* Right 5 Cols: Interactive EV & Kelly Execution Sandbox */}
                <div className="lg:col-span-5 bg-terminal-card border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Interactive EV, Kelly &amp; Execution Sandbox
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Click any of the 1,940 books below to load its price, then log directly to SQLite Ledger.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">True Prob (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="1"
                        max="99"
                        value={calcProb}
                        onChange={(e) => setCalcProb(parseFloat(e.target.value) || 50)}
                        className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">
                        Odds ({calcBook})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="1.01"
                        value={calcOdds}
                        onChange={(e) => setCalcOdds(parseFloat(e.target.value) || 2.0)}
                        className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg font-mono text-sm text-emerald-400 font-bold focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400">Calculated EV %:</span>
                      <span
                        className={`font-mono font-bold text-base ${
                          evPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {evPct >= 0 ? '+' : ''}
                        {evPct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400">Fractional Kelly %:</span>
                      <span className="font-mono text-slate-200">
                        {kelly.rawFractionalPct.toFixed(2)}% (Final: {kelly.finalStakePct.toFixed(2)}%)
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs pt-1.5 border-t border-slate-800">
                      <span className="text-slate-300 font-medium">Recommended Stake:</span>
                      <span className="font-mono font-bold text-sm text-white">
                        {formatGhs(kelly.stakeGhs)}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={handleLogExecution}
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    <PlusCircle className="w-4 h-4" />
                    {submitting ? 'Logging Execution...' : `Log ${formatGhs(Math.max(10, kelly.stakeGhs || 100))} on ${calcBook}`}
                  </button>
                </div>
              </div>

              {/* Bottom Section: Full 1,940-Book Server-Paginated Grid */}
              <div className="space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">
                        Full 1,940-Sportsbook, Exchange &amp; Prediction Market Matrix
                      </h3>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        🇬🇭 GCG Licensed Tagged
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-sky-500/15 text-sky-300 border border-sky-500/30">
                        {data?.totalMatching.toLocaleString() || 0} Matching Feeds
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Sorted highest decimal price first. Click any book card to load into the execution sandbox.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={group}
                      onChange={(e) => {
                        setGroup(e.target.value);
                        setPage(1);
                      }}
                      className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg font-mono text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="ALL">All 5 Architecture Groups (1,940)</option>
                      <option value="GCG">🇬🇭 GCG Licensed Operators Only (32)</option>
                      <option value="SHARP">⚡ Sharp &amp; Exchanges Only (42)</option>
                      <option value="betb2b">1. BetB2B &amp; White-Label Clones (540)</option>
                      <option value="prediction">2. Prediction &amp; Web3 Markets (48)</option>
                      <option value="global">3. Global, Sharps &amp; Exchanges (800)</option>
                      <option value="ghana">4. Ghana &amp; Pan-African XHR (548)</option>
                      <option value="livescore">5. Live Scores &amp; Match Feeds (4)</option>
                    </select>
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search 1,940 books..."
                      className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none w-44"
                    />
                  </div>
                </div>

                {loading && !data ? (
                  <div className="py-10 text-center text-xs font-mono text-slate-400">
                    Fetching 1,940-book matrix from FastAPI...
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {(data?.books || []).map((b) => (
                      <div
                        key={b.name}
                        onClick={() => {
                          setCalcOdds(b.odds);
                          setCalcBook(b.name);
                        }}
                        className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-all ${
                          b.isBest
                            ? 'bg-emerald-500/15 border-emerald-500/50 shadow-sm'
                            : 'bg-slate-950/80 border-slate-800/80 hover:border-slate-600'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center gap-1">
                            <span
                              className={`text-xs font-semibold truncate ${
                                b.isBest ? 'text-emerald-300' : 'text-slate-200'
                              }`}
                              title={b.name}
                            >
                              {b.name}
                            </span>
                            {b.isGcg && (
                              <span className="text-[9px] font-mono px-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                                GCG
                              </span>
                            )}
                            {b.isSharp && (
                              <span className="text-[9px] font-mono px-1 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 shrink-0">
                                SHARP
                              </span>
                            )}
                            {b.isBest && (
                              <span className="text-[9px] font-mono px-1 rounded bg-emerald-500 text-slate-950 font-bold shrink-0">
                                BEST
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-slate-500">
                            Implied: {b.impliedProb.toFixed(1)}%
                          </span>
                        </div>

                        <div className="text-right font-mono shrink-0">
                          <div className={`text-sm font-bold ${b.isBest ? 'text-emerald-400' : 'text-white'}`}>
                            {b.odds.toFixed(2)}
                          </div>
                          <div className={`text-[10px] ${b.evPct >= 0 ? 'text-emerald-400' : 'text-slate-500'}`}>
                            {b.evPct >= 0 ? '+' : ''}
                            {b.evPct.toFixed(1)}% EV
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Pagination */}
                {data && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs font-mono text-slate-400">
                    <span>
                      Page {data.page} of {data.totalPages} ({data.totalMatching.toLocaleString()} matching feeds)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-40 hover:border-emerald-500"
                      >
                        Prev
                      </button>
                      <button
                        disabled={page >= data.totalPages}
                        onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                        className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-40 hover:border-emerald-500"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
