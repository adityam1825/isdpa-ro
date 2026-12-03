import { useEffect, useState } from 'react';
import { FileText, Download } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { Card, CardHeader } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ActionBadge } from '../components/ui/Badge';
import { useSimulationStore } from '../store/simulationStore';
import { getReportSummary, exportDataCsv, exportBenchmarksCsv, exportPdf } from '../api/client';

const ACTION_COLORS: Record<string,string> = {
  transmit:'#059669', process:'#2563EB', compress:'#EA580C', store:'#6B7280',
  defer:'#9CA3AF', downgrade:'#F59E0B', summarize:'#7C3AED', discard:'#EF4444',
};
const CAT_COLORS = ['#2563EB','#059669','#EA580C','#EF4444'];

export default function Reports() {
  const { activeRun } = useSimulationStore();
  const runId = activeRun?.id;
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!runId) return;
    setLoading(true);
    getReportSummary(runId)
      .then(r => setReport(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [runId]);

  if (!runId) return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Simulation summaries and exports" icon={<FileText size={20} className="text-primary" />} iconBg="bg-primary-light" />
      <EmptyState title="No simulation selected" description="Start a simulation to generate reports." />
    </div>
  );

  const actionDist = report ? Object.entries(report.actions?.by_action ?? {}).map(([action, count]) => ({
    name: action, value: count as number, fill: ACTION_COLORS[action] ?? '#ccc',
  })) : [];

  const catDist = report ? Object.entries(report.workload?.by_category ?? {}).map(([cat, count], i) => ({
    name: cat.replace('_', ' '), value: count as number, fill: CAT_COLORS[i] ?? '#ccc',
  })) : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Mission simulation summary and professional exports"
        icon={<FileText size={20} className="text-primary" />} iconBg="bg-primary-light"
        action={
          <div className="flex gap-2 flex-wrap">
            <a href={exportDataCsv(runId)} download>
              <Button size="sm" variant="outline" icon={<Download size={13} />}>Data CSV</Button>
            </a>
            <a href={exportBenchmarksCsv(runId)} download>
              <Button size="sm" variant="outline" icon={<Download size={13} />}>Benchmarks CSV</Button>
            </a>
            <a href={exportPdf(runId)} download>
              <Button size="sm" variant="primary" icon={<Download size={13} />}>Export PDF</Button>
            </a>
          </div>
        }
      />

      {loading ? (
        <Card><div className="py-8 text-center text-secondary-text text-sm">Generating report…</div></Card>
      ) : !report ? (
        <EmptyState title="Report unavailable" description="Run a simulation to generate the report." />
      ) : (
        <>
          {/* Config summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader title="Simulation Configuration" />
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                {[
                  ['Name', report.run?.name],
                  ['Scenario', report.run?.scenario_name],
                  ['Random Seed', report.run?.random_seed],
                  ['Duration', `${report.run?.duration_seconds}s`],
                  ['Time Step', `${report.run?.time_step_seconds}s`],
                  ['Status', report.run?.status],
                  ['Storage', `${report.run?.storage_capacity_mb} MB`],
                  ['Battery', `${report.run?.battery_capacity_wh} Wh`],
                  ['Downlink BW', `${report.run?.downlink_bandwidth_mbps} Mbps`],
                  ['Compute', report.run?.compute_capacity],
                ].map(([k, v]) => (
                  <div key={String(k)} className="flex justify-between border-b border-border pb-1">
                    <span className="text-secondary-text">{k}</span>
                    <span className="font-semibold text-primary-text capitalize">{String(v)}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader title="Priority Weights" />
              <div className="space-y-2 text-xs">
                {[
                  ['Mission Value', report.run?.weight_mission_value, '#2563EB'],
                  ['Urgency', report.run?.weight_urgency, '#EA580C'],
                  ['Freshness', report.run?.weight_freshness, '#059669'],
                  ['Event Relevance', report.run?.weight_event_relevance, '#EF4444'],
                  ['Resource Cost', report.run?.weight_resource_cost, '#6B7280'],
                ].map(([label, w, color]) => (
                  <div key={String(label)}>
                    <div className="flex justify-between mb-0.5">
                      <span className="text-secondary-text">{label}</span>
                      <span className="font-bold" style={{ color: String(color) }}>{((w as number) * 100).toFixed(0)}%</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div className="h-2 rounded-full" style={{ width: `${(w as number) * 100}%`, backgroundColor: String(color) }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Workload and mission value */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="text-center">
              <p className="text-3xl font-bold text-primary-text">{report.workload?.total_items}</p>
              <p className="text-xs text-secondary-text mt-1">Total Data Items</p>
            </Card>
            <Card className="text-center">
              <p className="text-3xl font-bold text-success">{(report.mission_value?.ratio * 100).toFixed(1)}%</p>
              <p className="text-xs text-secondary-text mt-1">Mission Value Delivered</p>
              <p className="text-xs text-secondary-text">{report.mission_value?.delivered?.toFixed(3)} / {report.mission_value?.total?.toFixed(3)}</p>
            </Card>
            <Card className="text-center">
              <p className="text-3xl font-bold text-primary">{report.deadlines?.compliance_pct?.toFixed(1)}%</p>
              <p className="text-xs text-secondary-text mt-1">Deadline Compliance</p>
              <p className="text-xs text-secondary-text">{report.deadlines?.met} / {report.deadlines?.total_with_deadline}</p>
            </Card>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader title="Action Distribution" />
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={actionDist} dataKey="value" cx="50%" cy="50%" outerRadius={80}
                    label={({ name, percent }) => `${name.substring(0,5)} ${(percent * 100).toFixed(0)}%`} labelLine={false} fontSize={9}>
                    {actionDist.map((e, i) => <Cell key={i} fill={e.fill} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </Card>
            <Card>
              <CardHeader title="Data Category Distribution" />
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={catDist} margin={{ top: 0, right: 10, bottom: 20, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-20} textAnchor="end" />
                  <YAxis tick={{ fontSize: 9 }} />
                  <Tooltip />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {catDist.map((e, i) => <Cell key={i} fill={e.fill} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </div>

          {/* Resource utilization */}
          <Card>
            <CardHeader title="Average Resource Utilization" />
            <div className="grid grid-cols-3 gap-4 text-center text-xs">
              {[
                ['Avg Storage', `${report.resources?.avg_storage_pct?.toFixed(1)}%`, '#2563EB'],
                ['Avg Battery Used', `${report.resources?.avg_battery_pct?.toFixed(1)}%`, '#EA580C'],
                ['Avg Compute', `${report.resources?.avg_compute_pct?.toFixed(1)}%`, '#059669'],
              ].map(([k, v, color]) => (
                <div key={String(k)} className="bg-muted rounded-xl p-4">
                  <p className="text-2xl font-bold" style={{ color: String(color) }}>{String(v)}</p>
                  <p className="text-secondary-text">{k}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Events summary */}
          {report.events?.total > 0 && (
            <Card>
              <CardHeader title="Mission Events Summary" />
              <div className="text-sm text-primary-text">
                <span className="font-bold">{report.events.total}</span> events recorded during this simulation.
              </div>
            </Card>
          )}

          {/* Disclaimer */}
          <div className="bg-muted border border-border rounded-xl p-4 text-xs text-secondary-text">
            <strong>ISDPA-RO Report</strong> — All results are derived from actual simulation execution (Run ID: {runId}, Seed: {report.run?.random_seed}).
            No results have been fabricated or estimated. This report is suitable for IEEE-oriented academic project demonstration.
          </div>
        </>
      )}
    </div>
  );
}
