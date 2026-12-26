import { getDb } from '../db/database';
import { SimulationInput, SimulationResult, OevkSimResult } from '../types/election';
import { COLLECTIVE_PARTIES, THRESHOLD, LIST_SEATS, summarizeSeats } from './seats';
import { dhondt } from './dhondt';
import { calculateFragmentVotes, aggregateFragmentVotes, OevkCandidateResult } from './fragments';

// Magyarország szavazókorú népessége (hozzávetőleges)
const ELIGIBLE_VOTERS = 8_000_000;

/**
 * Párt-öröklési leképezés: a bázisévben szereplő pártokat hogyan kezeljük 2026-ban.
 * Pl. 2022-ben "egyseges_ellenzek" volt a fő ellenzéki erő, 2026-ban "tisza".
 * Ha a felhasználó "tisza" swing-et ad meg, az az "egyseges_ellenzek" bázis szavazataira vonatkozik.
 */
const PARTY_SUCCESSION: Record<string, string> = {
  egyseges_ellenzek: 'tisza',
  // Ha valaki MSZP/DK/Jobbik/LMP swing-et ad meg de a bázisban egyseges_ellenzek van,
  // az egyseges_ellenzek → tisza konverzió kezeli
};

/**
 * Clamp érték [min, max] tartományba.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Normalizálja a százalékokat, hogy összegük 100% legyen.
 */
function normalize(shares: Record<string, number>): void {
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  if (total <= 0) return;

  for (const key of Object.keys(shares)) {
    shares[key] = (shares[key] / total) * 100;
  }
}

/** Egy OEVK bázisadata a 2026-os határok szerint; a pártnevek már a 2026-osak. */
export interface BaseOevk {
  oevk_id: string;
  display_name: string;
  county: string;
  /** Párt → egyéni szavazatarány (%) a bázisévben */
  shares: Record<string, number>;
}

export interface SimulationBase {
  year: number;
  oevks: BaseOevk[];
  /** Párt → országos listás arány (%) a bázisévben */
  nationalShares: Record<string, number>;
}

/** Véletlen eltérés a bizonytalansági futtatásokhoz: OEVK + párt → százalékpont. */
export type OevkNoise = (oevkIndex: number, party: string, share: number) => number;

/** Országos listás arányok (%), teljes pontossággal. Üres, ha nincs listás adat. */
export function getNationalShares(year: number): Record<string, number> {
  const rows = getDb().prepare(`
    SELECT party_id, SUM(votes) AS votes
    FROM list_results WHERE election_year = ? AND level = 'national'
    GROUP BY party_id ORDER BY votes DESC
  `).all(year) as Array<{ party_id: string; votes: number }>;
  const total = rows.reduce((s, r) => s + r.votes, 0);
  const shares: Record<string, number> = {};
  for (const r of rows) {
    const party = PARTY_SUCCESSION[r.party_id] || r.party_id;
    shares[party] = (shares[party] || 0) + (r.votes / total) * 100;
  }
  return shares;
}

/**
 * Bázisadatok betöltése. A 2018-as és 2022-es eredmény a 2026-os határokra
 * átszámolt, származtatott táblából (oevk_base_results) jön; 2026-ra a
 * hivatalos eredmény pártonkénti összege. null, ha nincs az évre teljes adat.
 */
export function loadSimulationBase(baseYear: number): SimulationBase | null {
  const db = getDb();

  const defs = db.prepare(`
    SELECT oevk_id, county, display_name
    FROM oevk_definitions
    WHERE valid_to IS NULL OR valid_to >= 2026
    ORDER BY county, oevk_number
  `).all() as Array<{ oevk_id: string; county: string; display_name: string }>;

  let rows = db.prepare(`
    SELECT oevk_id_2026, party_id, votes FROM oevk_base_results WHERE election_year = ?
  `).all(baseYear) as Array<{ oevk_id_2026: string; party_id: string; votes: number }>;
  if (rows.length === 0) {
    rows = db.prepare(`
      SELECT oevk_id_2026, party_id, SUM(votes) AS votes
      FROM oevk_results WHERE election_year = ? AND oevk_id_2026 IS NOT NULL
      GROUP BY oevk_id_2026, party_id
    `).all(baseYear) as typeof rows;
  }

  const votesByOevk = new Map<string, Record<string, number>>();
  for (const row of rows) {
    const party = PARTY_SUCCESSION[row.party_id] || row.party_id;
    const votes = votesByOevk.get(row.oevk_id_2026) || {};
    votes[party] = (votes[party] || 0) + row.votes;
    votesByOevk.set(row.oevk_id_2026, votes);
  }

  const oevks: BaseOevk[] = [];
  for (const def of defs) {
    const shares = votesByOevk.get(def.oevk_id);
    if (!shares) return null;
    normalize(shares);
    if (!Object.values(shares).some(v => v > 0)) return null;
    oevks.push({ ...def, shares });
  }

  const nationalShares = getNationalShares(baseYear);
  if (oevks.length === 0 || Object.keys(nationalShares).length === 0) return null;
  return { year: baseYear, oevks, nationalShares };
}

