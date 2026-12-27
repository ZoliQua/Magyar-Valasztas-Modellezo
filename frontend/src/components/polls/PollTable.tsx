import type { Party } from '../../types/election';
import { formatHuDate } from './PollTracker';

interface PollTableProps {
  /** Kutatásonként egy sor, a pártértékek a párt azonosítója alatt */
  rows: Array<Record<string, unknown>>;
  parties: Party[];
}

/** A szűrt kutatások listája, a legfrissebbel kezdve, az eredeti közlemény linkjével. */
export default function PollTable({ rows, parties }: PollTableProps) {
  const hasReference = rows.some(r => r.reference_url);

  return (
    <div className="mt-4 max-h-96 overflow-auto border border-gray-800 rounded">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-gray-800 text-gray-400">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Dátum</th>
            <th className="px-3 py-2 text-left font-medium">Intézet</th>
            <th className="px-3 py-2 text-right font-medium">Minta (fő)</th>
            {parties.map(p => (
              <th key={p.id} className="px-3 py-2 text-right font-medium whitespace-nowrap">{p.short_name}</th>
            ))}
            {hasReference && <th className="px-3 py-2 text-left font-medium">Forrás</th>}
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map(row => {
            const reference = row.reference_url as string | null;
            const sample = row.sample_size as number | null;
            return (
              <tr key={`${row.dateKey}__${row.institute}`} className="border-t border-gray-800 text-gray-300">
                <td className="px-3 py-1.5 font-data whitespace-nowrap">{formatHuDate(row.dateKey as string)}</td>
                <td className="px-3 py-1.5 whitespace-nowrap">{row.institute as string}</td>
                <td className="px-3 py-1.5 text-right font-data">{sample?.toLocaleString('hu-HU') ?? '–'}</td>
                {parties.map(p => {
                  const value = row[p.id] as number | undefined;
                  return (
                    <td key={p.id} className="px-3 py-1.5 text-right font-data">
                      {value === undefined ? '–' : `${value.toLocaleString('hu-HU')}%`}
                    </td>
                  );
                })}
                {hasReference && (
                  <td className="px-3 py-1.5">
                    {reference && (
                      <a
                        href={reference}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-400 hover:underline whitespace-nowrap"
                      >
                        {new URL(reference).hostname.replace(/^www\./, '')}
                      </a>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
