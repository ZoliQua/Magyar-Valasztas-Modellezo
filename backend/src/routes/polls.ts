import { Router, Request, Response } from 'express';
import { getDb, READ_ONLY } from '../db/database';
import { ELECTION_DAY_2026 } from '../services/backtest';

export const pollsRouter = Router();

/** ?phase=elott|utan — a 2026-os választás napja előtti / utáni kutatások */
const PHASE_FILTER: Record<string, string> = {
  elott: ' AND poll_date < ?',
  utan: ' AND poll_date > ?',
};

/** Az időszak SQL-szűrője; phase nélkül üres, ismeretlen értéknél 400-as válasz és null. */
function phaseFilter(req: Request, res: Response): { sql: string; params: string[] } | null {
  const phase = req.query.phase as string | undefined;
  if (phase === undefined) return { sql: '', params: [] };
  if (!Object.hasOwn(PHASE_FILTER, phase)) {
    res.status(400).json({ error: 'Érvénytelen phase (elott vagy utan)' });
    return null;
  }
  return { sql: PHASE_FILTER[phase], params: [ELECTION_DAY_2026] };
}

// GET /api/polls — Közvélemény-kutatások
pollsRouter.get('/', (req, res) => {
  const phase = phaseFilter(req, res);
  if (!phase) return;
  const db = getDb();
  let query = `SELECT * FROM polls WHERE 1=1${phase.sql}`;
  const params: unknown[] = [...phase.params];

  if (req.query.institute) {
    query += ' AND institute = ?';
    params.push(req.query.institute);
  }
  if (req.query.basis) {
    query += ' AND basis = ?';
    params.push(req.query.basis);
  }
  if (req.query.from) {
    query += ' AND poll_date >= ?';
    params.push(req.query.from);
  }
  if (req.query.to) {
    query += ' AND poll_date <= ?';
    params.push(req.query.to);
  }

  query += ' ORDER BY poll_date DESC, institute';
  const polls = db.prepare(query).all(...params);
  res.json(polls);
});

// GET /api/polls/trend — Trend adatok (idősor)
// ?phase=elott|utan  ?basis=...  ?affiliation=kormanyparti|fuggetlen|all  ?institute=Medián
pollsRouter.get('/trend', (req, res) => {
  const phase = phaseFilter(req, res);
  if (!phase) return;
  const db = getDb();
  const basis = (req.query.basis as string) || 'partvalaszto';
  const affiliation = req.query.affiliation as string | undefined;
  const institute = req.query.institute as string | undefined;

  let query = `
    SELECT poll_date, institute, affiliation, party_id, support_pct, sample_size, reference_url
    FROM polls
    WHERE basis = ?${phase.sql}
  `;
  const params: unknown[] = [basis, ...phase.params];

  if (affiliation && affiliation !== 'all') {
    query += ' AND affiliation = ?';
    params.push(affiliation);
  }
  if (institute) {
    query += ' AND institute = ?';
    params.push(institute);
  }

  query += ' ORDER BY poll_date ASC, party_id';
  const polls = db.prepare(query).all(...params);
  res.json(polls);
});

// GET /api/polls/institutes — Intézetek affiliációval, bázisonkénti kutatásszámmal
// ?phase=elott|utan
pollsRouter.get('/institutes', (req, res) => {
  const phase = phaseFilter(req, res);
  if (!phase) return;
  const db = getDb();
  const rows = db.prepare(`
    SELECT institute, affiliation, basis, COUNT(DISTINCT poll_date) as poll_count
    FROM polls
    WHERE 1=1${phase.sql}
    GROUP BY institute, affiliation, basis
    ORDER BY poll_count DESC, institute
  `).all(...phase.params);
  res.json(rows);
});

// POST /api/polls/import — CSV import
pollsRouter.post('/import', (req, res) => {
  if (READ_ONLY) {
    res.status(503).json({
      error: 'A kutatások importálása ebben a környezetben nem érhető el (írásvédett adatbázis).',
    });
    return;
  }

  const db = getDb();
  const { rows } = (req.body ?? {}) as { rows: Array<{
    date: string;
    institute: string;
    basis: string;
    sample_size?: number;
    margin_of_error?: number;
    source_url?: string;
    [partyId: string]: unknown;
  }> };

  if (!rows || !Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'Hiányzó vagy üres rows mező' });
    return;
  }

  const validBases = ['teljes_nepesseg', 'partvalaszto', 'biztos_partvalaszto'];
  const knownFields = ['date', 'institute', 'basis', 'sample_size', 'margin_of_error', 'source_url'];

  const knownParties = new Set(
    (db.prepare('SELECT id FROM parties').all() as Array<{ id: string }>).map(p => p.id)
  );

  // Újraimportnál nem duplikálunk: a meglévő (dátum, intézet, bázis, párt) sort lecseréljük
  const remove = db.prepare(
    'DELETE FROM polls WHERE poll_date = ? AND institute = ? AND basis = ? AND party_id = ?'
  );
  const insert = db.prepare(`
    INSERT INTO polls (poll_date, institute, basis, party_id, support_pct, sample_size, margin_of_error, source_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let imported = 0;
  const errors: string[] = [];

  const transaction = db.transaction(() => {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];

      if (!row.date || !row.institute || !row.basis) {
        errors.push(`Sor ${i + 1}: hiányzó date, institute vagy basis`);
        continue;
      }

      if (!validBases.includes(row.basis)) {
        errors.push(`Sor ${i + 1}: érvénytelen basis: ${row.basis}`);
        continue;
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || isNaN(Date.parse(row.date))) {
        errors.push(`Sor ${i + 1}: érvénytelen dátum (ÉÉÉÉ-HH-NN kell)`);
        continue;
      }

      // Party columns: anything not in knownFields
      for (const [key, value] of Object.entries(row)) {
        if (knownFields.includes(key)) continue;
        if (typeof value !== 'number') continue;
        if (!knownParties.has(key)) {
          errors.push(`Sor ${i + 1}: ismeretlen párt: ${key}`);
          continue;
        }
        if (!Number.isFinite(value) || value < 0 || value > 100) {
          errors.push(`Sor ${i + 1}: érvénytelen százalék (${key})`);
          continue;
        }

        remove.run(row.date, row.institute, row.basis, key);

        insert.run(
          row.date,
          row.institute,
          row.basis,
          key,
          value,
          row.sample_size ?? null,
          row.margin_of_error ?? null,
          row.source_url ?? null
        );
        imported++;
      }
    }
  });

  transaction();

  res.json({ imported, errors });
});
