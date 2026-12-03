import { useState } from 'react';
import { Settings, Info, Satellite, Database, Server } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { useSimulationStore } from '../store/simulationStore';

export default function SettingsPage() {
  const { activeRun, wsConnected } = useSimulationStore();
  const [saved, setSaved] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" subtitle="Application configuration and information"
        icon={<Settings size={20} className="text-secondary-text" />} iconBg="bg-muted" />

      {/* About */}
      <Card>
        <CardHeader title="About ISDPA-RO" subtitle="Intelligent Satellite Data Prioritization and Autonomous Resource Optimization" />
        <div className="space-y-3 text-sm text-secondary-text">
          <p><strong className="text-primary-text">Intelligent Satellite Data Prioritization and Autonomous Resource Optimization</strong></p>
          <p>A web-based autonomous satellite simulation and decision support platform designed for IEEE-oriented academic project demonstration, research evaluation and technical presentation.</p>
          <div className="grid grid-cols-2 gap-3 text-xs mt-4">
            {[
              ['Version', '1.0.0'], ['Short Name', 'ISDPA-RO'],
              ['Domain', 'Space Technology'], ['Type', 'Simulation Platform'],
              ['Backend', 'FastAPI + Python'], ['Frontend', 'React + TypeScript'],
              ['Database', 'SQLite + SQLAlchemy'], ['Simulation', 'Deterministic Fixed-Step'],
            ].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between border-b border-border pb-1">
                <span className="text-secondary-text">{k}</span>
                <span className="font-semibold text-primary-text">{String(v)}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* System Status */}
      <Card>
        <CardHeader title="System Status" />
        <div className="space-y-3 text-sm">
          {[
            { label: 'Backend API', status: true, detail: 'http://localhost:8000' },
            { label: 'WebSocket', status: wsConnected, detail: wsConnected ? 'Connected' : 'Disconnected' },
            { label: 'Database', status: true, detail: 'SQLite (isdparo.db)' },
            { label: 'Active Simulation', status: !!activeRun, detail: activeRun ? `Run #${activeRun.id} — ${activeRun.status}` : 'None' },
          ].map(({ label, status, detail }) => (
            <div key={label} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className={`w-2.5 h-2.5 rounded-full ${status ? 'bg-success' : 'bg-danger'}`} />
                <span className="font-medium text-primary-text">{label}</span>
              </div>
              <span className="text-xs text-secondary-text">{detail}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Simulation Modules */}
      <Card>
        <CardHeader title="Simulation Modules" subtitle="All core modules active" />
        <div className="grid grid-cols-2 gap-2 text-xs">
          {[
            'Synthetic Data Generator', 'Five-Factor Priority Engine',
            'Multi-Resource Safety Manager', 'Eight-Action Decision Engine',
            'Deterministic Fallback Chains', 'Seven-Trigger Replanning Manager',
            'Emergency Event Manager', 'Contact-Aware Downlink Scheduler',
            'Explainability Engine', 'Mission Replay Engine',
            'Comparative Benchmarking Engine', 'WebSocket Live Updates',
          ].map(m => (
            <div key={m} className="flex items-center gap-2 bg-success-light rounded-lg px-3 py-2">
              <span className="text-success">✓</span>
              <span className="text-primary-text font-medium">{m}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Key design decisions */}
      <Card>
        <CardHeader title="Design Assumptions" subtitle="Documented assumptions where requirements were silent" />
        <div className="space-y-2 text-xs text-secondary-text">
          {[
            'Freshness decay uses exponential half-life of 30 ticks (5 minutes at 10s step).',
            'Resource cost normalisation: 60% weight to data size (÷200 MB), 40% to energy cost (÷1.5 Wh).',
            'Benchmarking clone approach: each policy receives a full deep copy of the workload with status reset to pending.',
            'Fallback chain terminates at DISCARD; every item is guaranteed an action outcome.',
            'Replanning re-scores all pending/deferred items; completed actions are immutable.',
            'Transmit action requires both an active contact AND sufficient battery above reserve.',
            'Summarize creates a 10% size record; Compress reduces size by the item\'s compression_ratio.',
            'Downgrade reduces mission_value and urgency by 30% — it does not consume resources.',
            'Emergency events boost event_relevance of emergency_observation category items.',
            'All simulation randomness flows through a single seeded Python Random instance.',
          ].map((note, i) => (
            <div key={i} className="flex items-start gap-2 border-b border-border pb-1 last:border-0">
              <span className="text-primary font-semibold shrink-0">{i + 1}.</span>
              <span>{note}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
