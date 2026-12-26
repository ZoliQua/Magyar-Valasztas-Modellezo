import type {
  Party, Election, SimulationInput, SimulationResult, MPPrediction, MpRoster,
  BacktestInputSource, BacktestResult, UncertaintyOptions, UncertaintyResult,
} from '../types/election';

const BASE_URL = '/api';

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(error.error || res.statusText);
  }
  return res.json();
}

export const api = {
  getParties: () => fetchJson<Party[]>('/parties'),

  getElections: () => fetchJson<Election[]>('/elections'),

  simulate: (input: SimulationInput) =>
    fetchJson<SimulationResult>('/simulate', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  simulateMPs: (input: SimulationInput) =>
    fetchJson<MPPrediction>('/simulate/mps', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // Mandátumsávok és többségi esélyek (Monte Carlo projekció)
  simulateUncertainty: (input: SimulationInput, options: Partial<UncertaintyOptions>) =>
    fetchJson<UncertaintyResult>('/simulate/uncertainty', {
      method: 'POST',
      body: JSON.stringify({ input, options }),
    }),

  // Modell kontra valóság
  getBacktest: (year: number, source: BacktestInputSource) =>
    fetchJson<BacktestResult>(`/backtest/${year}?input=${source}`),

  getNationalShares: (year: number) =>
    fetchJson<Record<string, number>>(`/elections/${year}/national-shares`),

  saveSimulation: (name: string, description: string, config: SimulationInput) =>
    fetchJson<{ id: number }>('/simulations', {
      method: 'POST',
      body: JSON.stringify({ name, description, config }),
    }),

  getSimulations: () =>
    fetchJson<Array<{ id: number; name: string; created_at: string; description: string | null }>>('/simulations'),

  getSimulation: (id: number) =>
    fetchJson<{ id: number; name: string; config_json: string }>(`/simulations/${id}`),

  // Tényleges (hivatalos) választási eredmény SimulationResult formában
  getActualResult: (year: number) =>
    fetchJson<SimulationResult>(`/elections/${year}/actual-result`),

  // Tényleges képviselői névsor: eredeti, aktuális, NVB-személycserék
  getMps: (year: number) =>
    fetchJson<MpRoster>(`/elections/${year}/mps`),
};
