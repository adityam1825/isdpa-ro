import { useEffect, useState } from 'react';
import { Play, Pause, Square, RotateCcw, RefreshCw, Satellite, Settings2, ChevronDown, ChevronUp, CheckCircle, XCircle } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { Badge } from '../components/ui/Badge';
import { useSimulationStore } from '../store/simulationStore';
import { getPresets, getPreset, startSimulation, pauseSimulation, resumeSimulation, stopSimulation, listSimulations, getSimulationStatus, validateConfig } from '../api/client';
import type { SimulationConfig, SimulationRun } from '../types';
import { ResourceBar } from '../components/ui/ResourceBar';
import { Battery, Database, Cpu, Radio } from 'lucide-react';

const DEFAULT_CONFIG: SimulationConfig = {
  name: 'New Simulation',
  scenario_name: 'custom',
  random_seed: 42,
  duration_seconds: 3600,
  time_step_seconds: 10,
  storage_capacity_mb: 10240,
  battery_capacity_wh: 100,
  compute_capacity: 100,
  downlink_bandwidth_mbps: 150,
  battery_safety_reserve_pct: 10,
  storage_safety_reserve_pct: 5,
  weight_mission_value: 0.30,
  weight_urgency: 0.25,
  weight_freshness: 0.20,
  weight_event_relevance: 0.15,
  weight_resource_cost: 0.10,
  data_generation_rate: 1.0,
  emergency_frequency: 0.02,
  sparse_contacts: false,
};

