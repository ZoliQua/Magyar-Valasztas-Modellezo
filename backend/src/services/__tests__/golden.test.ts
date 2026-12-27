import { describe, it, expect } from 'vitest';
import { computeActualResult } from '../actualResult';
import { computeBacktest } from '../backtest';
import { loadSimulationBase, simulate } from '../simulation';
import { getDb } from '../../db/database';

/**
 * Regressziós teszt a verziókövetett pillanatképen: a hivatalos szavazatokból
 * számolt mandátum és töredékszavazat egyezzen az NVI országos jegyzőkönyvével.
 */
describe('hivatalos eredmények visszaszámolása', () => {
  it('2018', () => {
    const r = computeActualResult(2018)!;
    expect(r.totalSeats).toEqual({
      fidesz_kdnp: 133, jobbik: 26, mszp: 20, dk: 9, lmp: 8, other: 2, nemzetisegi: 1,
    });
    expect(r.fragmentVotes).toEqual({
      fidesz_kdnp: 1218518, jobbik: 1258298, mszp: 454910, lmp: 292699, dk: 290784,
    });
  });

  it('2022', () => {
    const r = computeActualResult(2022)!;
    expect(r.totalSeats).toEqual({ fidesz_kdnp: 135, egyseges_ellenzek: 57, mi_hazank: 6, nemzetisegi: 1 });
    expect(r.fragmentVotes).toEqual({ fidesz_kdnp: 1330256, egyseges_ellenzek: 1579149, mi_hazank: 307064 });
  });

  it('2026', () => {
    expect(computeActualResult(2026)!.totalSeats).toEqual({ tisza: 141, fidesz_kdnp: 52, mi_hazank: 6 });
  });

  it('listás adat nélkül nem ad ki részeredményt', () => {
    expect(computeActualResult(2010)).toBeNull();
  });
});

describe('a modell önellenőrzése', () => {
  // Saját bázisán, saját listás arányaival a modellnek az akkori egyéni győzteseket kell adnia
  it.each([2018, 2022])('%i: a győztesek egyeznek a bázissal', year => {
    const base = loadSimulationBase(year)!;
    const r = simulate(base, {
      listShares: base.nationalShares, uniformSwing: {}, oevkOverrides: {},
      baseYear: year, turnoutPct: 70, swingMode: 'auto_swing',
    });
    r.oevkResults.forEach((o, i) => {
      const [top] = Object.entries(base.oevks[i].shares)
        .filter(([p]) => p !== 'other').sort((a, b) => b[1] - a[1]);
      expect(o.winner_party).toBe(top[0]);
    });
  });
});

describe('hivatalos listás végösszegek', () => {
  it.each([[2014, 5047363], [2018, 5732283], [2022, 5654860]])('%i', (year, valid) => {
    const { v } = getDb().prepare('SELECT SUM(votes) v FROM list_results WHERE election_year = ?').get(year) as { v: number };
    expect(v).toBe(valid);
  });
});

describe('adatintegritás', () => {
  const db = getDb();

  it.each([2018, 2022])('%i: az átszámolás nem veszít szavazatot és mind a 106 OEVK-t lefedi', year => {
    const base = db.prepare(
      'SELECT SUM(votes) v, COUNT(DISTINCT oevk_id_2026) n FROM oevk_base_results WHERE election_year = ?'
    ).get(year) as { v: number; n: number };
    const official = db.prepare('SELECT SUM(votes) v FROM oevk_results WHERE election_year = ?').get(year) as { v: number };
    expect(base.n).toBe(106);
    expect(base.v).toBe(official.v);
  });

  it('egy párt egy OEVK-ban csak egy jelölttel szerepel', () => {
    expect(db.prepare(`
      SELECT election_year, oevk_id, party_id FROM oevk_results WHERE party_id != 'other'
      GROUP BY 1, 2, 3 HAVING COUNT(*) > 1
    `).all()).toEqual([]);
  });

  it('a kutatások pártösszege 90–110% és nincs duplikátum', () => {
    expect(db.prepare(`
      SELECT poll_date, institute, SUM(support_pct) s FROM polls
      GROUP BY poll_date, institute, basis HAVING s < 90 OR s > 110
    `).all()).toEqual([]);
    expect(db.prepare(`
      SELECT 1 FROM polls GROUP BY poll_date, institute, basis, party_id HAVING COUNT(*) > 1
    `).all()).toEqual([]);
  });
});

describe('választás utáni kutatások', () => {
  const rows = getDb().prepare(`
    SELECT poll_date, institute, basis, affiliation, reference_url FROM polls WHERE poll_date > '2026-04-12'
  `).all() as Array<Record<string, string | null>>;

  it('mindegyiknek van eredeti forrása, és nincs rajta választás előtti besorolás', () => {
    expect(new Set(rows.map(r => `${r.poll_date}|${r.institute}`)).size).toBeGreaterThanOrEqual(41);
    expect(rows.filter(r => !/^https?:\/\//.test(r.reference_url ?? ''))).toEqual([]);
    expect(rows.filter(r => r.affiliation !== null)).toEqual([]);
  });

  it('a Nézőpont (teljes népességből számolt) adatai nem keverednek a biztos szavazókéval', () => {
    const bases = new Set(rows.filter(r => r.institute === 'Nézőpont Intézet').map(r => r.basis));
    expect([...bases]).toEqual(['partvalaszto']);
  });
});

describe('modell kontra valóság', () => {
  const db = getDb();

  it('a találatok és a mandátumok konzisztensek', () => {
    for (const source of ['tenyleges', 'kutatas'] as const) {
      const r = computeBacktest(2026, source)!;
      expect(r.oevks).toHaveLength(106);
      expect(r.hits).toBe(r.oevks.filter(o => o.model_winner === o.actual_winner).length);
      expect(Object.values(r.model.totalSeats).reduce((a, b) => a + b, 0)).toBe(199);
    }
  });

  it('a kalibrált szórás a mért körzeti eltérést adja vissza', () => {
    const r = computeBacktest(2026, 'tenyleges')!;
    const tisza = r.partyErrors.find(e => e.party_id === 'tisza')!;
    // Hiányzó bázisadat (0%-os párt) nem fújhatja fel a becslést
    expect(r.calibratedOevkSigma).toBeGreaterThan(tisza.residualSd * 0.8);
    expect(r.calibratedOevkSigma).toBeLessThan(tisza.residualSd * 1.5);
  });

  it('a kutatási átlag a választás előtti utolsó hetet is tartalmazza', () => {
    const { last } = db.prepare(
      "SELECT MAX(poll_date) AS last FROM polls WHERE poll_date < '2026-04-12'"
    ).get() as { last: string };
    expect(last >= '2026-04-05').toBe(true);
  });

  it('a választás utáni kutatások nem kerülnek a visszamérés átlagába', () => {
    const { n } = db.prepare(`
      SELECT COUNT(DISTINCT poll_date || institute) AS n FROM polls
      WHERE basis = 'partvalaszto' AND poll_date >= '2026-03-13' AND poll_date < '2026-04-12'
    `).get() as { n: number };
    expect(computeBacktest(2026, 'kutatas')!.pollAverage!.pollCount).toBe(n);
  });

  it('ismeretlen évre null', () => expect(computeBacktest(2022, 'tenyleges')).toBeNull());
});
