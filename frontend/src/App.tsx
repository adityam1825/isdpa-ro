import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';

// Pages
import Dashboard from './pages/Dashboard';
import MissionSimulation from './pages/MissionSimulation';
import DataManagement from './pages/DataManagement';
import PriorityAnalysis from './pages/PriorityAnalysis';
import AutonomousDecisions from './pages/AutonomousDecisions';
import ResourceMonitoring from './pages/ResourceMonitoring';
import DownlinkScheduling from './pages/DownlinkScheduling';
import EmergencyEvents from './pages/EmergencyEvents';
import DynamicReplanning from './pages/DynamicReplanning';
import DecisionExplainability from './pages/DecisionExplainability';
import MissionReplay from './pages/MissionReplay';
import Benchmarking from './pages/Benchmarking';
import AuditLogs from './pages/AuditLogs';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="simulation" element={<MissionSimulation />} />
        <Route path="data" element={<DataManagement />} />
        <Route path="priority" element={<PriorityAnalysis />} />
        <Route path="decisions" element={<AutonomousDecisions />} />
        <Route path="resources" element={<ResourceMonitoring />} />
        <Route path="contacts" element={<DownlinkScheduling />} />
        <Route path="emergencies" element={<EmergencyEvents />} />
        <Route path="replanning" element={<DynamicReplanning />} />
        <Route path="explainability" element={<DecisionExplainability />} />
        <Route path="replay" element={<MissionReplay />} />
        <Route path="benchmarks" element={<Benchmarking />} />
        <Route path="audit" element={<AuditLogs />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
    </Routes>
  );
}
