/**
 * Feature 2: Seven-Trigger Dynamic Replanning
 * Shows all 7 triggers with replanning records, previous vs new decisions,
 * affected items and operator-initiated replanning.
 */
import { useEffect, useState } from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { useSimulationStore } from '../store/simulationStore';
import { getReplanningRecords, getReplanningStats, replanSimulation } from '../api/client';
import type { ReplanningRecord } from '../types';

const TRIGGER_META: Record<string, { icon: string; color: string; label: string; description: string }> = {
  emergency_arrival:  { icon: '🚨', color: '#EF4444', label: 'Emergency Arrival',   description: 'New emergency event detected — priority overrides applied' },
  storage_pressure:   { icon: '💾', color: '#EA580C', label: 'Storage Pressure',    description: 'Storage utilization approaching critical threshold' },
  battery_decline:    { icon: '🔋', color: '#F59E0B', label: 'Battery Decline',     description: 'Battery level below safety margin — energy conservation mode' },
  contact_change:     { icon: '📡', color: '#2563EB', label: 'Contact Change',      description: 'Ground-station contact window opened or closed' },
  backlog_surge:      { icon: '📈', color: '#7C3AED', label: 'Backlog Surge',       description: 'Pending item count exceeded processing threshold' },
  deadline_approach:  { icon: '⏰', color: '#059669', label: 'Deadline Approach',   description: 'Items approaching deadline — priority escalation applied' },
  operator_request:   { icon: '👤', color: '#6B7280', label: 'Operator Request',    description: 'Manual replanning requested by mission operator' },
};

