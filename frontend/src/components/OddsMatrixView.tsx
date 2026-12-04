import React from 'react';
import { ChevronRight, Info, PlusCircle, Search } from 'lucide-react';
import { formatGhs } from '../lib/quant';
import type { AnalyzedFixture } from '../types';

interface OddsMatrixViewProps {
  fixtures: AnalyzedFixture[];
  gradeByMatchId: Record<string, { grade: string; score: number }>;
  totalCount: number;
  selectedLeague: string;
  onSelectLeague: (league: string) => void;
  showAllLines: boolean;
  onToggleShowAllLines: (showAll: boolean) => void;
  changedIds: Set<string>;
  tickCount: number;
  onOpenModal: (matchId: string) => void;
  onQuickLogBet: (match: AnalyzedFixture) => void;
}

const LEAGUES = [
  { id: 'TODAY', label: '🔥 Today Only' },
  { id: 'All', label: 'All Leagues' },
  { id: 'Premier League (Football.com GH)', label: '🏴󠁧󠁢󠁥󠁮󠁧󠁿 Premier League' },
  { id: 'LaLiga (Football.com GH)', label: '🇪🇸 LaLiga' },
  { id: 'UEFA Champions League', label: '🏆 Champions League' },
  { id: 'Ghana Premier League (MD13)', label: '🇬🇭 Ghana Premier League' },
];

