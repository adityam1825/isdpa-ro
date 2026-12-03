import { useEffect, useState } from 'react';
import { Activity, Database, Battery, Cpu, Radio } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ResourceBar } from '../components/ui/ResourceBar';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getSnapshots, getLatestSnapshot, getTimeseries } from '../api/client';
import type { ResourceSnapshot } from '../types';

export default function ResourceMonitoring() {
  const { activeRun, latestSnapshot } = useSimulationStore();
  const runId = activeRun?.id;
  const [snap, setSnap] = useState<ResourceSnapshot | null>(null);
  const [history, setHistory] = useState<ResourceSnapshot[]>([]);
  const [storageTS, setStorageTS] = useState<any[]>([]);
  const [batteryTS, setBatteryTS] = useState<any[]>([]);
  const [computeTS, setComputeTS] = useState<any[]>([]);

  useEffect(() => {
    if (!runId) return;
    Promise.all([
      getLatestSnapshot(runId),
      getSnapshots(runId, 200),
      getTimeseries(runId, 'storage_utilization_pct'),
      getTimeseries(runId, 'battery_utilization_pct'),
      getTimeseries(runId, 'compute_load_pct'),
    ]).then(([latestRes, histRes, stRes, baRes, cpRes]) => {
      setSnap(latestRes.data.snapshot);
      setHistory(histRes.data.snapshots);
      setStorageTS(stRes.data.series);
      setBatteryTS(baRes.data.series);
      setComputeTS(cpRes.data.series);
    }).catch(() => {});
  }, [runId]);

  const liveSnap = latestSnapshot ?? snap;

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Resource Monitoring" subtitle="Real-time telemetry" icon={<Activity size={20} className="text-success"/>} iconBg="bg-success-light"/>
      <EmptyState title="No simulation selected" description="Start a simulation to monitor resources."/>
    </div>
  );

  const storageReserve = activeRun ? activeRun.storage_safety_reserve_pct : 5;
  const batteryReserve = activeRun ? activeRun.battery_safety_reserve_pct : 10;

  return (
    <div className="space-y-6">
      <PageHeader title="Resource Monitoring" subtitle="Four-resource live telemetry and historical analytics" icon={<Activity size={20} className="text-success"/>} iconBg="bg-success-light"/>

      {/* Resource telemetry cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Storage', icon: <Database size={20} className="text-primary"/>, iconBg: 'bg-primary-light',
            current: liveSnap?.storage_used_mb ?? 0, total: liveSnap?.storage_total_mb ?? (activeRun?.storage_capacity_mb ?? 10240),
            unit: 'MB', pct: liveSnap?.storage_utilization_pct ?? 0, threshold: 100 - storageReserve,
            status: (liveSnap?.storage_utilization_pct ?? 0) >= 90 ? 'Critical' : (liveSnap?.storage_utilization_pct ?? 0) >= 70 ? 'Warning' : 'Normal',
          },
          {
            label: 'Battery', icon: <Battery size={20} className="text-orange"/>, iconBg: 'bg-orange-light',
            current: liveSnap?.battery_current_wh ?? (activeRun?.battery_capacity_wh ?? 100),
            total: liveSnap?.battery_total_wh ?? (activeRun?.battery_capacity_wh ?? 100),
            unit: 'Wh', pct: liveSnap ? 100 - liveSnap.battery_utilization_pct : 100, threshold: batteryReserve + 10,
            status: liveSnap && (100-liveSnap.battery_utilization_pct) <= batteryReserve + 5 ? 'Critical' : 'Normal',
          },
          {
            label: 'Compute', icon: <Cpu size={20} className="text-success"/>, iconBg: 'bg-success-light',
            current: liveSnap?.compute_load_pct ?? 0, total: 100, unit: '%', pct: liveSnap?.compute_load_pct ?? 0, threshold: 80,
            status: (liveSnap?.compute_load_pct ?? 0) >= 90 ? 'Critical' : (liveSnap?.compute_load_pct ?? 0) >= 75 ? 'Warning' : 'Normal',
          },
          {
            label: 'Downlink BW', icon: <Radio size={20} className="text-secondary-text"/>, iconBg: 'bg-muted',
            current: liveSnap?.downlink_used_mbps ?? 0, total: liveSnap?.downlink_bandwidth_mbps ?? (activeRun?.downlink_bandwidth_mbps ?? 150),
            unit: 'Mbps', pct: liveSnap && liveSnap.downlink_bandwidth_mbps > 0 ? (liveSnap.downlink_used_mbps/liveSnap.downlink_bandwidth_mbps)*100 : 0, threshold: 90,
            status: liveSnap?.contact_active ? 'Active Contact' : 'No Contact',
          },
        ].map(({ label, icon, iconBg, current, total, unit, pct, threshold, status }) => (
          <Card key={label}>
            <div className="flex items-center gap-3 mb-3">
              <div className={`flex items-center justify-center w-10 h-10 rounded-xl shrink-0 ${iconBg}`}>{icon}</div>
              <div>
                <p className="text-sm font-semibold text-primary-text">{label}</p>
                <p className={`text-xs font-medium ${status === 'Critical' ? 'text-danger' : status === 'Warning' ? 'text-orange' : 'text-success'}`}>{status}</p>
              </div>
            </div>
            <div className="text-2xl font-bold text-primary-text mb-1">{pct.toFixed(1)}<span className="text-sm font-normal text-secondary-text">%</span></div>
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden mb-2">
              <div className={`h-2 rounded-full transition-all ${pct >= 90 ? 'bg-danger' : pct >= threshold ? 'bg-orange' : 'bg-success'}`} style={{ width: `${Math.min(100, pct)}%` }}/>
            </div>
            <p className="text-xs text-secondary-text">{current.toFixed(1)} / {total.toFixed(1)} {unit}</p>
            {threshold && <p className="text-xs text-secondary-text">Safety threshold: {threshold.toFixed(0)}%</p>}
          </Card>
        ))}
      </div>

      {/* Time series charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[
          { title: 'Storage Utilization (%)', data: storageTS, color: '#2563EB', reserve: storageReserve },
          { title: 'Battery Utilization (%)', data: batteryTS, color: '#EA580C', reserve: batteryReserve },
          { title: 'Compute Load (%)', data: computeTS, color: '#059669', reserve: 80 },
        ].map(({ title, data, color, reserve }) => (
          <Card key={title}>
            <CardHeader title={title} subtitle={`${data.length} snapshots`}/>
            <ResponsiveContainer width="100%" height={160}>
              <AreaChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: -20 }}>
                <defs>
                  <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={color} stopOpacity={0.2}/>
                    <stop offset="95%" stopColor={color} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB"/>
                <XAxis dataKey="tick" tick={{ fontSize: 9 }} tickFormatter={v => `t${v}`}/>
                <YAxis tick={{ fontSize: 9 }} domain={[0, 100]}/>
                <Tooltip formatter={(v: any) => `${Number(v).toFixed(1)}%`} labelFormatter={l => `Tick ${l}`}/>
                <ReferenceLine y={reserve} stroke="#EF4444" strokeDasharray="4 4" label={{ value: 'threshold', position: 'right', fontSize: 9, fill: '#EF4444' }}/>
                <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#grad-${color})`}/>
              </AreaChart>
            </ResponsiveContainer>
          </Card>
        ))}

        {/* Queue counts */}
        <Card>
          <CardHeader title="Data Queue Counts Over Time"/>
          <ResponsiveContainer width="100%" height={160}>
            <AreaChart data={history} margin={{ top: 5, right: 10, bottom: 5, left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB"/>
              <XAxis dataKey="tick" tick={{ fontSize: 9 }} tickFormatter={v => `t${v}`}/>
              <YAxis tick={{ fontSize: 9 }}/>
              <Tooltip labelFormatter={l => `Tick ${l}`}/>
              <Area type="monotone" dataKey="pending_count" stackId="1" stroke="#2563EB" fill="#EFF6FF" strokeWidth={1.5} name="Pending"/>
              <Area type="monotone" dataKey="completed_count" stackId="2" stroke="#059669" fill="#ECFDF5" strokeWidth={1.5} name="Completed"/>
              <Area type="monotone" dataKey="discarded_count" stackId="3" stroke="#EF4444" fill="#FFF1F2" strokeWidth={1.5} name="Discarded"/>
            </AreaChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Snapshot table */}
      <Card padding={false}>
        <div className="p-4 border-b border-border"><p className="text-sm font-semibold text-primary-text">Resource Snapshot History</p></div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted/80">
              <tr>
                {['Tick','Time','Storage%','Battery%','Compute%','DL Used','Contact','Pending','Completed'].map(h => (
                  <th key={h} className="px-3 py-2 text-left font-semibold text-secondary-text whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {history.slice(-20).reverse().map(s => (
                <tr key={s.id} className="hover:bg-muted/30">
                  <td className="px-3 py-1.5">{s.tick}</td>
                  <td className="px-3 py-1.5">{(s.sim_time/60).toFixed(1)}m</td>
                  <td className="px-3 py-1.5"><span className={s.storage_utilization_pct>80?'text-danger':s.storage_utilization_pct>60?'text-orange':'text-success'}>{s.storage_utilization_pct.toFixed(1)}%</span></td>
                  <td className="px-3 py-1.5"><span className={s.battery_utilization_pct>80?'text-danger':'text-primary-text'}>{(100-s.battery_utilization_pct).toFixed(1)}%</span></td>
                  <td className="px-3 py-1.5">{s.compute_load_pct.toFixed(1)}%</td>
                  <td className="px-3 py-1.5">{s.downlink_used_mbps.toFixed(1)}</td>
                  <td className="px-3 py-1.5">{s.contact_active ? '✓' : '—'}</td>
                  <td className="px-3 py-1.5">{s.pending_count}</td>
                  <td className="px-3 py-1.5">{s.completed_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
