import { useEffect, useState } from 'react';
import { Database, Search, Filter } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ActionBadge, PriorityBadge, Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getDataItems, getDataStats, getDataItem } from '../api/client';
import type { DataItem } from '../types';

const STATUS_FILTERS = ['all','pending','processed','transmitted','deferred','compressed','summarized','discarded','expired'];
const PRIORITY_FILTERS = ['all','critical','high','medium','low'];

export default function DataManagement() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [items, setItems] = useState<DataItem[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<DataItem | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const LIMIT = 50;

  async function load(resetOffset = false) {
    if (!runId) return;
    setLoading(true);
    const o = resetOffset ? 0 : offset;
    if (resetOffset) setOffset(0);
    try {
      const { data } = await getDataItems(runId, {
        status: status === 'all' ? undefined : status,
        priority_category: priority === 'all' ? undefined : priority,
        limit: LIMIT, offset: o,
      });
      setItems(data.items);
      setTotal(data.total);
      const sr = await getDataStats(runId);
      setStats(sr.data);
    } catch { } finally { setLoading(false); }
  }

  useEffect(() => { load(true); }, [runId, status, priority]);

  async function handleSelect(item: DataItem) {
    setSelected(item);
    if (runId) {
      const { data } = await getDataItem(runId, item.id).catch(() => ({ data: { item, decision_history: [] } }));
      setSelectedHistory(data.decision_history);
    }
  }

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Data Management" subtitle="Data queue and lifecycle tracking" icon={<Database size={20} className="text-primary"/>} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to see data items." />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Data Management" subtitle={`Run #${runId} · ${total} items`} icon={<Database size={20} className="text-primary"/>} iconBg="bg-primary-light" />

      {/* Stats row */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.entries(stats.by_status as Record<string,number>).slice(0,4).map(([s,c]) => (
            <div key={s} className="bg-white rounded-card border border-border p-3 text-center shadow-card">
              <p className="text-lg font-bold text-primary-text">{c as number}</p>
              <p className="text-xs text-secondary-text capitalize">{s}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <Filter size={14} className="text-secondary-text"/>
        <span className="text-xs text-secondary-text">Status:</span>
        {STATUS_FILTERS.map(s => (
          <button key={s} onClick={() => setStatus(s)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${status === s ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
            {s}
          </button>
        ))}
        <span className="text-xs text-secondary-text ml-2">Priority:</span>
        {PRIORITY_FILTERS.map(p => (
          <button key={p} onClick={() => setPriority(p)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${priority === p ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
            {p}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Table */}
        <div className="lg:col-span-2">
          <Card padding={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    {['Data ID','Category','Arrival','Deadline','Priority','Size MB','Status','Action'].map(h => (
                      <th key={h} className="px-3 py-2.5 text-left font-semibold text-secondary-text whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr><td colSpan={8} className="px-3 py-8 text-center text-secondary-text">Loading…</td></tr>
                  ) : items.length === 0 ? (
                    <tr><td colSpan={8} className="px-3 py-8 text-center text-secondary-text">No items match the filter</td></tr>
                  ) : items.map(item => (
                    <tr key={item.id} onClick={() => handleSelect(item)}
                      className={`hover:bg-primary-light/30 cursor-pointer transition-colors ${selected?.id === item.id ? 'bg-primary-light/40' : ''}`}>
                      <td className="px-3 py-2 font-mono font-medium text-primary-text">{item.data_id}</td>
                      <td className="px-3 py-2 capitalize">{item.category.replace('_',' ')}</td>
                      <td className="px-3 py-2">{item.arrival_tick}</td>
                      <td className="px-3 py-2">{item.deadline_tick ?? '—'}</td>
                      <td className="px-3 py-2"><PriorityBadge priority={item.priority_category}/></td>
                      <td className="px-3 py-2">{item.data_size_mb.toFixed(1)}</td>
                      <td className="px-3 py-2 capitalize">{item.status}</td>
                      <td className="px-3 py-2">{item.selected_action ? <ActionBadge action={item.selected_action}/> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-border">
              <span className="text-xs text-secondary-text">{offset+1}–{Math.min(offset+LIMIT,total)} of {total}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={offset===0} onClick={() => { setOffset(o=>Math.max(0,o-LIMIT)); }}>Prev</Button>
                <Button size="sm" variant="outline" disabled={offset+LIMIT>=total} onClick={() => { setOffset(o=>o+LIMIT); }}>Next</Button>
              </div>
            </div>
          </Card>
        </div>

        {/* Detail panel */}
        <Card>
          <CardHeader title="Item Detail" />
          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="bg-muted rounded-xl p-3">
                <p className="font-mono font-bold text-primary-text text-sm">{selected.data_id}</p>
                <p className="text-secondary-text capitalize">{selected.category.replace('_',' ')}</p>
              </div>
              {[
                ['Priority Score', selected.priority_score.toFixed(4)],
                ['Mission Value', selected.mission_value.toFixed(4)],
                ['Urgency', selected.urgency.toFixed(4)],
                ['Freshness', selected.freshness.toFixed(4)],
                ['Event Relevance', selected.event_relevance.toFixed(4)],
                ['Resource Cost', selected.resource_cost_norm.toFixed(4)],
                ['Data Size', `${selected.data_size_mb.toFixed(2)} MB`],
                ['Energy Cost', `${selected.energy_cost_wh.toFixed(4)} Wh`],
                ['Processing Cost', selected.processing_cost.toFixed(2)],
                ['Deadline Tick', selected.deadline_tick ?? '—'],
                ['Status', selected.status],
                ['Action', selected.selected_action ?? '—'],
              ].map(([k,v]) => (
                <div key={String(k)} className="flex justify-between items-center border-b border-border pb-1 last:border-0">
                  <span className="text-secondary-text">{k}</span>
                  <span className="font-medium text-primary-text capitalize">{String(v)}</span>
                </div>
              ))}
              {/* Factor bars */}
              <div className="bg-muted rounded-xl p-3 space-y-1.5">
                <p className="font-semibold text-primary-text mb-2">Factor Contributions</p>
                {[
                  { label: 'Mission Value', v: selected.contribution_mission_value },
                  { label: 'Urgency', v: selected.contribution_urgency },
                  { label: 'Freshness', v: selected.contribution_freshness },
                  { label: 'Event Rel.', v: selected.contribution_event_relevance },
                  { label: 'Resource Cost', v: selected.contribution_resource_cost },
                ].map(({ label, v }) => (
                  <div key={label}>
                    <div className="flex justify-between mb-0.5">
                      <span className="text-secondary-text">{label}</span>
                      <span className="font-medium">{v.toFixed(4)}</span>
                    </div>
                    <div className="h-1.5 bg-border rounded-full overflow-hidden">
                      <div className="h-1.5 bg-primary rounded-full" style={{ width: `${Math.min(100, v / selected.priority_score * 100)}%` }}/>
                    </div>
                  </div>
                ))}
              </div>
              {/* Decision history */}
              {selectedHistory.length > 0 && (
                <div>
                  <p className="font-semibold text-primary-text mb-2">Decision History</p>
                  {selectedHistory.map((d,i) => (
                    <div key={i} className="bg-muted rounded-lg p-2 mb-1.5">
                      <div className="flex items-center justify-between">
                        <ActionBadge action={d.selected_action}/>
                        <span className="text-secondary-text">tick {d.tick}</span>
                      </div>
                      {d.decision_explanation && <p className="text-secondary-text mt-1 text-xs line-clamp-2">{d.decision_explanation}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-8 text-secondary-text text-xs">Click a row to inspect item details</div>
          )}
        </Card>
      </div>
    </div>
  );
}
