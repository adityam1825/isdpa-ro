/**
 * Feature 3: Emergency Event Detection and Priority Override
 * Wildfire, severe weather, flood, subsystem anomaly simulation.
 * Shows priority boosts, affected items, triggered replanning and event resolution.
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, Zap } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getAllEvents, getActiveEmergencies } from '../api/client';
import type { MissionEvent } from '../types';

const EMERGENCY_TYPES = ['wildfire', 'severe_weather', 'flood', 'subsystem_anomaly'];

const EVENT_META: Record<string, { icon: string; color: string; bg: string; label: string }> = {
  wildfire:          { icon: '🔥', color: '#EF4444', bg: '#FFF1F2', label: 'Wildfire' },
  severe_weather:    { icon: '⛈️', color: '#2563EB', bg: '#EFF6FF', label: 'Severe Weather' },
  flood:             { icon: '🌊', color: '#0891B2', bg: '#ECFEFF', label: 'Flood' },
  subsystem_anomaly: { icon: '⚠️', color: '#EA580C', bg: '#FFF4ED', label: 'Subsystem Anomaly' },
};

const SEVERITY_STYLES: Record<string, string> = {
  critical: 'bg-danger-light text-danger border-danger/30',
  high:     'bg-orange-light text-orange border-orange/30',
  medium:   'bg-primary-light text-primary border-primary/30',
  low:      'bg-muted text-secondary-text border-border',
};

const SYSTEM_ICONS: Record<string, string> = {
  emergency_arrival: '🚨', storage_pressure: '💾', battery_decline: '🔋',
  contact_change: '📡', backlog_surge: '📈', deadline_approach: '⏰', operator_request: '👤',
};

export default function EmergencyEvents() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [allEvents, setAllEvents] = useState<MissionEvent[]>([]);
  const [activeEmergencies, setActiveEmergencies] = useState<MissionEvent[]>([]);
  const [selected, setSelected] = useState<MissionEvent | null>(null);

  useEffect(() => {
    if (!runId) return;
    Promise.all([getAllEvents(runId), getActiveEmergencies(runId)])
      .then(([eRes, aRes]) => {
        setAllEvents(eRes.data.events);
        setActiveEmergencies(aRes.data.active_emergencies);
      }).catch(() => {});
  }, [runId]);

  const emergencyEvents = allEvents.filter(e => EMERGENCY_TYPES.includes(e.event_type));
  const systemEvents = allEvents.filter(e => !EMERGENCY_TYPES.includes(e.event_type));

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Emergency Events" subtitle="Simulated event detection and priority override"
        icon={<AlertTriangle size={20} className="text-danger" />} iconBg="bg-danger-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to view emergency events."
        icon={<AlertTriangle size={22} className="text-danger" />} />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Emergency Events"
        subtitle={`${emergencyEvents.length} emergency events · ${activeEmergencies.length} active · Run #${runId}`}
        icon={<AlertTriangle size={20} className="text-danger" />} iconBg="bg-danger-light"
      />

      {/* Active banner */}
      {activeEmergencies.length > 0 && (
        <div className="bg-danger-light border border-danger/20 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle size={18} className="text-danger" />
            <p className="text-sm font-bold text-danger">
              {activeEmergencies.length} Active Emergency Event{activeEmergencies.length > 1 ? 's' : ''}
            </p>
          </div>
          {activeEmergencies.map(e => {
            const meta = EVENT_META[e.event_type] ?? { icon: '🚨', color: '#EF4444', bg: '', label: e.event_type };
            return (
              <div key={e.id} className="flex items-center gap-3 text-xs text-danger mt-1 flex-wrap">
                <span className="text-base">{meta.icon}</span>
                <span className="font-semibold">{meta.label}</span>
                <span>·</span><span>{e.affected_area}</span>
                <span>·</span><span>Severity: {e.severity}</span>
                <span>·</span><span className="font-semibold">+{(e.event_relevance_boost * 100).toFixed(0)}% priority boost</span>
                <span>·</span><span>Tick {e.tick}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Four event type stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Object.entries(EVENT_META).map(([type, meta]) => {
          const count = emergencyEvents.filter(e => e.event_type === type).length;
          return (
            <div key={type} className="rounded-card border p-4 shadow-card"
              style={{ backgroundColor: meta.bg, borderColor: `${meta.color}30` }}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">{meta.icon}</span>
                <span className="text-2xl font-bold" style={{ color: meta.color }}>{count}</span>
              </div>
              <p className="text-sm font-semibold" style={{ color: meta.color }}>{meta.label}</p>
            </div>
          );
        })}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Events', v: allEvents.length, color: 'text-primary-text' },
          { label: 'Emergency Events', v: emergencyEvents.length, color: 'text-danger' },
          { label: 'Currently Active', v: activeEmergencies.length, color: 'text-orange' },
          { label: 'Resolved', v: emergencyEvents.filter(e => e.is_resolved).length, color: 'text-success' },
        ].map(({ label, v, color }) => (
          <div key={label} className="bg-white rounded-card border border-border p-4 shadow-card text-center">
            <p className={`text-2xl font-bold ${color}`}>{v}</p>
            <p className="text-xs text-secondary-text">{label}</p>
          </div>
        ))}
      </div>

      {/* Priority override explanation */}
      <Card>
        <CardHeader title="How Priority Override Works"
          subtitle="Emergency events automatically boost related data items and trigger immediate replanning" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          {[
            {
              step: '1', title: 'Event Detected', color: '#EF4444',
              desc: 'Scheduled emergency fires at the configured simulation tick. Related emergency_observation data items are identified.',
            },
            {
              step: '2', title: 'Priority Boosted', color: '#EA580C',
              desc: 'The event_relevance factor is increased by the event\'s boost value (20–50%). Priority score is immediately recalculated for all affected items.',
            },
            {
              step: '3', title: 'Emergency Chain Activated', color: '#059669',
              desc: 'emergency_arrival replanning trigger fires. Fallback chain overrides to: TRANSMIT → PROCESS → COMPRESS → STORE → SUMMARIZE → DEFER → DISCARD.',
            },
          ].map(({ step, title, color, desc }) => (
            <div key={step} className="bg-muted rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                  style={{ backgroundColor: color }}>{step}</div>
                <p className="font-semibold text-primary-text">{title}</p>
              </div>
              <p className="text-secondary-text leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 bg-orange-light border border-orange/15 rounded-xl p-3 text-xs text-orange flex items-start gap-2">
          <Zap size={14} className="shrink-0 mt-0.5" />
          <span><strong>Hard safety guarantee:</strong> Emergency priority boosts never override storage, battery, compute or bandwidth safety reserves. All resource checks are enforced independently of priority.</span>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Event timeline */}
        <div className="lg:col-span-2 space-y-4">
          <Card padding={false}>
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-primary-text">Emergency Event Timeline</p>
                <p className="text-xs text-secondary-text">Wildfire · Severe Weather · Flood · Subsystem Anomaly</p>
              </div>
              <span className="text-xs text-secondary-text">{emergencyEvents.length} events</span>
            </div>
            <div className="divide-y divide-border max-h-80 overflow-y-auto">
              {emergencyEvents.length === 0 ? (
                <div className="p-8">
                  <EmptyState
                    title="No emergency events detected"
                    description="No synthetic emergency events occurred in this simulation. Use a higher emergency_frequency setting (e.g. 0.10–0.15) in your scenario configuration."
                    icon={<AlertTriangle size={22} className="text-secondary-text" />}
                  />
                </div>
              ) : emergencyEvents.map(e => {
                const meta = EVENT_META[e.event_type] ?? { icon: '🚨', color: '#EF4444', bg: '', label: e.event_type };
                return (
                  <div key={e.id}
                    onClick={() => setSelected(selected?.id === e.id ? null : e)}
                    className={`flex items-start gap-3 p-4 cursor-pointer hover:bg-muted/40 transition-colors ${selected?.id === e.id ? 'bg-primary-light/10' : ''}`}>
                    <div className="flex items-center justify-center w-10 h-10 rounded-xl shrink-0 text-xl"
                      style={{ backgroundColor: meta.bg }}>{meta.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-sm font-semibold" style={{ color: meta.color }}>{meta.label}</span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${SEVERITY_STYLES[e.severity] ?? ''}`}>
                          {e.severity}
                        </span>
                        {e.is_resolved && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-success-light text-success border border-success/20">
                            resolved
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-secondary-text">{e.description}</p>
                      <div className="flex flex-wrap gap-3 mt-1.5 text-xs">
                        <span className="text-secondary-text">Tick {e.tick}</span>
                        {e.affected_area && <span className="text-secondary-text">{e.affected_area}</span>}
                        <span className="font-semibold" style={{ color: meta.color }}>
                          +{(e.event_relevance_boost * 100).toFixed(0)}% priority boost
                        </span>
                        {(e.affected_data_ids?.length ?? 0) > 0 && (
                          <span className="text-secondary-text">{e.affected_data_ids.length} items boosted</span>
                        )}
                        {e.is_resolved && e.resolved_tick && (
                          <span className="text-success">resolved @ tick {e.resolved_tick}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* System/replanning events */}
          <Card padding={false}>
            <div className="p-4 border-b border-border">
              <p className="text-sm font-semibold text-primary-text">System Events (Replanning Triggers)</p>
              <p className="text-xs text-secondary-text">{systemEvents.length} operational events recorded</p>
            </div>
            <div className="divide-y divide-border max-h-56 overflow-y-auto">
              {systemEvents.length === 0 ? (
                <p className="p-4 text-xs text-secondary-text">No system events recorded for this run</p>
              ) : systemEvents.slice(0, 40).map(e => (
                <div key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="text-base shrink-0">
                    {SYSTEM_ICONS[e.event_type] ?? '🔄'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="text-xs font-medium text-primary-text capitalize">
                      {e.event_type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs text-secondary-text ml-2">
                      · tick {e.tick} · {(e.sim_time / 60).toFixed(1)} min
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${SEVERITY_STYLES[e.severity] ?? 'bg-muted text-secondary-text border-border'}`}>
                    {e.severity}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Detail panel */}
        <Card>
          <CardHeader title="Event Detail" />
          {selected ? (
            <div className="space-y-3 text-xs">
              {(() => {
                const meta = EVENT_META[selected.event_type] ?? { icon: '🚨', color: '#EF4444', bg: '#FFF1F2', label: selected.event_type };
                return (
                  <>
                    <div className="rounded-xl p-4 border" style={{ backgroundColor: meta.bg, borderColor: `${meta.color}30` }}>
                      <div className="flex items-center gap-3">
                        <span className="text-3xl">{meta.icon}</span>
                        <div>
                          <p className="font-bold text-sm" style={{ color: meta.color }}>{meta.label}</p>
                          <p className="text-xs" style={{ color: `${meta.color}99` }}>Severity: {selected.severity}</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {[
                        ['Event ID', selected.event_id],
                        ['Tick', selected.tick],
                        ['Sim Time', `${(selected.sim_time / 60).toFixed(1)} min`],
                        ['Affected Area', selected.affected_area ?? '—'],
                        ['Priority Boost', `+${(selected.event_relevance_boost * 100).toFixed(0)}%`],
                        ['Items Boosted', selected.affected_data_ids?.length ?? 0],
                        ['Status', selected.is_resolved ? `Resolved @ tick ${selected.resolved_tick}` : 'Active'],
                      ].map(([k, v]) => (
                        <div key={String(k)} className="flex justify-between items-center border-b border-border pb-1.5 last:border-0">
                          <span className="text-secondary-text">{k}</span>
                          <span className="font-semibold text-primary-text">{String(v)}</span>
                        </div>
                      ))}
                    </div>

                    {selected.description && (
                      <div className="rounded-xl p-3" style={{ backgroundColor: meta.bg, border: `1px solid ${meta.color}25` }}>
                        <p className="font-semibold mb-1" style={{ color: meta.color }}>Description</p>
                        <p style={{ color: `${meta.color}CC` }}>{selected.description}</p>
                      </div>
                    )}

                    {(selected.affected_data_ids?.length ?? 0) > 0 && (
                      <div className="bg-muted rounded-xl p-3">
                        <p className="font-semibold text-primary-text mb-2">
                          Boosted Data Items ({selected.affected_data_ids.length})
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {selected.affected_data_ids.slice(0, 12).map(id => (
                            <span key={id} className="px-1.5 py-0.5 bg-white rounded font-mono border border-border">
                              {id}
                            </span>
                          ))}
                          {selected.affected_data_ids.length > 12 && (
                            <span className="text-secondary-text">
                              +{selected.affected_data_ids.length - 12} more
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="bg-muted rounded-xl p-3">
                      <p className="font-semibold text-primary-text mb-1">Priority Override Impact</p>
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-secondary-text">event_relevance factor</span>
                          <span className="font-semibold" style={{ color: meta.color }}>
                            + {(selected.event_relevance_boost).toFixed(3)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-secondary-text">Fallback chain</span>
                          <span className="font-semibold text-primary-text">Emergency override</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-secondary-text">Replanning trigger</span>
                          <span className="font-semibold text-orange">emergency_arrival</span>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : (
            <div className="text-xs text-secondary-text text-center py-8">
              Click an emergency event to inspect its details, affected items and priority override impact
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
