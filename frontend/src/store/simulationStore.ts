import { create } from 'zustand';
import type { SimulationRun, ResourceSnapshot, DecisionLog, WsMessage } from '../types';

interface SimulationState {
  // Active simulation
  activeRunId: number | null;
  activeRun: SimulationRun | null;
  latestSnapshot: ResourceSnapshot | null;
  recentDecisions: DecisionLog[];
  pendingCount: number;
  newEventCount: number;

  // WebSocket
  wsConnected: boolean;
  wsError: string | null;

  // Simulation list
  simulations: SimulationRun[];

  // Actions
  setActiveRun: (run: SimulationRun | null) => void;
  setActiveRunId: (id: number | null) => void;
  updateFromWs: (msg: WsMessage) => void;
  setWsConnected: (v: boolean) => void;
  setWsError: (e: string | null) => void;
  setSimulations: (sims: SimulationRun[]) => void;
  updateRunStatus: (runId: number, status: SimulationRun['status']) => void;
  reset: () => void;
}

export const useSimulationStore = create<SimulationState>((set, get) => ({
  activeRunId: null,
  activeRun: null,
  latestSnapshot: null,
  recentDecisions: [],
  pendingCount: 0,
  newEventCount: 0,
  wsConnected: false,
  wsError: null,
  simulations: [],

  setActiveRun: (run) => set({ activeRun: run, activeRunId: run?.id ?? null }),
  setActiveRunId: (id) => set({ activeRunId: id }),

  updateFromWs: (msg) => {
    if (msg.type === 'tick_update') {
      set((state) => ({
        latestSnapshot: { ...state.latestSnapshot, ...msg.resources } as ResourceSnapshot,
        pendingCount: msg.pending_count,
        newEventCount: state.newEventCount + msg.new_events,
        recentDecisions: [
          ...msg.decisions.map((d, i) => ({
            id: Date.now() + i,
            simulation_run_id: msg.run_id,
            data_item_id: 0,
            tick: msg.tick,
            sim_time: msg.sim_time,
            priority_score: d.priority,
            priority_category: d.category as DecisionLog['priority_category'],
            contribution_mission_value: 0,
            contribution_urgency: 0,
            contribution_freshness: 0,
            contribution_event_relevance: 0,
            contribution_resource_cost: 0,
            selected_action: d.action as DecisionLog['selected_action'],
            action_feasible: d.result === 'success',
            action_result: d.result,
            storage_used_mb: null,
            battery_current_wh: null,
            compute_load_pct: null,
            contact_active: false,
            rejected_actions: [],
            fallback_chain: [],
            decision_explanation: null,
            triggered_by: null,
            is_replanned: false,
            data_id: d.data_id,
            data_category: '',
          })),
          ...state.recentDecisions,
        ].slice(0, 50),
        activeRun: state.activeRun
          ? { ...state.activeRun, current_tick: msg.tick, current_time: msg.sim_time }
          : state.activeRun,
      }));
    } else if (msg.type === 'simulation_complete') {
      set((state) => ({
        activeRun: state.activeRun ? { ...state.activeRun, status: 'completed' } : state.activeRun,
      }));
    } else if (msg.type === 'simulation_paused') {
      set((state) => ({
        activeRun: state.activeRun ? { ...state.activeRun, status: 'paused' } : state.activeRun,
      }));
    } else if (msg.type === 'simulation_resumed') {
      set((state) => ({
        activeRun: state.activeRun ? { ...state.activeRun, status: 'running' } : state.activeRun,
      }));
    } else if (msg.type === 'simulation_stopped') {
      set((state) => ({
        activeRun: state.activeRun ? { ...state.activeRun, status: 'stopped' } : state.activeRun,
      }));
    }
  },

  setWsConnected: (v) => set({ wsConnected: v }),
  setWsError: (e) => set({ wsError: e }),
  setSimulations: (sims) => set({ simulations: sims }),

  updateRunStatus: (runId, status) =>
    set((state) => ({
      simulations: state.simulations.map((s) => s.id === runId ? { ...s, status } : s),
      activeRun: state.activeRun?.id === runId ? { ...state.activeRun, status } : state.activeRun,
    })),

  reset: () => set({
    activeRunId: null, activeRun: null, latestSnapshot: null,
    recentDecisions: [], pendingCount: 0, newEventCount: 0,
  }),
}));
