import { getDb } from '../db/database';
import { BacktestInputSource, BacktestResult, SimulationInput, SimulationResult } from '../types/election';
import { computeActualResult } from './actualResult';
import { COLLECTIVE_PARTIES } from './seats';
import { SimulationBase, getNationalShares, loadSimulationBase, simulate } from './simulation';
import { createNormal, createRandom, shareScale } from './uncertainty';

/** Kutatási átlag ablaka a választás napja előtt */
const POLL_WINDOW_DAYS = 30;
const POLL_BASIS = 'partvalaszto';

/** A 2026-os választás napja: ez választja el a választás előtti és utáni kutatásokat */
export const ELECTION_DAY_2026 = '2026-04-12';

const CALIBRATION_RUNS = 50;
const CALIBRATION_SEED = 1;

/** Visszamérhető választások: a bázisév és a választás napja */
const BACKTESTS: Record<number, { baseYear: number; electionDay: string }> = {
  2026: { baseYear: 2022, electionDay: ELECTION_DAY_2026 },
};

/**
 * Az utolsó hetek kutatásainak egyszerű (súlyozatlan) átlaga, azonos bázison,
 * 100%-ra normálva. Becslés — sosem keveredik a hivatalos eredménnyel.
 */
export function pollAverage(electionDay: string): { shares: Record<string, number>; pollCount: number } | null {
  const rows = getDb().prepare(`
    SELECT poll_date, institute, party_id, support_pct FROM polls
    WHERE basis = ? AND poll_date < ? AND poll_date >= date(?, ?)
  `).all(POLL_BASIS, electionDay, electionDay, `-${POLL_WINDOW_DAYS} days`) as Array<{
    poll_date: string; institute: string; party_id: string; support_pct: number;
  }>;
  const polls = new Set(rows.map(r => `${r.poll_date}|${r.institute}`));
  if (polls.size === 0) return null;
  const sums: Record<string, number> = {};
  for (const r of rows) sums[r.party_id] = (sums[r.party_id] || 0) + r.support_pct;
  const total = Object.values(sums).reduce((a, b) => a + b, 0);
  return {
    shares: Object.fromEntries(Object.entries(sums).map(([p, v]) => [p, (v / total) * 100])),
    pollCount: polls.size,
  };
}

/** OEVK-eredmény pártonként összevonva ("other" több jelölt összege). */
function sharesByParty(results: SimulationResult['oevkResults'][number]['results']): Record<string, number> {
  const votes: Record<string, number> = {};
  for (const r of results) votes[r.party_id] = (votes[r.party_id] || 0) + r.votes;
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(votes).map(([p, v]) => [p, total > 0 ? (v / total) * 100 : 0]));
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/**
 * Mekkora körzeti szórás adja vissza a mért, országos hibán túli eltéréseket.
 *
 * Csak azok a párt–körzet párok számítanak, ahol a párt a bázisévben is indult: ahol nem,
 * ott a hiba nem helyi ingadozás, hanem hiányzó bázisadat. Mivel a motor a zajt 100%-ra
 * normálja (ami csökkenti a szórást), a mért értéket a ténylegesen megvalósuló szóráshoz igazítjuk.
 */
function calibrateOevkSigma(
  base: SimulationBase, input: SimulationInput, oevks: BacktestResult['oevks'], biasByParty: Record<string, number>,
): number {
  const pairs = oevks.flatMap((o, i) => Object.keys(biasByParty)
    .filter(p => (base.oevks[i].shares[p] || 0) > 0 && (o.model_shares[p] || 0) > 0)
    .map(p => ({ index: i, party: p, expected: o.model_shares[p], actual: o.actual_shares[p] || 0 })));
  const rms = (values: number[]) => Math.sqrt(mean(values.map(v => v * v)));

  const measured = rms(pairs.map(p =>
    (p.expected - p.actual - biasByParty[p.party]) / shareScale(p.expected)));
  if (measured === 0) return 0;

  const normal = createNormal(createRandom(CALIBRATION_SEED));
  const realized: number[] = [];
  for (let run = 0; run < CALIBRATION_RUNS; run++) {
    const result = simulate(base, input, (_i, _p, share) => normal() * measured * shareScale(share));
    const shares = result.oevkResults.map(o => sharesByParty(o.results));
    for (const p of pairs) {
      realized.push(((shares[p.index][p.party] || 0) - p.expected) / shareScale(p.expected));
    }
  }
  return measured * (measured / rms(realized));
}

/**
 * Modell kontra valóság: a modell lefuttatása a választás bemenetével, és
 * összevetése a hivatalos eredménnyel. null, ha az évre nincs visszamérés.
 */
export function computeBacktest(year: number, source: BacktestInputSource): BacktestResult | null {
  const config = BACKTESTS[year];
  if (!config) return null;
  const base = loadSimulationBase(config.baseYear);
  const actual = computeActualResult(year);
  const election = getDb().prepare('SELECT turnout_pct FROM elections WHERE year = ?').get(year) as
    { turnout_pct: number | null } | undefined;
  if (!base || !actual || !election?.turnout_pct) return null;

  const actualListShares = getNationalShares(year);
  const polls = pollAverage(config.electionDay);
  if (source === 'kutatas' && !polls) return null;

  const input: SimulationInput = {
    listShares: source === 'kutatas' ? polls!.shares : actualListShares,
    uniformSwing: {},
    oevkOverrides: {},
    baseYear: config.baseYear,
    turnoutPct: election.turnout_pct,
    swingMode: 'auto_swing',
  };
  const model = simulate(base, input);

  const actualById = new Map(actual.oevkResults.map(o => [o.oevk_id, o]));
  const oevks = model.oevkResults.map(m => {
    const a = actualById.get(m.oevk_id);
    if (!a) throw new Error(`Hiányzó tényleges OEVK-eredmény: ${m.oevk_id}`);
    return {
      oevk_id: m.oevk_id,
      display_name: m.display_name,
      county: m.county,
      model_winner: m.winner_party,
      actual_winner: a.winner_party,
      hit: m.winner_party === a.winner_party,
      model_margin: m.margin,
      actual_margin: a.margin,
      model_shares: sharesByParty(m.results),
      actual_shares: sharesByParty(a.results),
    };
  });

  // Körzeti hiba azokra a pártokra, amelyek a modellben és a valóságban is mérhetők
  const comparable = Object.keys(base.nationalShares).filter(p =>
    !COLLECTIVE_PARTIES.has(p) && (actualListShares[p] || 0) >= 5);
  const partyErrors = comparable.map(party => {
    const errors = oevks.map(o => (o.model_shares[party] || 0) - (o.actual_shares[party] || 0));
    const bias = mean(errors);
    return {
      party_id: party,
      bias,
      mae: mean(errors.map(Math.abs)),
      rmse: Math.sqrt(mean(errors.map(e => e * e))),
      residualSd: Math.sqrt(mean(errors.map(e => (e - bias) ** 2))),
    };
  });

  const biasByParty = Object.fromEntries(partyErrors.map(e => [e.party_id, e.bias]));

  return {
    year,
    baseYear: config.baseYear,
    source,
    input,
    pollAverage: polls,
    actualListShares,
    model,
    actual,
    oevks,
    hits: oevks.filter(o => o.hit).length,
    partyErrors,
    calibratedOevkSigma: calibrateOevkSigma(base, input, oevks, biasByParty),
  };
}