export const OddsMatrixView: React.FC<OddsMatrixViewProps> = ({
  fixtures,
  gradeByMatchId,
  totalCount,
  selectedLeague,
  onSelectLeague,
  showAllLines,
  onToggleShowAllLines,
  changedIds,
  tickCount,
  onOpenModal,
  onQuickLogBet,
}) => {
  return (
    <div className="space-y-4">
      {/* League Filter Pills & Legend */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {LEAGUES.map((lg) => {
            const active = selectedLeague === lg.id;
            return (
              <button
                key={lg.id}
                onClick={() => onSelectLeague(lg.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500 text-slate-950 font-semibold shadow-sm shadow-emerald-950/50'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                }`}
              >
                {lg.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 font-mono text-[10px]">
            <button
              onClick={() => onToggleShowAllLines(true)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                showAllLines ? 'bg-sky-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              All Live Games ({fixtures.length})
            </button>
            <button
              onClick={() => onToggleShowAllLines(false)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                !showAllLines ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              +EV Edges Only
            </button>
          </div>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" /> XI Gate Verified
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" /> Pending 45m
          </span>
        </div>
      </div>

      {/* Main Matrix Table */}
      <div className="bg-terminal-card border border-terminal-border rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900/90 border-b border-terminal-border text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">Fixture, Venue &amp; Kickoff (GMT)</th>
                <th className="py-3.5 px-4">Target Market</th>
                <th className="py-3.5 px-4">
                  DC + Sharp (<span className="normal-case font-mono">P<sub>true</sub></span>)
                </th>
                <th className="py-3.5 px-4">Sharp Reference</th>
                <th className="py-3.5 px-4">Best Target Book &amp; Price</th>
                <th className="py-3.5 px-4 text-right">EV % Edge</th>
                <th className="py-3.5 px-4 text-right">Kelly Stake (GHS)</th>
                <th className="py-3.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-terminal-border/70 text-sm">
              {fixtures.map((m) => {
                const isChanged = changedIds.has(m.id);
                const flashClass =
                  isChanged && m.lastTickDir === 'up'
                    ? 'flash-up'
                    : isChanged && m.lastTickDir === 'down'
                      ? 'flash-down'
                      : '';
                const isGpl = m.league.includes('Ghana');
                const leagueTagClass = isGpl
                  ? 'text-amber-300 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded'
                  : 'text-sky-300 bg-sky-500/10 border border-sky-500/20 px-1.5 py-0.5 rounded';

                return (
                  <tr
                    key={`${m.id}-${isChanged ? tickCount : 's'}`}
                    onClick={() => onOpenModal(m.id)}
                    className={`hover:bg-terminal-hover transition-colors cursor-pointer group ${flashClass}`}
                  >
                    {/* Fixture */}
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        {gradeByMatchId[m.id] && gradeByMatchId[m.id].grade !== 'PASS' && (
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                              gradeByMatchId[m.id].grade === 'A+'
                                ? 'bg-emerald-500 text-slate-950'
                                : gradeByMatchId[m.id].grade === 'A'
                                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {gradeByMatchId[m.id].grade}
                          </span>
                        )}
                        {m.isToday && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                            TODAY
                          </span>
                        )}
                        <span className={`text-[10px] font-mono uppercase tracking-wider ${leagueTagClass}`}>
                          {m.league}
                        </span>
                        {m.mleCalibrated && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                            MLE
                          </span>
                        )}
                        {m.xiVerified ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                            title={m.xiDetail}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> XI Verified
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30"
                            title={m.xiDetail}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" /> Pending 45m
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-white group-hover:text-emerald-300 transition-colors">
                        {m.home} <span className="text-slate-500 font-normal">vs</span> {m.away}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>{m.kickoff}</span>
                        <span className="text-slate-600">•</span>
                        <span className="text-slate-500">{m.venue}</span>
                        {m.footballCom?.gameId && (
                          <a
                            href={m.footballCom.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-emerald-400 hover:underline font-semibold"
                          >
                            • Football.com ID #{m.footballCom.gameId} ↗
                          </a>
                        )}
                      </div>
                    </td>

                    {/* Target Market */}
                    <td className="py-3.5 px-4">
                      <span className="inline-block px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs font-medium text-slate-200">
                        {m.market}
                      </span>
                      <div className="text-[11px] font-mono text-slate-500 mt-1">
                        xG: {m.xg} • ρ={m.rho.toFixed(2)}
                      </div>
                    </td>

                    {/* True Prob */}
                    <td className="py-3.5 px-4 font-mono">
                      <div className="text-sm font-bold text-sky-400">{(m.pTrue * 100).toFixed(1)}%</div>
                      <div className="text-[11px] text-slate-400">Fair: {m.fairOdds.toFixed(2)}</div>
                    </td>

                    {/* Sharp Ref */}
                    <td className="py-3.5 px-4 font-mono">
                      <div className="text-xs font-semibold text-purple-300">
                        PM: {m.sharpOdds.toFixed(2)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Pin: {m.pinnacleOdds.toFixed(2)}
                      </div>
                    </td>

                    {/* Best Price */}
                    <td className="py-3.5 px-4">
                      <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 shadow-sm">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                              {m.selectedBook}
                            </span>
                            {m.selectedIsGcg && (
                              <span
                                className="text-[9px] font-mono px-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                title="Gaming Commission of Ghana Licensed"
                              >
                                GCG
                              </span>
                            )}
                          </div>
                          <div className="text-base font-mono font-bold text-emerald-400 flex items-center gap-1">
                            {m.selectedOdds.toFixed(2)}
                            {isChanged && m.lastTickDir === 'up' && (
                              <span className="text-[10px] text-emerald-300">▲</span>
                            )}
                            {isChanged && m.lastTickDir === 'down' && (
                              <span className="text-[10px] text-rose-400">▼</span>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-emerald-400 opacity-70 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </td>

                    {/* EV Edge */}
                    <td className="py-3.5 px-4 text-right font-mono">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-md text-sm shadow-sm ${
                          m.evPct >= 5
                            ? 'bg-emerald-500 text-slate-950 font-bold'
                            : m.evPct >= 0
                              ? 'bg-slate-800 text-emerald-400 font-semibold'
                              : 'bg-rose-500/15 text-rose-400 font-semibold'
                        }`}
                      >
                        {m.evPct >= 0 ? '+' : ''}
                        {m.evPct.toFixed(2)}%
                      </span>
                      <div className="text-[10px] text-slate-400 mt-1">Edge vs Sharp</div>
                    </td>

                    {/* Kelly Stake */}
                    <td className="py-3.5 px-4 text-right font-mono">
                      <div className="text-sm font-bold text-white">{formatGhs(m.stakeGhs)}</div>
                      <div className="text-[11px] text-slate-400">
                        {m.finalStakePct.toFixed(2)}% bankroll{' '}
                        {m.isCapped && (
                          <span className="text-amber-400" title="Capped at 3.0% Max Limit">
                            [Cap]
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Quick Execution Log */}
                    <td
                      className="py-3.5 px-3 text-right"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickLogBet(m);
                      }}
                    >
                      <button
                        type="button"
                        title="Log this +EV execution to the persistent Mission Ledger"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-300 border border-slate-700 hover:border-emerald-500/40 text-xs font-mono transition-colors"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        Log
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {fixtures.length === 0 && (
          <div className="py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto mb-3 text-slate-500">
              <Search className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-200">No +EV Lines Match Current Filters</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              Lower the minimum EV% threshold slider (e.g., to 0.0%) or toggle off the Starting XI Gate
              filter to view all {totalCount} verified December 1–6, 2026 fixtures.
            </p>
          </div>
        )}
      </div>

      {/* Methodology Footer */}
      <div className="bg-slate-900/50 border border-slate-800/80 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p>
            <strong className="text-slate-200">
              True Probability Benchmark (<span className="font-mono">P<sub>true</sub></span>):
            </strong>{' '}
            Derived by blending Dixon-Coles bivariate Poisson + 14-pillar team strength ratings (55%)
            with de-vigged crowd liquidity from Polymarket &amp; Kalshi (45%). Formula:{' '}
            <code className="font-mono text-emerald-400 bg-slate-950 px-1.5 py-0.5 rounded">
              EV% = ((P_true × Local_Odds) - 1) × 100
            </code>
            .
          </p>
        </div>
        <span className="font-mono text-[11px] text-slate-500 shrink-0">Schedule Epoch: Dec 1–6, 2026</span>
      </div>
    </div>
  );
};
