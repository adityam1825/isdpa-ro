/**
 * Compact run selector bar shown at the top of feature pages.
 * Allows users to pick an existing simulation run without navigating away.
 */
import { useEffect, useState } from 'react';
import { ChevronDown, Satellite } from 'lucide-react';
import { useSimulationStore } from '../../store/simulationStore';
import { listSimulations } from '../../api/client';
import type { SimulationRun } from '../../types';

const STATUS_DOT: Record<string, string> = {
  running:   'bg-success',
  paused:    'bg-orange',
  completed: 'bg-primary',
  stopped:   'bg-secondary-text',
  error:     'bg-danger',
  pending:   'bg-muted',
};

export function RunSelector() {
  const { activeRun, setActiveRun, simulations, setSimulations } = useSimulationStore();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (simulations.length === 0) {
      setLoading(true);
      listSimulations().then(r => {
        setSimulations(r.data.simulations);
        // Auto-select the most recent run if none selected
        if (!activeRun && r.data.simulations.length > 0) {
          const best = r.data.simulations.find(s => s.status === 'running' || s.status === 'paused')
            ?? r.data.simulations[0];
          setActiveRun(best);
        }
      }).catch(() => {}).finally(() => setLoading(false));
    }
  }, []);

  if (loading) return null;
  if (simulations.length === 0) return (
    <div className="flex items-center gap-2 px-4 py-2.5 bg-muted rounded-xl text-xs text-secondary-text">
      <Satellite size={13} />
      <span>No simulations found — go to <strong>Mission Simulation</strong> to start one</span>
    </div>
  );

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 px-3 py-2 bg-white border border-border rounded-xl text-xs font-medium text-primary-text hover:border-primary hover:bg-primary-light/30 transition-all shadow-card"
      >
        <Satellite size={13} className="text-primary shrink-0" />
        {activeRun ? (
          <>
            <div className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[activeRun.status] ?? 'bg-muted'}`} />
            <span className="max-w-[160px] truncate">{activeRun.name}</span>
            <span className="text-secondary-text">#{activeRun.id}</span>
          </>
        ) : (
          <span className="text-secondary-text">Select simulation run</span>
        )}
        <ChevronDown size={12} className="text-secondary-text ml-1" />
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-white border border-border rounded-xl shadow-card-md overflow-hidden min-w-[280px] max-h-72 overflow-y-auto">
          {simulations.map(run => (
            <button
              key={run.id}
              onClick={() => { setActiveRun(run); setOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/50 transition-colors ${activeRun?.id === run.id ? 'bg-primary-light/30' : ''}`}
            >
              <div className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[run.status] ?? 'bg-muted'}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-primary-text truncate">{run.name}</p>
                <p className="text-xs text-secondary-text">#{run.id} · {run.scenario_name} · seed {run.random_seed}</p>
              </div>
              <span className={`text-xs font-medium capitalize shrink-0 ${run.status === 'running' ? 'text-success' : run.status === 'completed' ? 'text-primary' : 'text-secondary-text'}`}>
                {run.status}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
