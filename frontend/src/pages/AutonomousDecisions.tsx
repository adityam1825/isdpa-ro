/**
 * Feature 1: Eight-Action Autonomous Decision Engine
 * Shows all 8 lifecycle actions with live counts, fallback chains,
 * decision explanations and rejected alternatives from actual simulation data.
 */
import { useEffect, useState } from 'react';
import { Cpu, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ActionBadge, PriorityBadge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getDecisions, getActionDistribution, getDecision } from '../api/client';
import type { DecisionLog } from '../types';

const ACTION_COLORS: Record<string, string> = {
  transmit: '#059669', process: '#2563EB', compress: '#EA580C', store: '#6B7280',
  defer: '#9CA3AF', downgrade: '#F59E0B', summarize: '#7C3AED', discard: '#EF4444',
};

const ACTION_META: Record<string, { title: string; description: string; resourceEffect: string }> = {
  process:   { title: 'PROCESS',   description: 'Full onboard processing for maximum data quality.', resourceEffect: 'Consumes compute + battery' },
  compress:  { title: 'COMPRESS',  description: 'Reduce data size using compression ratio.', resourceEffect: 'Consumes compute + battery; reduces size' },
  store:     { title: 'STORE',     description: 'Retain in onboard storage for later downlink.', resourceEffect: 'Allocates storage capacity' },
  transmit:  { title: 'TRANSMIT',  description: 'Downlink to ground during active contact window.', resourceEffect: 'Requires active contact; consumes bandwidth + battery' },
  defer:     { title: 'DEFER',     description: 'Hold for re-evaluation at next tick.', resourceEffect: 'No resource cost' },
  downgrade: { title: 'DOWNGRADE', description: 'Reduce mission value and urgency by 30%.', resourceEffect: 'No resource cost; frees priority slot' },
  summarize: { title: 'SUMMARIZE', description: 'Generate compact 10% summary record.', resourceEffect: 'Consumes compute + battery; reduces storage' },
  discard:   { title: 'DISCARD',   description: 'Permanently remove from active retention.', resourceEffect: 'Releases all allocated storage' },
};

