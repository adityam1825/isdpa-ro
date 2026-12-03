import { Bell, LogOut, Wifi, WifiOff } from 'lucide-react';
import { useSimulationStore } from '../store/simulationStore';
import clsx from 'clsx';

export default function Header() {
  const { activeRun, wsConnected, newEventCount } = useSimulationStore();

  const statusColor: Record<string, string> = {
    running: 'bg-success text-white',
    paused:  'bg-orange text-white',
    completed: 'bg-primary text-white',
    stopped: 'bg-secondary-text text-white',
    error:   'bg-danger text-white',
    pending: 'bg-muted text-secondary-text',
  };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between px-6 py-4 bg-white border-b border-border shadow-sm">
      {/* Left */}
      <div className="flex items-center gap-4">
        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary-light">
          <span className="text-lg">👋</span>
        </div>
        <div>
          <p className="text-sm font-semibold text-primary-text">Welcome back</p>
          <p className="text-xs text-secondary-text">Monitor your satellite mission and autonomous operations.</p>
        </div>
      </div>

      {/* Right */}
      <div className="flex items-center gap-3">
        {/* Sim status */}
        {activeRun && (
          <span className={clsx('px-3 py-1 rounded-full text-xs font-semibold capitalize', statusColor[activeRun.status] ?? 'bg-muted text-secondary-text')}>
            {activeRun.status}
          </span>
        )}

        {/* WS indicator */}
        <div className={clsx('flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium', wsConnected ? 'bg-success-light text-success' : 'bg-danger-light text-danger')}>
          {wsConnected ? <Wifi size={13} /> : <WifiOff size={13} />}
          <span>{wsConnected ? 'Live' : 'Offline'}</span>
        </div>

        {/* Notifications */}
        <button className="relative p-2 rounded-xl hover:bg-muted text-secondary-text">
          <Bell size={18} />
          {newEventCount > 0 && (
            <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-danger text-white text-[9px] font-bold flex items-center justify-center">
              {newEventCount > 9 ? '9+' : newEventCount}
            </span>
          )}
        </button>

        {/* Avatar */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-muted">
          <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-white text-xs font-bold">
            OP
          </div>
          <span className="text-sm font-medium text-primary-text hidden sm:block">Operator</span>
        </div>

        <button className="p-2 rounded-xl hover:bg-danger-light text-secondary-text hover:text-danger transition-colors" title="Logout">
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}
