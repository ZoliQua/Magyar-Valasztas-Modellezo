import { useMemo, useState } from 'react';
import type { BacktestOevk } from '../../types/election';

interface OevkErrorTableProps {
  oevks: BacktestOevk[];
  /** Az oszlopként megjelenített pártok */
  partyIds: string[];
  partyColors: Record<string, string>;
  partyNames: Record<string, string>;
}

const formatDiff = (v: number) => {
  const rounded = Math.round(v * 10) / 10 || 0; // "|| 0": a -0.0 kiírás elkerülése
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}`;
};

/** OEVK-nkénti eltérés a modell és a hivatalos eredmény között. */
export default function OevkErrorTable({ oevks, partyIds, partyColors, partyNames }: OevkErrorTableProps) {
  const misses = oevks.filter(o => !o.hit).length;
  const [onlyMisses, setOnlyMisses] = useState(misses > 0);
  const [sortByError, setSortByError] = useState(true);

  const rows = useMemo(() => {
    const withError = oevks
      .filter(o => !onlyMisses || !o.hit)
      .map(o => {
        const diffs = partyIds.map(p => (o.model_shares[p] || 0) - (o.actual_shares[p] || 0));
        return { ...o, diffs, maxError: Math.max(0, ...diffs.map(Math.abs)) };
      });
    return sortByError ? withError.sort((a, b) => b.maxError - a.maxError) : withError;
  }, [oevks, onlyMisses, sortByError, partyIds]);

  const winner = (id: string) => (
    <span className="inline-flex items-center gap-2">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: partyColors[id] || '#999' }} />
      {partyNames[id] || id}
    </span>
  );

  return (
    <section className="bg-gray-900 rounded-lg p-4 border border-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h3 className="text-sm font-medium text-gray-300">Eltérés választókerületenként</h3>
        <div className="flex gap-4 text-xs text-gray-400">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={onlyMisses} onChange={e => setOnlyMisses(e.target.checked)} />
            Csak a téves győztesek ({misses})
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={sortByError} onChange={e => setSortByError(e.target.checked)} />
            Legnagyobb hiba elöl
          </label>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500 py-6 text-center">A modell minden körzetben eltalálta a győztest.</p>
      ) : (
        <div className="overflow-auto max-h-96">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-gray-900 text-xs text-gray-500">
              <tr className="text-left">
                <th className="py-2 pr-3 font-medium">Választókerület</th>
                <th className="py-2 pr-3 font-medium">Modell szerint</th>
                <th className="py-2 pr-3 font-medium">Tényleges győztes</th>
                {partyIds.map(p => (
                  <th key={p} className="py-2 pr-3 font-medium text-right">{partyNames[p] || p} eltérés</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(o => (
                <tr key={o.oevk_id} className="border-t border-gray-800 text-gray-300">
                  <td className="py-2 pr-3">
                    {o.display_name}
                    {!o.hit && <span className="ml-2 text-xs text-red-300">téves</span>}
                  </td>
                  <td className="py-2 pr-3">{winner(o.model_winner)}</td>
                  <td className="py-2 pr-3">{winner(o.actual_winner)}</td>
                  {o.diffs.map((d, i) => (
                    <td key={partyIds[i]} className="py-2 pr-3 text-right font-data">{formatDiff(d)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-gray-500 mt-3">
        Eltérés = modell − tényleges egyéni szavazatarány, százalékpontban. Pozitív érték: a modell túlbecsülte a pártot.
      </p>
    </section>
  );
}