export default function AutonomousDecisions() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [decisions, setDecisions] = useState<DecisionLog[]>([]);
  const [dist, setDist] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [actionFilter, setActionFilter] = useState('all');
  const [selected, setSelected] = useState<{ decision: DecisionLog; item: any } | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!runId) return;
    setLoading(true);
    Promise.all([
      getDecisions(runId, { action: actionFilter === 'all' ? undefined : actionFilter, limit: 150 }),
      getActionDistribution(runId),
    ]).then(([decRes, distRes]) => {
      setDecisions(decRes.data.logs);
      setTotal(decRes.data.total);
      setDist(distRes.data.distribution);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [runId, actionFilter]);

  async function handleSelect(d: DecisionLog) {
    if (!runId) return;
    const { data } = await getDecision(runId, d.id).catch(() => ({ data: { decision: d, data_item: null } }));
    setSelected({ decision: data.decision, item: data.data_item });
  }

  const pieData = Object.entries(dist).map(([action, count]) => ({
    name: action, value: count, fill: ACTION_COLORS[action] ?? '#ccc',
  }));
  const barData = Object.entries(dist).map(([action, count]) => ({
    action: action.toUpperCase().substring(0, 6), count, fill: ACTION_COLORS[action] ?? '#ccc',
  }));

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Autonomous Decisions" subtitle="Eight-action lifecycle decision engine" icon={<Cpu size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to see autonomous decisions." icon={<Cpu size={22} className="text-primary" />} />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Autonomous Decisions"
        subtitle={`${total} total decisions across all 8 actions · Run #${runId}`}
        icon={<Cpu size={20} className="text-primary" />} iconBg="bg-primary-light" />

      {/* Eight action tiles — one per action with live count */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Object.entries(ACTION_META).map(([action, meta]) => {
          const count = dist[action] ?? 0;
          const isActive = actionFilter === action;
          return (
            <button key={action} onClick={() => setActionFilter(isActive ? 'all' : action)}
              className={`rounded-card border p-4 text-left transition-all hover:shadow-card-md ${isActive ? 'border-2 shadow-card-md' : 'border-border bg-white shadow-card'}`}
              style={isActive ? { borderColor: ACTION_COLORS[action], backgroundColor: `${ACTION_COLORS[action]}08` } : {}}>
              <div className="flex items-center justify-between mb-2">
                <ActionBadge action={action} />
                <span className="text-2xl font-bold text-primary-text">{count}</span>
              </div>
              <p className="text-xs text-secondary-text leading-tight">{meta.description}</p>
              <p className="text-xs font-medium mt-1.5" style={{ color: ACTION_COLORS[action] }}>{meta.resourceEffect}</p>
            </button>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader title="Action Distribution" subtitle="Share of each lifecycle action" />
          {pieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={pieData} dataKey="value" cx="50%" cy="50%" outerRadius={80}
                  label={({ name, percent }) => `${name.substring(0, 4)} ${(percent * 100).toFixed(0)}%`}
                  labelLine={false} fontSize={10}>
                  {pieData.map((e, i) => <Cell key={i} fill={e.fill} />)}
                </Pie>
                <Tooltip formatter={(v: any) => [`${v} decisions`, 'Count']} />
              </PieChart>
            </ResponsiveContainer>
          ) : <div className="h-48 flex items-center justify-center text-xs text-secondary-text">No decisions yet</div>}
        </Card>

        <Card>
          <CardHeader title="Decision Counts by Action" />
          {barData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={barData} margin={{ top: 0, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="action" tick={{ fontSize: 9 }} />
                <YAxis tick={{ fontSize: 9 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {barData.map((e, i) => <Cell key={i} fill={e.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="h-48 flex items-center justify-center text-xs text-secondary-text">No data</div>}
        </Card>
      </div>

      {/* Decision log with filter + fallback chain expansion */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <Card padding={false}>
            <div className="p-4 border-b border-border flex items-center justify-between flex-wrap gap-2">
              <div>
                <p className="text-sm font-semibold text-primary-text">Decision Log</p>
                <p className="text-xs text-secondary-text">Click a row to see fallback chain and explanation</p>
              </div>
              <div className="flex flex-wrap gap-1">
                <button onClick={() => setActionFilter('all')}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium ${actionFilter === 'all' ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
                  All ({total})
                </button>
                {Object.keys(ACTION_META).map(a => (
                  <button key={a} onClick={() => setActionFilter(a)}
                    className={`px-2 py-1 rounded-full text-xs font-medium transition-all ${actionFilter === a ? 'text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}
                    style={actionFilter === a ? { backgroundColor: ACTION_COLORS[a] } : {}}>
                    {a.substring(0, 4)}
                  </button>
                ))}
              </div>
            </div>
            <div className="divide-y divide-border overflow-y-auto max-h-[600px]">
              {loading
                ? <div className="p-8 text-center text-secondary-text text-sm">Loading…</div>
                : decisions.length === 0
                  ? <div className="p-8"><EmptyState title="No decisions" description="No decisions match the current filter." /></div>
                  : decisions.map(d => (
                    <div key={d.id}
                      className={`hover:bg-muted/40 cursor-pointer transition-colors ${expanded === d.id ? 'bg-primary-light/10' : ''}`}
                      onClick={() => { handleSelect(d); setExpanded(expanded === d.id ? null : d.id); }}>
                      {/* Summary row */}
                      <div className="flex items-center justify-between gap-3 px-4 py-3 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <ActionBadge action={d.selected_action} />
                          <span className="text-xs font-mono text-primary-text">{d.data_id ?? `#${d.data_item_id}`}</span>
                          <PriorityBadge priority={d.priority_category} />
                        </div>
                        <div className="flex items-center gap-3 text-xs text-secondary-text">
                          <span className="font-semibold text-primary-text">{d.priority_score.toFixed(3)}</span>
                          <span>t{d.tick}</span>
                          {d.is_replanned && <span className="text-orange font-semibold">replanned</span>}
                          {d.contact_active && <span className="text-success font-semibold">contact</span>}
                          {expanded === d.id ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </div>
                      </div>

                      {/* Expanded: explanation, fallback chain, rejected alternatives */}
                      {expanded === d.id && (
                        <div className="px-4 pb-4 space-y-3 text-xs border-t border-border/50 pt-3">
                          {/* Explanation */}
                          {d.decision_explanation && (
                            <div className="bg-primary-light rounded-xl p-3 text-primary leading-relaxed">
                              {d.decision_explanation}
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Fallback chain */}
                            <div className="bg-muted rounded-xl p-3">
                              <p className="font-semibold text-primary-text mb-2">Fallback Chain</p>
                              <div className="space-y-1">
                                {(d.fallback_chain ?? []).map((a, i) => (
                                  <div key={i} className={`flex items-center gap-2 px-2 py-1 rounded-lg ${a === d.selected_action ? 'bg-success text-white' : 'bg-white border border-border text-secondary-text'}`}>
                                    <span className="font-mono text-xs w-4 shrink-0">{i + 1}.</span>
                                    <span className="font-medium capitalize">{a}</span>
                                    {a === d.selected_action && <span className="ml-auto text-xs font-bold">✓</span>}
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Rejected alternatives + resource state */}
                            <div className="space-y-2">
                              {(d.rejected_actions ?? []).length > 0 ? (
                                <div className="bg-danger-light rounded-xl p-3 border border-danger/10">
                                  <p className="font-semibold text-danger mb-2">Rejected Alternatives</p>
                                  {d.rejected_actions.map((r, i) => (
                                    <div key={i} className="mb-1.5">
                                      <ActionBadge action={r.action} />
                                      <p className="text-danger/80 mt-0.5 text-xs">{r.reason}</p>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="bg-success-light rounded-xl p-3 border border-success/10">
                                  <p className="text-success font-semibold text-xs">✓ Preferred action was immediately feasible</p>
                                </div>
                              )}
                              <div className="bg-muted rounded-xl p-3 grid grid-cols-2 gap-1.5">
                                {[
                                  ['Storage', `${d.storage_used_mb?.toFixed(0) ?? '—'} MB`],
                                  ['Battery', `${d.battery_current_wh?.toFixed(1) ?? '—'} Wh`],
                                  ['Compute', `${d.compute_load_pct?.toFixed(0) ?? '—'}%`],
                                  ['Contact', d.contact_active ? '✓ Active' : '✗ None'],
                                ].map(([k, v]) => (
                                  <div key={String(k)}>
                                    <p className="text-secondary-text">{k}</p>
                                    <p className="font-semibold text-primary-text">{String(v)}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Factor contributions */}
                          <div className="bg-muted rounded-xl p-3">
                            <p className="font-semibold text-primary-text mb-2">Priority Factor Contributions</p>
                            <div className="grid grid-cols-5 gap-2">
                              {[
                                { label: 'Mission Val.', v: d.contribution_mission_value, color: '#2563EB' },
                                { label: 'Urgency', v: d.contribution_urgency, color: '#EA580C' },
                                { label: 'Freshness', v: d.contribution_freshness, color: '#059669' },
                                { label: 'Event Rel.', v: d.contribution_event_relevance, color: '#EF4444' },
                                { label: 'Res. Cost', v: d.contribution_resource_cost, color: '#6B7280' },
                              ].map(({ label, v, color }) => (
                                <div key={label} className="text-center">
                                  <div className="h-12 bg-white rounded-lg flex items-end overflow-hidden border border-border">
                                    <div className="w-full rounded-b-lg" style={{ height: `${Math.min(100, v / Math.max(d.priority_score, 0.001) * 100)}%`, backgroundColor: color }} />
                                  </div>
                                  <p className="text-secondary-text mt-1 leading-tight">{label}</p>
                                  <p className="font-bold" style={{ color }}>{v.toFixed(3)}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
            </div>
          </Card>
        </div>

        {/* Summary sidebar */}
        <div className="space-y-4">
          <Card>
            <CardHeader title="Decision Summary" />
            <div className="space-y-2 text-xs">
              <div className="flex justify-between border-b border-border pb-1">
                <span className="text-secondary-text">Total decisions</span>
                <span className="font-bold text-primary-text">{total}</span>
              </div>
              {Object.entries(dist).map(([action, count]) => (
                <div key={action} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: ACTION_COLORS[action] }} />
                    <span className="capitalize text-secondary-text">{action}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-1.5 bg-border rounded-full overflow-hidden">
                      <div className="h-1.5 rounded-full" style={{ width: `${(count / Math.max(total, 1)) * 100}%`, backgroundColor: ACTION_COLORS[action] }} />
                    </div>
                    <span className="font-semibold text-primary-text w-6 text-right">{count}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Fallback Chain Logic" subtitle="Per priority tier" />
            <div className="space-y-3 text-xs">
              {[
                { tier: 'Critical', chain: ['PROCESS', 'TRANSMIT', 'COMPRESS', 'STORE', 'SUMMARIZE', 'DEFER', 'DISCARD'], color: '#EF4444' },
                { tier: 'High', chain: ['PROCESS', 'COMPRESS', 'TRANSMIT', 'STORE', 'SUMMARIZE', 'DEFER', 'DISCARD'], color: '#EA580C' },
                { tier: 'Medium', chain: ['COMPRESS', 'STORE', 'PROCESS', 'SUMMARIZE', 'DEFER', 'DISCARD'], color: '#2563EB' },
                { tier: 'Low', chain: ['STORE', 'DEFER', 'COMPRESS', 'SUMMARIZE', 'DISCARD'], color: '#6B7280' },
              ].map(({ tier, chain, color }) => (
                <div key={tier}>
                  <p className="font-semibold mb-1" style={{ color }}>{tier}</p>
                  <div className="flex flex-wrap gap-1">
                    {chain.map((a, i) => (
                      <span key={i} className="px-1.5 py-0.5 bg-muted rounded text-secondary-text">{i + 1}. {a}</span>
                    ))}
                  </div>
                </div>
              ))}
              <div className="bg-orange-light rounded-lg p-2 border border-orange/10">
                <p className="font-semibold text-orange">Emergency Override</p>
                <p className="text-orange/80">TRANSMIT → PROCESS → COMPRESS → STORE → SUMMARIZE → DEFER → DISCARD</p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