export default function DynamicReplanning() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [records, setRecords] = useState<ReplanningRecord[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [selected, setSelected] = useState<ReplanningRecord | null>(null);
  const [triggerFilter, setTriggerFilter] = useState('all');
  const [replanning, setReplanning] = useState(false);

  async function loadData() {
    if (!runId) return;
    try {
      const [rRes, sRes] = await Promise.all([getReplanningRecords(runId), getReplanningStats(runId)]);
      setRecords(rRes.data.records);
      setStats(sRes.data);
    } catch { /* ignore */ }
  }

  useEffect(() => { loadData(); }, [runId]);

  const filtered = triggerFilter === 'all' ? records : records.filter(r => r.trigger_type === triggerFilter);

  const triggerChart = Object.entries(TRIGGER_META).map(([key, meta]) => ({
    trigger: meta.label.substring(0, 10),
    count: stats?.by_trigger?.[key] ?? 0,
    fill: meta.color,
    key,
  }));

  async function handleOperatorReplan() {
    if (!runId) return;
    setReplanning(true);
    await replanSimulation(runId).catch(() => {});
    setTimeout(async () => { await loadData(); setReplanning(false); }, 2000);
  }

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Dynamic Replanning" subtitle="Seven-trigger automatic replanning" icon={<RefreshCw size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to view replanning events." icon={<RefreshCw size={22} className="text-primary" />} />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Dynamic Replanning"
        subtitle={`${stats?.total_replannings ?? 0} replannings · ${stats?.total_changes ?? 0} priority changes · Run #${runId}`}
        icon={<RefreshCw size={20} className="text-primary" />} iconBg="bg-primary-light"
        action={
          <Button size="sm" variant="primary" onClick={handleOperatorReplan} loading={replanning} icon={<RefreshCw size={13} />}>
            Operator Replan
          </Button>
        }
      />

      {/* Seven trigger tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {Object.entries(TRIGGER_META).map(([key, meta]) => {
          const count = stats?.by_trigger?.[key] ?? 0;
          const isActive = triggerFilter === key;
          return (
            <button key={key} onClick={() => setTriggerFilter(isActive ? 'all' : key)}
              className={`rounded-card border p-3 text-center transition-all hover:shadow-card-md ${isActive ? 'border-2' : 'border-border bg-white shadow-card'}`}
              style={isActive ? { borderColor: meta.color, backgroundColor: `${meta.color}10` } : {}}>
              <div className="text-2xl mb-1">{meta.icon}</div>
              <p className="text-xl font-bold text-primary-text">{count}</p>
              <p className="text-xs text-secondary-text leading-tight mt-0.5">{meta.label}</p>
            </button>
          );
        })}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Replannings', v: stats?.total_replannings ?? 0, color: 'text-primary' },
          { label: 'Priority Changes', v: stats?.total_changes ?? 0, color: 'text-orange' },
          { label: 'Triggers Fired', v: Object.keys(stats?.by_trigger ?? {}).length, color: 'text-primary-text' },
          { label: 'Avg Changes/Event', v: stats?.total_replannings ? (stats.total_changes / stats.total_replannings).toFixed(1) : '—', color: 'text-success' },
        ].map(({ label, v, color }) => (
          <div key={label} className="bg-white rounded-card border border-border p-4 shadow-card text-center">
            <p className={`text-2xl font-bold ${color}`}>{v}</p>
            <p className="text-xs text-secondary-text">{label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Chart */}
        <Card>
          <CardHeader title="Trigger Frequency" />
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={triggerChart} layout="vertical" margin={{ top: 0, right: 10, bottom: 0, left: 65 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 9 }} />
              <YAxis type="category" dataKey="trigger" tick={{ fontSize: 9 }} width={70} />
              <Tooltip />
              <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                {triggerChart.map((e, i) => <Cell key={i} fill={e.fill} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          {/* Legend */}
          <div className="mt-3 space-y-1.5">
            {Object.entries(TRIGGER_META).map(([key, meta]) => (
              <div key={key} className="flex items-start gap-2 text-xs">
                <div className="w-2.5 h-2.5 rounded-full mt-0.5 shrink-0" style={{ backgroundColor: meta.color }} />
                <div>
                  <span className="font-medium text-primary-text">{meta.label}: </span>
                  <span className="text-secondary-text">{meta.description}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Records list */}
        <div className="lg:col-span-2">
          <Card padding={false}>
            <div className="p-4 border-b border-border flex items-center justify-between flex-wrap gap-2">
              <div>
                <p className="text-sm font-semibold text-primary-text">Replanning Records</p>
                <p className="text-xs text-secondary-text">
                  {filtered.length} record{filtered.length !== 1 ? 's' : ''}
                  {triggerFilter !== 'all' ? ` for ${TRIGGER_META[triggerFilter]?.label}` : ''}
                </p>
              </div>
              <button onClick={() => setTriggerFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-medium ${triggerFilter === 'all' ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
                All triggers
              </button>
            </div>

            <div className="divide-y divide-border max-h-[560px] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-8">
                  <EmptyState
                    title="No replanning events"
                    description="Replanning fires when emergency, resource pressure, deadline, backlog or contact triggers are detected."
                    icon={<RefreshCw size={22} className="text-primary" />}
                  />
                </div>
              ) : filtered.map(r => {
                const meta = TRIGGER_META[r.trigger_type] ?? { icon: '🔄', color: '#6B7280', label: r.trigger_type };
                const isOpen = selected?.id === r.id;
                return (
                  <div key={r.id} onClick={() => setSelected(isOpen ? null : r)}
                    className={`p-4 cursor-pointer hover:bg-muted/40 transition-colors ${isOpen ? 'bg-primary-light/10' : ''}`}>
                    {/* Header row */}
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">{meta.icon}</span>
                        <span className="text-sm font-semibold text-primary-text">{meta.label}</span>
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: meta.color }}>
                          {r.changes_made} change{r.changes_made !== 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="text-xs text-secondary-text">
                        Tick {r.tick} · {(r.sim_time / 60).toFixed(1)} min · {r.affected_items_count} items
                      </div>
                    </div>
                    <p className="text-xs text-secondary-text mt-1">{r.trigger_description}</p>

                    {/* Expanded comparison */}
                    {isOpen && (
                      <div className="mt-3 space-y-3 text-xs border-t border-border/50 pt-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-muted rounded-xl p-3">
                            <p className="font-semibold text-primary-text mb-2">Previous Priority</p>
                            <div className="max-h-36 overflow-y-auto space-y-1">
                              {Object.entries(r.previous_decisions).slice(0, 10).map(([id, cat]) => (
                                <div key={id} className="flex justify-between">
                                  <span className="font-mono text-secondary-text truncate max-w-[80px]">{id}</span>
                                  <span className="font-medium capitalize ml-1">{cat}</span>
                                </div>
                              ))}
                              {Object.keys(r.previous_decisions).length > 10 && (
                                <p className="text-secondary-text">+{Object.keys(r.previous_decisions).length - 10} more</p>
                              )}
                            </div>
                          </div>

                          <div className="bg-muted rounded-xl p-3">
                            <p className="font-semibold text-primary-text mb-2">New Priority</p>
                            <div className="max-h-36 overflow-y-auto space-y-1">
                              {Object.entries(r.new_decisions).slice(0, 10).map(([id, cat]) => {
                                const changed = r.previous_decisions[id] !== cat;
                                return (
                                  <div key={id} className={`flex justify-between ${changed ? 'font-semibold' : ''}`}
                                    style={changed ? { color: meta.color } : {}}>
                                    <span className="font-mono truncate max-w-[80px]">{id}</span>
                                    <span className="capitalize ml-1">{cat}{changed ? ' ↑' : ''}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Affected data IDs */}
                        {r.affected_data_ids.length > 0 && (
                          <div>
                            <p className="font-semibold text-primary-text mb-1">Affected Items ({r.affected_data_ids.length})</p>
                            <div className="flex flex-wrap gap-1">
                              {r.affected_data_ids.slice(0, 15).map(id => (
                                <span key={id} className="px-1.5 py-0.5 bg-white rounded font-mono border border-border text-xs">{id}</span>
                              ))}
                              {r.affected_data_ids.length > 15 && (
                                <span className="text-secondary-text text-xs">+{r.affected_data_ids.length - 15} more</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      {/* Important note about immutable completed actions */}
      <div className="bg-muted border border-border rounded-xl p-4 text-xs text-secondary-text">
        <strong className="text-primary-text">Preservation guarantee:</strong> Replanning only affects pending and deferred items. Completed mission actions (processed, transmitted, compressed, summarized, discarded) are immutable and are never altered by replanning.
      </div>
    </div>
  );
}
