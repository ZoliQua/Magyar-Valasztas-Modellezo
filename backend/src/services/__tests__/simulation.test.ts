import { describe, it, expect } from 'vitest';
import { SimulationBase, simulate } from '../simulation';
import { quantile, runUncertainty } from '../uncertainty';
import { SimulationInput } from '../../types/election';

const base: SimulationBase = {
  year: 2022,
  nationalShares: { a: 50, b: 40, other: 10 },
  oevks: Array.from({ length: 10 }, (_, i) => ({
    oevk_id: `01_${i}`, display_name: `OEVK ${i}`, county: 'X',
    shares: { a: 40.5 + i, b: 49.5 - i, other: 10 },
  })),
};
const input = (over: Partial<SimulationInput> = {}): SimulationInput => ({
  listShares: { a: 50, b: 40, other: 10 }, uniformSwing: {}, oevkOverrides: {},
  baseYear: 2022, turnoutPct: 70, swingMode: 'auto_swing', ...over,
});
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

describe('szimulációs motor', () => {
  it('az "Egyéb" 5% felett sem kap mandátumot vagy töredékszavazatot', () => {
    const r = simulate(base, input({ listShares: { a: 40, b: 30, other: 30 } }));
    expect(r.totalSeats.other).toBeUndefined();
    expect(r.fragmentVotes.other).toBeUndefined();
    expect(sum(r.listSeats)).toBe(93);
  });

  it('az "Egyéb" OEVK-t sem nyerhet, akkor sem, ha a legnagyobb', () => {
    const r = simulate({ ...base, oevks: [{ ...base.oevks[0], shares: { a: 30, b: 25, other: 45 } }] }, input());
    expect(r.oevkResults[0].winner_party).toBe('a');
    expect(r.oevkResults[0].margin).toBeCloseTo(5);
  });

  it('a küszöb a listás arányra vonatkozik, nem a töredékkel növelt összegre', () => {
    const shares = { a: 50, b: 44.9, c: 5.1 };
    expect(simulate(base, input({ listShares: shares })).listSeats.c).toBeGreaterThan(0);
    expect(simulate(base, input({ listShares: { a: 50, b: 45.1, c: 4.9 } })).listSeats.c).toBeUndefined();
  });

  it('változatlan arányoknál visszaadja a bázist', () => {
    const r = simulate(base, input());
    expect(r.oevkResults[0].results.find(x => x.party_id === 'a')!.vote_share_pct).toBeCloseTo(40.5);
    expect(r.oevkSeats).toEqual({ a: 5, b: 5 });
  });

  it('a bázisban nem indult párt a listás arányával jelenik meg a körzetekben', () => {
    const r = simulate(base, input({ listShares: { a: 40, b: 40, c: 10, other: 10 } }));
    expect(r.oevkResults[0].results.find(x => x.party_id === 'c')!.vote_share_pct).toBeCloseTo(10);
    expect(r.fragmentVotes.c).toBeGreaterThan(0);
  });

  it('az országos swing és az OEVK-felülírás összeadódik, az arányok összege 100%', () => {
    const r = simulate(base, input({
      swingMode: 'national', uniformSwing: { a: 2 }, oevkOverrides: { '01_0': { a: 3 } },
    }));
    const shares = (i: number) => Object.fromEntries(r.oevkResults[i].results.map(x => [x.party_id, x.vote_share_pct]));
    expect(shares(0).a).toBeCloseTo((45.5 / 105) * 100);
    expect(shares(1).a).toBeCloseTo((43.5 / 102) * 100);
    r.oevkResults.forEach((_, i) => expect(sum(shares(i))).toBeCloseTo(100));
  });
});

describe('bizonytalansági futtatás', () => {
  const options = { runs: 200, nationalSigma: 3, oevkSigma: 4, seed: 7 };

  it('azonos maggal reprodukálható, más maggal eltér', () => {
    expect(runUncertainty(base, input(), options)).toEqual(runUncertainty(base, input(), options));
    expect(runUncertainty(base, input(), { ...options, seed: 8 }).seats)
      .not.toEqual(runUncertainty(base, input(), options).seats);
  });

  it('nulla szórásnál minden futás a determinisztikus eredmény', () => {
    const exact = simulate(base, input()).totalSeats;
    for (const s of runUncertainty(base, input(), { ...options, nationalSigma: 0, oevkSigma: 0 }).seats) {
      expect([s.p5, s.median, s.p95]).toEqual([exact[s.party_id], exact[s.party_id], exact[s.party_id]]);
    }
  });

  it('nagyobb szórás szélesebb sávot ad, a kvantilisek rendezettek', () => {
    const width = (sigma: number) => {
      const s = runUncertainty(base, input(), { ...options, nationalSigma: sigma }).seats.find(x => x.party_id === 'a')!;
      expect(s.p5 <= s.p25 && s.p25 <= s.median && s.median <= s.p75 && s.p75 <= s.p95).toBe(true);
      return s.p95 - s.p5;
    };
    expect(width(8)).toBeGreaterThan(width(1));
  });

  it('a többségi esélyek összege 1', () => {
    const r = runUncertainty(base, input(), options);
    expect(sum(r.majorityProbability) + r.noMajorityProbability).toBeCloseTo(1);
  });

  it('kvantilis', () => expect(quantile([1, 2, 3, 4], 0.5)).toBe(2));
});