export default function MissionSimulation() {
  const { activeRun, setActiveRun, latestSnapshot } = useSimulationStore();
  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_CONFIG);
  const [presets, setPresets] = useState<Record<string, string>>({});
  const [runs, setRuns] = useState<SimulationRun[]>([]);
  const [loading, setLoading] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [weightSum, setWeightSum] = useState(1.0);

  useEffect(() => {
    getPresets().then(r => setPresets(r.data.presets)).catch(() => {});
    listSimulations().then(r => setRuns(r.data.simulations)).catch(() => {});
  }, []);

  useEffect(() => {
    const sum = config.weight_mission_value + config.weight_urgency + config.weight_freshness + config.weight_event_relevance + config.weight_resource_cost;
    setWeightSum(Math.round(sum * 1000) / 1000);
  }, [config.weight_mission_value, config.weight_urgency, config.weight_freshness, config.weight_event_relevance, config.weight_resource_cost]);

  async function handleLoadPreset(id: string) {
    try {
      const { data } = await getPreset(id);
      setConfig(prev => ({ ...prev, ...data, name: data.name, scenario_name: id }));
      setStatusMsg(`Loaded preset: ${data.name}`);
    } catch { setStatusMsg('Failed to load preset'); }
  }

  async function handleStart() {
    // validate
    try {
      const { data } = await validateConfig(config);
      if (!data.valid) { setValidationErrors(data.errors); return; }
      setValidationErrors([]);
    } catch { setValidationErrors(['Validation request failed']); return; }

    if (Math.abs(weightSum - 1.0) > 0.01) {
      setValidationErrors([`Priority weights must sum to 1.0 (current: ${weightSum})`]); return;
    }

    setLoading(true);
    try {
      const { data } = await startSimulation(config);
      const runsRes = await listSimulations();
      setRuns(runsRes.data.simulations);
      const run = runsRes.data.simulations.find(r => r.id === data.run_id);
      if (run) setActiveRun(run);
      setStatusMsg(`Simulation started — Run ID ${data.run_id}`);
    } catch (e: any) {
      setStatusMsg(`Failed to start: ${e.response?.data?.detail ?? e.message}`);
    } finally { setLoading(false); }
  }

  async function handlePause() {
    if (!activeRun) return;
    await pauseSimulation(activeRun.id).catch(() => {});
    setStatusMsg('Simulation paused');
  }
  async function handleResume() {
    if (!activeRun) return;
    await resumeSimulation(activeRun.id).catch(() => {});
    setStatusMsg('Simulation resumed');
  }
  async function handleStop() {
    if (!activeRun) return;
    await stopSimulation(activeRun.id).catch(() => {});
    setStatusMsg('Simulation stopped');
    const runsRes = await listSimulations();
    setRuns(runsRes.data.simulations);
  }

  const totalTicks = config.duration_seconds / config.time_step_seconds;
  const snap = latestSnapshot;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mission Simulation"
        subtitle="Configure, launch and monitor deterministic satellite simulations"
        icon={<Satellite size={20} className="text-orange" />}
        iconBg="bg-orange-light"
        showRunSelector={false}
        action={
          <div className="flex gap-2">
            {activeRun?.status === 'running' && <Button variant="secondary" size="sm" onClick={handlePause} icon={<Pause size={13}/>}>Pause</Button>}
            {activeRun?.status === 'paused'  && <Button variant="success"   size="sm" onClick={handleResume} icon={<Play size={13}/>}>Resume</Button>}
            {(activeRun?.status === 'running' || activeRun?.status === 'paused') &&
              <Button variant="danger" size="sm" onClick={handleStop} icon={<Square size={13}/>}>Stop</Button>}
          </div>
        }
      />

      {statusMsg && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-primary-light text-primary rounded-xl text-sm font-medium">
          <CheckCircle size={15}/> {statusMsg}
          <button className="ml-auto text-primary/60 hover:text-primary" onClick={() => setStatusMsg('')}>×</button>
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="bg-danger-light border border-danger/20 rounded-xl p-4 space-y-1">
          {validationErrors.map((e, i) => (
            <div key={i} className="flex items-center gap-2 text-sm text-danger"><XCircle size={14}/> {e}</div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Config Panel */}
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader title="Scenario Presets" subtitle="Load a predefined configuration" />
            <div className="flex flex-wrap gap-2">
              {Object.entries(presets).map(([id, name]) => (
                <button key={id} onClick={() => handleLoadPreset(id)}
                  className={`px-3 py-1.5 rounded-btn text-xs font-medium border transition-all ${config.scenario_name === id ? 'bg-primary text-white border-primary' : 'border-border text-secondary-text hover:border-primary hover:text-primary'}`}>
                  {name}
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Simulation Parameters" />
            <div className="grid grid-cols-2 gap-4">
              {[
                { label: 'Simulation Name', key: 'name', type: 'text' },
                { label: 'Random Seed', key: 'random_seed', type: 'number' },
                { label: 'Duration (seconds)', key: 'duration_seconds', type: 'number' },
                { label: 'Time Step (seconds)', key: 'time_step_seconds', type: 'number' },
              ].map(({ label, key, type }) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-secondary-text mb-1">{label}</label>
                  <input type={type} value={(config as any)[key]}
                    onChange={e => setConfig(p => ({ ...p, [key]: type === 'number' ? Number(e.target.value) : e.target.value }))}
                    className="w-full px-3 py-2 rounded-btn border border-border text-sm text-primary-text bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary" />
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Resource Configuration" />
            <div className="grid grid-cols-2 gap-4">
              {[
                { label: 'Storage Capacity (MB)', key: 'storage_capacity_mb' },
                { label: 'Battery Capacity (Wh)', key: 'battery_capacity_wh' },
                { label: 'Compute Capacity', key: 'compute_capacity' },
                { label: 'Downlink BW (Mbps)', key: 'downlink_bandwidth_mbps' },
                { label: 'Battery Reserve (%)', key: 'battery_safety_reserve_pct' },
                { label: 'Storage Reserve (%)', key: 'storage_safety_reserve_pct' },
              ].map(({ label, key }) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-secondary-text mb-1">{label}</label>
                  <input type="number" value={(config as any)[key]}
                    onChange={e => setConfig(p => ({ ...p, [key]: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-btn border border-border text-sm text-primary-text bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary" />
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm font-semibold text-primary-text">Priority Factor Weights</p>
                <p className="text-xs text-secondary-text mt-0.5">Must sum to 1.0</p>
              </div>
              <span className={`text-sm font-bold ${Math.abs(weightSum - 1.0) > 0.01 ? 'text-danger' : 'text-success'}`}>
                Sum: {weightSum}
              </span>
            </div>
            <div className="space-y-3">
              {[
                { label: 'Mission Value', key: 'weight_mission_value' },
                { label: 'Urgency', key: 'weight_urgency' },
                { label: 'Freshness', key: 'weight_freshness' },
                { label: 'Event Relevance', key: 'weight_event_relevance' },
                { label: 'Resource Cost', key: 'weight_resource_cost' },
              ].map(({ label, key }) => (
                <div key={key} className="flex items-center gap-4">
                  <span className="text-xs text-secondary-text w-36 shrink-0">{label}</span>
                  <input type="range" min={0} max={1} step={0.01} value={(config as any)[key]}
                    onChange={e => setConfig(p => ({ ...p, [key]: parseFloat(e.target.value) }))}
                    className="flex-1 accent-primary" />
                  <span className="text-xs font-semibold text-primary-text w-10 text-right">{((config as any)[key]).toFixed(2)}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Advanced */}
          <Card>
            <button className="flex items-center gap-2 text-sm font-semibold text-primary-text w-full" onClick={() => setShowAdvanced(!showAdvanced)}>
              <Settings2 size={15}/> Advanced Options {showAdvanced ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
            </button>
            {showAdvanced && (
              <div className="mt-4 grid grid-cols-2 gap-4">
                {[
                  { label: 'Data Generation Rate', key: 'data_generation_rate' },
                  { label: 'Emergency Frequency', key: 'emergency_frequency' },
                ].map(({ label, key }) => (
                  <div key={key}>
                    <label className="block text-xs font-medium text-secondary-text mb-1">{label}</label>
                    <input type="number" step="0.01" value={(config as any)[key]}
                      onChange={e => setConfig(p => ({ ...p, [key]: parseFloat(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-btn border border-border text-sm text-primary-text bg-white focus:outline-none focus:ring-2 focus:ring-primary/30" />
                  </div>
                ))}
                <div className="col-span-2 flex items-center gap-3">
                  <input type="checkbox" id="sparse" checked={config.sparse_contacts}
                    onChange={e => setConfig(p => ({ ...p, sparse_contacts: e.target.checked }))}
                    className="w-4 h-4 accent-primary" />
                  <label htmlFor="sparse" className="text-xs text-secondary-text">Sparse ground-station contacts</label>
                </div>
              </div>
            )}
          </Card>

          <Button variant="primary" size="lg" className="w-full" loading={loading} onClick={handleStart} icon={<Play size={15}/>}>
            Launch Simulation
          </Button>
        </div>

        {/* Right Panel */}
        <div className="space-y-4">
          {/* Live Status */}
          {activeRun && (
            <Card>
              <CardHeader title="Active Simulation" />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-secondary-text">Status</span>
                  <Badge label={activeRun.status.toUpperCase()} variant={activeRun.status === 'running' ? 'success' : activeRun.status === 'paused' ? 'warning' : 'default'} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-secondary-text">Tick</span>
                  <span className="text-xs font-semibold">{activeRun.current_tick} / {totalTicks.toFixed(0)}</span>
                </div>
                <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-2 bg-primary rounded-full transition-all" style={{ width: `${Math.min(100, (activeRun.current_tick / Math.max(totalTicks, 1)) * 100)}%` }} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-secondary-text">Sim Time</span>
                  <span className="text-xs font-semibold">{(activeRun.current_time / 60).toFixed(1)} min</span>
                </div>
              </div>
            </Card>
          )}

          {/* Live resources */}
          {snap && (
            <Card>
              <CardHeader title="Live Resources" />
              <div className="space-y-3">
                <ResourceBar label="Storage" value={snap.storage_used_mb} total={snap.storage_total_mb} unit="MB" pct={snap.storage_utilization_pct} threshold={80} icon={<Database size={14} className="text-primary"/>} iconBg="bg-primary-light" />
                <ResourceBar label="Battery" value={snap.battery_current_wh} total={snap.battery_total_wh} unit="Wh" pct={100-snap.battery_utilization_pct} threshold={30} icon={<Battery size={14} className="text-orange"/>} iconBg="bg-orange-light" />
                <ResourceBar label="Compute" value={snap.compute_load_pct} total={100} unit="%" pct={snap.compute_load_pct} threshold={75} icon={<Cpu size={14} className="text-success"/>} iconBg="bg-success-light" />
                <ResourceBar label="Downlink" value={snap.downlink_used_mbps} total={snap.downlink_bandwidth_mbps} unit="Mbps" pct={snap.downlink_bandwidth_mbps > 0 ? (snap.downlink_used_mbps/snap.downlink_bandwidth_mbps)*100 : 0} icon={<Radio size={14} className="text-secondary-text"/>} iconBg="bg-muted" />
              </div>
            </Card>
          )}

          {/* Simulation history */}
          <Card padding={false}>
            <div className="p-4 border-b border-border">
              <p className="text-sm font-semibold text-primary-text">Simulation History</p>
            </div>
            <div className="divide-y divide-border max-h-64 overflow-y-auto">
              {runs.length === 0 ? (
                <p className="p-4 text-xs text-secondary-text">No runs yet</p>
              ) : runs.map(r => (
                <div key={r.id} className="flex items-center justify-between px-4 py-2.5 hover:bg-muted/50 cursor-pointer" onClick={() => setActiveRun(r)}>
                  <div>
                    <p className="text-xs font-medium text-primary-text">{r.name}</p>
                    <p className="text-xs text-secondary-text">ID {r.id} · {r.scenario_name}</p>
                  </div>
                  <Badge label={r.status} variant={r.status === 'running' ? 'success' : r.status === 'completed' ? 'info' : 'default'} />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
