import { SimulationInput, UncertaintyOptions, UncertaintyResult } from '../types/election';
import { MAJORITY, SUPERMAJORITY, COLLECTIVE_PARTIES } from './seats';
import { SimulationBase, simulate } from './simulation';

/** Magolható álvéletlen-generátor (mulberry32): azonos mag → azonos eredmény. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createNormal(random: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/**
 * A szórás arányfüggő skálázása: 50%-os pártnál 1, kis pártnál kisebb —
 * ugyanúgy, ahogy egy arány mintavételi hibája, √(4p(1−p)).
 */
export function shareScale(sharePct: number): number {
  const p = Math.min(Math.max(sharePct / 100, 0), 1);
  return Math.sqrt(4 * p * (1 - p));
}

export function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

/**
 * Bizonytalansági futtatás (Monte Carlo).
 *
 * Két, egymástól független hibaforrás:
 *  - országos: a listás arányok tévedése — minden OEVK-ban ugyanúgy hat (swingként)
 *  - körzeti: az egyenletes swingtől való helyi eltérés, OEVK-nként és pártonként független
 *
 * Az eredmény a megadott szórásokra FELTÉTELES projekció, nem előrejelzés.
 */
export function runUncertainty(
  base: SimulationBase, input: SimulationInput, options: UncertaintyOptions,
): UncertaintyResult {
  const { runs, nationalSigma, oevkSigma, seed } = options;
  const normal = createNormal(createRandom(seed));
  const parties = Object.keys(input.listShares);
  const inputTotal = Object.values(input.listShares).reduce((a, b) => a + b, 0);

  const seatRuns: Record<string, number>[] = [];
  const oevkWins = base.oevks.map(() => ({} as Record<string, number>));
  const majority: Record<string, number> = {};
  const supermajority: Record<string, number> = {};
  let noMajority = 0;

  for (let run = 0; run < runs; run++) {
    const listShares: Record<string, number> = {};
    for (const party of parties) {
      const share = input.listShares[party];
      const error = COLLECTIVE_PARTIES.has(party) ? 0 : normal() * nationalSigma * shareScale(share);
      listShares[party] = Math.max(0, share + error);
    }
    const total = Object.values(listShares).reduce((a, b) => a + b, 0);
    for (const party of parties) listShares[party] *= inputTotal / total;

    // "Csak országos" módban a swing kézi érték: az országos hibát ott is érvényesítjük
    const uniformSwing = { ...input.uniformSwing };
    for (const party of parties) {
      uniformSwing[party] = (uniformSwing[party] || 0) + listShares[party] - input.listShares[party];
    }

    const result = simulate(base, { ...input, listShares, uniformSwing },
      (_index, _party, share) => normal() * oevkSigma * shareScale(share));

    seatRuns.push(result.totalSeats);
    result.oevkResults.forEach((o, i) => {
      oevkWins[i][o.winner_party] = (oevkWins[i][o.winner_party] || 0) + 1;
    });
    if (result.majority) {
      majority[result.majority] = (majority[result.majority] || 0) + 1;
      if (result.supermajority) supermajority[result.majority] = (supermajority[result.majority] || 0) + 1;
    } else {
      noMajority++;
    }
  }

  const seatParties = [...new Set(seatRuns.flatMap(r => Object.keys(r)))];
  const seats = seatParties.map(party => {
    const values = seatRuns.map(r => r[party] || 0).sort((a, b) => a - b);
    return {
      party_id: party,
      p5: quantile(values, 0.05),
      p25: quantile(values, 0.25),
      median: quantile(values, 0.5),
      p75: quantile(values, 0.75),
      p95: quantile(values, 0.95),
      mean: values.reduce((a, b) => a + b, 0) / runs,
    };
  }).sort((a, b) => b.median - a.median || b.mean - a.mean);

  const ratio = (counts: Record<string, number>) =>
    Object.fromEntries(Object.entries(counts).map(([party, n]) => [party, n / runs]));

  return {
    options,
    seats,
    majorityThreshold: MAJORITY,
    supermajorityThreshold: SUPERMAJORITY,
    majorityProbability: ratio(majority),
    supermajorityProbability: ratio(supermajority),
    noMajorityProbability: noMajority / runs,
    oevkWinProbability: base.oevks.map((o, i) => ({
      oevk_id: o.oevk_id,
      display_name: o.display_name,
      probabilities: ratio(oevkWins[i]),
    })),
  };
}
