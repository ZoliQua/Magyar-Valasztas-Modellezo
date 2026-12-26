import { getDb } from '../db/database';
import { SimulationInput } from '../types/election';

/** Hibás kérés — a route 400-as választ ad rá. */
export class InputError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Számértékű térkép ellenőrzése: csak ismert párt és véges, tartományon belüli szám. */
function partyNumbers(
  value: unknown, field: string, parties: Set<string>, min: number, max: number,
): Record<string, number> {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) throw new InputError(`Érvénytelen ${field} mező`);
  const out: Record<string, number> = {};
  for (const [party, n] of Object.entries(value)) {
    if (!parties.has(party)) throw new InputError(`Ismeretlen párt (${field})`);
    if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) {
      throw new InputError(`${field}: az értéknek ${min} és ${max} között kell lennie`);
    }
    out[party] = n;
  }
  return out;
}

export function boundedNumber(value: unknown, field: string, min: number, max: number, fallback?: number): number {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new InputError(`${field}: ${min} és ${max} közötti szám kell legyen`);
  }
  return value;
}

/** A kérés törzséből ellenőrzött szimulációs bemenet; hiba esetén InputError. */
export function parseSimulationInput(body: unknown): SimulationInput {
  if (!isRecord(body)) throw new InputError('Hiányzó vagy érvénytelen kérés');

  const db = getDb();
  const parties = new Set((db.prepare('SELECT id FROM parties').all() as Array<{ id: string }>).map(p => p.id));

  if (!isRecord(body.listShares)) throw new InputError('Hiányzó listShares mező');
  const listShares = partyNumbers(body.listShares, 'listShares', parties, 0, 100);
  const total = Object.values(listShares).reduce((a, b) => a + b, 0);
  if (total <= 0) throw new InputError('A listShares összege nem lehet nulla');

  const baseYear = boundedNumber(body.baseYear, 'baseYear', 2014, 2026);
  const turnoutPct = boundedNumber(body.turnoutPct, 'turnoutPct', 1, 100);

  const swingMode = body.swingMode ?? 'national';
  if (swingMode !== 'national' && swingMode !== 'auto_swing') throw new InputError('Érvénytelen swingMode mező');

  const oevkOverrides: SimulationInput['oevkOverrides'] = {};
  if (body.oevkOverrides !== undefined && body.oevkOverrides !== null) {
    if (!isRecord(body.oevkOverrides)) throw new InputError('Érvénytelen oevkOverrides mező');
    const oevks = new Set((db.prepare(
      'SELECT oevk_id FROM oevk_definitions WHERE valid_to IS NULL OR valid_to >= 2026'
    ).all() as Array<{ oevk_id: string }>).map(o => o.oevk_id));
    for (const [oevk, values] of Object.entries(body.oevkOverrides)) {
      if (!oevks.has(oevk)) throw new InputError('Ismeretlen OEVK (oevkOverrides)');
      oevkOverrides[oevk] = partyNumbers(values, 'oevkOverrides', parties, -100, 100);
    }
  }

  return {
    listShares,
    uniformSwing: partyNumbers(body.uniformSwing, 'uniformSwing', parties, -100, 100),
    oevkOverrides,
    baseYear,
    turnoutPct,
    swingMode,
  };
}
