// ============================================================
// ISDPA-RO Frontend Type Definitions
// ============================================================

export type SimulationStatus = 'pending' | 'running' | 'paused' | 'completed' | 'stopped' | 'error';
export type PriorityCategory = 'critical' | 'high' | 'medium' | 'low';
export type DataAction = 'process' | 'compress' | 'store' | 'transmit' | 'defer' | 'downgrade' | 'summarize' | 'discard';
export type DataStatus = 'pending' | 'processing' | 'processed' | 'compressed' | 'stored' | 'transmitting' | 'transmitted' | 'deferred' | 'downgraded' | 'summarized' | 'discarded' | 'expired';
export type DataCategory = 'housekeeping' | 'routine_science' | 'event_observation' | 'emergency_observation';
export type ContactStatus = 'scheduled' | 'active' | 'completed' | 'missed' | 'partial';
export type ReplanTrigger = 'emergency_arrival' | 'storage_pressure' | 'battery_decline' | 'contact_change' | 'backlog_surge' | 'deadline_approach' | 'operator_request';

// ---- Simulation Run ----
export interface SimulationRun {
  id: number;
  name: string;
  scenario_name: string;
  random_seed: number;
  status: SimulationStatus;
  created_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_seconds: number;
  time_step_seconds: number;
  current_tick: number;
  current_time: number;
  storage_capacity_mb: number;
  battery_capacity_wh: number;
  compute_capacity: number;
  downlink_bandwidth_mbps: number;
  battery_safety_reserve_pct: number;
  storage_safety_reserve_pct: number;
  weight_mission_value: number;
  weight_urgency: number;
  weight_freshness: number;
  weight_event_relevance: number;
  weight_resource_cost: number;
}

// ---- Simulation Config ----
export interface SimulationConfig {
  name: string;
  scenario_name: string;
  random_seed: number;
  duration_seconds: number;
  time_step_seconds: number;
  storage_capacity_mb: number;
  battery_capacity_wh: number;
  compute_capacity: number;
  downlink_bandwidth_mbps: number;
  battery_safety_reserve_pct: number;
  storage_safety_reserve_pct: number;
  weight_mission_value: number;
  weight_urgency: number;
  weight_freshness: number;
  weight_event_relevance: number;
  weight_resource_cost: number;
  data_generation_rate: number;
  emergency_frequency: number;
  sparse_contacts: boolean;
}

// ---- Data Item ----
export interface DataItem {
  id: number;
  simulation_run_id: number;
  data_id: string;
  category: DataCategory;
  arrival_tick: number;
  arrival_time: number;
  deadline_tick: number | null;
  deadline_time: number | null;
  data_size_mb: number;
  processing_cost: number;
  compression_ratio: number;
  energy_cost_wh: number;
  mission_value: number;
  urgency: number;
  freshness: number;
  event_relevance: number;
  resource_cost_norm: number;
  priority_score: number;
  priority_category: PriorityCategory;
  contribution_mission_value: number;
  contribution_urgency: number;
  contribution_freshness: number;
  contribution_event_relevance: number;
  contribution_resource_cost: number;
  status: DataStatus;
  selected_action: DataAction | null;
  action_tick: number | null;
  action_time: number | null;
  is_emergency_related: boolean;
  has_been_replanned: boolean;
  is_summary_record: boolean;
}

// ---- Resource Snapshot ----
export interface ResourceSnapshot {
  id: number;
  simulation_run_id: number;
  tick: number;
  sim_time: number;
  storage_used_mb: number;
  storage_total_mb: number;
  storage_available_mb: number;
  storage_utilization_pct: number;
  battery_current_wh: number;
  battery_total_wh: number;
  battery_utilization_pct: number;
  compute_load_pct: number;
  compute_available_pct: number;
  downlink_bandwidth_mbps: number;
  downlink_used_mbps: number;
  contact_active: boolean;
  pending_count: number;
  completed_count: number;
  deferred_count: number;
  discarded_count: number;
}

