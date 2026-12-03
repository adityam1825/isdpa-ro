import { useEffect, useState } from 'react';
import { ClipboardList, Search, Download } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ActionBadge, PriorityBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getAuditLogs, exportAuditCsv } from '../api/client';
import type { DecisionLog } from '../types';

const ACTIONS = ['all','process','compress','store','transmit','defer','downgrade','summarize','discard'];
const PRIORITIES = ['all','critical','high','medium','low'];

export default function AuditLogs() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [logs, setLogs] = useState<DecisionLog[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [priority, setPriority] = useState('all');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<DecisionLog | null>(null);
  const [loading, setLoading] = useState(false);
  const LIMIT = 100;

  async function load(resetOffset = false) {
    if (!runId) return;
    setLoading(true);
    const o = resetOffset ? 0 : offset;
    if (resetOffset) setOffset(0);
    try {
      const { data } = await getAuditLogs(runId, {
        action: action === 'all' ? undefined : action,
        priority_category: priority === 'all' ? undefined : priority,
        search: search || undefined,
        limit: LIMIT, offset: o,
      });
      setLogs(data.logs);
      setTotal(data.total);
    } catch { } finally { setLoading(false); }
  }

  useEffect(() => { load(true); }, [runId, action, priority]);
  useEffect(() => {
    const timer = setTimeout(() => load(true), 400);
    return () => clearTimeout(timer);
  }, [search]);

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Audit Logs" subtitle="Complete decision traceability" icon={<ClipboardList size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to view audit logs." />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Logs" subtitle={`${total} decisions · complete traceability`}
        icon={<ClipboardList size={20} className="text-primary" />} iconBg="bg-primary-light"
        action={
          runId ? (
            <a href={exportAuditCsv(runId)} download>
              <Button size="sm" variant="outline" icon={<Download size={13} />}>Export CSV</Button>
            </a>
          ) : null
        }
      />

      {/* Filters */}
      <Card>
        <div className="flex flex-col gap-3">
          {/* Search */}
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary-text" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search data ID, action, explanation…"
              className="w-full pl-8 pr-3 py-2 rounded-btn border border-border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary" />
          </div>
          {/* Action filter */}
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-xs text-secondary-text">Action:</span>
            {ACTIONS.map(a => (
              <button key={a} onClick={() => setAction(a)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${action === a ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
                {a}
              </button>
            ))}
          </div>
          {/* Priority filter */}
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-xs text-secondary-text">Priority:</span>
            {PRIORITIES.map(p => (
              <button key={p} onClick={() => setPriority(p)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${priority === p ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
                {p}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Log table */}
        <div className="lg:col-span-2">
          <Card padding={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    {['Tick','Time','Data ID','Category','Priority','Score','Action','Result','Contact','Replanned'].map(h => (
                      <th key={h} className="px-3 py-2.5 text-left font-semibold text-secondary-text whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr><td colSpan={10} className="px-3 py-8 text-center text-secondary-text">Loading…</td></tr>
                  ) : logs.length === 0 ? (
                    <tr><td colSpan={10} className="px-3 py-8 text-center text-secondary-text">No audit records match the filter</td></tr>
                  ) : logs.map(log => (
                    <tr key={log.id} onClick={() => setSelected(selected?.id === log.id ? null : log)}
                      className={`hover:bg-primary-light/20 cursor-pointer transition-colors ${selected?.id === log.id ? 'bg-primary-light/30' : ''}`}>
                      <td className="px-3 py-2 font-semibold">{log.tick}</td>
                      <td className="px-3 py-2">{(log.sim_time / 60).toFixed(1)}m</td>
                      <td className="px-3 py-2 font-mono">{log.data_id ?? `#${log.data_item_id}`}</td>
                      <td className="px-3 py-2 capitalize">{(log.data_category ?? '').replace('_', ' ')}</td>
                      <td className="px-3 py-2"><PriorityBadge priority={log.priority_category} /></td>
                      <td className="px-3 py-2 font-semibold">{log.priority_score.toFixed(3)}</td>
                      <td className="px-3 py-2"><ActionBadge action={log.selected_action} /></td>
                      <td className="px-3 py-2">
                        <span className={`font-medium ${log.action_result === 'success' ? 'text-success' : 'text-danger'}`}>
                          {log.action_result}
                        </span>
                      </td>
                      <td className="px-3 py-2">{log.contact_active ? '✓' : '—'}</td>
                      <td className="px-3 py-2">{log.is_replanned ? <span className="text-orange font-semibold">yes</span> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-border">
              <span className="text-xs text-secondary-text">{offset + 1}–{Math.min(offset + LIMIT, total)} of {total}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(o => Math.max(0, o - LIMIT))}>Prev</Button>
                <Button size="sm" variant="outline" disabled={offset + LIMIT >= total} onClick={() => setOffset(o => o + LIMIT)}>Next</Button>
              </div>
            </div>
          </Card>
        </div>

        {/* Detail panel */}
        <Card>
          <CardHeader title="Log Detail" />
          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="bg-muted rounded-xl p-3 space-y-1">
                <div className="flex items-center gap-2"><ActionBadge action={selected.selected_action} /><PriorityBadge priority={selected.priority_category} /></div>
                <p className="font-mono font-semibold text-primary-text">{selected.data_id ?? `Item #${selected.data_item_id}`}</p>
                <p className="text-secondary-text">Tick {selected.tick} · {(selected.sim_time / 60).toFixed(1)} min</p>
              </div>

              {/* Factor contributions */}
              <div className="space-y-1">
                <p className="font-semibold text-primary-text">Factor Contributions</p>
                {[
                  ['Mission Value', selected.contribution_mission_value],
                  ['Urgency', selected.contribution_urgency],
                  ['Freshness', selected.contribution_freshness],
                  ['Event Relevance', selected.contribution_event_relevance],
                  ['Resource Cost', selected.contribution_resource_cost],
                ].map(([k, v]) => (
                  <div key={String(k)} className="flex justify-between border-b border-border pb-1">
                    <span className="text-secondary-text">{k}</span>
                    <span className="font-semibold">{(v as number).toFixed(4)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold text-primary-text pt-1">
                  <span>Total Score</span><span>{selected.priority_score.toFixed(4)}</span>
                </div>
              </div>

              {/* Resource snapshot */}
              <div className="bg-muted rounded-xl p-3 space-y-1">
                <p className="font-semibold text-primary-text mb-1">Resource State</p>
                <div className="flex justify-between"><span>Storage</span><span className="font-semibold">{selected.storage_used_mb?.toFixed(1) ?? '—'} MB</span></div>
                <div className="flex justify-between"><span>Battery</span><span className="font-semibold">{selected.battery_current_wh?.toFixed(2) ?? '—'} Wh</span></div>
                <div className="flex justify-between"><span>Compute</span><span className="font-semibold">{selected.compute_load_pct?.toFixed(1) ?? '—'}%</span></div>
                <div className="flex justify-between"><span>Contact</span><span className="font-semibold">{selected.contact_active ? '✓ Active' : '✗ None'}</span></div>
              </div>

              {/* Explanation */}
              {selected.decision_explanation && (
                <div className="bg-primary-light rounded-xl p-3 text-primary leading-relaxed">
                  {selected.decision_explanation}
                </div>
              )}

              {/* Rejected */}
              {selected.rejected_actions?.length > 0 && (
                <div>
                  <p className="font-semibold text-primary-text mb-1">Rejected Alternatives</p>
                  {selected.rejected_actions.map((r, i) => (
                    <div key={i} className="flex items-start gap-2 mb-1">
                      <ActionBadge action={r.action} />
                      <span className="text-secondary-text">{r.reason}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Trigger */}
              {selected.triggered_by && (
                <div className="flex items-center gap-2">
                  <span className="text-secondary-text">Trigger:</span>
                  <span className="font-semibold capitalize">{selected.triggered_by.replace(/_/g, ' ')}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-secondary-text text-center py-8">Click a row to inspect the full audit record</div>
          )}
        </Card>
      </div>
    </div>
  );
}
