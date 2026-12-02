import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calculator,
  Download,
  Scale,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import { formatGhs } from '../lib/quant';
import type {
  DevigAnalysis,
  DixonColesResult,
  FixtureSnapshot,
  MleLeagueStatus,
} from '../types';

interface DixonColesLabViewProps {
  fixtures: FixtureSnapshot[];
  onToast: (msg: string) => void;
}

type LabSubTab = 'mle' | 'devig' | 'heatmap';

export const DixonColesLabView: React.FC<DixonColesLabViewProps> = ({ fixtures, onToast }) => {
  const [subTab, setSubTab] = useState<LabSubTab>('mle');

  // --- Sub-tab 1: MLE Calibration & Walk-Forward Backtest ---
  const [mleLeague, setMleLeague] = useState<'EPL' | 'GPL'>('EPL');
  const [xiDecay, setXiDecay] = useState<number>(0.0022);
  const [minBtEv, setMinBtEv] = useState<number>(3.0);
  const [mleStatus, setMleStatus] = useState<Record<string, MleLeagueStatus> | null>(null);
  const [training, setTraining] = useState<boolean>(false);
  const [importingFd, setImportingFd] = useState<boolean>(false);
  const [csvText, setCsvText] = useState<string>('');
  const [showCsvBox, setShowCsvBox] = useState<boolean>(false);

  // --- Sub-tab 2: Shin / Power De-Vig Lab ---
  const [devigOdds, setDevigOdds] = useState<[string, string, string]>(['1.85', '3.55', '4.40']);
  const [devigMode, setDevigMode] = useState<'3way' | '2way'>('3way');
  const [devigResult, setDevigResult] = useState<DevigAnalysis | null>(null);

  // --- Sub-tab 3: 6x6 Scoreline Heatmap ---
  const [selectedId, setSelectedId] = useState<string>(fixtures[0]?.id || 'gpl-md13-kot-hoa');
  const [lambdaHome, setLambdaHome] = useState<number>(1.64);
  const [lambdaAway, setLambdaAway] = useState<number>(0.78);
  const [rho, setRho] = useState<number>(-0.14);
  const [spineShift, setSpineShift] = useState<number>(0.0);
  const [dcResult, setDcResult] = useState<DixonColesResult | null>(null);

  const loadMleStatus = useCallback(async () => {
    const res = await fetch('/api/v1/quant/mle/status');
    if (res.ok) {
      setMleStatus(await res.json());
    }
  }, []);

  useEffect(() => {
    void loadMleStatus();
  }, [loadMleStatus]);

  // Run Shin/Power De-Vig whenever inputs change
  useEffect(() => {
    let active = true;
    const oddsNums =
      devigMode === '3way'
        ? [parseFloat(devigOdds[0]) || 1.85, parseFloat(devigOdds[1]) || 3.5, parseFloat(devigOdds[2]) || 4.2]
        : [parseFloat(devigOdds[0]) || 1.91, parseFloat(devigOdds[1]) || 1.95];
    const labels = devigMode === '3way' ? ['Home (1)', 'Draw (X)', 'Away (2)'] : ['Over / Side A', 'Under / Side B'];

    const t = window.setTimeout(async () => {
      const res = await fetch('/api/v1/quant/devig', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ odds: oddsNums, labels }),
      });
      if (res.ok && active) {
        setDevigResult(await res.json());
      }
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [devigOdds, devigMode]);

  // Run 6x6 Heatmap solver
  useEffect(() => {
    let active = true;
    const t = window.setTimeout(async () => {
      const res = await fetch('/api/v1/quant/dixon-coles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lambdaHome, lambdaAway, rho, spineShift }),
      });
      if (res.ok && active) {
        setDcResult(await res.json());
      }
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [lambdaHome, lambdaAway, rho, spineShift]);

  const handleTrainMle = async () => {
    setTraining(true);
    try {
      const res = await fetch('/api/v1/quant/mle/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          league: mleLeague,
          xiDecay,
          minEvPct: minBtEv,
          applyToMatrix: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Training failed');
      await loadMleStatus();
      onToast(
        `Re-fitted ${mleLeague} Dixon-Coles MLE (Home Adv +${data.model.homeAdvantagePct}%, OOS Brier ${data.backtest.brierScore}) & updated ${data.appliedFixtures} live fixtures.`
      );
    } catch (err) {
      onToast(`MLE error: ${err instanceof Error ? err.message : 'Failed'}`);
    } finally {
      setTraining(false);
    }
  };

  const handleImportFootballData = async () => {
    setImportingFd(true);
    try {
      const res = await fetch('/api/v1/quant/mle/import-football-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seasonCode: '2627', xiDecay }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Download failed');
      setMleLeague('EPL');
      await loadMleStatus();
      onToast(`Trained EPL MLE on ${data.model.matchesUsed} REAL 2025/26–2026/27 Football-Data.co.uk matches!`);
    } catch (err) {
      onToast(`Football-Data note: ${err instanceof Error ? err.message : 'Unavailable'}`);
    } finally {
      setImportingFd(false);
    }
  };

  const handleImportEspnGpl = async () => {
    setImportingFd(true);
    try {
      const res = await fetch(`/api/v1/quant/mle/import-espn-gpl?xi_decay=${xiDecay}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Download failed');
      setMleLeague('GPL');
      await loadMleStatus();
      onToast(`Trained GPL MLE on ${data.model.matchesUsed} REAL played ESPN Ghana Premier League matches!`);
    } catch (err) {
      onToast(`ESPN GPL note: ${err instanceof Error ? err.message : 'Unavailable'}`);
    } finally {
      setImportingFd(false);
    }
  };

  const handleUploadCsv = async () => {
    if (!csvText.trim()) return;
    setTraining(true);
    try {
      const res = await fetch('/api/v1/quant/mle/upload-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ league: mleLeague, csvText, xiDecay }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Invalid CSV');
      await loadMleStatus();
      setShowCsvBox(false);
      onToast(`Trained ${mleLeague} MLE on ${data.model.matchesUsed} uploaded CSV matches!`);
    } catch (err) {
      onToast(`CSV error: ${err instanceof Error ? err.message : 'Parse error'}`);
    } finally {
      setTraining(false);
    }
  };

  const activeMle = mleStatus?.[mleLeague];
  const bt = activeMle?.backtest;
  const model = activeMle?.model;
  const maxHeat = dcResult ? Math.max(...dcResult.heatmap.flat(), 0.01) : 0.15;

  // Build SVG polyline for Out-of-Sample Equity Curve
  const renderEquitySvg = () => {
    const pts = bt?.equityCurve || [];
    if (pts.length < 2) return null;
    const width = 560;
    const height = 140;
    const vals = pts.map((p) => p.equity);
    const minV = Math.min(...vals, 9500);
    const maxV = Math.max(...vals, 10500);
    const span = Math.max(100, maxV - minV);
    const coords = pts
      .map((p, idx) => {
        const x = (idx / (pts.length - 1)) * (width - 20) + 10;
        const y = height - 15 - ((p.equity - minV) / span) * (height - 30);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const baselineY = height - 15 - ((10000 - minV) / span) * (height - 30);

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36">
        <line x1="10" y1={baselineY} x2={width - 10} y2={baselineY} stroke="#334155" strokeDasharray="4 4" strokeWidth="1" />
        <polyline fill="none" stroke="#10B981" strokeWidth="2.5" points={coords} />
      </svg>
    );
  };

  return (
    <div className="space-y-5">
      {/* SUB-TAB NAVIGATION */}
      <div className="bg-terminal-card border border-sky-500/30 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-sky-400" />
            <h2 className="text-base font-bold text-white">
              Quantitative Calibration, Walk-Forward Backtest &amp; Shin/Power De-Vig Suite
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Real SciPy L-BFGS-B Dixon-Coles MLE optimizer, out-of-sample Brier/Log-Loss backtester, and favorite-longshot de-vigging lab.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-slate-950 border border-slate-800 gap-1 self-start lg:self-auto">
          {[
            { id: 'mle' as LabSubTab, label: 'MLE & Backtest', icon: BarChart3 },
            { id: 'devig' as LabSubTab, label: 'Shin / Power De-Vig', icon: Scale },
            { id: 'heatmap' as LabSubTab, label: '6×6 Scoreline Lab', icon: Sliders },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  subTab === t.id ? 'bg-sky-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* SUB-TAB 1: REAL DIXON-COLES MLE CALIBRATION & WALK-FORWARD BACKTEST */}
      {/* ================================================================= */}
      {subTab === 'mle' && (
        <div className="space-y-5">
          {/* Controls Bar */}
          <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-1">
                {(['EPL', 'GPL'] as const).map((lk) => (
                  <button
                    key={lk}
                    onClick={() => setMleLeague(lk)}
                    className={`px-3 py-1 rounded text-xs font-mono font-bold transition-colors ${
                      mleLeague === lk ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lk === 'GPL' ? '🇬🇭 Ghana Premier League' : '🏴󠁧󠁢󠁥󠁮󠁧󠁿 English Premier League'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs font-mono bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-lg">
                <span className="text-slate-400">Time Decay ξ:</span>
                <input
                  type="range"
                  min={0}
                  max={0.008}
                  step={0.0002}
                  value={xiDecay}
                  onChange={(e) => setXiDecay(parseFloat(e.target.value))}
                  className="w-24"
                />
                <span className="text-emerald-400 font-bold">{xiDecay.toFixed(4)}</span>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-lg">
                <span className="text-slate-400">BT Min EV:</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  step={0.5}
                  value={minBtEv}
                  onChange={(e) => setMinBtEv(parseFloat(e.target.value) || 3.0)}
                  className="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white text-xs"
                />
                <span className="text-slate-400">%</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleTrainMle}
                disabled={training}
                className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <Activity className={`w-3.5 h-3.5 ${training ? 'animate-spin' : ''}`} />
                {training ? 'Optimizing L-BFGS-B...' : 'Re-Fit MLE & Apply'}
              </button>

              <button
                onClick={handleImportFootballData}
                disabled={importingFd}
                className="px-3 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 font-semibold text-xs flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                {importingFd ? 'Downloading...' : 'Sync Real 26/27 EPL'}
              </button>

              <button
                onClick={handleImportEspnGpl}
                disabled={importingFd}
                className="px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-semibold text-xs flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Sync Real ESPN GPL
              </button>

              <button
                onClick={() => setShowCsvBox((s) => !s)}
                className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload CSV
              </button>
            </div>
          </div>

          {/* Optional Custom CSV Upload Box */}
          {showCsvBox && (
            <div className="bg-terminal-card border border-amber-500/30 rounded-xl p-4 space-y-3">
              <div className="text-xs text-slate-300 font-semibold">
                Paste Football-Data.co.uk CSV or custom CSV (<code className="font-mono text-emerald-400">date,home,away,home_goals,away_goals,odds_home,odds_draw,odds_away</code>) for {mleLeague}:
              </div>
              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="date,home,away,home_goals,away_goals,odds_home,odds_draw,odds_away&#10;2026-10-05,Asante Kotoko S.C.,Accra Hearts of Oak S.C.,2,1,1.85,3.20,4.50"
                className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowCsvBox(false)}
                  className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  onClick={handleUploadCsv}
                  className="px-4 py-1.5 rounded bg-emerald-500 text-slate-950 font-bold text-xs"
                >
                  Parse &amp; Fit MLE
                </button>
              </div>
            </div>
          )}

          {/* Fitted MLE & Walk-Forward KPI Cards */}
          {model && bt && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 font-mono">
                <div className="bg-terminal-card border border-terminal-border rounded-xl p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">Home Advantage (γ)</div>
                  <div className="text-lg font-bold text-emerald-400 mt-1">
                    +{model.homeAdvantagePct}%
                  </div>
                  <div className="text-[10px] text-slate-500">γ={model.homeAdvantage} • ρ={model.rho}</div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-xl p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">OOS Brier Score</div>
                  <div className="text-lg font-bold text-sky-400 mt-1">{bt.brierScore}</div>
                  <div className="text-[10px] text-slate-500">Log-Loss: {bt.logLoss}</div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-xl p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">OOS Sample</div>
                  <div className="text-lg font-bold text-white mt-1">{bt.outOfSampleMatches}</div>
                  <div className="text-[10px] text-slate-500">Trained on {bt.trainMatches} matches</div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-xl p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">+EV Hit Rate</div>
                  <div className="text-lg font-bold text-amber-300 mt-1">{bt.hitRatePct}%</div>
                  <div className="text-[10px] text-slate-500">
                    {bt.wins}W / {bt.totalBets} bets
                  </div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-xl p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">Flat-Stake ROI</div>
                  <div
                    className={`text-lg font-bold mt-1 ${
                      bt.flatRoiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {bt.flatRoiPct >= 0 ? '+' : ''}
                    {bt.flatRoiPct}%
                  </div>
                  <div className="text-[10px] text-slate-500">1X2 +EV Filter</div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-xl p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">0.25x Kelly End</div>
                  <div
                    className={`text-lg font-bold mt-1 ${
                      bt.kellyRoiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatGhs(bt.kellyEndGhs)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {bt.kellyRoiPct >= 0 ? '+' : ''}
                    {bt.kellyRoiPct}% vs ₵10k
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Equity Curve + Market Breakdown */}
                <div className="lg:col-span-6 space-y-4">
                  <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Out-of-Sample Quarter-Kelly Equity Curve (GHS)
                      </h3>
                      <span className="text-[10px] font-mono text-slate-500">{activeMle?.source}</span>
                    </div>
                    <div className="bg-slate-950 border border-slate-900 rounded-lg p-2">
                      {renderEquitySvg()}
                    </div>
                  </div>

                  <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Out-of-Sample Market Breakdown
                    </h3>
                    <div className="grid grid-cols-3 gap-2.5 font-mono text-xs">
                      {bt.marketBreakdown.map((mb) => (
                        <div key={mb.market} className="bg-slate-950 border border-slate-800 rounded-lg p-3">
                          <div className="text-[10px] text-slate-400">{mb.market}</div>
                          <div
                            className={`text-base font-bold mt-1 ${
                              mb.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {mb.roiPct >= 0 ? '+' : ''}
                            {mb.roiPct}% ROI
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {mb.wins}/{mb.bets} ({mb.hitRatePct}%)
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Fitted Club Attack / Defense Power Ratings Table */}
                <div className="lg:col-span-6 bg-terminal-card border border-terminal-border rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-slate-900/90 border-b border-terminal-border flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                      Fitted {mleLeague} Club Strength Ratings (Attack α &amp; Defense β)
                    </h3>
                    <span className="text-[10px] font-mono text-emerald-400">
                      {model.converged ? '✓ L-BFGS-B Converged' : 'Iterated'}
                    </span>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead>
                        <tr className="bg-slate-950/70 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">Club</th>
                          <th className="py-2 px-3 text-right">Attack α</th>
                          <th className="py-2 px-3 text-right">Defense β</th>
                          <th className="py-2 px-3 text-right">Power Index</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {model.teamRatings.map((tr, i) => (
                          <tr key={tr.team} className="hover:bg-terminal-hover">
                            <td className="py-2 px-3 text-slate-500">{i + 1}</td>
                            <td className="py-2 px-3 font-sans font-semibold text-white">{tr.team}</td>
                            <td className={`py-2 px-3 text-right ${tr.attack >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {tr.attack >= 0 ? '+' : ''}
                              {tr.attack.toFixed(3)}
                            </td>
                            <td className={`py-2 px-3 text-right ${tr.defense <= 0 ? 'text-sky-400' : 'text-amber-300'}`}>
                              {tr.defense >= 0 ? '+' : ''}
                              {tr.defense.toFixed(3)}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-white">
                              {tr.powerIndex >= 0 ? '+' : ''}
                              {tr.powerIndex}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: SHIN & POWER DE-VIGGING CALCULATOR                     */}
      {/* ================================================================= */}
      {subTab === 'devig' && (
        <div className="space-y-5">
          <div className="bg-terminal-card border border-terminal-border rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Institutional De-Vigging Lab (Shin&apos;s Method vs Power vs Multiplicative vs Additive)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Strip bookmaker overround from Pinnacle / Bet365 quotes while correcting favorite-longshot bias.
                </p>
              </div>
              <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-1">
                <button
                  onClick={() => setDevigMode('3way')}
                  className={`px-3 py-1 rounded text-xs font-mono ${
                    devigMode === '3way' ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  3-Way (1X2)
                </button>
                <button
                  onClick={() => setDevigMode('2way')}
                  className={`px-3 py-1 rounded text-xs font-mono ${
                    devigMode === '2way' ? 'bg-emerald-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  2-Way (Totals / AH)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">
                  {devigMode === '3way' ? 'Home Win (1)' : 'Side A (Over / Home)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={devigOdds[0]}
                  onChange={(e) => setDevigOdds([e.target.value, devigOdds[1], devigOdds[2]])}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg font-mono text-sm text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">
                  {devigMode === '3way' ? 'Draw (X)' : 'Side B (Under / Away)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={devigOdds[1]}
                  onChange={(e) => setDevigOdds([devigOdds[0], e.target.value, devigOdds[2]])}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg font-mono text-sm text-white"
                />
              </div>
              {devigMode === '3way' && (
                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">Away Win (2)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={devigOdds[2]}
                    onChange={(e) => setDevigOdds([devigOdds[0], devigOdds[1], e.target.value])}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg font-mono text-sm text-white"
                  />
                </div>
              )}
              {devigResult && (
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 font-mono text-xs">
                  <div className="text-slate-400">
                    Overround: <span className="text-amber-300 font-bold">{devigResult.overroundPct}%</span>
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    Shin z=<span className="text-emerald-400">{devigResult.shinZ}</span> • Power k=
                    <span className="text-sky-400">{devigResult.powerK}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {devigResult && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(['shin', 'power', 'multiplicative', 'additive'] as const).map((methodKey) => {
                const isRec = devigResult.recommended === methodKey;
                const rows = devigResult.methods[methodKey];
                return (
                  <div
                    key={methodKey}
                    className={`bg-terminal-card rounded-xl p-4 border ${
                      isRec ? 'border-emerald-500/50' : 'border-terminal-border'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-white">
                        {methodKey} De-Vig
                      </span>
                      {isRec && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          RECOMMENDED
                        </span>
                      )}
                    </div>
                    <table className="w-full font-mono text-xs">
                      <thead>
                        <tr className="text-[10px] text-slate-500 border-b border-slate-800">
                          <th className="py-1.5 text-left">Outcome</th>
                          <th className="py-1.5 text-right">Raw</th>
                          <th className="py-1.5 text-right">True Prob</th>
                          <th className="py-1.5 text-right">Fair Odds</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {rows.map((r) => (
                          <tr key={r.label}>
                            <td className="py-2 text-slate-200">{r.label}</td>
                            <td className="py-2 text-right text-slate-400">{r.rawOdds.toFixed(2)}</td>
                            <td className="py-2 text-right text-emerald-400 font-bold">
                              {r.trueProbPct.toFixed(2)}%
                            </td>
                            <td className="py-2 text-right text-sky-300 font-bold">
                              {r.fairOdds.toFixed(3)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: INTERACTIVE 6x6 SCORELINE HEATMAP                      */}
      {/* ================================================================= */}
      {subTab === 'heatmap' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-terminal-card border border-terminal-border rounded-xl p-5 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-emerald-400" /> Bivariate Poisson Parameters
              </span>
            </div>

            <div>
              <label className="text-[11px] font-mono text-slate-400 block mb-1">Load Fixture Preset</label>
              <select
                value={selectedId}
                onChange={(e) => {
                  const found = fixtures.find((f) => f.id === e.target.value);
                  if (found) {
                    setSelectedId(found.id);
                    setLambdaHome(found.lambdaHome);
                    setLambdaAway(found.lambdaAway);
                    setRho(found.rho);
                    setSpineShift(0);
                  }
                }}
                className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white"
              >
                {fixtures.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.home} vs {f.away} ({f.league})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">Home xG (λ<sub>H</sub>)</span>
                  <span className="font-mono font-bold text-emerald-400">{lambdaHome.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={3.8}
                  step={0.02}
                  value={lambdaHome}
                  onChange={(e) => setLambdaHome(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">Away xG (λ<sub>A</sub>)</span>
                  <span className="font-mono font-bold text-sky-400">{lambdaAway.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={3.5}
                  step={0.02}
                  value={lambdaAway}
                  onChange={(e) => setLambdaAway(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">Correlation (ρ)</span>
                  <span className="font-mono font-bold text-purple-400">{rho.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-0.2}
                  max={0.15}
                  step={0.01}
                  value={rho}
                  onChange={(e) => setRho(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">14-Pillar Spine Shift (σ)</span>
                  <span className="font-mono font-bold text-amber-400">
                    {spineShift >= 0 ? '+' : ''}
                    {spineShift.toFixed(2)}σ
                  </span>
                </div>
                <input
                  type="range"
                  min={-2.5}
                  max={2.5}
                  step={0.1}
                  value={spineShift}
                  onChange={(e) => setSpineShift(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {dcResult && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                  {[
                    { label: 'Home Win (1)', data: dcResult.markets.homeWin, accent: 'text-emerald-400' },
                    { label: 'Draw (X)', data: dcResult.markets.draw, accent: 'text-amber-300' },
                    { label: 'Away Win (2)', data: dcResult.markets.awayWin, accent: 'text-sky-400' },
                    { label: 'Over 2.5', data: dcResult.markets.over25, accent: 'text-purple-300' },
                    { label: 'Under 2.5', data: dcResult.markets.under25, accent: 'text-slate-200' },
                    { label: 'BTTS Yes', data: dcResult.markets.bttsYes, accent: 'text-emerald-300' },
                    { label: 'Home AH -1.5', data: dcResult.markets.ahHomeM15, accent: 'text-sky-300' },
                    { label: 'Away AH +1.5', data: dcResult.markets.ahAwayP15, accent: 'text-slate-200' },
                  ].map((item) => (
                    <div key={item.label} className="bg-terminal-card border border-terminal-border rounded-xl p-3">
                      <div className="text-[10px] uppercase text-slate-400">{item.label}</div>
                      <div className={`text-lg font-bold mt-1 ${item.accent}`}>
                        {(item.data.prob * 100).toFixed(1)}%
                      </div>
                      <div className="text-[11px] text-slate-400">Fair: {item.data.fairOdds.toFixed(2)}</div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-8 bg-terminal-card border border-terminal-border rounded-xl p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                      6×6 Exact Scoreline Probability Heatmap
                    </h3>
                    <table className="w-full text-center font-mono text-xs border-separate border-spacing-1">
                      <thead>
                        <tr className="text-slate-500 text-[10px]">
                          <th className="p-1">H \ A</th>
                          {[0, 1, 2, 3, 4, 5].map((a) => (
                            <th key={a} className="p-1">
                              {a}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {dcResult.heatmap.map((row, h) => (
                          <tr key={h}>
                            <td className="text-slate-500 text-[10px] font-bold p-1">{h}</td>
                            {row.map((prob, a) => {
                              const intensity = Math.min(1, prob / maxHeat);
                              return (
                                <td
                                  key={a}
                                  className="p-2 rounded-md border border-slate-800/70"
                                  style={{
                                    backgroundColor: `rgba(16, 185, 129, ${(intensity * 0.52).toFixed(3)})`,
                                    color: intensity > 0.55 ? '#ECFDF5' : '#CBD5E1',
                                  }}
                                >
                                  {(prob * 100).toFixed(1)}%
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:col-span-4 bg-terminal-card border border-terminal-border rounded-xl p-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Top Exact Scorelines
                    </h3>
                    {dcResult.topScorelines.map((sc, idx) => (
                      <div
                        key={sc.score}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800/80 font-mono text-xs"
                      >
                        <span className="text-slate-300 font-semibold">
                          #{idx + 1} • {sc.score}
                        </span>
                        <span className="text-emerald-400 font-bold">{(sc.prob * 100).toFixed(2)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
