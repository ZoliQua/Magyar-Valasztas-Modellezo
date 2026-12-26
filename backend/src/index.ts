import express, { NextFunction, Request, Response } from 'express';
import { initDb, READ_ONLY } from './db/database';
import { electionsRouter } from './routes/elections';
import { partiesRouter } from './routes/parties';
import { pollsRouter } from './routes/polls';
import { simulateRouter } from './routes/simulate';
import { simulationsRouter } from './routes/simulations';
import { oevkRouter } from './routes/oevk';
import { backtestRouter } from './routes/backtest';

const app = express();
const PORT = process.env.PORT || 3001;

app.disable('x-powered-by');
app.set('query parser', 'simple');
app.use(express.json());

app.use('/api', (req, res, next) => {
  // Ismételt paraméter (?a=1&a=2) tömbként érkezne; a végpontok szöveget várnak
  if (Object.values(req.query).some(value => typeof value !== 'string')) {
    res.status(400).json({ error: 'Egy paraméter csak egyszer szerepelhet' });
    return;
  }
  // Írásvédett pillanatképnél az adat két deploy között nem változik: rövid böngésző-gyorsítótár
  if (READ_ONLY && req.method === 'GET') {
    const json = res.json.bind(res);
    res.json = body => {
      if (res.statusCode === 200) res.setHeader('Cache-Control', 'private, max-age=60');
      return json(body);
    };
  }
  next();
});

// Adatbázis inicializálás
initDb();

// API útvonalak
app.use('/api/elections', electionsRouter);
app.use('/api/parties', partiesRouter);
app.use('/api/polls', pollsRouter);
app.use('/api/simulate', simulateRouter);
app.use('/api/simulations', simulationsRouter);
app.use('/api/oevk', oevkRouter);
app.use('/api/backtest', backtestRouter);

// Egészségügyi ellenőrzés
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', version: '0.1.0' });
});

// Ismeretlen API útvonal és hibakezelés: JSON válasz, belső részletek (stack trace) nélkül
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Ismeretlen API útvonal' });
});
app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Belső szerverhiba' : 'Érvénytelen kérés' });
});

// Serverless (Vercel) környezetben nem indítunk saját HTTP szervert —
// az Express app-ot handlerként exportáljuk (lásd api/index.ts).
if (!process.env.VERCEL) {
  // Csak a saját gépről érhető el: a helyi adatbázis írható, a hálózat felé nem nyitjuk meg
  app.listen(Number(PORT), '127.0.0.1', () => {
    console.log(`Magyar Választási Modellező backend fut: http://localhost:${PORT}`);
  });
}

export default app;
