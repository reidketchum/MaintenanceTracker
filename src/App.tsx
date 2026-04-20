import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import ProductionLinePage from './components/ProductionLinePage';
import SummaryDetailsPage from './components/SummaryDetailsPage';
import WorkOrderManagementPage from './components/WorkOrderManagementPage';
import LoginPage from './components/LoginPage';
import MyWorkPage from './components/MyWorkPage';
import AdminPage from './components/AdminPage';
import PlannedMaintenancePage from './components/PlannedMaintenancePage';
import Header from './components/Header';

function App() {
  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="container mx-auto px-4 py-6">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/line/:lineId" element={<ProductionLinePage />} />
          <Route path="/summary/:type" element={<SummaryDetailsPage />}>
            <Route path=":timeframe" element={<SummaryDetailsPage />} />
          </Route>
          <Route path="/work-orders" element={<WorkOrderManagementPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/my-work" element={<MyWorkPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/planned-maintenance" element={<PlannedMaintenancePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}

export default App;