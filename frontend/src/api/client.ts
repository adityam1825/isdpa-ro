import axios from 'axios';
import type {
  SimulationRun, SimulationConfig, DataItem, ResourceSnapshot,
  DecisionLog, ContactWindow, MissionEvent, ReplanningRecord,
  BenchmarkResult, ScenarioPreset,
} from '../types';

const BASE = '/api';

const api = axios.create({ baseURL: BASE, timeout: 30000 });

// ---- Scenarios ----
export const getPresets = () => api.get<{ presets: Record<string, string> }>('/scenarios/presets');
export const getPreset = (id: string) => api.get<ScenarioPreset>(`/scenarios/presets/${id}`);
export const validateConfig = (config: SimulationConfig) => api.post('/scenarios/validate', config);

// ---- Simulation ----
export const startSimulation = (config: SimulationConfig) =>
  api.post<{ run_id: number; status: string }>('/simulation/start', { config });
export const pauseSimulation = (runId: number) => api.post(`/simulation/${runId}/pause`);
export const resumeSimulation = (runId: number) => api.post(`/simulation/${runId}/resume`);
export const stopSimulation = (runId: number) => api.post(`/simulation/${runId}/stop`);
export const replanSimulation = (runId: number) => api.post(`/simulation/${runId}/replan`);
export const listSimulations = () => api.get<{ simulations: SimulationRun[] }>('/simulation/');
export const getSimulation = (runId: number) => api.get<SimulationRun>(`/simulation/${runId}`);
export const getSimulationStatus = (runId: number) =>
  api.get<{ run_id: number; status: string; current_tick: number; current_time: number; total_ticks: number; progress_pct: number; latest_snapshot: ResourceSnapshot | null }>(`/simulation/${runId}/status`);
export const deleteSimulation = (runId: number) => api.delete(`/simulation/${runId}`);

// ---- Data Items ----
export const getDataItems = (runId: number, params?: {
  status?: string; category?: string; priority_category?: string; limit?: number; offset?: number;
}) => api.get<{ total: number; offset: number; limit: number; items: DataItem[] }>(`/data/${runId}/items`, { params });
export const getDataItem = (runId: number, itemId: number) =>
  api.get<{ item: DataItem; decision_history: DecisionLog[] }>(`/data/${runId}/items/${itemId}`);
export const getDataStats = (runId: number) =>
  api.get<{ total: number; by_status: Record<string, number>; by_category: Record<string, number>; by_priority: Record<string, number> }>(`/data/${runId}/stats`);

// ---- Decisions ----
export const getDecisions = (runId: number, params?: { action?: string; priority_category?: string; limit?: number; offset?: number }) =>
  api.get<{ total: number; logs: DecisionLog[] }>(`/decisions/${runId}/logs`, { params });
export const getDecision = (runId: number, logId: number) =>
  api.get<{ decision: DecisionLog; data_item: DataItem | null }>(`/decisions/${runId}/logs/${logId}`);
export const getActionDistribution = (runId: number) =>
  api.get<{ distribution: Record<string, number>; total: number }>(`/decisions/${runId}/action-distribution`);
export const getRecentDecisions = (runId: number, limit = 20) =>
  api.get<{ decisions: DecisionLog[] }>(`/decisions/${runId}/recent`, { params: { limit } });

// ---- Resources ----
export const getSnapshots = (runId: number, limit = 200) =>
  api.get<{ total: number; snapshots: ResourceSnapshot[] }>(`/resources/${runId}/snapshots`, { params: { limit } });
export const getLatestSnapshot = (runId: number) =>
  api.get<{ snapshot: ResourceSnapshot | null }>(`/resources/${runId}/latest`);
export const getTimeseries = (runId: number, metric: string) =>
  api.get<{ metric: string; series: Array<{ tick: number; sim_time: number; value: number }> }>(`/resources/${runId}/timeseries`, { params: { metric } });

// ---- Contacts ----
export const getContactWindows = (runId: number) =>
  api.get<{ windows: ContactWindow[] }>(`/contacts/${runId}/windows`);
export const getActiveContact = (runId: number) =>
  api.get<{ active: ContactWindow | null }>(`/contacts/${runId}/active`);
export const getContactStats = (runId: number) =>
  api.get<{ total: number; by_status: Record<string, number>; total_capacity_mb: number; total_used_mb: number; utilization_pct: number }>(`/contacts/${runId}/stats`);

// ---- Emergencies ----
export const getEmergencyEvents = (runId: number, event_type?: string) =>
  api.get<{ events: MissionEvent[] }>(`/emergencies/${runId}/events`, { params: event_type ? { event_type } : {} });
export const getAllEvents = (runId: number) =>
  api.get<{ events: MissionEvent[] }>(`/emergencies/${runId}/all-events`);
export const getActiveEmergencies = (runId: number) =>
  api.get<{ active_emergencies: MissionEvent[] }>(`/emergencies/${runId}/active`);

// ---- Replanning ----
export const getReplanningRecords = (runId: number, trigger_type?: string) =>
  api.get<{ records: ReplanningRecord[] }>(`/replanning/${runId}/records`, { params: trigger_type ? { trigger_type } : {} });
export const getReplanningStats = (runId: number) =>
  api.get<{ total_replannings: number; total_changes: number; by_trigger: Record<string, number> }>(`/replanning/${runId}/stats`);

// ---- Replay ----
export const getReplayTicks = (runId: number) =>
  api.get<{ ticks: Array<{ tick: number; sim_time: number }> }>(`/replay/${runId}/ticks`);
export const getTickState = (runId: number, tick: number) =>
  api.get<{ tick: number; resource_snapshot: ResourceSnapshot; decisions: DecisionLog[]; events: MissionEvent[] }>(`/replay/${runId}/tick/${tick}`);
export const getReplaySummary = (runId: number) =>
  api.get<{ run_id: number; total_ticks: number; total_decisions: number; total_events: number; run: SimulationRun }>(`/replay/${runId}/summary`);

// ---- Benchmarks ----
export const runBenchmarks = (simulationRunId: number) =>
  api.post('/benchmarks/run', { simulation_run_id: simulationRunId });
export const getBenchmarkResults = (runId: number) =>
  api.get<{ results: BenchmarkResult[] }>(`/benchmarks/${runId}/results`);
export const getBenchmarkComparison = (runId: number) =>
  api.get<{ comparison: Array<Record<string, number | string>>; metrics: string[] }>(`/benchmarks/${runId}/comparison`);

// ---- Audit ----
export const getAuditLogs = (runId: number, params?: { action?: string; priority_category?: string; search?: string; limit?: number; offset?: number }) =>
  api.get<{ total: number; logs: DecisionLog[] }>(`/audit/${runId}/logs`, { params });
export const exportAuditCsv = (runId: number) => `${BASE}/audit/${runId}/export/csv`;

// ---- Reports ----
export const getReportSummary = (runId: number) => api.get(`/reports/${runId}/summary`);
export const exportDataCsv = (runId: number) => `${BASE}/reports/${runId}/export/data-csv`;
export const exportBenchmarksCsv = (runId: number) => `${BASE}/reports/${runId}/export/benchmarks-csv`;
export const exportPdf = (runId: number) => `${BASE}/reports/${runId}/export/pdf`;

export default api;