/**
 * Fő szimulációs motor — tiszta, determinisztikus függvény (adatbázis nélkül).
 *
 * 1. OEVK eredmények: bázisév + swing + egyedi felülírások → győztesek
 * 2. Töredékszavazatok: szimulált OEVK-kból számolva (nem történeti!)
 * 3. Listás mandátumok: listás szavazat + töredék → D'Hondt (93 mandátum, 5% küszöb)
 * 4. Összesítés: OEVK mandátumok + listás mandátumok
 *
 * Az "other" (Egyéb) gyűjtőkategória, nem párt: szavazata számít az arányokba,
 * de nem nyerhet OEVK-t, nem kap listás mandátumot és töredékszavazatot sem.
 */
export function simulate(base: SimulationBase, input: SimulationInput, noise?: OevkNoise): SimulationResult {
  // Swing pártonként: automatikus módban a beállított és a bázis listás arány különbsége
  const swings: Record<string, number> = {};
  if (input.swingMode === 'auto_swing') {
    for (const [party, share] of Object.entries(input.listShares)) {
      swings[party] = share - (base.nationalShares[party] || 0);
    }
  } else {
    Object.assign(swings, input.uniformSwing);
  }

  // Az 5%-os küszöb a listás szavazatokra vonatkozik (töredékszavazat nélkül)
  const listShareTotal = Object.values(input.listShares).reduce((a, b) => a + b, 0);
  const eligibleParties = new Set<string>();
  for (const [party, share] of Object.entries(input.listShares)) {
    if (!COLLECTIVE_PARTIES.has(party) && listShareTotal > 0 && share / listShareTotal >= THRESHOLD) {
      eligibleParties.add(party);
    }
  }

  // Szavazatszámok becslése a részvételi arány alapján
  const oevkVoters = Math.round((ELIGIBLE_VOTERS * input.turnoutPct / 100) / base.oevks.length);

  // 1. OEVK szimulációk
  const oevkResults: OevkSimResult[] = [];
  const allFragments: Map<string, number>[] = [];
  const oevkSeats: Record<string, number> = {};

  base.oevks.forEach((oevk, index) => {
    const overrides = input.oevkOverrides?.[oevk.oevk_id];
    const newShares: Record<string, number> = {};
    // A bázisban nem indult párt 0%-ról indul: a pozitív swing ott is szavazatot ad neki
    const parties = new Set([...Object.keys(oevk.shares), ...Object.keys(swings), ...Object.keys(overrides ?? {})]);
    for (const party of parties) {
      const share = oevk.shares[party] || 0;
      const swing = (swings[party] || 0) + (overrides?.[party] || 0);
      const expected = clamp(share + swing, 0, 100);
      newShares[party] = noise ? clamp(expected + noise(index, party, expected), 0, 100) : expected;
    }
    normalize(newShares);

    const results = Object.entries(newShares)
      .filter(([, pct]) => pct > 0)
      .map(([party, pct]) => ({
        party_id: party,
        vote_share_pct: pct,
        votes: Math.round(oevkVoters * pct / 100),
      }))
      .sort((a, b) => b.votes - a.votes);

    const candidates = results.filter(r => !COLLECTIVE_PARTIES.has(r.party_id));
    const winnerParty = candidates[0]?.party_id ?? '';
    const margin = (candidates[0]?.vote_share_pct ?? 0) - (candidates[1]?.vote_share_pct ?? 0);
    if (winnerParty) oevkSeats[winnerParty] = (oevkSeats[winnerParty] || 0) + 1;

    oevkResults.push({
      oevk_id: oevk.oevk_id,
      display_name: oevk.display_name,
      county: oevk.county,
      winner_party: winnerParty,
      results,
      margin,
    });

    // 2. Töredékszavazatok kiszámítása
    const fragmentInput: OevkCandidateResult[] = candidates.map(r => ({
      party_id: r.party_id,
      votes: r.votes,
      is_independent: false,
    }));
    allFragments.push(calculateFragmentVotes(fragmentInput, eligibleParties));
  });

  const fragmentVotes = Object.fromEntries(aggregateFragmentVotes(allFragments));

  // 3. Listás mandátumok D'Hondt módszerrel — a küszöböt már a listás arányokon szűrtük
  const totalVoters = Math.round(ELIGIBLE_VOTERS * input.turnoutPct / 100);
  const listVotes = new Map<string, number>();
  for (const party of eligibleParties) {
    const directListVotes = Math.round(totalVoters * input.listShares[party] / 100);
    listVotes.set(party, directListVotes + (fragmentVotes[party] || 0));
  }
  const listSeats = Object.fromEntries(dhondt(listVotes, LIST_SEATS, 0));

  // 4. Összesítés
  return { oevkResults, oevkSeats, listSeats, fragmentVotes, ...summarizeSeats(oevkSeats, listSeats) };
}

/** Szimuláció az adatbázis bázisadataival. */
export function runSimulation(input: SimulationInput): SimulationResult {
  const base = loadSimulationBase(input.baseYear);
  if (!base) throw new Error(`Nincs teljes bázisadat erre az évre: ${input.baseYear}`);
  return simulate(base, input);
}
