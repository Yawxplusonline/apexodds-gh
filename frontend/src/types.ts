export interface FootballComMeta {
  eventId: string;
  gameId: string;
  url: string;
  odds: number;
  markets: {
    '1x2'?: { home?: number; draw?: number; away?: number };
    ou15?: { over?: number; under?: number };
    ou25?: { over?: number; under?: number };
    dc?: { '1x'?: number; '12'?: number; x2?: number };
    btts?: { yes?: number; no?: number };
  };
}

export interface SafePick {
  matchId: string;
  fixture: string;
  league: string;
  kickoff: string;
  isToday: boolean;
  gameId: string;
  url: string;
  marketType: string;
  market: string;
  odds: number;
  winProbPct: number;
  sharpProbPct: number;
  evPct: number;
  safetyScore: number;
  tier: 'SAFE A+' | 'SAFE A' | 'SAFE B';
  mleReal: boolean;
}

export interface SafePicksBundle {
  totalSafePicks: number;
  todaySafeCount: number;
  autoAcca: {
    legs: SafePick[];
    combinedOdds: number;
    combinedWinProbPct: number;
    combinedEvPct: number;
  };
  picks: SafePick[];
}

export interface Under25Pick {
  matchId: string;
  fixture: string;
  league: string;
  kickoff: string;
  isToday: boolean;
  gameId: string;
  url: string;
  market: string;
  bookmaker: string;
  odds: number;
  overOdds: number;
  pTrue: number;
  fairOdds: number;
  dcUnderProb: number;
  sharpUnderProb: number;
  expectedTotalGoals: number;
  powerK: number;
  evPct: number;
  score: number;
  grade: 'A+' | 'A' | 'STRONG B' | 'WATCHLIST' | 'PASS';
  tierLabel: string;
  mleReal: boolean;
  xiVerified: boolean;
  slateStakePct: number;
  slateStakeGhs: number;
  rationale: string[];
}

export interface Under25Bundle {
  todayCount: number;
  strongCount: number;
  picks: Under25Pick[];
  watchlistContenders: Under25Pick[];
}

export interface BestPriceInfo {
  book: string;
  odds: number;
  evPct: number;
  isGcg?: boolean;
}

export interface FixtureSnapshot {
  id: string;
  league: string;
  home: string;
  away: string;
  venue: string;
  kickoff: string;
  isToday?: boolean;
  market: string;
  oppositeMarket: string;
  oppositeBook: string;
  oppositeOdds: number;
  xiVerified: boolean;
  xiDetail: string;
  mleCalibrated?: boolean;
  mleSourceReal?: boolean;
  liveMarketSource?: string;
  liveStatus?: string;
  footballCom?: FootballComMeta | null;
  lambdaHome: number;
  lambdaAway: number;
  rho: number;
  dcProb: number;
  pmProb: number;
  devigSharpProb?: number;
  powerK?: number;
  pTrue: number;
  fairOdds: number;
  xg: string;
  spineRating: string;
  sharpOdds: number;
  pinnacleOdds: number;
  openingSharp: number;
  bestAll: BestPriceInfo;
  bestGcg: BestPriceInfo;
  bestSharp: BestPriceInfo;
  bestPrediction: BestPriceInfo;
  headlineOdds: Record<string, number>;
  lastTickDir: 'up' | 'down' | 'flat';
  totalBooks: number;
}

export interface AnalyzedFixture extends FixtureSnapshot {
  selectedBook: string;
  selectedOdds: number;
  selectedIsGcg: boolean;
  evPct: number;
  fullKellyPct: number;
  rawFractionalPct: number;
  finalStakePct: number;
  stakeGhs: number;
  isCapped: boolean;
}

export interface ConsensusTip {
  matchId: string;
  fixture: string;
  league: string;
  venue: string;
  kickoff: string;
  isToday?: boolean;
  market: string;
  bookmaker: string;
  odds: number;
  isGcg: boolean;
  pTrue: number;
  fairOdds: number;
  dcProb: number;
  sharpDevigProb: number;
  powerK: number;
  evPct: number;
  sharpEvPct: number;
  xiVerified: boolean;
  mleCalibrated: boolean;
  mleSourceReal?: boolean;
  liveMarketSource?: string;
  footballCom?: FootballComMeta | null;
  score: number;
  grade: 'A+' | 'A' | 'B' | 'PASS';
  tierLabel: string;
  signals: {
    modelEdge: number;
    sharpConsensus: number;
    steamConfirm: number;
    lineupSpine: number;
    liquidity: number;
  };
  rawKellyPct: number;
  rawStakeGhs: number;
  slateStakePct: number;
  slateStakeGhs: number;
  rationale: string[];
}

export interface TipsBundle {
  bankrollGhs: number;
  maxSlateExposurePct: number;
  slateScaleFactor: number;
  totalRawActionablePct: number;
  totalSlateActionableGhs: number;
  counts: {
    'A+': number;
    A: number;
    B: number;
    PASS: number;
  };
  tips: ConsensusTip[];
}

export interface ArbitrageSide {
  label: string;
  book: string;
  odds: number;
  stakeGhs: number;
}

export interface ArbitrageOpportunity {
  id: string;
  matchId: string;
  fixture: string;
  league: string;
  kickoff: string;
  xiVerified: boolean;
  marginSum: number;
  roiPct: number;
  sideA: ArbitrageSide;
  sideB: ArbitrageSide;
  totalStakeGhs: number;
  guaranteedPayoutGhs: number;
  guaranteedProfitGhs: number;
}

export interface SteamAlert {
  id: string;
  timestamp: string;
  matchId: string;
  fixture: string;
  league: string;
  market: string;
  sharpBook: string;
  sharpOld: number;
  sharpNew: number;
  sharpDeltaPct: number;
  laggingBook: string;
  laggingOdds: number;
  isGcg: boolean;
  evPct: number;
  tag: string;
}

