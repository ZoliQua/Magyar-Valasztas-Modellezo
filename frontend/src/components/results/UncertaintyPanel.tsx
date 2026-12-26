import { useEffect, useState } from 'react';
import type { SimulationInput, UncertaintyResult } from '../../types/election';
import { api } from '../../services/api';

interface UncertaintyPanelProps {
  input: SimulationInput;
  partyColors: Record<string, string>;
  partyNames: Record<string, string>;
  /** Hivatalos mandátumszámok az összevetéshez (csak visszamérésnél) */
  actualSeats?: Record<string, number>;
}

const TOTAL_SEATS = 199;
const RUNS = 1000;
const pos = (seats: number) => `${(seats / TOTAL_SEATS) * 100}%`;

function formatProbability(p: number): string {
  if (p === 0) return '0%';
  if (p < 0.01) return '<1%';
  if (p > 0.99 && p < 1) return '>99%';
  return `${Math.round(p * 100)}%`;
}

function SigmaSlider({ label, hint, value, onChange }: {
  label: string; hint: string; value: number; onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs text-gray-400">
        <span>{label}</span>
        <span className="font-data text-gray-200">{value.toFixed(1)} százalékpont</span>
      </span>
      <input
        type="range" min="0" max="10" step="0.5" value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 mt-2 rounded-lg appearance-none cursor-pointer bg-gray-700"
      />
      <span className="block text-xs text-gray-500 mt-1">{hint}</span>
    </label>
  );
}

