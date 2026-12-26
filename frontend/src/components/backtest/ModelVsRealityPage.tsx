import { useEffect, useMemo, useState } from 'react';
import type { BacktestInputSource, BacktestResult, Party } from '../../types/election';
import { api } from '../../services/api';
import HungaryMap from '../map/HungaryMap';
import UncertaintyPanel from '../results/UncertaintyPanel';
import OevkErrorTable from './OevkErrorTable';

const YEAR = 2026;

const SOURCES: Array<{ id: BacktestInputSource; label: string }> = [
  { id: 'tenyleges', label: 'Tényleges listás eredmény' },
  { id: 'kutatas', label: 'Kutatások átlaga' },
];

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-2xl font-semibold text-white mt-1">{value}</div>
      <div className="text-xs text-gray-500 mt-1">{note}</div>
    </div>
  );
}

/** A modell visszamérése a hivatalos eredményen; a projekció és a tény végig külön jelölve. */
export default function ModelVsRealityPage({ parties }: { parties: Party[] }) {
  const [source, setSource] = useState<BacktestInputSource>('tenyleges');
  const [data, setData] = useState<BacktestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api.getBacktest(YEAR, source)
      .then(d => { if (!cancelled) setData(d); })
      .catch(err => {
        if (cancelled) return;
        setData(null);
        setError(err instanceof Error ? err.message : 'Ismeretlen hiba');
      });
    return () => { cancelled = true; };
  }, [source]);

  const partyColors = useMemo(() => Object.fromEntries(parties.map(p => [p.id, p.color])), [parties]);
  const partyNames = useMemo(() => Object.fromEntries(parties.map(p => [p.id, p.short_name])), [parties]);
  const missedIds = useMemo(() => new Set(data?.oevks.filter(o => !o.hit).map(o => o.oevk_id)), [data]);

  const seatRows = data
    ? [...new Set([...Object.keys(data.actual.totalSeats), ...Object.keys(data.model.totalSeats)])]
      .map(id => ({ id, model: data.model.totalSeats[id] || 0, actual: data.actual.totalSeats[id] || 0 }))
      .filter(r => r.model > 0 || r.actual > 0)
      .sort((a, b) => b.actual - a.actual || b.model - a.model)
    : [];
  // Ennyi mandátumot osztott a modell rossz pártnak (az eltérések abszolút összegének fele)
  const misplaced = seatRows.reduce((s, r) => s + Math.abs(r.model - r.actual), 0) / 2;

  return (
    <div className="space-y-6 overflow-y-auto h-full pb-6">
      <div>
        <h2 className="text-xl font-semibold">Modell kontra valóság — {YEAR}</h2>
        <p className="text-sm text-gray-400 mt-1 max-w-3xl">
          Mit adott volna a modell a {YEAR}-os választásra, és mi lett a hivatalos eredmény?
          A modell a 2022-es, a mai körzethatárokra átszámolt egyéni eredményekből indul.
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-xs text-gray-500">A modell bemenete</div>
        <div className="inline-flex bg-gray-800 rounded-lg overflow-hidden border border-gray-700">
          {SOURCES.map(s => (
            <button key={s.id} onClick={() => setSource(s.id)} aria-pressed={source === s.id}
              className={`px-4 py-2 text-sm transition-colors ${source === s.id
                ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-500 max-w-3xl">
          {source === 'tenyleges'
            ? 'A listás arányok a hivatalos eredményből jönnek, így csak a körzeti modell hibája látszik.'
            : `Becslés: a választás előtti 30 nap ${data?.source === 'kutatas' ? `${data.pollAverage?.pollCount} ` : ''}kutatásának egyszerű átlaga. Itt a kutatások tévedése is benne van.`}
        </p>
      </div>

      {error ? (
        <div className="text-red-400 text-sm bg-red-900/20 border border-red-800 rounded p-3">{error}</div>
      ) : !data ? (
        <div className="text-center text-gray-500 py-12">Betöltés...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Stat label="Eltalált körzeti győztes" value={`${data.hits} / ${data.oevks.length}`}
              note={`${data.oevks.length - data.hits} körzetben tévedett`} />
            <Stat label="Rossz pártnak adott mandátum" value={`${misplaced} / 199`}
              note="az eltérések összegének fele" />
            <Stat label="Átlagos körzeti hiba"
              value={data.partyErrors.map(e => e.mae.toFixed(1)).join(' · ')}
              note={`százalékpont: ${data.partyErrors.map(e => partyNames[e.party_id] || e.party_id).join(' · ')}`} />
          </div>

          <section className="bg-gray-900 rounded-lg p-4 border border-gray-800">
            <h3 className="text-sm font-medium text-gray-300 mb-3">Mandátumok</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-gray-500">
                  <tr className="text-right">
                    <th className="py-2 text-left font-medium">Párt</th>
                    <th className="py-2 font-medium">Listás bemenet</th>
                    <th className="py-2 font-medium">Tényleges lista</th>
                    <th className="py-2 font-medium">Modell (projekció)</th>
                    <th className="py-2 font-medium text-amber-300">Hivatalos eredmény</th>
                    <th className="py-2 font-medium">Különbség</th>
                  </tr>
                </thead>
                <tbody className="font-data">
                  {seatRows.map(r => (
                    <tr key={r.id} className="border-t border-gray-800 text-right text-gray-300">
                      <td className="py-2 text-left font-sans">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: partyColors[r.id] || '#999' }} />
                          {partyNames[r.id] || r.id}
                        </span>
                      </td>
                      <td className="py-2">{(data.input.listShares[r.id] || 0).toFixed(1)}%</td>
                      <td className="py-2">{(data.actualListShares[r.id] || 0).toFixed(1)}%</td>
                      <td className="py-2 text-white">{r.model}</td>
                      <td className="py-2 text-amber-300">{r.actual}</td>
                      <td className="py-2">{r.model - r.actual > 0 ? '+' : ''}{r.model - r.actual}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <UncertaintyPanel input={data.input} partyColors={partyColors} partyNames={partyNames}
            actualSeats={data.actual.totalSeats} />

          <div>
            <p className="text-xs text-gray-400 mb-2">
              A térkép a modell szerinti győzteseket mutatja; fehér keret jelöli, ahol a hivatalos győztes más lett.
            </p>
            <HungaryMap oevkResults={data.model.oevkResults} partyColors={partyColors} partyNames={partyNames}
              highlightIds={missedIds} />
          </div>

          <OevkErrorTable key={source} oevks={data.oevks} partyIds={data.partyErrors.map(e => e.party_id)}
            partyColors={partyColors} partyNames={partyNames} />

          <p className="text-xs text-gray-500">
            A modell korlátai: független jelöltet nem hoz ki győztesnek, és nem számol nemzetiségi mandátummal.
            Hivatalos eredmény forrása: Nemzeti Választási Iroda (valasztas.hu). A kutatási adatok becslések (Wikipedia-gyűjtés).
            A körzeti szórást ugyanezen a választáson mértük, ezért ezen az oldalon a sávok a valóságosnál kedvezőbb képet adhatnak.
          </p>
        </>
      )}
    </div>
  );
}
