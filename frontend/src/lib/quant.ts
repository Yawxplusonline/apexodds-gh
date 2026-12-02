import type { AnalyzedFixture, FixtureSnapshot } from '../types';

export const GCG_SET = new Set([
  'Football.com GH',
  'SportyBet GH', 'MSport GH', 'BetFox GH', 'Betika GH', 'betPawa GH',
  'Soccabet', '1957Bet', 'MyBet.Africa', 'Premier Bet GH', 'PrideSpins',
  'Boltbet', 'Bangbet GH', 'Odibets GH', 'iLotBet', 'BongoBongo', 'Betgr8',
  'Supabets GH', 'Eazibet GH', 'SafariBet GH', 'Millionaires Bet GH',
  'Betboro GH', 'Hollywoodbets GH', 'MozzartBet GH', 'ChampionBet GH',
  'Betwinner GH', '1xBet GH', 'Melbet GH', '22Bet GH', 'Paripesa GH',
  '888Starz GH', 'Betway GH', 'BC.GAME GH',
]);

export function computeKelly(
  pTrue: number,
  decimalOdds: number,
  bankroll: number,
  kellyMultiplier: number,
  capActive: boolean
) {
  const b = decimalOdds - 1;
  const q = 1 - pTrue;
  const fullKellyFraction = b > 0 ? Math.max(0, (b * pTrue - q) / b) : 0;
  const rawFractionalPct = fullKellyFraction * kellyMultiplier * 100;
  const isCapped = capActive && rawFractionalPct > 3.0;
  const finalStakePct = capActive ? Math.min(3.0, rawFractionalPct) : rawFractionalPct;
  const stakeGhs = (finalStakePct / 100) * bankroll;
  return {
    fullKellyPct: fullKellyFraction * 100,
    rawFractionalPct,
    finalStakePct,
    stakeGhs,
    isCapped,
  };
}

export function analyzeFixture(
  fixture: FixtureSnapshot,
  targetBookFilter: string,
  bankroll: number,
  kellyMultiplier: number,
  capActive: boolean
): AnalyzedFixture {
  let selectedBook = fixture.bestAll.book;
  let selectedOdds = fixture.bestAll.odds;
  let selectedIsGcg = Boolean(fixture.bestAll.isGcg);

  if (targetBookFilter === 'GCG_ONLY') {
    selectedBook = fixture.bestGcg.book;
    selectedOdds = fixture.bestGcg.odds;
    selectedIsGcg = true;
  } else if (targetBookFilter === 'SHARP_ONLY') {
    selectedBook = fixture.bestSharp.book;
    selectedOdds = fixture.bestSharp.odds;
    selectedIsGcg = GCG_SET.has(selectedBook);
  } else if (targetBookFilter === 'PREDICTION_ONLY') {
    selectedBook = fixture.bestPrediction.book;
    selectedOdds = fixture.bestPrediction.odds;
    selectedIsGcg = false;
  } else if (targetBookFilter !== 'ALL_BEST') {
    selectedBook = targetBookFilter;
    selectedOdds = fixture.headlineOdds[targetBookFilter] ?? fixture.bestAll.odds;
    selectedIsGcg = GCG_SET.has(selectedBook);
  }

  const evPct = (fixture.pTrue * selectedOdds - 1) * 100;
  const kelly = computeKelly(fixture.pTrue, selectedOdds, bankroll, kellyMultiplier, capActive);

  return {
    ...fixture,
    selectedBook,
    selectedOdds,
    selectedIsGcg,
    evPct,
    ...kelly,
  };
}

export function formatGhs(amount: number): string {
  return `₵${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
