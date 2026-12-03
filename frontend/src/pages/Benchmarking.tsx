import { useEffect, useState } from 'react';
import { TrendingUp, Download } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, RadarChart, Radar, PolarGrid, PolarAngleAxis, Legend } from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useSimulationStore } from '../store/simulationStore';
import { getBenchmarkResults, getBenchmarkComparison, runBenchmarks, exportBenchmarksCsv } from '../api/client';
import type { BenchmarkResult } from '../types';

const POLICY_COLORS: Record<string, string> = {
  fifo: '#6B7280', priority_only: '#2563EB', static: '#EA580C', proposed: '#059669',
};
const POLICY_LABELS: Record<string, string> = {
  fifo: 'FIFO', priority_only: 'Priority-Only', static: 'Static', proposed: 'Proposed (ISDPA-RO)',
};

const METRIC_LABELS: Record<string, string> = {
  mission_value_delivered: 'Mission Value Delivered',
  data_delivery_ratio: 'Data Delivery Ratio',
  data_loss_ratio: 'Data Loss Ratio',
  deadline_compliance_ratio: 'Deadline Compliance',
  storage_utilization_avg: 'Avg Storage (%)',
  battery_consumed_wh: 'Battery Consumed (Wh)',
  compute_utilization_avg: 'Avg Compute (%)',
  downlink_utilization_avg: 'Avg Downlink (%)',
  constraint_violations: 'Constraint Violations',
  emergency_response_time_avg: 'Avg Emergency Response (ticks)',
};

