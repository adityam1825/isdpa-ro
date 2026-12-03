import { useEffect, useState, useRef } from 'react';
import { RotateCcw, Play, Pause, SkipBack, SkipForward, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { ActionBadge, PriorityBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ResourceBar } from '../components/ui/ResourceBar';
import { useSimulationStore } from '../store/simulationStore';
import { getReplayTicks, getTickState, getReplaySummary } from '../api/client';
import type { ResourceSnapshot } from '../types';

export default function MissionReplay() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [ticks, setTicks] = useState<Array<{ tick: number; sim_time: number }>>([]);
  const [currentTickIdx, setCurrentTickIdx] = useState(0);
  const [tickState, setTickState] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const playIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!runId) return;
    Promise.all([getReplayTicks(runId), getReplaySummary(runId)])
      .then(([tRes, sRes]) => { setTicks(tRes.data.ticks); setSummary(sRes.data); })
      .catch(() => {});
  }, [runId]);

  useEffect(() => {
    if (ticks.length === 0) return;
    const tick = ticks[currentTickIdx];
    if (tick && runId) {
      getTickState(runId, tick.tick)
        .then(r => setTickState(r.data))
        .catch(() => {});
    }
  }, [currentTickIdx, ticks, runId]);

  // Playback control
  useEffect(() => {
    if (playing) {
      playIntervalRef.current = setInterval(() => {
        setCurrentTickIdx(prev => {
          if (prev >= ticks.length - 1) { setPlaying(false); return prev; }
          return prev + 1;
        });
      }, Math.max(100, 500 / speed));
    } else {
      if (playIntervalRef.current) clearInterval(playIntervalRef.current);
    }
    return () => { if (playIntervalRef.current) clearInterval(playIntervalRef.current); };
  }, [playing, speed, ticks.length]);

  const snap: ResourceSnapshot | null = tickState?.resource_snapshot ?? null;
  const currentTick = ticks[currentTickIdx];

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Mission Replay" subtitle="Tick-by-tick deterministic replay" icon={<RotateCcw size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to use the replay system." />
    </div>
  );

  if (ticks.length === 0) return (
    <div className="space-y-6">
      <PageHeader title="Mission Replay" subtitle="Tick-by-tick deterministic replay" icon={<RotateCcw size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No replay data" description="Run a simulation to completion to enable replay." />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Mission Replay" subtitle={`${ticks.length} ticks · ${summary?.total_decisions ?? 0} decisions`}
        icon={<RotateCcw size={20} className="text-primary" />} iconBg="bg-primary-light" />

      {/* Playback controls */}
      <Card>
        <div className="flex flex-col gap-4">
          {/* Timeline slider */}
          <div>
            <div className="flex justify-between text-xs text-secondary-text mb-1">
              <span>Tick {currentTick?.tick ?? 0}</span>
              <span>{currentTick ? `${(currentTick.sim_time / 60).toFixed(1)} min` : '—'}</span>
              <span>Tick {ticks[ticks.length - 1]?.tick ?? 0}</span>
            </div>
            <input type="range" min={0} max={Math.max(0, ticks.length - 1)} value={currentTickIdx}
              onChange={e => { setPlaying(false); setCurrentTickIdx(Number(e.target.value)); }}
              className="w-full accent-primary" />
          </div>

          {/* Control buttons */}
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <button onClick={() => { setPlaying(false); setCurrentTickIdx(0); }}
              className="p-2 rounded-xl bg-muted hover:bg-border text-secondary-text" title="Restart">
              <ChevronsLeft size={18} />
            </button>
            <button onClick={() => setCurrentTickIdx(i => Math.max(0, i - 1))}
              className="p-2 rounded-xl bg-muted hover:bg-border text-secondary-text" title="Previous tick">
              <SkipBack size={18} />
            </button>
            <button onClick={() => setPlaying(p => !p)}
              className="p-3 rounded-xl bg-primary text-white hover:bg-blue-700" title={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button onClick={() => setCurrentTickIdx(i => Math.min(ticks.length - 1, i + 1))}
              className="p-2 rounded-xl bg-muted hover:bg-border text-secondary-text" title="Next tick">
              <SkipForward size={18} />
            </button>
            <button onClick={() => { setPlaying(false); setCurrentTickIdx(ticks.length - 1); }}
              className="p-2 rounded-xl bg-muted hover:bg-border text-secondary-text" title="End">
              <ChevronsRight size={18} />
            </button>

            {/* Speed */}
            <div className="flex items-center gap-2 ml-4">
              <span className="text-xs text-secondary-text">Speed:</span>
              {[0.5, 1, 2, 5, 10].map(s => (
                <button key={s} onClick={() => setSpeed(s)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium ${speed === s ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
                  {s}×
                </button>
              ))}
            </div>
          </div>

          {/* Progress info */}
          <div className="flex items-center justify-between text-xs text-secondary-text">
            <span>Frame {currentTickIdx + 1} / {ticks.length}</span>
            <span>Progress: {((currentTickIdx / Math.max(ticks.length - 1, 1)) * 100).toFixed(1)}%</span>
            {tickState?.events?.length > 0 && (
              <span className="text-orange font-semibold">⚡ {tickState.events.length} event{tickState.events.length > 1 ? 's' : ''} this tick</span>
            )}
          </div>
        </div>
      </Card>

      {/* Tick state */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Resources at tick */}
        <Card>
          <CardHeader title={`Resources @ Tick ${currentTick?.tick ?? 0}`} />
          {snap ? (
            <div className="space-y-3">
              <ResourceBar label="Storage" value={snap.storage_used_mb} total={snap.storage_total_mb} unit="MB" pct={snap.storage_utilization_pct} threshold={80}
                icon={<span className="text-xs">💾</span>} iconBg="bg-primary-light" />
              <ResourceBar label="Battery" value={snap.battery_current_wh} total={snap.battery_total_wh} unit="Wh" pct={100 - snap.battery_utilization_pct} threshold={30}
                icon={<span className="text-xs">🔋</span>} iconBg="bg-orange-light" />
              <ResourceBar label="Compute" value={snap.compute_load_pct} total={100} unit="%" pct={snap.compute_load_pct} threshold={75}
                icon={<span className="text-xs">⚙️</span>} iconBg="bg-success-light" />
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  ['Pending', snap.pending_count],
                  ['Completed', snap.completed_count],
                  ['Deferred', snap.deferred_count],
                  ['Discarded', snap.discarded_count],
                ].map(([k, v]) => (
                  <div key={String(k)} className="bg-muted rounded-lg p-2 text-center">
                    <p className="font-bold text-primary-text">{v}</p>
                    <p className="text-secondary-text">{k}</p>
                  </div>
                ))}
              </div>
              <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold ${snap.contact_active ? 'bg-success-light text-success' : 'bg-muted text-secondary-text'}`}>
                <span>📡</span> {snap.contact_active ? 'Ground Contact ACTIVE' : 'No Ground Contact'}
              </div>
            </div>
          ) : <div className="text-xs text-secondary-text text-center py-4">No snapshot for this tick</div>}
        </Card>

        {/* Decisions at tick */}
        <Card padding={false}>
          <div className="p-4 border-b border-border">
            <p className="text-sm font-semibold text-primary-text">Decisions @ Tick {currentTick?.tick ?? 0}</p>
            <p className="text-xs text-secondary-text">{tickState?.decisions?.length ?? 0} decisions</p>
          </div>
          <div className="divide-y divide-border max-h-72 overflow-y-auto">
            {!tickState?.decisions?.length ? (
              <p className="p-4 text-xs text-secondary-text">No decisions at this tick</p>
            ) : tickState.decisions.map((d: any, i: number) => (
              <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <ActionBadge action={d.selected_action} />
                  <span className="text-xs font-mono text-primary-text truncate">{`#${d.data_item_id}`}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <PriorityBadge priority={d.priority_category} />
                  <span className="text-xs text-secondary-text">{d.priority_score?.toFixed(3)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Events at tick */}
        <Card>
          <CardHeader title={`Events @ Tick ${currentTick?.tick ?? 0}`} />
          {!tickState?.events?.length ? (
            <p className="text-xs text-secondary-text">No events at this tick</p>
          ) : (
            <div className="space-y-2">
              {tickState.events.map((e: any, i: number) => (
                <div key={i} className="bg-orange-light rounded-xl p-3 text-xs border border-orange/10">
                  <p className="font-semibold text-orange capitalize">{e.event_type?.replace(/_/g, ' ')}</p>
                  <p className="text-orange/80">{e.description}</p>
                  <p className="text-orange/60 mt-1">Severity: {e.severity}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Summary */}
      {summary && (
        <Card>
          <CardHeader title="Simulation Summary" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {[
              ['Total Ticks', summary.total_ticks],
              ['Total Decisions', summary.total_decisions],
              ['Total Events', summary.total_events],
              ['Scenario', summary.run?.scenario_name ?? '—'],
              ['Random Seed', summary.run?.random_seed ?? '—'],
              ['Duration', `${summary.run?.duration_seconds ?? 0}s`],
              ['Status', summary.run?.status ?? '—'],
              ['Completed', summary.run?.completed_at ? '✓' : '—'],
            ].map(([k, v]) => (
              <div key={String(k)} className="bg-muted rounded-lg p-3">
                <p className="text-secondary-text">{k}</p>
                <p className="font-semibold text-primary-text capitalize">{String(v)}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
