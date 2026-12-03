import { useEffect, useState } from 'react';
import { Radio, Wifi } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getContactWindows, getActiveContact, getContactStats } from '../api/client';
import type { ContactWindow } from '../types';

const STATUS_COLOR: Record<string, string> = {
  scheduled: 'bg-primary-light text-primary',
  active: 'bg-success-light text-success',
  completed: 'bg-muted text-secondary-text',
  missed: 'bg-danger-light text-danger',
  partial: 'bg-orange-light text-orange',
};

export default function DownlinkScheduling() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [windows, setWindows] = useState<ContactWindow[]>([]);
  const [activeContact, setActiveContact] = useState<ContactWindow | null>(null);
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    if (!runId) return;
    Promise.all([getContactWindows(runId), getActiveContact(runId), getContactStats(runId)])
      .then(([wRes, aRes, sRes]) => {
        setWindows(wRes.data.windows);
        setActiveContact(aRes.data.active);
        setStats(sRes.data);
      }).catch(() => {});
  }, [runId]);

  const totalTicks = activeRun ? activeRun.duration_seconds / activeRun.time_step_seconds : 0;

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Downlink Scheduling" subtitle="Ground-station contact management" icon={<Radio size={20} className="text-secondary-text"/>} iconBg="bg-muted"/>
      <EmptyState title="No simulation selected" description="Start a simulation to view contact windows."/>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Downlink Scheduling" subtitle="Contact-aware ground station transmission management" icon={<Radio size={20} className="text-secondary-text"/>} iconBg="bg-muted"/>

      {/* Active contact banner */}
      {activeContact ? (
        <div className="bg-success-light border border-success/20 rounded-xl p-4 flex items-center gap-4">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-success shrink-0">
            <Wifi size={18} className="text-white"/>
          </div>
          <div>
            <p className="text-sm font-bold text-success">Active Ground Contact: {activeContact.contact_id}</p>
            <p className="text-xs text-success/80">{activeContact.ground_station_name} · {activeContact.bandwidth_mbps.toFixed(0)} Mbps · {activeContact.used_capacity_mb.toFixed(1)}/{activeContact.total_capacity_mb.toFixed(1)} MB used</p>
          </div>
        </div>
      ) : (
        <div className="bg-muted border border-border rounded-xl p-4 flex items-center gap-3">
          <Wifi size={18} className="text-secondary-text"/>
          <p className="text-sm text-secondary-text">No active ground contact. Data transmission is currently unavailable.</p>
        </div>
      )}

      {/* Stats cards */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-card border border-border p-4 shadow-card text-center">
            <p className="text-2xl font-bold text-primary-text">{stats.total}</p>
            <p className="text-xs text-secondary-text">Total Contacts</p>
          </div>
          <div className="bg-white rounded-card border border-border p-4 shadow-card text-center">
            <p className="text-2xl font-bold text-success">{stats.total_used_mb?.toFixed(0) ?? 0}</p>
            <p className="text-xs text-secondary-text">MB Transmitted</p>
          </div>
          <div className="bg-white rounded-card border border-border p-4 shadow-card text-center">
            <p className="text-2xl font-bold text-primary">{stats.utilization_pct?.toFixed(1) ?? 0}%</p>
            <p className="text-xs text-secondary-text">BW Utilization</p>
          </div>
          <div className="bg-white rounded-card border border-border p-4 shadow-card text-center">
            <p className="text-2xl font-bold text-orange">{stats.by_status?.missed ?? 0}</p>
            <p className="text-xs text-secondary-text">Missed Contacts</p>
          </div>
        </div>
      )}

      {/* Visual timeline */}
      <Card>
        <CardHeader title="Contact Window Timeline" subtitle="Visual representation of all scheduled contacts"/>
        <div className="relative h-16 bg-muted rounded-xl overflow-hidden">
          {windows.map(w => {
            const left = (w.start_tick / Math.max(totalTicks, 1)) * 100;
            const width = ((w.end_tick - w.start_tick) / Math.max(totalTicks, 1)) * 100;
            const colorClass = w.status === 'active' ? 'bg-success' : w.status === 'completed' ? 'bg-primary' : w.status === 'missed' ? 'bg-danger' : 'bg-primary/40';
            return (
              <div key={w.id} className={`absolute top-2 bottom-2 rounded-md ${colorClass} flex items-center justify-center`}
                style={{ left: `${left}%`, width: `${Math.max(width, 0.5)}%` }}
                title={`${w.contact_id}: ${w.start_time.toFixed(0)}s–${w.end_time.toFixed(0)}s`}>
                {width > 3 && <span className="text-white text-xs font-semibold truncate px-1">{w.contact_id}</span>}
              </div>
            );
          })}
          {activeRun && (
            <div className="absolute top-0 bottom-0 w-0.5 bg-orange"
              style={{ left: `${(activeRun.current_tick / Math.max(totalTicks, 1)) * 100}%` }}
              title="Current tick"/>
          )}
        </div>
        <div className="flex justify-between text-xs text-secondary-text mt-2">
          <span>Tick 0</span><span>Tick {totalTicks.toFixed(0)}</span>
        </div>
        <div className="flex gap-4 mt-3">
          {[['Scheduled','bg-primary/40'],['Active','bg-success'],['Completed','bg-primary'],['Missed','bg-danger']].map(([label,bg]) => (
            <div key={label} className="flex items-center gap-1.5"><div className={`w-3 h-3 rounded ${bg}`}/><span className="text-xs text-secondary-text">{label}</span></div>
          ))}
        </div>
      </Card>

      {/* Contact windows table */}
      <Card padding={false}>
        <div className="p-4 border-b border-border"><p className="text-sm font-semibold text-primary-text">Contact Windows</p></div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {['Contact ID','Ground Station','Start Tick','End Tick','Duration','BW Mbps','Capacity MB','Used MB','Utilization','Status'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left font-semibold text-secondary-text whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {windows.length === 0 ? (
                <tr><td colSpan={10} className="px-3 py-8 text-center text-secondary-text">No contact windows found</td></tr>
              ) : windows.map(w => (
                <tr key={w.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 font-mono font-semibold text-primary-text">{w.contact_id}</td>
                  <td className="px-3 py-2">{w.ground_station_name}</td>
                  <td className="px-3 py-2">{w.start_tick}</td>
                  <td className="px-3 py-2">{w.end_tick}</td>
                  <td className="px-3 py-2">{((w.end_tick - w.start_tick) * (activeRun?.time_step_seconds ?? 10)).toFixed(0)}s</td>
                  <td className="px-3 py-2">{w.bandwidth_mbps.toFixed(0)}</td>
                  <td className="px-3 py-2">{w.total_capacity_mb.toFixed(1)}</td>
                  <td className="px-3 py-2">{w.used_capacity_mb.toFixed(1)}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-border rounded-full overflow-hidden">
                        <div className="h-1.5 bg-primary rounded-full" style={{ width: `${w.total_capacity_mb > 0 ? (w.used_capacity_mb/w.total_capacity_mb)*100 : 0}%` }}/>
                      </div>
                      <span>{w.total_capacity_mb > 0 ? ((w.used_capacity_mb/w.total_capacity_mb)*100).toFixed(0) : 0}%</span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_COLOR[w.status] ?? 'bg-muted text-secondary-text'}`}>{w.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
