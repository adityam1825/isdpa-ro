import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Satellite, Play, Cpu, Activity, Database, Battery,
  Radio, AlertTriangle, Clock, CheckCircle, RefreshCw,
  TrendingUp, ArrowRight, Zap, BarChart3,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { MetricCard } from '../components/ui/MetricCard';
import { ActionBadge, PriorityBadge, Badge } from '../components/ui/Badge';
import { ResourceBar } from '../components/ui/ResourceBar';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import {
  listSimulations, getLatestSnapshot, getDataStats, getRecentDecisions, getActionDistribution,
} from '../api/client';
import type { ResourceSnapshot } from '../types';

export default function Dashboard() {
  const navigate = useNavigate();
  const { activeRunId, activeRun, setActiveRun, setActiveRunId, setSimulations, latestSnapshot: wsSnapshot } = useSimulationStore();
  const [snapshot, setSnapshot] = useState<ResourceSnapshot | null>(null);
  const [dataStats, setDataStats] = useState<any>(null);
  const [recentDecisions, setRecentDecisions] = useState<any[]>([]);
  const [actionDist, setActionDist] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const { data: { simulations } } = await listSimulations();
        setSimulations(simulations);
        // Prefer running/paused, then most recent
        const latest = simulations.find(s => s.status === 'running' || s.status === 'paused')
          ?? simulations[0];
        if (latest) {
          setActiveRun(latest);
          const [snapRes, statsRes, decRes, distRes] = await Promise.all([
            getLatestSnapshot(latest.id),
            getDataStats(latest.id),
            getRecentDecisions(latest.id, 10),
            getActionDistribution(latest.id),
          ]);
          setSnapshot(snapRes.data.snapshot);
          setDataStats(statsRes.data);
          setRecentDecisions(decRes.data.decisions);
          setActionDist(distRes.data.distribution);
        }
      } catch { /* no runs yet */ } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  // Reload data when activeRun changes (e.g. user picks a different run from RunSelector)
  useEffect(() => {
    if (!activeRun) return;
    Promise.all([
      getLatestSnapshot(activeRun.id),
      getDataStats(activeRun.id),
      getRecentDecisions(activeRun.id, 10),
      getActionDistribution(activeRun.id),
    ]).then(([snapRes, statsRes, decRes, distRes]) => {
      setSnapshot(snapRes.data.snapshot);
      setDataStats(statsRes.data);
      setRecentDecisions(decRes.data.decisions);
      setActionDist(distRes.data.distribution);
    }).catch(() => {});
  }, [activeRun?.id]);

  // Poll status every 5s when running
  useEffect(() => {
    if (!activeRun || activeRun.status !== 'running') return;
    const interval = setInterval(async () => {
      try {
        const [snapRes, decRes] = await Promise.all([
          getLatestSnapshot(activeRun.id),
          getRecentDecisions(activeRun.id, 10),
        ]);
        setSnapshot(snapRes.data.snapshot);
        setRecentDecisions(decRes.data.decisions);
      } catch { /* ignore */ }
    }, 5000);
    return () => clearInterval(interval);
  }, [activeRun?.id, activeRun?.status]);

  const snap = wsSnapshot ?? snapshot;
  const totalTicks = activeRun ? activeRun.duration_seconds / activeRun.time_step_seconds : 0;
  const progressPct = totalTicks > 0 ? (activeRun!.current_tick / totalTicks) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* Feature Banner Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1 */}
        <div className="bg-white rounded-card border border-border p-5 hover:shadow-card-md transition-shadow cursor-pointer" onClick={() => navigate('/simulation')}>
          <div className="flex items-start gap-3 mb-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-orange-light shrink-0">
              <Satellite size={18} className="text-orange" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-orange-light text-orange text-xs font-bold">MISSION CONTROL</span>
          </div>
          <h3 className="text-base font-bold text-primary-text mb-1">Satellite Simulation</h3>
          <p className="text-xs text-secondary-text mb-4">Configure, execute and monitor deterministic satellite missions.</p>
          <button className="text-orange text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">
            Launch Simulation <ArrowRight size={14} />
          </button>
        </div>

        {/* Card 2 */}
        <div className="bg-white rounded-card border border-border p-5 hover:shadow-card-md transition-shadow cursor-pointer" onClick={() => navigate('/decisions')}>
          <div className="flex items-start gap-3 mb-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary-light shrink-0">
              <Cpu size={18} className="text-primary" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-primary-light text-primary text-xs font-bold">AI-INSPIRED AUTONOMY</span>
          </div>
          <h3 className="text-base font-bold text-primary-text mb-1">Autonomous Decisions</h3>
          <p className="text-xs text-secondary-text mb-4">Explore priority scoring, lifecycle actions and intelligent fallback decisions.</p>
          <button className="text-primary text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">
            Explore Decisions <ArrowRight size={14} />
          </button>
        </div>

        {/* Card 3 */}
        <div className="bg-white rounded-card border border-border p-5 hover:shadow-card-md transition-shadow cursor-pointer" onClick={() => navigate('/resources')}>
          <div className="flex items-start gap-3 mb-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-success-light shrink-0">
              <Activity size={18} className="text-success" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-success-light text-success text-xs font-bold">RESOURCE INTELLIGENCE</span>
          </div>
          <h3 className="text-base font-bold text-primary-text mb-1">Resource Optimization</h3>
          <p className="text-xs text-secondary-text mb-4">Monitor storage, battery, compute capacity and downlink availability.</p>
          <button className="text-success text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">
            View Resources <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {/* Metric Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard label="Simulation Tick" value={activeRun?.current_tick ?? '—'} icon={<Clock size={18} className="text-primary" />} iconBg="bg-primary-light" />
        <MetricCard label="Total Data Items" value={dataStats?.total ?? '—'} icon={<Database size={18} className="text-orange" />} iconBg="bg-orange-light" />
        <MetricCard label="Pending Items" value={snap?.pending_count ?? dataStats?.by_status?.pending ?? '—'} icon={<RefreshCw size={18} className="text-secondary-text" />} iconBg="bg-muted" />
        <MetricCard label="Completed Actions" value={snap?.completed_count ?? '—'} icon={<CheckCircle size={18} className="text-success" />} iconBg="bg-success-light" />
        <MetricCard label="Battery Level" value={snap ? `${(100 - snap.battery_utilization_pct).toFixed(1)}%` : '—'} icon={<Battery size={18} className="text-orange" />} iconBg="bg-orange-light" />
        <MetricCard label="Storage Used" value={snap ? `${snap.storage_utilization_pct.toFixed(1)}%` : '—'} icon={<Database size={18} className="text-primary" />} iconBg="bg-primary-light" />
        <MetricCard label="Ground Contact" value={snap?.contact_active ? 'Active' : 'None'} icon={<Radio size={18} className={snap?.contact_active ? 'text-success' : 'text-secondary-text'} />} iconBg={snap?.contact_active ? 'bg-success-light' : 'bg-muted'} />
        <MetricCard label="Discarded Items" value={snap?.discarded_count ?? '—'} icon={<AlertTriangle size={18} className="text-danger" />} iconBg="bg-danger-light" />
      </div>

      {/* Mission Overview + Resources */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Mission Overview */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title="Mission Overview"
              subtitle={activeRun ? `${activeRun.scenario_name} · Seed ${activeRun.random_seed}` : 'No active mission'}
              action={
                <div className="flex items-center gap-2">
                  {activeRun?.status === 'running' && (
                    <span className="flex items-center gap-1.5 text-xs font-medium text-success">
                      <span className="w-2 h-2 rounded-full bg-success animate-pulse" />Live
                    </span>
                  )}
                  <Button size="sm" variant="primary" onClick={() => navigate('/simulation')}>
                    <Play size={12} /> Open Simulation
                  </Button>
                </div>
              }
            />
            {activeRun ? (
              <div className="space-y-4">
                {/* Progress bar */}
                <div>
                  <div className="flex justify-between text-xs text-secondary-text mb-1">
                    <span>Tick {activeRun.current_tick} / {totalTicks.toFixed(0)}</span>
                    <span>{progressPct.toFixed(1)}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-muted rounded-full overflow-hidden">
                    <div className="h-2.5 bg-primary rounded-full transition-all duration-500" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
                {/* Stats grid */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Status', value: activeRun.status, colorClass: activeRun.status === 'running' ? 'text-success' : 'text-secondary-text' },
                    { label: 'Sim Time', value: `${(activeRun.current_time / 60).toFixed(1)} min` },
                    { label: 'Seed', value: activeRun.random_seed },
                  ].map(({ label, value, colorClass }) => (
                    <div key={label} className="bg-muted rounded-xl p-3">
                      <p className="text-xs text-secondary-text">{label}</p>
                      <p className={`text-sm font-semibold capitalize ${colorClass ?? 'text-primary-text'}`}>{value}</p>
                    </div>
                  ))}
                </div>
                {/* Action distribution mini chart */}
                {Object.keys(actionDist).length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-secondary-text mb-2">Action Distribution</p>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(actionDist).map(([action, count]) => (
                        <div key={action} className="flex items-center gap-1.5">
                          <ActionBadge action={action} />
                          <span className="text-xs text-secondary-text">{count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                title="No active simulation"
                description="Configure and launch a simulation to see mission data."
                action={<Button size="sm" onClick={() => navigate('/simulation')} icon={<Play size={13} />}>Launch Simulation</Button>}
              />
            )}
          </Card>
        </div>

        {/* Resource Telemetry */}
        <Card>
          <CardHeader title="Resource Telemetry" action={
            <button onClick={() => navigate('/resources')} className="text-xs text-primary hover:underline">View all</button>
          } />
          <div className="space-y-4">
            <ResourceBar
              label="Storage"
              value={snap?.storage_used_mb ?? 0}
              total={snap?.storage_total_mb ?? (activeRun?.storage_capacity_mb ?? 10240)}
              unit="MB"
              pct={snap?.storage_utilization_pct ?? 0}
              threshold={80}
              icon={<Database size={16} className="text-primary" />}
              iconBg="bg-primary-light"
            />
            <ResourceBar
              label="Battery"
              value={snap?.battery_current_wh ?? (activeRun?.battery_capacity_wh ?? 100)}
              total={snap?.battery_total_wh ?? (activeRun?.battery_capacity_wh ?? 100)}
              unit="Wh"
              pct={snap ? 100 - snap.battery_utilization_pct : 100}
              threshold={30}
              icon={<Battery size={16} className="text-orange" />}
              iconBg="bg-orange-light"
            />
            <ResourceBar
              label="Compute"
              value={snap?.compute_load_pct ?? 0}
              total={100}
              unit="%"
              pct={snap?.compute_load_pct ?? 0}
              threshold={75}
              icon={<Cpu size={16} className="text-success" />}
              iconBg="bg-success-light"
            />
            <ResourceBar
              label="Downlink BW"
              value={snap?.downlink_used_mbps ?? 0}
              total={snap?.downlink_bandwidth_mbps ?? (activeRun?.downlink_bandwidth_mbps ?? 150)}
              unit="Mbps"
              pct={snap ? (snap.downlink_used_mbps / Math.max(snap.downlink_bandwidth_mbps, 1)) * 100 : 0}
              icon={<Radio size={16} className="text-secondary-text" />}
              iconBg="bg-muted"
            />
          </div>
        </Card>
      </div>

      {/* Recent Decisions + Benchmark Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Autonomous Decisions */}
        <Card padding={false}>
          <div className="p-5 pb-3">
            <CardHeader
              title="Recent Autonomous Decisions"
              action={<button onClick={() => navigate('/decisions')} className="text-xs text-primary hover:underline">View all</button>}
            />
          </div>
          <div className="divide-y divide-border">
            {recentDecisions.length === 0 ? (
              <div className="p-5"><EmptyState title="No decisions yet" description="Decisions appear as the simulation runs." /></div>
            ) : recentDecisions.slice(0, 6).map((d, i) => (
              <div key={i} className="flex items-center justify-between px-5 py-3 hover:bg-muted/50 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <ActionBadge action={d.selected_action} />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-primary-text truncate">{d.data_id}</p>
                    <p className="text-xs text-secondary-text">tick {d.tick}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <PriorityBadge priority={d.priority_category} />
                  <span className="text-xs font-semibold text-primary-text">{d.priority_score?.toFixed(3)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Benchmark Preview */}
        <Card>
          <CardHeader
            title="Policy Benchmark Preview"
            action={<button onClick={() => navigate('/benchmarks')} className="text-xs text-primary hover:underline">Full benchmarks</button>}
          />
          <div className="space-y-3">
            {[
              { name: 'FIFO', color: 'bg-secondary-text', desc: 'First-in first-out ordering' },
              { name: 'Priority-Only', color: 'bg-primary', desc: 'Raw mission value sorting' },
              { name: 'Static Scheduling', color: 'bg-orange', desc: 'Fixed preset plan' },
              { name: 'Proposed Strategy', color: 'bg-success', desc: 'Five-factor + 8 actions' },
            ].map(({ name, color, desc }) => (
              <div key={name} className="flex items-center gap-3">
                <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${color}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-primary-text">{name}</p>
                  <p className="text-xs text-secondary-text">{desc}</p>
                </div>
              </div>
            ))}
            <Button size="sm" variant="outline" className="w-full mt-2" onClick={() => navigate('/benchmarks')}>
              <TrendingUp size={13} /> Run Benchmark Comparison
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