export interface WorkerLog {
  id: string;
  ts: string;
  level: string;
  source: string;
  message: string;
}

export interface AlertHistoryEntry {
  id: string;
  ts: string;
  title: string;
  summary: string;
  channels: string[];
  status: string;
}

export interface ArchitectureGroup {
  id: string;
  name: string;
  method: string;
  latencyMs: number;
  status: string;
  accent: string;
  description: string;
  count: number;
  sampleBooks: string[];
}

export interface AutopilotFeedStatus {
  status: string;
  latencyMs?: number | null;
  lastFetch?: string | null;
}

export interface AutopilotTelemetry {
  enabled: boolean;
  running: boolean;
  intervalSec: number;
  cycles: number;
  lastRun: string | null;
  secondsSinceRun: number | null;
  nextRunInSec: number;
  lastMarketRefresh: string | null;
  lastXiCheck: string | null;
  lastClvSnapshot: string | null;
  lastBetNowDispatch: string | null;
  lastSummary: Record<string, any>;
  toggles: {
    autoBetNowEnabled: boolean;
    autoSteamEnabled: boolean;
    xiCheckEnabled: boolean;
    clvSnapshotEnabled: boolean;
  };
  feeds: Record<string, AutopilotFeedStatus>;
}

export interface HealthTelemetry {
  status: string;
  uptimeSeconds: number;
  tickCount: number;
  tickIntervalSec: number;
  paused: boolean;
  connectedClients: number;
  totalFixtures: number;
  totalBooks: number;
  gcgLicensedCount: number;
  sharpExchangeCount: number;
  realDataStatus?: {
    eplMleReal: boolean;
    gplMleReal: boolean;
    eplMatchesCount: number;
    gplMatchesCount: number;
    liveMarketFixtures: number;
    footballComLiveFixtures?: number;
    todayFixtures?: number;
  };
  secondsSinceSync: number;
  architectureGroups: ArchitectureGroup[];
  liveConnectors: Record<string, any>;
  externalConfig: Record<string, any>;
  autopilot?: AutopilotTelemetry;
  alertHistory?: AlertHistoryEntry[];
}

export interface DixonColesMarketProb {
  prob: number;
  fairOdds: number;
}

export interface DixonColesResult {
  lambdaHome: number;
  lambdaAway: number;
  rho: number;
  markets: {
    homeWin: DixonColesMarketProb;
    draw: DixonColesMarketProb;
    awayWin: DixonColesMarketProb;
    over25: DixonColesMarketProb;
    under25: DixonColesMarketProb;
    bttsYes: DixonColesMarketProb;
    bttsNo: DixonColesMarketProb;
    ahHomeM15: DixonColesMarketProb;
    ahAwayP15: DixonColesMarketProb;
  };
  topScorelines: Array<{ home: number; away: number; score: string; prob: number }>;
  heatmap: number[][];
}

export interface TeamRatingRow {
  team: string;
  attack: number;
  defense: number;
  powerIndex: number;
  expHomeXg: number;
  expAwayConcede: number;
}

export interface MleModelSummary {
  converged: boolean;
  matchesUsed: number;
  teamsCount: number;
  xiDecay: number;
  interceptMu: number;
  homeAdvantage: number;
  homeAdvantagePct: number;
  rho: number;
  negLogLikelihood: number;
  refDate: string;
  teamRatings: TeamRatingRow[];
}

export interface BacktestSummary {
  outOfSampleMatches: number;
  trainMatches: number;
  logLoss: number;
  brierScore: number;
  totalBets: number;
  wins: number;
  hitRatePct: number;
  flatRoiPct: number;
  kellyStartGhs: number;
  kellyEndGhs: number;
  kellyRoiPct: number;
  marketBreakdown: Array<{
    market: string;
    bets: number;
    wins: number;
    hitRatePct: number;
    roiPct: number;
  }>;
  equityCurve: Array<{
    step: number;
    date: string;
    equity: number;
    match?: string;
    pick?: string;
    won?: boolean;
  }>;
}

export interface MleLeagueStatus {
  source: string;
  isRealData?: boolean;
  matchesCount: number;
  model: MleModelSummary | null;
  backtest: BacktestSummary | null;
}

export interface DevigRow {
  label: string;
  rawOdds: number;
  impliedPct: number;
  trueProb: number;
  trueProbPct: number;
  fairOdds: number;
}

export interface DevigAnalysis {
  overroundPct: number;
  powerK: number;
  shinZ: number;
  recommended: string;
  methods: {
    shin: DevigRow[];
    power: DevigRow[];
    multiplicative: DevigRow[];
    additive: DevigRow[];
  };
}

export interface BookQuote {
  name: string;
  groupId: string;
  isGcg: boolean;
  isSharp: boolean;
  isBest: boolean;
  odds: number;
  impliedProb: number;
  evPct: number;
}

export interface MatchBooksResponse {
  match: FixtureSnapshot;
  dixonColes: DixonColesResult;
  page: number;
  pageSize: number;
  totalMatching: number;
  totalPages: number;
  books: BookQuote[];
}

export interface BetRecord {
  id: number;
  createdAt: string;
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
  clvPct: number;
  status: 'OPEN' | 'WON' | 'LOST' | 'VOID';
  pnlGhs: number;
  notes: string;
}

export interface LedgerSummary {
  totalBets: number;
  openCount: number;
  settledCount: number;
  openExposureGhs: number;
  realizedPnlGhs: number;
  expectedProfitGhs: number;
  avgEvPct: number;
  avgClvPct: number;
  beatClvRatePct?: number;
  roiPct: number;
  winRatePct: number;
}
