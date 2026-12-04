import React, { useState } from 'react';
import {
  Activity,
  BellRing,
  Check,
  Clock,
  Globe,
  Radio,
  RefreshCw,
  Send,
  Terminal,
  Zap,
} from 'lucide-react';
import type { HealthTelemetry, WorkerLog } from '../types';

interface ArchitectureViewProps {
  health: HealthTelemetry | null;
  workerLogs: WorkerLog[];
  onPollExternal: () => Promise<void>;
  onRefreshHealth: () => Promise<void>;
  onToast: (msg: string) => void;
}

const ACCENT_MAP: Record<string, string> = {
  emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
  sky: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
  purple: 'text-purple-400 bg-purple-500/10 border-purple-500/30',
  amber: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
  teal: 'text-teal-400 bg-teal-500/10 border-teal-500/30',
};

const STATUS_OK = new Set(['CONNECTED', 'LIVE', 'READY', 'READY (LEGACY)']);

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({
  health,
  workerLogs,
  onPollExternal,
  onRefreshHealth,
  onToast,
}) => {
  const [telegramBotToken, setTelegramBotToken] = useState<string>('');
  const [telegramChatId, setTelegramChatId] = useState<string>('');
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState<string>('');
  const [alertMinEv, setAlertMinEv] = useState<number>(health?.externalConfig?.alertMinEv ?? 8.0);
  const [autoAlertEnabled, setAutoAlertEnabled] = useState<boolean>(
    Boolean(health?.externalConfig?.autoAlertEnabled ?? true)
  );
  const [customUrl, setCustomUrl] = useState<string>('http://localhost:8000/api/v1/odds-matrix');

  const [autopilotEnabled, setAutopilotEnabled] = useState<boolean>(
    Boolean(health?.autopilot?.enabled ?? health?.externalConfig?.autopilotEnabled ?? true)
  );
  const [autopilotInterval, setAutopilotInterval] = useState<number>(
    Number(health?.autopilot?.intervalSec ?? health?.externalConfig?.autopilotIntervalSec ?? 60)
  );
  const [autoBetNowEnabled, setAutoBetNowEnabled] = useState<boolean>(
    Boolean(health?.autopilot?.toggles?.autoBetNowEnabled ?? true)
  );
  const [autoSteamEnabled, setAutoSteamEnabled] = useState<boolean>(
    Boolean(health?.autopilot?.toggles?.autoSteamEnabled ?? true)
  );
  const [xiCheckEnabled, setXiCheckEnabled] = useState<boolean>(
    Boolean(health?.autopilot?.toggles?.xiCheckEnabled ?? true)
  );
  const [clvSnapshotEnabled, setClvSnapshotEnabled] = useState<boolean>(
    Boolean(health?.autopilot?.toggles?.clvSnapshotEnabled ?? true)
  );

  const [polling, setPolling] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [testingAlert, setTestingAlert] = useState<boolean>(false);
  const [runningAutopilot, setRunningAutopilot] = useState<boolean>(false);

  const handlePoll = async () => {
    setPolling(true);
    try {
      await onPollExternal();
      onToast('Polled free live feeds: Football.com GH, ESPN DraftKings, ESPN Starting XI, Polymarket.');
    } finally {
      setPolling(false);
    }
  };

  const handleRunAutopilot = async () => {
    setRunningAutopilot(true);
    try {
      const res = await fetch('/api/v1/autopilot/run', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Autopilot cycle failed');
      await onRefreshHealth();
      const summary = data.summary || {};
      const market = summary.market || {};
      const lineups = summary.lineups || {};
      onToast(
        `Autopilot cycle complete: ${market.footballComFused ?? 0} Football.com GH, ${
          market.espnOddsMatched ?? 0
        } ESPN lines, ${lineups.lineupsConfirmed ?? 0} XIs confirmed.`
      );
    } catch (err) {
      onToast(`Autopilot: ${err instanceof Error ? err.message : 'Cycle failed'}`);
    } finally {
      setRunningAutopilot(false);
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        alertMinEv,
        autoAlertEnabled,
        autopilotEnabled,
        autopilotIntervalSec: autopilotInterval,
        autoBetNowEnabled,
        autoSteamEnabled,
        xiCheckEnabled,
        clvSnapshotEnabled,
      };
      if (telegramBotToken.trim()) payload.telegramBotToken = telegramBotToken.trim();
      if (telegramChatId.trim()) payload.telegramChatId = telegramChatId.trim();
      if (discordWebhookUrl.trim()) payload.discordWebhookUrl = discordWebhookUrl.trim();

      const res = await fetch('/api/v1/connectors/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Failed to save configuration');
      await onRefreshHealth();
      onToast('Saved Autopilot scheduler, alert rules & push channels (zero API keys required).');
    } catch (err) {
      onToast(`Config error: ${err instanceof Error ? err.message : 'Failed'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTestAlert = async () => {
    setTestingAlert(true);
    try {
      const res = await fetch('/api/v1/alerts/test', { method: 'POST' });
      const data = await res.json();
      await onRefreshHealth();
      if (data.dispatch?.mode === 'LOCAL_ONLY') {
        onToast('Test alert logged in-app (add Telegram Bot Token or Discord Webhook for external push).');
      } else if (data.dispatch?.sent) {
        onToast('Test alert DELIVERED to configured Telegram / Discord channel!');
      } else {
        onToast('Alert dispatch attempted — verify your Telegram token/chat ID or Discord webhook URL.');
      }
    } finally {
      setTestingAlert(false);
    }
  };

  const handleConnectCustom = async () => {
    if (!customUrl.trim()) return;
    try {
      const res = await fetch('/api/v1/connectors/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customJsonUrl: customUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Unreachable');
      onToast(`Ingested ${data.customResult?.ingested ?? 0} fixtures from custom JSON URL.`);
    } catch (err) {
      onToast(`Bridge note: ${err instanceof Error ? err.message : 'Endpoint unreachable'}`);
    }
  };

  const fc = health?.liveConnectors?.footballCom;
  const espnDk = health?.liveConnectors?.espnDraftKings;
  const espnXi = health?.liveConnectors?.espnLineups;
  const poly = health?.liveConnectors?.polymarket;
  const footballData = health?.liveConnectors?.footballData;
  const extCfg = health?.externalConfig || {};
  const ap = health?.autopilot;

  return (
    <div className="space-y-5">
      {/* LIVE FREE-FEED ADAPTER STATUS CARDS (ZERO API KEYS) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
        {[
          {
            title: 'Football.com GH Live',
            status: fc?.status || 'CONNECTING',
            latency: fc?.latencyMs,
            metric: `${fc?.ingestedCount ?? 0} fused (${fc?.totalTodayAvailable ?? 0} today)`,
            sub: `${fc?.totalUpcomingAvailable ?? 0} live upcoming on football.com/gh`,
            icon: Globe,
            color: 'border-emerald-400/50',
          },
          {
            title: 'ESPN DraftKings Odds',
            status: espnDk?.status || 'CONNECTING',
            latency: espnDk?.latencyMs,
            metric: `${espnDk?.oddsEventsCount ?? 0} priced lines`,
            sub: `${espnDk?.matchedFixtures ?? 0} matched to matrix • Shin de-vig`,
            icon: Radio,
            color: 'border-sky-500/30',
          },
          {
            title: 'ESPN T-60m Starting XI',
            status: espnXi?.status || 'CONNECTING',
            latency: espnXi?.latencyMs,
            metric: `${espnXi?.lineupsConfirmed ?? 0} XIs confirmed`,
            sub: `${espnXi?.eventsChecked ?? 0} fixtures polled • free /summary`,
            icon: Activity,
            color: 'border-amber-500/30',
          },
          {
            title: 'Polymarket Gamma CLOB',
            status: poly?.status || 'CONNECTING',
            latency: poly?.latencyMs,
            metric: `${poly?.marketsFound ?? 0} active markets`,
            sub: `Last: ${poly?.lastFetch || 'Pending'}`,
            icon: Globe,
            color: 'border-emerald-500/30',
          },
          {
            title: 'Football-Data.co.uk',
            status: footballData?.status || 'CONNECTING',
            latency: footballData?.latencyMs,
            metric: `${footballData?.matchesLoaded ?? 0} matches loaded`,
            sub: footballData?.source || 'Historic closing odds (free CSV)',
            icon: Clock,
            color: 'border-purple-500/30',
          },
        ].map((card) => {
          const Icon = card.icon;
          const isOk = STATUS_OK.has(String(card.status));
          return (
            <div key={card.title} className={`bg-terminal-card border ${card.color} rounded-xl p-4 space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                  <Icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {card.title}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border shrink-0 ${
                    isOk
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {card.status} {card.latency ? `${card.latency}ms` : ''}
                </span>
              </div>
              <div className="text-xs font-mono text-slate-200 font-semibold">{card.metric}</div>
              <div className="text-[10px] font-mono text-slate-500">{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* FULL AUTOPILOT SCHEDULER */}
      <div className="bg-terminal-card border border-emerald-500/40 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Full Autopilot Scheduler</h2>
              <p className="text-[11px] text-slate-400">
                Continuous {ap?.intervalSec ?? autopilotInterval}s cycle — free odds refresh, T-60m Starting XI gate,
                CLV snapshots, Bet Now &amp; Steam push. No API keys required.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-1 rounded text-[10px] font-mono font-bold border ${
                ap?.enabled
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {ap?.enabled ? '● AUTOPILOT ACTIVE' : '○ AUTOPILOT PAUSED'}
            </span>
            <button
              onClick={handleRunAutopilot}
              disabled={runningAutopilot}
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
            >
              <Zap className={`w-3.5 h-3.5 ${runningAutopilot ? 'animate-pulse' : ''}`} />
              {runningAutopilot ? 'Running...' : 'Run Cycle Now'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {[
            { label: 'Cycles', value: `${ap?.cycles ?? 0}` },
            { label: 'Last Run', value: ap?.lastRun || 'Pending' },
            { label: 'Next Run', value: `${ap?.nextRunInSec ?? 0}s` },
            { label: 'Last Odds Refresh', value: ap?.lastMarketRefresh || '—' },
            { label: 'Last XI Poll', value: ap?.lastXiCheck || '—' },
            { label: 'Last CLV Snapshot', value: ap?.lastClvSnapshot || '—' },
          ].map((item) => (
            <div key={item.label} className="bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[9px] uppercase tracking-wider text-slate-500 font-mono">{item.label}</div>
              <div className="text-[11px] font-mono text-emerald-300 truncate">{item.value}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono pt-2 border-t border-slate-800">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={autopilotEnabled}
              onChange={(e) => setAutopilotEnabled(e.target.checked)}
              className="accent-emerald-500"
            />
            Autopilot Enabled
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={autoBetNowEnabled}
              onChange={(e) => setAutoBetNowEnabled(e.target.checked)}
              className="accent-emerald-500"
            />
            Auto Bet Now Digest
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={autoSteamEnabled}
              onChange={(e) => setAutoSteamEnabled(e.target.checked)}
              className="accent-emerald-500"
            />
            Auto Steam Alerts
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={xiCheckEnabled}
              onChange={(e) => setXiCheckEnabled(e.target.checked)}
              className="accent-emerald-500"
            />
            ESPN T-60m XI Gate
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
            <input
              type="checkbox"
              checked={clvSnapshotEnabled}
              onChange={(e) => setClvSnapshotEnabled(e.target.checked)}
              className="accent-emerald-500"
            />
            Auto CLV Snapshot
          </label>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Interval (s):</span>
            <input
              type="number"
              step={15}
              min={15}
              max={3600}
              value={autopilotInterval}
              onChange={(e) => setAutopilotInterval(parseInt(e.target.value, 10) || 60)}
              className="w-20 px-2 py-1 bg-slate-950 border border-slate-700 rounded text-white text-xs"
            />
          </div>
        </div>
      </div>

      {/* PUSH ALERTS CONFIGURATION */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-terminal-card border border-emerald-500/30 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-bold text-white">
                  Instant Telegram / Discord Push Alerts &amp; Autopilot Rules
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Persisted locally to <code className="font-mono text-emerald-400">backend/apexodds_config.json</code>.
                Odds &amp; lineup feeds are 100% free public APIs — no keys to paste.
              </p>
            </div>
            <button
              onClick={handlePoll}
              disabled={polling}
              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-xs font-mono font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${polling ? 'animate-spin' : ''}`} />
              Poll Free Feeds
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                Telegram Bot Token {extCfg.telegramConfigured && <span className="text-emerald-400">(Configured)</span>}
              </label>
              <input
                type="password"
                value={telegramBotToken}
                onChange={(e) => setTelegramBotToken(e.target.value)}
                placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg font-mono text-xs text-white"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                Telegram Chat / Channel ID
              </label>
              <input
                type="text"
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
                placeholder="-1001234567890 or your numeric user ID"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg font-mono text-xs text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                Discord Webhook URL {extCfg.discordConfigured && <span className="text-emerald-400">(Configured)</span>}
              </label>
              <input
                type="url"
                value={discordWebhookUrl}
                onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-lg font-mono text-xs text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={autoAlertEnabled}
                  onChange={(e) => setAutoAlertEnabled(e.target.checked)}
                  className="accent-emerald-500"
                />
                Push Steam + Bet Now Alerts
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Min EV%:</span>
                <input
                  type="number"
                  step={0.5}
                  min={1}
                  max={25}
                  value={alertMinEv}
                  onChange={(e) => setAlertMinEv(parseFloat(e.target.value) || 8.0)}
                  className="w-16 px-2 py-1 bg-slate-950 border border-slate-700 rounded text-white text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleTestAlert}
                disabled={testingAlert}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5 text-sky-400" />
                {testingAlert ? 'Sending...' : 'Send Test Alert'}
              </button>
              <button
                onClick={handleSaveConfig}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Config'}
              </button>
            </div>
          </div>
        </div>

        {/* ALERT DELIVERY HISTORY & CUSTOM JSON BRIDGE */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Alert Dispatch History ({health?.alertHistory?.length || 0})
            </h3>
            <div className="bg-slate-950 border border-slate-900 rounded-lg p-3 space-y-2 max-h-48 overflow-y-auto font-mono text-[11px]">
              {(health?.alertHistory || []).length === 0 ? (
                <div className="text-slate-500">
                  No alerts dispatched yet. Autopilot will push Starting XIs, Steam moves and Bet Now digests
                  automatically once channels are configured.
                </div>
              ) : (
                (health?.alertHistory || []).map((a) => (
                  <div key={a.id} className="border-b border-slate-900 pb-1.5 last:border-0">
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-400 font-bold truncate">{a.title}</span>
                      <span className="text-[10px] text-slate-500 shrink-0 ml-2">{a.status}</span>
                    </div>
                    <div className="text-slate-400 text-[10px] truncate">
                      [{a.ts}] {a.channels.join(', ')} • {a.summary}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-terminal-card border border-terminal-border rounded-xl p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Custom FastAPI / Scraper JSON Bridge (Optional)
            </h3>
            <div className="flex gap-2">
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg font-mono text-xs text-white"
              />
              <button
                onClick={handleConnectCustom}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-mono font-bold"
              >
                Ingest
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 5 ARCHITECTURE LAYER CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {(health?.architectureGroups || []).map((group) => (
          <div
            key={group.id}
            className="bg-terminal-card border border-terminal-border rounded-xl p-4 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{group.name}</h3>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border shrink-0 ${
                    ACCENT_MAP[group.accent] || ACCENT_MAP.emerald
                  }`}
                >
                  ● {group.status} ({group.latencyMs}ms)
                </span>
              </div>
              <div className="text-xs font-mono text-emerald-400">{group.method}</div>
              <p className="text-xs text-slate-400 leading-relaxed">{group.description}</p>
            </div>
            <div className="pt-3 border-t border-slate-800/80">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-2">
                Connected Endpoints ({group.count.toLocaleString()})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {group.sampleBooks.map((b) => (
                  <span
                    key={b}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300"
                  >
                    {b}
                  </span>
                ))}
                {group.count > group.sampleBooks.length && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-mono text-emerald-400">
                    +{(group.count - group.sampleBooks.length).toLocaleString()} more nodes
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* LIVE WORKER LOG CONSOLE */}
      <div className="bg-terminal-card border border-terminal-border rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Live FastAPI WebSocket, Autopilot, MLE &amp; Ingestion Worker Stream
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            ws://localhost:8000/ws/stream • {health?.connectedClients ?? 1} active clients
          </span>
        </div>
        <div className="bg-slate-950 border border-slate-900 rounded-lg p-3 font-mono text-[11px] text-slate-400 space-y-1.5 max-h-56 overflow-y-auto">
          {workerLogs.map((entry) => {
            const levelColor =
              entry.level === 'STEAM'
                ? 'text-amber-400'
                : entry.level === 'LIVE' || entry.level === 'MLE' || entry.level === 'AUTO'
                  ? 'text-sky-400'
                  : entry.level === 'EXEC' || entry.level === 'CLV' || entry.level === 'ALERT'
                    ? 'text-purple-400'
                    : entry.level === 'LINEUP'
                      ? 'text-emerald-300'
                      : entry.level === 'WARN' || entry.level === 'ERROR'
                        ? 'text-rose-400'
                        : 'text-emerald-400';
            return (
              <div key={entry.id} className="leading-relaxed">
                <span className="text-slate-600">[{entry.ts}]</span>{' '}
                <span className={`${levelColor} font-bold`}>{entry.level}</span>{' '}
                <span className="text-slate-500">[{entry.source}]</span>{' '}
                <span className="text-slate-300">{entry.message}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