/** Mandátumsávok és többségi esélyek sok véletlenszerű futtatásból — projekció. */
export default function UncertaintyPanel({ input, partyColors, partyNames, actualSeats }: UncertaintyPanelProps) {
  const [nationalSigma, setNationalSigma] = useState(3);
  // null = a 2026-os visszamérésből kalibrált alapérték, a szerver adja
  const [oevkSigma, setOevkSigma] = useState<number | null>(null);
  const [result, setResult] = useState<UncertaintyResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // Késleltetés: csúszkahúzás közben ne induljon minden lépésnél futtatás
    const timer = setTimeout(() => {
      api.simulateUncertainty(input, {
        runs: RUNS, nationalSigma, ...(oevkSigma !== null ? { oevkSigma } : {}),
      })
        .then(r => { if (!cancelled) { setResult(r); setError(null); } })
        .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Ismeretlen hiba'); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [input, nationalSigma, oevkSigma]);

  const rows = result?.seats.filter(s => s.p95 > 0 || (actualSeats?.[s.party_id] ?? 0) > 0) ?? [];
  const majorityParties = Object.entries(result?.majorityProbability ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <section className="bg-gray-900 rounded-lg p-4 border border-gray-800 space-y-4" aria-busy={loading}>
      <div>
        <h3 className="text-sm font-medium text-gray-300">Bizonytalanság — mandátumsávok</h3>
        <p className="text-xs text-gray-500 mt-1">
          {RUNS.toLocaleString('hu-HU')} véletlenszerű futtatás a megadott hibaszórásokkal. Projekció, nem előrejelzés:
          a sávok csak annyira megbízhatók, amennyire a szórások helyesek.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <SigmaSlider
          label="Országos hiba szórása" value={nationalSigma} onChange={setNationalSigma}
          hint="Feltételezés: mennyit tévedhetnek a listás arányok. 50%-os pártra értendő, kisebb pártnál arányosan kevesebb."
        />
        <SigmaSlider
          label="Körzeti eltérés szórása" value={oevkSigma ?? result?.options.oevkSigma ?? 0} onChange={setOevkSigma}
          hint="Alapérték: a 2026-os visszamérésből kalibrálva. 50%-os pártra értendő, kisebb pártnál arányosan kevesebb."
        />
      </div>

      {error ? (
        <div className="text-red-400 text-sm bg-red-900/20 border border-red-800 rounded p-2">{error}</div>
      ) : !result ? (
        <div className="text-center text-gray-500 text-sm py-8">Számítás...</div>
      ) : rows.length === 0 ? (
        <div className="text-center text-gray-500 text-sm py-8">Nincs megjeleníthető eredmény.</div>
      ) : (
        <div className={loading ? 'opacity-50 transition-opacity' : 'transition-opacity'}>
          <div className="space-y-1">
            {rows.map(s => {
              const color = partyColors[s.party_id] || '#999';
              const name = partyNames[s.party_id] || s.party_id;
              const actual = actualSeats?.[s.party_id];
              return (
                <div key={s.party_id} className="flex items-center gap-3 text-sm"
                  title={`${name}: medián ${s.median}, 50%-os sáv ${s.p25}–${s.p75}, 90%-os sáv ${s.p5}–${s.p95}${actual !== undefined ? `, tényleges ${actual}` : ''}`}>
                  <span className="w-20 flex-shrink-0 text-gray-300 truncate">{name}</span>
                  <div className="relative flex-1 h-8">
                    {[result.majorityThreshold, result.supermajorityThreshold].map(t => (
                      <div key={t} className="absolute inset-y-0 w-px bg-gray-700" style={{ left: pos(t) }} />
                    ))}
                    <div className="absolute top-3 h-2 rounded opacity-40"
                      style={{ left: pos(s.p5), width: pos(s.p95 - s.p5), minWidth: 2, backgroundColor: color }} />
                    <div className="absolute top-2 h-4 rounded"
                      style={{ left: pos(s.p25), width: pos(s.p75 - s.p25), minWidth: 2, backgroundColor: color }} />
                    <div className="absolute top-1 h-6 w-0.5 bg-white" style={{ left: pos(s.median) }} />
                    {actual !== undefined && (
                      <div className="absolute top-2.5 w-3 h-3 -ml-1.5 rotate-45 bg-amber-300 ring-2 ring-gray-900"
                        style={{ left: pos(actual) }} />
                    )}
                  </div>
                  <span className="w-28 flex-shrink-0 text-right font-data text-gray-200">
                    {s.median} <span className="text-gray-500">({s.p5}–{s.p95})</span>
                  </span>
                  {actualSeats && (
                    <span className="w-10 flex-shrink-0 text-right font-data text-amber-300">{actual ?? 0}</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-3 text-xs text-gray-500" aria-hidden="true">
            <span className="w-20 flex-shrink-0" />
            <div className="relative flex-1 h-4">
              {[0, result.majorityThreshold, result.supermajorityThreshold, TOTAL_SEATS].map(t => (
                <span key={t} className="absolute -translate-x-1/2 font-data" style={{ left: pos(t) }}>{t}</span>
              ))}
            </div>
            <span className="w-28 flex-shrink-0 text-right">medián (90%-os sáv)</span>
            {actualSeats && <span className="w-10 flex-shrink-0 text-right">tény</span>}
          </div>
          <p className="text-xs text-gray-500 mt-2">
            Vastag sáv: a futtatások középső 50%-a; halvány sáv: 90%-a; fehér vonal: medián
            {actualSeats && '; sárga rombusz: hivatalos eredmény'}. Függőleges vonalak: többség (100) és kétharmad (133).
          </p>

          <div className="flex flex-wrap gap-3 mt-4">
            {majorityParties.map(([party, p]) => (
              <div key={party} className="bg-gray-800/60 border border-gray-700 rounded px-3 py-2">
                <div className="flex items-center gap-2 text-xs text-gray-400">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: partyColors[party] || '#999' }} />
                  {partyNames[party] || party}
                </div>
                <div className="text-sm text-white mt-1">
                  Többség: <span className="font-data">{formatProbability(p)}</span>
                  <span className="text-gray-500"> · </span>
                  Kétharmad: <span className="font-data">{formatProbability(result.supermajorityProbability[party] ?? 0)}</span>
                </div>
              </div>
            ))}
            <div className="bg-gray-800/60 border border-gray-700 rounded px-3 py-2">
              <div className="text-xs text-gray-400">Egyik pártnak sincs többsége</div>
              <div className="font-data text-sm text-white mt-1">{formatProbability(result.noMajorityProbability)}</div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
