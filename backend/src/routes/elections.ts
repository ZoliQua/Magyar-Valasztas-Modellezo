import { Router } from 'express';
import { getDb } from '../db/database';
import { computeActualResult } from '../services/actualResult';
import { getNationalShares } from '../services/simulation';
import { getMpRoster } from '../services/mps';

export const electionsRouter = Router();

// GET /api/elections — Választási évek listája
electionsRouter.get('/', (_req, res) => {
  const db = getDb();
  const elections = db.prepare('SELECT * FROM elections ORDER BY year DESC').all();
  res.json(elections);
});

// GET /api/elections/:year/oevk — OEVK eredmények
electionsRouter.get('/:year/oevk', (req, res) => {
  const db = getDb();
  const year = parseInt(req.params.year, 10);
  if (isNaN(year)) {
    res.status(400).json({ error: 'Érvénytelen évszám' });
    return;
  }

  const results = db.prepare(`
    SELECT r.*, p.short_name as party_name, p.color as party_color
    FROM oevk_results r
    JOIN parties p ON r.party_id = p.id
    WHERE r.election_year = ?
    ORDER BY r.oevk_id, r.votes DESC
  `).all(year);

  res.json(results);
});

// GET /api/elections/:year/list — Listás eredmények
electionsRouter.get('/:year/list', (req, res) => {
  const db = getDb();
  const year = parseInt(req.params.year, 10);
  if (isNaN(year)) {
    res.status(400).json({ error: 'Érvénytelen évszám' });
    return;
  }

  const results = db.prepare(`
    SELECT r.*, p.short_name as party_name, p.color as party_color
    FROM list_results r
    JOIN parties p ON r.party_id = p.id
    WHERE r.election_year = ?
    ORDER BY r.votes DESC
  `).all(year);

  res.json(results);
});

// GET /api/elections/:year/oevk/:id — Egy OEVK részletes eredménye
electionsRouter.get('/:year/oevk/:id', (req, res) => {
  const db = getDb();
  const year = parseInt(req.params.year, 10);
  const oevkId = req.params.id;

  if (isNaN(year)) {
    res.status(400).json({ error: 'Érvénytelen évszám' });
    return;
  }

  const oevkResults = db.prepare(`
    SELECT r.*, p.short_name as party_name, p.color as party_color
    FROM oevk_results r
    JOIN parties p ON r.party_id = p.id
    WHERE r.election_year = ? AND (r.oevk_id = ? OR r.oevk_id_2026 = ?)
    ORDER BY r.votes DESC
  `).all(year, oevkId, oevkId);

  const listResults = db.prepare(`
    SELECT r.*, p.short_name as party_name, p.color as party_color
    FROM list_results r
    JOIN parties p ON r.party_id = p.id
    WHERE r.election_year = ? AND r.oevk_id = ?
    ORDER BY r.votes DESC
  `).all(year, oevkId);

  res.json({ oevk: oevkResults, list: listResults });
});

// GET /api/elections/compare — Évek összehasonlítása
electionsRouter.get('/compare', (req, res) => {
  const db = getDb();
  const years = (req.query.years as string || '').split(',').map(Number).filter(y => !isNaN(y));

  if (years.length === 0) {
    res.status(400).json({ error: 'Adj meg legalább egy évszámot (years=2014,2018,2022)' });
    return;
  }

  const placeholders = years.map(() => '?').join(',');
  const results = db.prepare(`
    SELECT r.*, p.short_name as party_name, p.color as party_color
    FROM oevk_results r
    JOIN parties p ON r.party_id = p.id
    WHERE r.election_year IN (${placeholders})
    ORDER BY r.election_year, r.oevk_id_2026, r.votes DESC
  `).all(...years);

  res.json(results);
});

// GET /api/elections/:year/actual-result — Tényleges (hivatalos) eredmény SimulationResult formában
electionsRouter.get('/:year/actual-result', (req, res) => {
  const year = parseInt(req.params.year, 10);
  if (isNaN(year)) {
    res.status(400).json({ error: 'Érvénytelen évszám' });
    return;
  }

  const result = computeActualResult(year);
  if (!result) {
    res.status(404).json({ error: `Nincs tényleges eredményadat erre az évre: ${year}` });
    return;
  }
  res.json(result);
});

// GET /api/elections/:year/mps — Tényleges képviselői névsor (eredeti, aktuális, személycserék)
electionsRouter.get('/:year/mps', (req, res) => {
  const year = parseInt(req.params.year, 10);
  if (isNaN(year)) {
    res.status(400).json({ error: 'Érvénytelen évszám' });
    return;
  }

  const roster = getMpRoster(year);
  if (!roster) {
    res.status(404).json({ error: `Nincs képviselői névsor erre az évre: ${year}` });
    return;
  }
  res.json(roster);
});

// GET /api/elections/:year/national-shares — Országos listás arányok (%)
electionsRouter.get('/:year/national-shares', (req, res) => {
  const year = parseInt(req.params.year, 10);
  if (isNaN(year)) {
    res.status(400).json({ error: 'Érvénytelen évszám' });
    return;
  }

  const shares = getNationalShares(year);
  if (Object.keys(shares).length === 0) {
    res.status(404).json({ error: `Nincs országos listás eredmény erre az évre: ${year}` });
    return;
  }
  for (const party of Object.keys(shares)) shares[party] = Math.round(shares[party] * 10) / 10;
  res.json(shares);
});
