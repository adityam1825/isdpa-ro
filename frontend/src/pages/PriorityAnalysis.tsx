import { useEffect, useState } from 'react';
import { BarChart3, TrendingUp } from 'lucide-react';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, PieChart, Pie, Legend } from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { PriorityBadge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getDataItems, getDataStats } from '../api/client';
import type { DataItem } from '../types';

const COLORS: Record<string,string> = { critical:'#EF4444', high:'#EA580C', medium:'#2563EB', low:'#6B7280' };
const ACTION_COLORS: Record<string,string> = {
  transmit:'#059669', process:'#2563EB', compress:'#EA580C', store:'#6B7280',
  defer:'#9CA3AF', downgrade:'#F59E0B', summarize:'#7C3AED', discard:'#EF4444',
};

export default function PriorityAnalysis() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [items, setItems] = useState<DataItem[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [selected, setSelected] = useState<DataItem | null>(null);

  useEffect(() => {
    if (!runId) return;
    Promise.all([getDataItems(runId, { limit: 200 }), getDataStats(runId)])
      .then(([itemsRes, statsRes]) => {
        setItems(itemsRes.data.items);
        setStats(statsRes.data);
      }).catch(() => {});
  }, [runId]);

  const priorityDistData = Object.entries((stats?.by_priority ?? {}) as Record<string,number>).map(([k,v]) => ({ name: k, value: v as number, fill: COLORS[k] ?? '#ccc' }));
  const topItems = [...items].sort((a,b) => b.priority_score - a.priority_score).slice(0,20);

  const avgFactors = items.length > 0 ? {
    'Mission Value': items.reduce((s,i) => s + i.contribution_mission_value, 0) / items.length,
    'Urgency':       items.reduce((s,i) => s + i.contribution_urgency, 0) / items.length,
    'Freshness':     items.reduce((s,i) => s + i.contribution_freshness, 0) / items.length,
    'Event Rel.':    items.reduce((s,i) => s + i.contribution_event_relevance, 0) / items.length,
    'Resource Cost': items.reduce((s,i) => s + i.contribution_resource_cost, 0) / items.length,
  } : null;

  const radarData = avgFactors ? Object.entries(avgFactors).map(([subject, A]) => ({ subject, A: parseFloat((A * 100).toFixed(2)) })) : [];

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Priority Analysis" subtitle="Five-factor scoring breakdown" icon={<BarChart3 size={20} className="text-primary"/>} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to view priority analysis." />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Priority Analysis" subtitle={`Five-factor scoring · ${items.length} items analysed`} icon={<BarChart3 size={20} className="text-primary"/>} iconBg="bg-primary-light" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Priority distribution pie */}
        <Card>
          <CardHeader title="Priority Distribution" />
          {priorityDistData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={priorityDistData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} label={({ name, percent }) => `${name} ${(percent*100).toFixed(0)}%`} labelLine={false} fontSize={10}>
                  {priorityDistData.map((entry,i) => <Cell key={i} fill={entry.fill} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          ) : <div className="h-48 flex items-center justify-center text-xs text-secondary-text">No data</div>}
        </Card>

        {/* Average factor radar */}
        <Card>
          <CardHeader title="Avg Factor Contributions" />
          {radarData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <RadarChart data={radarData}>
                <PolarGrid />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10 }} />
                <Radar dataKey="A" fill="#2563EB" fillOpacity={0.3} stroke="#2563EB" strokeWidth={2} />
              </RadarChart>
            </ResponsiveContainer>
          ) : <div className="h-48 flex items-center justify-center text-xs text-secondary-text">No data</div>}
        </Card>

        {/* Category weights */}
        <Card>
          <CardHeader title="Configured Weights" />
          {activeRun && (
            <div className="space-y-2.5">
              {[
                { label: 'Mission Value', w: activeRun.weight_mission_value, color: 'bg-primary' },
                { label: 'Urgency', w: activeRun.weight_urgency, color: 'bg-orange' },
                { label: 'Freshness', w: activeRun.weight_freshness, color: 'bg-success' },
                { label: 'Event Relevance', w: activeRun.weight_event_relevance, color: 'bg-danger' },
                { label: 'Resource Cost', w: activeRun.weight_resource_cost, color: 'bg-secondary-text' },
              ].map(({ label, w, color }) => (
                <div key={label}>
                  <div className="flex justify-between text-xs mb-1"><span className="text-secondary-text">{label}</span><span className="font-semibold">{(w*100).toFixed(0)}%</span></div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-2 rounded-full ${color}`} style={{ width:`${w*100}%` }}/></div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Score distribution bar chart */}
      <Card>
        <CardHeader title="Top 20 Items by Priority Score" />
        {topItems.length > 0 ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={topItems} margin={{ top: 0, right: 10, bottom: 40, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
              <XAxis dataKey="data_id" tick={{ fontSize: 9 }} angle={-45} textAnchor="end" interval={0} />
              <YAxis tick={{ fontSize: 10 }} domain={[0, 1]} tickFormatter={v => v.toFixed(2)} />
              <Tooltip formatter={(v: any) => v.toFixed(4)} />
              <Bar dataKey="priority_score" radius={[4,4,0,0]}>
                {topItems.map((item,i) => <Cell key={i} fill={COLORS[item.priority_category] ?? '#2563EB'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : <div className="h-48 flex items-center justify-center text-xs text-secondary-text">No data</div>}
      </Card>

      {/* Item table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <Card padding={false}>
            <div className="p-4 border-b border-border"><p className="text-sm font-semibold text-primary-text">Items by Priority Score</p></div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted/80">
                  <tr>
                    {['Data ID','Cat.','Score','MV','Urg','Fresh','EvRel','RC','Category'].map(h => (
                      <th key={h} className="px-3 py-2 text-left font-semibold text-secondary-text whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {topItems.map(item => (
                    <tr key={item.id} onClick={() => setSelected(item)} className={`hover:bg-primary-light/20 cursor-pointer ${selected?.id===item.id?'bg-primary-light/30':''}`}>
                      <td className="px-3 py-2 font-mono">{item.data_id}</td>
                      <td className="px-3 py-2 capitalize">{item.category.replace('_',' ')}</td>
                      <td className="px-3 py-2 font-bold">{item.priority_score.toFixed(4)}</td>
                      <td className="px-3 py-2">{item.contribution_mission_value.toFixed(3)}</td>
                      <td className="px-3 py-2">{item.contribution_urgency.toFixed(3)}</td>
                      <td className="px-3 py-2">{item.contribution_freshness.toFixed(3)}</td>
                      <td className="px-3 py-2">{item.contribution_event_relevance.toFixed(3)}</td>
                      <td className="px-3 py-2">{item.contribution_resource_cost.toFixed(3)}</td>
                      <td className="px-3 py-2"><PriorityBadge priority={item.priority_category}/></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        {/* Detail panel */}
        <Card>
          <CardHeader title="Factor Breakdown" />
          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="bg-muted rounded-xl p-3">
                <p className="font-mono font-bold text-primary-text">{selected.data_id}</p>
                <p className="text-secondary-text">Score: <strong>{selected.priority_score.toFixed(4)}</strong></p>
              </div>
              {[
                { label: 'Mission Value', raw: selected.mission_value, contrib: selected.contribution_mission_value, w: activeRun?.weight_mission_value ?? 0.3, color: '#2563EB' },
                { label: 'Urgency', raw: selected.urgency, contrib: selected.contribution_urgency, w: activeRun?.weight_urgency ?? 0.25, color: '#EA580C' },
                { label: 'Freshness', raw: selected.freshness, contrib: selected.contribution_freshness, w: activeRun?.weight_freshness ?? 0.2, color: '#059669' },
                { label: 'Event Relevance', raw: selected.event_relevance, contrib: selected.contribution_event_relevance, w: activeRun?.weight_event_relevance ?? 0.15, color: '#EF4444' },
                { label: 'Resource Cost', raw: 1-selected.resource_cost_norm, contrib: selected.contribution_resource_cost, w: activeRun?.weight_resource_cost ?? 0.1, color: '#6B7280' },
              ].map(({ label, raw, contrib, w, color }) => (
                <div key={label} className="bg-muted rounded-lg p-2.5">
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-primary-text">{label}</span>
                    <span className="font-bold" style={{color}}>{contrib.toFixed(4)}</span>
                  </div>
                  <div className="flex justify-between text-secondary-text mb-1.5">
                    <span>raw={raw.toFixed(3)}</span><span>×</span><span>w={w.toFixed(2)}</span>
                  </div>
                  <div className="h-2 bg-border rounded-full overflow-hidden">
                    <div className="h-2 rounded-full" style={{ width:`${Math.min(100, contrib/selected.priority_score*100)}%`, backgroundColor: color }}/>
                  </div>
                </div>
              ))}
            </div>
          ) : <div className="text-xs text-secondary-text text-center py-8">Click a row to see breakdown</div>}
        </Card>
      </div>
    </div>
  );
}
