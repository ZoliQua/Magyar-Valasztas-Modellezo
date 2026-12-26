export interface Party {
  id: string;
  short_name: string;
  full_name: string;
  color: string;
  text_color: string;
  sort_order: number;
}

export interface Election {
  year: number;
  system: 'old' | 'new';
  total_seats: number;
  oevk_seats: number;
  list_seats: number;
  turnout_pct: number | null;
  notes: string | null;
}

export interface SimulationInput {
  listShares: Record<string, number>;
  uniformSwing: Record<string, number>;
  oevkOverrides: Record<string, Record<string, number>>;
  baseYear: number;
  turnoutPct: number;
  swingMode?: 'national' | 'auto_swing';
}

export interface OevkSimResult {
  oevk_id: string;
  display_name: string;
  county: string;
  winner_party: string;
  results: Array<{
    party_id: string;
    vote_share_pct: number;
    votes: number;
  }>;
  margin: number;
}

export interface SimulationResult {
  totalSeats: Record<string, number>;
  oevkResults: OevkSimResult[];
  oevkSeats: Record<string, number>;
  listSeats: Record<string, number>;
  fragmentVotes: Record<string, number>;
  majority: string | null;
  supermajority: boolean;
}

export interface UncertaintyOptions {
  runs: number;
  nationalSigma: number;
  oevkSigma: number;
  seed: number;
}

/** Monte Carlo futtatás eredménye: POST /api/simulate/uncertainty (projekció) */
export interface UncertaintyResult {
  options: UncertaintyOptions;
  seats: Array<{
    party_id: string;
    p5: number; p25: number; median: number; p75: number; p95: number; mean: number;
  }>;
  majorityThreshold: number;
  supermajorityThreshold: number;
  majorityProbability: Record<string, number>;
  supermajorityProbability: Record<string, number>;
  noMajorityProbability: number;
  oevkWinProbability: Array<{ oevk_id: string; display_name: string; probabilities: Record<string, number> }>;
}

export type BacktestInputSource = 'tenyleges' | 'kutatas';

export interface BacktestOevk {
  oevk_id: string;
  display_name: string;
  county: string;
  model_winner: string;
  actual_winner: string;
  hit: boolean;
  model_margin: number;
  actual_margin: number;
  model_shares: Record<string, number>;
  actual_shares: Record<string, number>;
}

/** Modell kontra valóság: GET /api/backtest/:year */
export interface BacktestResult {
  year: number;
  baseYear: number;
  source: BacktestInputSource;
  input: SimulationInput;
  pollAverage: { shares: Record<string, number>; pollCount: number } | null;
  actualListShares: Record<string, number>;
  model: SimulationResult;
  actual: SimulationResult;
  oevks: BacktestOevk[];
  hits: number;
  partyErrors: Array<{ party_id: string; bias: number; mae: number; rmse: number; residualSd: number }>;
  calibratedOevkSigma: number;
}

export interface PredictedMP {
  name: string;
  party_id: string;
  source: 'oevk' | 'lista';
  oevk_id?: string;
  oevk_name?: string;
  list_position?: number;
  original_list_position?: number;
  /** Csak tényleges névsornál: későbbi NVB-határozattal lépett be */
  granted_by?: string;
  granted_by_ref?: string;
  /** Csak tényleges névsornál: már nem képviselő */
  ended_by?: string;
  ended_by_ref?: string;
  end_date?: string;
}

/** NVB-határozattal kiadott mandátumváltozás (tényleges, nem projekció) */
export interface MpChangeEvent {
  id: string;
  decision_ref: string;
  decision_date: string;
  party_id: string;
  reason: string | null;
  note: string | null;
  sources: string[];
  outgoing: PredictedMP[];
  incoming: PredictedMP[];
}

/** Tényleges képviselői névsor: GET /api/elections/:year/mps */
export interface MpRoster {
  year: number;
  current: PredictedMP[];
  original: PredictedMP[];
  changes: MpChangeEvent[];
  seatsByParty: Record<string, number>;
}

export interface MPPrediction {
  mps: PredictedMP[];
  totalSeats: Record<string, number>;
  oevkSeats: Record<string, number>;
  listSeats: Record<string, number>;
}
