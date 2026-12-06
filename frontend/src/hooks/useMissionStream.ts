import { useCallback, useEffect, useRef, useState } from 'react';
import { playAlertPing } from '../lib/audio';
import type {
  ArbitrageOpportunity,
  FixtureSnapshot,
  HealthTelemetry,
  LedgerSummary,
  SafePicksBundle,
  SteamAlert,
  TipsBundle,
  Under25Bundle,
  WorkerLog,
} from '../types';

export interface MissionStreamState {
  connected: boolean;
  latencyMs: number | null;
  tickCount: number;
  paused: boolean;
  tickIntervalSec: number;
  changedIds: Set<string>;
  fixtures: FixtureSnapshot[];
  arbitrage: ArbitrageOpportunity[];
  tips: TipsBundle | null;
  safePicks: SafePicksBundle | null;
  under25Picks: Under25Bundle | null;
  steamAlerts: SteamAlert[];
  workerLogs: WorkerLog[];
  health: HealthTelemetry | null;
  ledgerSummary: LedgerSummary | null;
  lastTickTs: number;
  triggerSync: () => Promise<void>;
  togglePause: () => void;
  setSpeed: (seconds: number) => void;
  refreshHealth: () => Promise<void>;
}

export function useMissionStream(soundEnabled: boolean): MissionStreamState {
  const [connected, setConnected] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [tickCount, setTickCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tickIntervalSec, setTickIntervalSec] = useState(2.0);
  const [changedIds, setChangedIds] = useState<Set<string>>(new Set());
  const [fixtures, setFixtures] = useState<FixtureSnapshot[]>([]);
  const [arbitrage, setArbitrage] = useState<ArbitrageOpportunity[]>([]);
  const [tips, setTips] = useState<TipsBundle | null>(null);
  const [safePicks, setSafePicks] = useState<SafePicksBundle | null>(null);
  const [under25Picks, setUnder25Picks] = useState<Under25Bundle | null>(null);
  const [steamAlerts, setSteamAlerts] = useState<SteamAlert[]>([]);
  const [workerLogs, setWorkerLogs] = useState<WorkerLog[]>([]);
  const [health, setHealth] = useState<HealthTelemetry | null>(null);
  const [ledgerSummary, setLedgerSummary] = useState<LedgerSummary | null>(null);
  const [lastTickTs, setLastTickTs] = useState<number>(Date.now());

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;
  const speedRef = useRef<number>(tickIntervalSec);
  speedRef.current = tickIntervalSec;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const applyStatePayload = useCallback((msg: any) => {
    if (typeof msg.tickCount === 'number') setTickCount(msg.tickCount);
    if (Array.isArray(msg.fixtures)) setFixtures(msg.fixtures);
    if (Array.isArray(msg.arbitrage)) setArbitrage(msg.arbitrage);
    if (msg.tips) setTips(msg.tips);
    if (msg.safePicks) setSafePicks(msg.safePicks);
    if (msg.under25Picks) setUnder25Picks(msg.under25Picks);
    if (Array.isArray(msg.steamAlerts)) setSteamAlerts(msg.steamAlerts);
    if (Array.isArray(msg.workerLogs)) setWorkerLogs(msg.workerLogs);
    if (msg.health) setHealth(msg.health);
    if (msg.ledgerSummary) setLedgerSummary(msg.ledgerSummary);
    if (Array.isArray(msg.changedIds)) setChangedIds(new Set(msg.changedIds));
    if (msg.newSteam && soundRef.current && msg.newSteam.evPct >= 6.5) {
      playAlertPing('steam');
    }
    setLastTickTs(Date.now());
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/health');
      if (res.ok) {
        const data = await res.json();
        setHealth(data);
        if (Array.isArray(data.workerLogs)) {
          setWorkerLogs(data.workerLogs);
        }
      }
    } catch {
      // handled by reconnect
    }
  }, []);

  // Immediate REST hydration + HTTP fallback loop when WebSocket isn't active (e.g. Vercel Serverless)
  useEffect(() => {
    let active = true;
    let pollTimer: number | undefined;

    const hydrate = async (withTick: boolean) => {
      if (!active) return;
      if (withTick && (wsConnectedRef.current || pausedRef.current)) return;
      const t0 = performance.now();
      try {
        const res = await fetch(`/api/v1/mission-state${withTick ? '?tick=true' : ''}`);
        if (res.ok && active) {
          const data = await res.json();
          setConnected(true);
          setLatencyMs(Math.max(1, Math.round(performance.now() - t0)));
          applyStatePayload(data);
        }
      } catch {
        // retry on next cycle
      }
    };

    void hydrate(false);

    const scheduleNext = () => {
      if (!active) return;
      const intervalMs = Math.max(1500, Math.round(speedRef.current * 1000));
      pollTimer = window.setTimeout(async () => {
        if (!wsConnectedRef.current && !pausedRef.current) {
          await hydrate(true);
        }
        scheduleNext();
      }, intervalMs);
    };
    scheduleNext();

    return () => {
      active = false;
      if (pollTimer) window.clearTimeout(pollTimer);
    };
  }, [applyStatePayload]);

  // WebSocket stream (primary on local/dedicated hosts, gracefully yields to HTTP stream on Vercel)
  useEffect(() => {
    let active = true;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;
    let wsFailures = 0;

    const connect = () => {
      if (!active || wsFailures >= 2) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/stream`;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          wsFailures = 0;
          wsConnectedRef.current = true;
          setConnected(true);
          ws.send(JSON.stringify({ action: 'ping', clientTs: Date.now() }));
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ action: 'ping', clientTs: Date.now() }));
            }
          }, 5000);
        };

        ws.onmessage = (event) => {
          if (!active) return;
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'pong' && typeof msg.clientTs === 'number') {
              setLatencyMs(Math.max(1, Date.now() - msg.clientTs));
            } else if (msg.type === 'snapshot') {
              applyStatePayload(msg);
              if (msg.health) {
                setTickCount(msg.health.tickCount || 0);
                setPaused(Boolean(msg.health.paused));
                setTickIntervalSec(msg.health.tickIntervalSec || 2.0);
              }
            } else if (msg.type === 'tick') {
              setTickCount(msg.tickCount || 0);
              setFixtures(msg.fixtures || []);
              setArbitrage(msg.arbitrage || []);
              if (msg.tips) setTips(msg.tips);
              if (msg.safePicks) setSafePicks(msg.safePicks);
              if (msg.under25Picks) setUnder25Picks(msg.under25Picks);
              setChangedIds(new Set(msg.changedIds || []));
              setLastTickTs(Date.now());
              if (msg.newSteam) {
                setSteamAlerts((prev) => [msg.newSteam, ...prev].slice(0, 60));
                if (soundRef.current && msg.newSteam.evPct >= 6.5) {
                  playAlertPing('steam');
                }
              }
              if (msg.latestLog) {
                setWorkerLogs((prev) => [msg.latestLog, ...prev].slice(0, 100));
              }
            } else if (msg.type === 'control') {
              setPaused(Boolean(msg.paused));
              if (typeof msg.tickIntervalSec === 'number') {
                setTickIntervalSec(msg.tickIntervalSec);
              }
            } else if (msg.type === 'connectors') {
              if (msg.health) {
                setHealth(msg.health);
              } else {
                setHealth((prev) => (prev ? { ...prev, liveConnectors: msg.liveConnectors } : prev));
              }
            } else if (msg.type === 'autopilot') {
              if (msg.health) {
                setHealth(msg.health);
              } else if (msg.autopilot) {
                setHealth((prev) => (prev ? { ...prev, autopilot: msg.autopilot } : prev));
              }
            } else if (msg.type === 'ledger') {
              if (msg.ledgerSummary) setLedgerSummary(msg.ledgerSummary);
              if (msg.latestLog) {
                setWorkerLogs((prev) => [msg.latestLog, ...prev].slice(0, 100));
              }
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          if (!active) return;
          wsConnectedRef.current = false;
          wsFailures += 1;
          if (pingTimer) window.clearInterval(pingTimer);
          if (wsFailures < 2) {
            reconnectTimer = window.setTimeout(connect, 2500);
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        wsFailures += 2;
      }
    };

    connect();

    return () => {
      active = false;
      wsConnectedRef.current = false;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [applyStatePayload]);

  const triggerSync = useCallback(async () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'sync' }));
    } else {
      const res = await fetch('/api/v1/mission-state?tick=true');
      if (res.ok) {
        applyStatePayload(await res.json());
      }
    }
  }, [applyStatePayload]);

  const togglePause = useCallback(() => {
    const next = !paused;
    setPaused(next);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'pause', paused: next }));
    } else {
      void fetch('/api/v1/stream/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: next }),
      });
    }
  }, [paused]);

  const setSpeed = useCallback((seconds: number) => {
    setTickIntervalSec(seconds);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'speed', tickIntervalSec: seconds }));
    } else {
      void fetch('/api/v1/stream/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickIntervalSec: seconds }),
      });
    }
  }, []);

  return {
    connected,
    latencyMs,
    tickCount,
    paused,
    tickIntervalSec,
    changedIds,
    fixtures,
    arbitrage,
    tips,
    safePicks,
    under25Picks,
    steamAlerts,
    workerLogs,
    health,
    ledgerSummary,
    lastTickTs,
    triggerSync,
    togglePause,
    setSpeed,
    refreshHealth,
  };
}
