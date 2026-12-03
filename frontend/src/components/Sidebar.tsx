import { NavLink, useLocation } from 'react-router-dom';
import {
  Satellite, LayoutDashboard, Play, Database, BarChart3,
  Cpu, Activity, Radio, AlertTriangle, RefreshCw,
  MessageSquare, RotateCcw, TrendingUp, FileText,
  ClipboardList, Settings, ChevronLeft, ChevronRight,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import clsx from 'clsx';

const NAV_ITEMS = [
  { path: '/',                  label: 'Dashboard',            icon: LayoutDashboard },
  { path: '/simulation',        label: 'Mission Simulation',   icon: Play },
  { path: '/data',              label: 'Data Management',      icon: Database },
  { path: '/priority',          label: 'Priority Analysis',    icon: BarChart3 },
  { path: '/decisions',         label: 'Autonomous Decisions', icon: Cpu },
  { path: '/resources',         label: 'Resource Monitoring',  icon: Activity },
  { path: '/contacts',          label: 'Downlink Scheduling',  icon: Radio },
  { path: '/emergencies',       label: 'Emergency Events',     icon: AlertTriangle },
  { path: '/replanning',        label: 'Dynamic Replanning',   icon: RefreshCw },
  { path: '/explainability',    label: 'Decision Explainability', icon: MessageSquare },
  { path: '/replay',            label: 'Mission Replay',       icon: RotateCcw },
  { path: '/benchmarks',        label: 'Benchmarking',         icon: TrendingUp },
  { path: '/audit',             label: 'Audit Logs',           icon: ClipboardList },
  { path: '/reports',           label: 'Reports',              icon: FileText },
  { path: '/settings',          label: 'Settings',             icon: Settings },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();

  return (
    <aside
      className={clsx(
        'flex flex-col bg-white border-r border-border transition-all duration-300 shrink-0',
        collapsed ? 'w-16' : 'w-64'
      )}
      style={{ minHeight: '100vh' }}
    >
      {/* Brand */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-border">
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-primary-light shrink-0">
          <Satellite size={18} className="text-primary" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="font-bold text-primary-text text-sm leading-tight truncate">ISDPA-RO</p>
            <p className="text-xs text-secondary-text truncate">Satellite Intelligence</p>
          </div>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="ml-auto p-1 rounded-lg hover:bg-muted text-secondary-text shrink-0"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => {
          const active = path === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(path);
          return (
            <NavLink
              key={path}
              to={path}
              title={collapsed ? label : undefined}
              className={clsx(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                active
                  ? 'bg-primary-light text-primary'
                  : 'text-secondary-text hover:bg-muted hover:text-primary-text'
              )}
            >
              <Icon size={17} className="shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
              {active && !collapsed && (
                <span className="ml-auto w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer */}
      {!collapsed && (
        <div className="p-4 border-t border-border">
          <div className="flex items-center gap-2 text-xs text-secondary-text">
            <Zap size={12} className="text-success" />
            <span>v1.0.0 · ISDPA-RO</span>
          </div>
        </div>
      )}
    </aside>
  );
}
