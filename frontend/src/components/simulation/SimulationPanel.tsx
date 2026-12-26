import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSimulation } from '../../hooks/useSimulation';
import { exportSimulationPdf } from '../../services/pdfExport';
import ListShareInputs from './ListShareInputs';
import SwingSliders from './SwingSliders';
import TurnoutSlider from './TurnoutSlider';
import HemicycleChart from '../results/HemicycleChart';
import SeatSummary from '../results/SeatSummary';
import MajorityIndicator from '../results/MajorityIndicator';
import OevkResultsTable from '../results/OevkResultsTable';
import ActualResultOverlay from '../results/ActualResultOverlay';
import UncertaintyPanel from '../results/UncertaintyPanel';
import HungaryMap from '../map/HungaryMap';
import ListDetailPanel from '../results/ListDetailPanel';
import OevkDetailPanel from '../results/OevkDetailPanel';
import MPListModal from '../results/MPListModal';

interface SelectedOevk {
  oevk_id: string;
  display_name: string;
  county: string;
}

interface SimulationPanelProps {
  onRegisterExport?: (fn: (() => Promise<void>) | null) => void;
}

export default function SimulationPanel({ onRegisterExport }: SimulationPanelProps = {}) {
  const {
    input,
    result,
    resultInput,
    mpPrediction,
    parties,
    loading,
    error,
    activePreset,
    runSimulation,
    updateListShare,
    updateSwing,
    updateTurnout,
    setSwingMode,
    loadPreset,
  } = useSimulation();

  const [selectedOevk, setSelectedOevk] = useState<SelectedOevk | null>(null);
  const [showAllMPs, setShowAllMPs] = useState(false);
  const [showPartyMPs, setShowPartyMPs] = useState<string | null>(null);
  const [show2026Actual, setShow2026Actual] = useState(false);

  const partyColors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of parties) map[p.id] = p.color;
    return map;
  }, [parties]);

  const partyNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of parties) map[p.id] = p.short_name;
    return map;
  }, [parties]);

  // PDF export fn regisztrálása a Header-be — csak akkor, ha van eredmény
  useEffect(() => {
    if (!onRegisterExport) return;
    if (!result || !mpPrediction || parties.length === 0) {
      onRegisterExport(null);
      return;
    }
    const exportFn = async () => {
      await exportSimulationPdf({ input: resultInput ?? input, result, mpPrediction, parties });
    };
    onRegisterExport(exportFn);
    return () => onRegisterExport(null);
  }, [onRegisterExport, input, resultInput, result, mpPrediction, parties]);

  const handleRun = useCallback(() => {
    runSimulation();
  }, [runSimulation]);

  const handleOevkClick = useCallback((oevkId: string, displayName: string, county: string) => {
    setSelectedOevk({ oevk_id: oevkId, display_name: displayName, county });
  }, []);

  const swingMode = input.swingMode || 'national';

  return (
    <div className="flex gap-6 h-full">
      {/* Bal oldali panel: beállítások */}
      <aside className="w-72 flex-shrink-0 space-y-5 overflow-y-auto pb-6">
        <ListShareInputs
          parties={parties}
          shares={input.listShares}
          onShareChange={updateListShare}
          activePreset={activePreset}
          onLoadPreset={loadPreset}
        />

        {/* Mód váltó: Csak országos / Egyedi swing */}
        <div className="space-y-2">
          <h4 className="text-xs font-medium text-gray-500 uppercase tracking-wider">
            OEVK számítási mód
          </h4>
          <div className="flex bg-gray-800 rounded-lg overflow-hidden border border-gray-700">
            <button
              onClick={() => setSwingMode('national')}
              className={`flex-1 px-2 py-2 text-xs transition-colors ${
                swingMode === 'national'
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-gray-400 hover:text-white hover:bg-gray-700'
              }`}
            >
              Csak országos
            </button>
            <button
              onClick={() => setSwingMode('auto_swing')}
              className={`flex-1 px-2 py-2 text-xs transition-colors ${
                swingMode === 'auto_swing'
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-gray-400 hover:text-white hover:bg-gray-700'
              }`}
            >
              Egyedi swing
            </button>
          </div>
          <p className="text-xs text-gray-600">
            {swingMode === 'auto_swing'
              ? `Minden OEVK-ban: ${input.baseYear}. évi bázis + listás arány különbség = swing`
              : 'OEVK-kban nincs újraszámolás, csak országos listán'}
          </p>
        </div>

        {/* Uniform swing csúszkák — csak "Csak országos" módban */}
        {swingMode === 'national' && (
          <SwingSliders
            parties={parties}
            swings={input.uniformSwing}
            onSwingChange={updateSwing}
          />
        )}

        <TurnoutSlider
          value={input.turnoutPct}
          onChange={updateTurnout}
        />

        <button
          onClick={handleRun}
          disabled={loading}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-medium rounded-lg transition-colors"
        >
          {loading ? 'Számítás...' : 'Szimuláció futtatása'}
        </button>

        {error && (
          <div className="text-red-400 text-sm bg-red-900/20 border border-red-800 rounded p-2">
            {error}
          </div>
        )}

        {/* 2026 tényleges eredmény be/ki kapcsoló */}
        <div className="space-y-2 pt-1 border-t border-gray-800">
          <button
            type="button"
            role="switch"
            aria-checked={show2026Actual}
            onClick={() => setShow2026Actual(v => !v)}
            className="w-full flex items-center justify-between gap-3 py-1 group"
          >
            <span className="text-left">
              <span className="block text-sm font-medium text-amber-200">
                2026 végleges eredmény
              </span>
              <span className="block text-xs text-gray-500">
                Hivatalos eredmény a szimuláció mellett
              </span>
            </span>
            <span
              className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${
                show2026Actual ? 'bg-amber-500' : 'bg-gray-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  show2026Actual ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>
        </div>
      </aside>

      {/* Jobb oldali panel: eredmények */}
      <div className="flex-1 space-y-6 overflow-y-auto pb-6">
        {show2026Actual && (
          <ActualResultOverlay
            year={2026}
            partyColors={partyColors}
            partyNames={partyNames}
          />
        )}

        {result ? (
          <>
            <MajorityIndicator
              majority={result.majority}
              supermajority={result.supermajority}
              partyNames={partyNames}
              partyColors={partyColors}
              totalSeats={result.totalSeats}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <HemicycleChart
                seats={result.totalSeats}
                partyColors={partyColors}
                partyNames={partyNames}
                majority={result.majority}
                supermajority={result.supermajority}
                mps={mpPrediction?.mps}
                onShowAllMPs={() => setShowAllMPs(true)}
                onPartyClick={(id) => setShowPartyMPs(id)}
              />
              <SeatSummary
                seats={result.totalSeats}
                partyColors={partyColors}
                partyNames={partyNames}
                onPartyClick={(id) => setShowPartyMPs(id)}
              />
            </div>

            {resultInput && (
              <UncertaintyPanel input={resultInput} partyColors={partyColors} partyNames={partyNames} />
            )}

            <HungaryMap
              oevkResults={result.oevkResults}
              partyColors={partyColors}
              partyNames={partyNames}
              onOevkClick={handleOevkClick}
            />

            <ListDetailPanel
              listSeats={result.listSeats}
              fragmentVotes={result.fragmentVotes}
              partyColors={partyColors}
              partyNames={partyNames}
              oevkResults={result.oevkResults}
              mps={mpPrediction?.mps}
            />

            <OevkResultsTable
              results={result.oevkResults}
              partyColors={partyColors}
              partyNames={partyNames}
              onOevkClick={handleOevkClick}
            />
          </>
        ) : (
          <div className="flex items-center justify-center h-64 text-gray-500">
            <div className="text-center"><p className="text-lg">Betöltés...</p></div>
          </div>
        )}

        <div className="text-xs text-gray-600 bg-gray-900/50 rounded p-3 border border-gray-800/50">
          Ez egy modellező eszköz, nem előrejelzés. A uniform swing modell feltételezi,
          hogy az országos változás minden körzetben egyformán érvényesül, ami a valóságban
          nem igaz. Az OEVK-szintű eredmények becslések.
        </div>
      </div>

      {selectedOevk && (
        <OevkDetailPanel
          oevkId={selectedOevk.oevk_id}
          displayName={selectedOevk.display_name}
          county={selectedOevk.county}
          partyColors={partyColors}
          partyNames={partyNames}
          baseYear={resultInput?.baseYear ?? input.baseYear}
          simulationResult={result?.oevkResults.find(r => r.oevk_id === selectedOevk.oevk_id)}
          onClose={() => setSelectedOevk(null)}
        />
      )}

      {showAllMPs && mpPrediction && (
        <MPListModal
          mps={mpPrediction.mps}
          partyColors={partyColors}
          partyNames={partyNames}
          title="Prediktált Országgyűlés — 199 képviselő"
          onClose={() => setShowAllMPs(false)}
        />
      )}

      {showPartyMPs && mpPrediction && (
        <MPListModal
          mps={mpPrediction.mps}
          partyColors={partyColors}
          partyNames={partyNames}
          title={`${partyNames[showPartyMPs] || showPartyMPs} — képviselők`}
          filterParty={showPartyMPs}
          onClose={() => setShowPartyMPs(null)}
        />
      )}
    </div>
  );
}
