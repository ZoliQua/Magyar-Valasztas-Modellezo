import { Router, Response } from 'express';
import { runSimulation, loadSimulationBase } from '../services/simulation';
import { runUncertainty } from '../services/uncertainty';
import { computeBacktest } from '../services/backtest';
import { InputError, boundedNumber, parseSimulationInput } from '../services/validateInput';
import { getDb } from '../db/database';

export const simulateRouter = Router();

/** Tapasztalati érték hiányában használt körzeti szórás (százalékpont) */
const FALLBACK_OEVK_SIGMA = 4;
const DEFAULT_NATIONAL_SIGMA = 3;

function sendError(res: Response, err: unknown, context: string): void {
  if (err instanceof InputError) {
    res.status(400).json({ error: err.message });
    return;
  }
  // A belső hibaüzenetet csak naplózzuk, a kliensnek nem adjuk ki
  console.error(context, err);
  res.status(500).json({ error: `${context}: belső hiba` });
}

/** A visszamérésből kalibrált szórás; a hivatalos adatokból jön, ezért elég egyszer kiszámolni. */
let calibratedSigma: number | undefined;
function defaultOevkSigma(): number {
  calibratedSigma ??= computeBacktest(2026, 'tenyleges')?.calibratedOevkSigma ?? FALLBACK_OEVK_SIGMA;
  return calibratedSigma;
}

function requireBase(baseYear: number) {
  const base = loadSimulationBase(baseYear);
  if (!base) throw new InputError(`Nincs teljes bázisadat erre az évre: ${baseYear}`);
  return base;
}

// POST /api/simulate — Szimuláció futtatása
simulateRouter.post('/', (req, res) => {
  try {
    const input = parseSimulationInput(req.body);
    requireBase(input.baseYear);
    res.json(runSimulation(input));
  } catch (err) {
    sendError(res, err, 'Szimuláció hiba');
  }
});

// POST /api/simulate/uncertainty — Mandátumsávok és többségi esélyek (Monte Carlo)
simulateRouter.post('/uncertainty', (req, res) => {
  try {
    const input = parseSimulationInput(req.body?.input);
    const o = (req.body?.options ?? {}) as Record<string, unknown>;
    const options = {
      runs: Math.round(boundedNumber(o.runs, 'runs', 100, 1000, 1000)),
      nationalSigma: boundedNumber(o.nationalSigma, 'nationalSigma', 0, 15, DEFAULT_NATIONAL_SIGMA),
      oevkSigma: boundedNumber(o.oevkSigma, 'oevkSigma', 0, 15, defaultOevkSigma()),
      seed: Math.round(boundedNumber(o.seed, 'seed', 0, 2 ** 32 - 1, 2026)),
    };
    res.json(runUncertainty(requireBase(input.baseYear), input, options));
  } catch (err) {
    sendError(res, err, 'Bizonytalansági futtatás hiba');
  }
});

// POST /api/simulate/mps — 199 képviselő predikció
simulateRouter.post('/mps', (req, res) => {
  try {
    const input = parseSimulationInput(req.body);
    requireBase(input.baseYear);
    const result = runSimulation(input);
    const db = getDb();

    const mps: Array<{
      name: string;
      party_id: string;
      source: 'oevk' | 'lista';
      oevk_id?: string;
      oevk_name?: string;
      list_position?: number;
      original_list_position?: number;
    }> = [];

    // 1. OEVK győztesek (106 OEVK)
    const oevkWinnerNames: Record<string, Set<string>> = {}; // party → winner names

    for (const oevk of result.oevkResults) {
      const winner = oevk.winner_party;
      if (!winner) continue;

      // 2026-os jelölt neve keresése
      const candidate = db.prepare(`
        SELECT candidate_name FROM oevk_results
        WHERE election_year = 2026 AND oevk_id = ? AND party_id = ?
        LIMIT 1
      `).get(oevk.oevk_id, winner) as { candidate_name: string } | undefined;

      const name = candidate?.candidate_name || `${oevk.display_name} győztes`;

      mps.push({
        name,
        party_id: winner,
        source: 'oevk',
        oevk_id: oevk.oevk_id,
        oevk_name: oevk.display_name,
      });

      if (!oevkWinnerNames[winner]) oevkWinnerNames[winner] = new Set();
      oevkWinnerNames[winner].add(name.toUpperCase().trim());
    }

    // 2. Listás mandátumosok (93 lista)
    for (const [partyId, seats] of Object.entries(result.listSeats)) {
      if (seats <= 0) continue;

      // Megnyert OEVK-k
      const wonOevks = result.oevkResults
        .filter(r => r.winner_party === partyId)
        .map(r => r.oevk_id);

      // Lista jelöltek lekérése (OEVK győztesek kiszűrve)
      let listCandidates: Array<{ position: number; candidate_name: string }>;

      if (wonOevks.length > 0) {
        const placeholders = wonOevks.map(() => '?').join(',');
        const winnerNamesRows = db.prepare(`
          SELECT candidate_name FROM oevk_results
          WHERE election_year = 2026 AND party_id = ? AND oevk_id IN (${placeholders})
        `).all(partyId, ...wonOevks) as Array<{ candidate_name: string }>;

        const winnerSet = new Set(winnerNamesRows.map(w => w.candidate_name.toUpperCase().trim()));

        const allList = db.prepare(`
          SELECT position, candidate_name FROM list_candidates
          WHERE party_id = ? ORDER BY position ASC
        `).all(partyId) as Array<{ position: number; candidate_name: string }>;

        listCandidates = allList.filter(c => !winnerSet.has(c.candidate_name.toUpperCase().trim()));
      } else {
        listCandidates = db.prepare(`
          SELECT position, candidate_name FROM list_candidates
          WHERE party_id = ? ORDER BY position ASC
        `).all(partyId) as Array<{ position: number; candidate_name: string }>;
      }

      for (let i = 0; i < seats && i < listCandidates.length; i++) {
        mps.push({
          name: listCandidates[i].candidate_name,
          party_id: partyId,
          source: 'lista',
          list_position: i + 1,
          original_list_position: listCandidates[i].position,
        });
      }

      // Ha nincs elég listajelölt
      for (let i = listCandidates.length; i < seats; i++) {
        mps.push({
          name: `${partyId} lista #${i + 1}`,
          party_id: partyId,
          source: 'lista',
          list_position: i + 1,
        });
      }
    }

    res.json({
      mps,
      totalSeats: result.totalSeats,
      oevkSeats: result.oevkSeats,
      listSeats: result.listSeats,
    });
  } catch (err) {
    sendError(res, err, 'MP predikció hiba');
  }
});