// ---- Decision Log ----
export interface DecisionLog {
  id: number;
  simulation_run_id: number;
  data_item_id: number;
  tick: number;
  sim_time: number;
  priority_score: number;
  priority_category: PriorityCategory;
  contribution_mission_value: number;
  contribution_urgency: number;
  contribution_freshness: number;
  contribution_event_relevance: number;
  contribution_resource_cost: number;
  selected_action: DataAction;
  action_feasible: boolean;
  action_result: string;
  storage_used_mb: number | null;
  battery_current_wh: number | null;
  compute_load_pct: number | null;
  contact_active: boolean;
  rejected_actions: Array<{ action: string; reason: string }>;
  fallback_chain: string[];
  decision_explanation: string | null;
  triggered_by: string | null;
  is_replanned: boolean;
  // enriched
  data_id?: string;
  data_category?: string;
}

// ---- Contact Window ----
export interface ContactWindow {
  id: number;
  simulation_run_id: number;
  contact_id: string;
  start_tick: number;
  end_tick: number;
  start_time: number;
  end_time: number;
  bandwidth_mbps: number;
  total_capacity_mb: number;
  used_capacity_mb: number;
  status: ContactStatus;
  ground_station_name: string;
}

// ---- Mission Event ----
export interface MissionEvent {
  id: number;
  simulation_run_id: number;
  event_id: string;
  event_type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  tick: number;
  sim_time: number;
  description: string | null;
  affected_area: string | null;
  event_relevance_boost: number;
  affected_data_ids: string[];
  is_resolved: boolean;
  resolved_tick: number | null;
}

// ---- Replanning Record ----
export interface ReplanningRecord {
  id: number;
  simulation_run_id: number;
  tick: number;
  sim_time: number;
  trigger_type: ReplanTrigger;
  trigger_description: string | null;
  affected_items_count: number;
  affected_data_ids: string[];
  previous_decisions: Record<string, string>;
  new_decisions: Record<string, string>;
  changes_made: number;
}

// ---- Benchmark Result ----
export interface BenchmarkResult {
  id: number;
  simulation_run_id: number;
  policy_name: string;
  status: string;
  created_at: string | null;
  completed_at: string | null;
  total_data_items: number;
  items_transmitted: number;
  items_processed: number;
  items_discarded: number;
  items_deferred: number;
  items_expired: number;
  mission_value_delivered: number;
  mission_value_total: number;
  data_delivery_ratio: number;
  data_loss_ratio: number;
  deadline_compliance_ratio: number;
  missed_deadlines: number;
  storage_utilization_avg: number;
  battery_consumed_wh: number;
  compute_utilization_avg: number;
  downlink_utilization_avg: number;
  constraint_violations: number;
  emergency_response_time_avg: number;
  replanning_count: number;
}

// ---- WebSocket Messages ----
export interface WsTickUpdate {
  type: 'tick_update';
  run_id: number;
  tick: number;
  sim_time: number;
  resources: Partial<ResourceSnapshot>;
  decisions: Array<{ data_id: string; action: string; priority: number; category: string; result: string }>;
  new_events: number;
  pending_count: number;
}

export type WsMessage =
  | WsTickUpdate
  | { type: 'connected'; message: string }
  | { type: 'heartbeat' }
  | { type: 'pong' }
  | { type: 'simulation_complete'; run_id: number; final_resources: Partial<ResourceSnapshot> }
  | { type: 'simulation_paused'; run_id: number }
  | { type: 'simulation_resumed'; run_id: number }
  | { type: 'simulation_stopped'; run_id: number }
  | { type: 'operator_replan_request'; run_id: number };

// ---- Scenario Preset ----
export interface ScenarioPreset {
  name: string;
  description: string;
  duration_seconds: number;
  time_step_seconds: number;
  random_seed: number;
  storage_capacity_mb: number;
  battery_capacity_wh: number;
  compute_capacity: number;
  downlink_bandwidth_mbps: number;
  battery_safety_reserve_pct: number;
  storage_safety_reserve_pct: number;
  weight_mission_value: number;
  weight_urgency: number;
  weight_freshness: number;
  weight_event_relevance: number;
  weight_resource_cost: number;
  data_generation_rate: number;
  emergency_frequency: number;
  sparse_contacts?: boolean;
}
