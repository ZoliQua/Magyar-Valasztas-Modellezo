import { useState, useCallback, useEffect } from 'react';
import type { Party, SimulationInput, SimulationResult, MPPrediction } from '../types/election';
import { api } from '../services/api';

const DEFAULT_INPUT: SimulationInput = {
  listShares: {
    fidesz_kdnp: 40,
    tisza: 45,
    mi_hazank: 7,
    dk: 3,
    mkkp: 2,
    other: 3,
  },
  uniformSwing: {},
  oevkOverrides: {},
  baseYear: 2022,
  turnoutPct: 70,
  swingMode: 'auto_swing',
};

export function useSimulation() {
  const [input, setInput] = useState<SimulationInput>(DEFAULT_INPUT);
  const [result, setResult] = useState<SimulationResult | null>(null);
  /** A megjelenített eredményhez tartozó bemenet (a csúszkák azóta elmozdulhattak) */
  const [resultInput, setResultInput] = useState<SimulationInput | null>(null);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<number | null>(null);
  const [mpPrediction, setMpPrediction] = useState<MPPrediction | null>(null);

  useEffect(() => {
    api.getParties().then(p => {
      setParties(p);
      // Szimuláció és MP predikció egymástól függetlenül
      api.simulate(DEFAULT_INPUT).then(res => {
        setResult(res);
        setResultInput(DEFAULT_INPUT);
      }).catch(() => setError('A szimuláció betöltése sikertelen'));
      api.simulateMPs(DEFAULT_INPUT).then(setMpPrediction).catch(() => {});
    }).catch(() => {});
  }, []);

  const runSimulation = useCallback(async (newInput?: SimulationInput) => {
    const simInput = newInput || input;
    setLoading(true);
    setError(null);
    try {
      const res = await api.simulate(simInput);
      setResult(res);
      setResultInput(simInput);
      if (newInput) setInput(newInput);
      // MP predikció háttérben — nem blokkolja a fő szimulációt
      api.simulateMPs(simInput).then(setMpPrediction).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Szimuláció hiba');
    } finally {
      setLoading(false);
    }
  }, [input]);

  /** Listás %-ok beállítása 100%-os constrainttel: az "other" kompenzál */
  const updateListShareConstrained = useCallback((partyId: string, value: number) => {
    setInput(prev => {
      const newShares = { ...prev.listShares };
      const oldValue = newShares[partyId] || 0;
      const diff = value - oldValue;

      if (partyId === 'other') {
        // Egyéb nem állítható közvetlenül — csak csökkentéssel nő
        return prev;
      }

      const otherCurrent = newShares['other'] || 0;

      // Növelés: csak ha az Egyéb-ből el tudjuk venni
      if (diff > 0 && otherCurrent < diff) {
        // Csak annyit növelünk amennyit az Egyéb-ből el lehet venni
        const maxIncrease = otherCurrent;
        newShares[partyId] = oldValue + maxIncrease;
        newShares['other'] = 0;
      } else {
        newShares[partyId] = value;
        newShares['other'] = Math.max(0, otherCurrent - diff);
      }

      return { ...prev, listShares: newShares };
    });
    setActivePreset(null); // Preset deaktiválás
  }, []);

  const updateSwing = useCallback((partyId: string, value: number) => {
    setInput(prev => ({
      ...prev,
      uniformSwing: { ...prev.uniformSwing, [partyId]: value },
    }));
  }, []);

  const updateTurnout = useCallback((value: number) => {
    setInput(prev => ({ ...prev, turnoutPct: value }));
  }, []);

  const setSwingMode = useCallback((mode: 'national' | 'auto_swing') => {
    setInput(prev => ({ ...prev, swingMode: mode }));
  }, []);

  /** Preset betöltése: 2018 / 2022 / 2026 tényleges országos listás arányok */
  const loadPreset = useCallback(async (year: number) => {
    try {
      const shares = await api.getNationalShares(year);
      // Minden listás párt külön marad (pl. 2018: Jobbik, MSZP, LMP): az "Egyéb"-be
      // vonva elvesztenék a küszöb feletti mandátumaikat.
      const listShares: Record<string, number> = { fidesz_kdnp: 0, tisza: 0, mi_hazank: 0, dk: 0, mkkp: 0, ...shares };
      const named = Object.entries(listShares).reduce((sum, [p, v]) => (p === 'other' ? sum : sum + v), 0);
      listShares.other = Math.max(0, Math.round((100 - named) * 10) / 10);

      // 2018-ban más pártok indultak a körzetekben, mint 2022-ben: a saját bázisára van szükség
      setInput(prev => ({ ...prev, listShares, baseYear: year === 2018 ? 2018 : 2022 }));
      setActivePreset(year);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Az előbeállítás betöltése sikertelen');
    }
  }, []);

  return {
    input,
    setInput,
    result,
    resultInput,
    mpPrediction,
    parties,
    loading,
    error,
    activePreset,
    runSimulation,
    updateListShare: updateListShareConstrained,
    updateSwing,
    updateTurnout,
    setSwingMode,
    loadPreset,
  };
}
