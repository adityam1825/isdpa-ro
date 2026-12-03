import { useEffect, useState } from 'react';
import { MessageSquare, Search } from 'lucide-react';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer } from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ActionBadge, PriorityBadge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getDecisions, getDecision } from '../api/client';
import type { DecisionLog, DataItem } from '../types';

export default function DecisionExplainability() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [decisions, setDecisions] = useState<DecisionLog[]>([]);
  const [selected, setSelected] = useState<{ decision: DecisionLog; data_item: DataItem | null } | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!runId) return;
    setLoading(true);
    getDecisions(runId, { limit: 200 })
      .then(r => setDecisions(r.data.logs))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [runId]);

  async function handleSelect(d: DecisionLog) {
    if (!runId) return;
    const { data } = await getDecision(runId, d.id).catch(() => ({ data: { decision: d, data_item: null } }));
    setSelected(data);
  }

  const filtered = search
    ? decisions.filter(d => d.data_id?.includes(search) || d.selected_action?.includes(search) || d.priority_category?.includes(search))
    : decisions;

  const radarData = selected?.data_item ? [
    { subject: 'Mission Value', A: selected.data_item.contribution_mission_value * 100 },
    { subject: 'Urgency', A: selected.data_item.contribution_urgency * 100 },
    { subject: 'Freshness', A: selected.data_item.contribution_freshness * 100 },
    { subject: 'Event Rel.', A: selected.data_item.contribution_event_relevance * 100 },
    { subject: 'Res. Cost', A: selected.data_item.contribution_resource_cost * 100 },
  ] : [];

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Decision Explainability" subtitle="Human-readable decision explanations" icon={<MessageSquare size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to inspect decision explanations." />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Decision Explainability" subtitle={`${decisions.length} decisions · click any to inspect`}
        icon={<MessageSquare size={20} className="text-primary" />} iconBg="bg-primary-light" />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Decision list */}
        <div className="lg:col-span-2">
          <Card padding={false}>
            <div className="p-4 border-b border-border">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary-text" />
                <input value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="Search data ID, action, priority…"
                  className="w-full pl-8 pr-3 py-2 rounded-btn border border-border text-xs bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary" />
              </div>
            </div>
            <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
              {loading ? <div className="p-8 text-center text-sm text-secondary-text">Loading…</div>
              : filtered.length === 0 ? <div className="p-8"><EmptyState title="No decisions" description="No decisions match your search." /></div>
              : filtered.map(d => (
                <div key={d.id} onClick={() => handleSelect(d)}
                  className={`p-3 cursor-pointer hover:bg-muted/40 transition-colors ${selected?.decision.id === d.id ? 'bg-primary-light/30' : ''}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <ActionBadge action={d.selected_action} />
                      <span className="text-xs font-mono text-primary-text truncate">{d.data_id ?? `#${d.data_item_id}`}</span>
                    </div>
                    <span className="text-xs text-secondary-text shrink-0">t{d.tick}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <PriorityBadge priority={d.priority_category} />
                    <span className="text-xs text-secondary-text">{d.priority_score.toFixed(3)}</span>
                    {d.is_replanned && <span className="text-xs text-orange font-semibold">replanned</span>}
                    {d.contact_active && <span className="text-xs text-success font-semibold">contact</span>}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Explanation panel */}
        <div className="lg:col-span-3 space-y-4">
          {selected ? (
            <>
              {/* Header */}
              <Card>
                <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <ActionBadge action={selected.decision.selected_action} />
                    <span className="text-sm font-bold text-primary-text font-mono">{selected.decision.data_id ?? `Item #${selected.decision.data_item_id}`}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <PriorityBadge priority={selected.decision.priority_category} />
                    <span className="text-sm font-bold text-primary-text">{selected.decision.priority_score.toFixed(4)}</span>
                  </div>
                </div>
                {/* Explanation text */}
                {selected.decision.decision_explanation && (
                  <div className="bg-primary-light rounded-xl p-4 text-xs text-primary leading-relaxed">
                    {selected.decision.decision_explanation}
                  </div>
                )}
              </Card>

              {/* Factor breakdown */}
              {selected.data_item && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader title="Factor Contributions" />
                    <div className="space-y-2.5 text-xs">
                      {[
                        { label: 'Mission Value', raw: selected.data_item.mission_value, contrib: selected.data_item.contribution_mission_value, w: activeRun?.weight_mission_value ?? 0.3, color: '#2563EB' },
                        { label: 'Urgency', raw: selected.data_item.urgency, contrib: selected.data_item.contribution_urgency, w: activeRun?.weight_urgency ?? 0.25, color: '#EA580C' },
                        { label: 'Freshness', raw: selected.data_item.freshness, contrib: selected.data_item.contribution_freshness, w: activeRun?.weight_freshness ?? 0.2, color: '#059669' },
                        { label: 'Event Relevance', raw: selected.data_item.event_relevance, contrib: selected.data_item.contribution_event_relevance, w: activeRun?.weight_event_relevance ?? 0.15, color: '#EF4444' },
                        { label: 'Resource Cost', raw: 1 - selected.data_item.resource_cost_norm, contrib: selected.data_item.contribution_resource_cost, w: activeRun?.weight_resource_cost ?? 0.1, color: '#6B7280' },
                      ].map(({ label, raw, contrib, w, color }) => (
                        <div key={label}>
                          <div className="flex justify-between mb-0.5">
                            <span className="text-secondary-text">{label}</span>
                            <span className="font-bold" style={{ color }}>{contrib.toFixed(4)}</span>
                          </div>
                          <div className="text-secondary-text flex justify-between mb-1">
                            <span>{raw.toFixed(3)} × {w.toFixed(2)}</span>
                            <span>{(contrib / Math.max(selected.decision.priority_score, 0.001) * 100).toFixed(0)}% of score</span>
                          </div>
                          <div className="h-1.5 bg-border rounded-full overflow-hidden">
                            <div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, (contrib / Math.max(selected.decision.priority_score, 0.001)) * 100)}%`, backgroundColor: color }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>

                  <Card>
                    <CardHeader title="Factor Radar" />
                    <ResponsiveContainer width="100%" height={180}>
                      <RadarChart data={radarData}>
                        <PolarGrid />
                        <PolarAngleAxis dataKey="subject" tick={{ fontSize: 9 }} />
                        <Radar dataKey="A" fill="#2563EB" fillOpacity={0.25} stroke="#2563EB" strokeWidth={2} />
                      </RadarChart>
                    </ResponsiveContainer>
                  </Card>
                </div>
              )}

              {/* Resource snapshot */}
              <Card>
                <CardHeader title="Resource State at Decision" />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {[
                    ['Storage Used', `${selected.decision.storage_used_mb?.toFixed(1) ?? '—'} MB`],
                    ['Battery', `${selected.decision.battery_current_wh?.toFixed(2) ?? '—'} Wh`],
                    ['Compute Load', `${selected.decision.compute_load_pct?.toFixed(1) ?? '—'}%`],
                    ['Ground Contact', selected.decision.contact_active ? '✓ Active' : '✗ None'],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="bg-muted rounded-xl p-3 text-center">
                      <p className="text-secondary-text">{k}</p>
                      <p className="font-semibold text-primary-text mt-0.5">{String(v)}</p>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Rejected alternatives & fallback chain */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Card>
                  <CardHeader title="Rejected Alternatives" />
                  {selected.decision.rejected_actions.length === 0 ? (
                    <p className="text-xs text-success">No alternatives rejected — preferred action was immediately feasible.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {selected.decision.rejected_actions.map((r, i) => (
                        <div key={i} className="bg-danger-light rounded-lg p-2.5 border border-danger/10">
                          <div className="flex items-center gap-2 mb-1"><ActionBadge action={r.action} /></div>
                          <p className="text-danger/80">{r.reason}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
                <Card>
                  <CardHeader title="Fallback Chain" />
                  <div className="space-y-1.5 text-xs">
                    {selected.decision.fallback_chain.map((a, i) => (
                      <div key={i} className={`flex items-center gap-2 px-3 py-2 rounded-lg ${a === selected.decision.selected_action ? 'bg-success-light border border-success/20' : 'bg-muted'}`}>
                        <span className="text-secondary-text w-5 shrink-0">{i + 1}.</span>
                        <ActionBadge action={a} />
                        {a === selected.decision.selected_action && <span className="ml-auto text-success font-bold">✓ SELECTED</span>}
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              {/* Trigger info */}
              {(selected.decision.triggered_by || selected.decision.is_replanned) && (
                <Card>
                  <div className="flex items-center gap-3 text-xs">
                    {selected.decision.is_replanned && (
                      <span className="px-3 py-1.5 bg-orange-light text-orange rounded-full font-semibold">🔄 Replanned Decision</span>
                    )}
                    {selected.decision.triggered_by && (
                      <span className="text-secondary-text">Trigger: <strong className="text-primary-text capitalize">{selected.decision.triggered_by.replace(/_/g, ' ')}</strong></span>
                    )}
                  </div>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <EmptyState
                title="Select a decision"
                description="Click any decision from the list to view its complete explanation, factor breakdown, resource state, rejected alternatives and fallback chain."
                icon={<MessageSquare size={22} className="text-primary" />}
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