export default function Benchmarking() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [results, setResults] = useState<BenchmarkResult[]>([]);
  const [comparison, setComparison] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState('mission_value_delivered');

  async function loadData() {
    if (!runId) return;
    try {
      const [rRes, cRes] = await Promise.all([getBenchmarkResults(runId), getBenchmarkComparison(runId)]);
      setResults(rRes.data.results);
      setComparison(cRes.data.comparison);
      setMetrics(cRes.data.metrics);
    } catch { /* ignore */ }
  }

  useEffect(() => { loadData(); }, [runId]);

  async function handleRunBenchmarks() {
    if (!runId) return;
    setRunning(true);
    await runBenchmarks(runId).catch(() => {});
    setTimeout(async () => { await loadData(); setRunning(false); }, 5000);
  }

  // Build chart data for selected metric
  const metricChartData = results.map(r => ({
    policy: POLICY_LABELS[r.policy_name] ?? r.policy_name,
    value: (r as any)[selectedMetric] ?? 0,
    fill: POLICY_COLORS[r.policy_name] ?? '#ccc',
  }));

  // Radar data: normalise each metric 0-1 across policies
  const radarMetrics = ['data_delivery_ratio', 'deadline_compliance_ratio', 'mission_value_delivered'];
  const radarData = radarMetrics.map(m => {
    const row: Record<string, any> = { metric: m.replace(/_/g, ' ') };
    results.forEach(r => { row[r.policy_name] = Math.min(1, (r as any)[m] ?? 0); });
    return row;
  });

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Benchmarking" subtitle="Four-policy comparative evaluation" icon={<TrendingUp size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation then run benchmarks." />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Benchmarking" subtitle="Comparative policy evaluation against identical workload and seed"
        icon={<TrendingUp size={20} className="text-primary" />} iconBg="bg-primary-light"
        action={
          <div className="flex gap-2">
            {runId && results.length > 0 && (
              <a href={exportBenchmarksCsv(runId)} download>
                <Button size="sm" variant="outline" icon={<Download size={13} />}>Export CSV</Button>
              </a>
            )}
            <Button size="sm" variant="primary" onClick={handleRunBenchmarks} loading={running} icon={<TrendingUp size={13} />}>
              Run Benchmarks
            </Button>
          </div>
        }
      />

      {/* Policy cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {['fifo', 'priority_only', 'static', 'proposed'].map(policy => {
          const r = results.find(x => x.policy_name === policy);
          return (
            <div key={policy} className="bg-white rounded-card border border-border p-4 shadow-card">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: POLICY_COLORS[policy] }} />
                <span className="text-xs font-bold text-primary-text">{POLICY_LABELS[policy]}</span>
              </div>
              {r ? (
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between"><span className="text-secondary-text">Value delivered</span><span className="font-semibold">{r.mission_value_delivered.toFixed(3)}</span></div>
                  <div className="flex justify-between"><span className="text-secondary-text">Delivery ratio</span><span className="font-semibold">{(r.data_delivery_ratio * 100).toFixed(1)}%</span></div>
                  <div className="flex justify-between"><span className="text-secondary-text">Deadline %</span><span className="font-semibold">{(r.deadline_compliance_ratio * 100).toFixed(1)}%</span></div>
                  <div className="flex justify-between"><span className="text-secondary-text">Violations</span><span className={`font-semibold ${r.constraint_violations > 0 ? 'text-danger' : 'text-success'}`}>{r.constraint_violations}</span></div>
                  <Badge label={r.status} variant={r.status === 'completed' ? 'success' : 'default'} className="mt-1" />
                </div>
              ) : (
                <p className="text-xs text-secondary-text">Not run yet</p>
              )}
            </div>
          );
        })}
      </div>

      {results.length === 0 ? (
        <EmptyState
          title="No benchmark results"
          description="Click 'Run Benchmarks' to execute all four policies against the same workload."
          action={<Button onClick={handleRunBenchmarks} loading={running} icon={<TrendingUp size={13} />}>Run Benchmarks</Button>}
        />
      ) : (
        <>
          {/* Metric selector */}
          <Card>
            <CardHeader title="Metric Comparison" subtitle="Select a metric to compare across policies" />
            <div className="flex flex-wrap gap-2 mb-4">
              {Object.entries(METRIC_LABELS).map(([m, label]) => (
                <button key={m} onClick={() => setSelectedMetric(m)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${selectedMetric === m ? 'bg-primary text-white' : 'bg-muted text-secondary-text hover:bg-border'}`}>
                  {label}
                </button>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={metricChartData} margin={{ top: 0, right: 10, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="policy" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => typeof v === 'number' && v < 2 ? v.toFixed(2) : String(Math.round(Number(v)))} />
                <Tooltip formatter={(v: any) => typeof v === 'number' ? (v < 2 ? v.toFixed(4) : v.toFixed(1)) : v} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} label={{ position: 'top', fontSize: 10, formatter: (v: any) => typeof v === 'number' ? (v < 2 ? v.toFixed(3) : v.toFixed(0)) : '' }}>
                  {metricChartData.map((e, i) => <Cell key={i} fill={e.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>

          {/* Radar comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader title="Multi-Metric Radar" subtitle="Delivery ratio, deadline compliance, mission value" />
              <ResponsiveContainer width="100%" height={260}>
                <RadarChart data={radarData}>
                  <PolarGrid />
                  <PolarAngleAxis dataKey="metric" tick={{ fontSize: 9 }} />
                  {['fifo', 'priority_only', 'static', 'proposed'].map(policy => (
                    <Radar key={policy} name={POLICY_LABELS[policy]} dataKey={policy}
                      stroke={POLICY_COLORS[policy]} fill={POLICY_COLORS[policy]} fillOpacity={0.1} strokeWidth={2} />
                  ))}
                  <Legend iconSize={10} wrapperStyle={{ fontSize: 10 }} />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </Card>

            {/* Full metrics table */}
            <Card padding={false}>
              <div className="p-4 border-b border-border"><p className="text-sm font-semibold text-primary-text">Full Metrics Table</p></div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted/80">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-secondary-text">Metric</th>
                      {['fifo', 'priority_only', 'static', 'proposed'].map(p => (
                        <th key={p} className="px-3 py-2 text-right font-semibold" style={{ color: POLICY_COLORS[p] }}>{POLICY_LABELS[p]}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {Object.entries(METRIC_LABELS).map(([m, label]) => {
                      const vals = ['fifo', 'priority_only', 'static', 'proposed'].map(p => {
                        const r = results.find(x => x.policy_name === p);
                        return r ? (r as any)[m] : null;
                      });
                      const maxVal = Math.max(...vals.filter(v => v !== null) as number[]);
                      return (
                        <tr key={m} className="hover:bg-muted/30">
                          <td className="px-3 py-2 text-secondary-text">{label}</td>
                          {vals.map((v, i) => (
                            <td key={i} className={`px-3 py-2 text-right font-semibold ${v === maxVal && m !== 'data_loss_ratio' && m !== 'constraint_violations' && m !== 'battery_consumed_wh' ? 'text-success' : 'text-primary-text'}`}>
                              {v !== null ? (v < 2 ? v.toFixed(3) : v.toFixed(0)) : '—'}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Disclaimer */}
          <div className="bg-muted border border-border rounded-xl p-4 text-xs text-secondary-text">
            <strong>Note:</strong> All benchmark policies use identical scenario configuration, random seed, synthetic workload, contact windows and emergency schedule (Seed: {activeRun?.random_seed}). Results are derived from actual simulation execution. No results have been fabricated.
          </div>
        </>
      )}
    </div>
  );
}
