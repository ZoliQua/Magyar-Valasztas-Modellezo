import { Router } from 'express';
import { computeBacktest } from '../services/backtest';

export const backtestRouter = Router();

// GET /api/backtest/:year?input=tenyleges|kutatas — Modell kontra valóság
backtestRouter.get('/:year', (req, res) => {
  const year = Number(req.params.year);
  const source = req.query.input ?? 'tenyleges';
  if (!Number.isInteger(year)) {
    res.status(400).json({ error: 'Érvénytelen évszám' });
    return;
  }
  if (source !== 'tenyleges' && source !== 'kutatas') {
    res.status(400).json({ error: 'Az input értéke "tenyleges" vagy "kutatas" lehet' });
    return;
  }
  const result = computeBacktest(year, source);
  if (!result) {
    res.status(404).json({ error: 'Erre az évre nincs visszamérés vagy hiányosak az adatok' });
    return;
  }
  res.json(result);
});
