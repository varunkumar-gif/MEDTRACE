import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CustomStethoscopeCursor } from './components/ui/CustomStethoscopeCursor';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { PatientDashboard } from './pages/patient/PatientDashboard';
import { PatientDocuments } from './pages/patient/PatientDocuments';
import { DocumentDetailPage } from './pages/patient/DocumentDetailPage';
import { PatientTimeline } from './pages/patient/PatientTimeline';
import { PatientDoctors } from './pages/patient/PatientDoctors';
import { PatientSharing } from './pages/patient/PatientSharing';
import { PatientAppointments } from './pages/patient/PatientAppointments';
import { PatientWorkspace } from './pages/patient/PatientWorkspace';
import { DoctorDashboard } from './pages/doctor/DoctorDashboard';
import { DoctorPatients } from './pages/doctor/DoctorPatients';
import { DoctorPatientRecord } from './pages/doctor/DoctorPatientRecord';
import { DoctorUpload } from './pages/doctor/DoctorUpload';
import { DoctorConflicts } from './pages/doctor/DoctorConflicts';
import { DoctorVerificationWorkspace } from './pages/doctor/DoctorVerificationWorkspace';
import { DoctorAppointments } from './pages/doctor/DoctorAppointments';
import { DoctorProfilePage } from './pages/doctor/DoctorProfile';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminDoctors } from './pages/admin/AdminDoctors';
import { UserRole } from './lib/types';

const ProtectedRoute: React.FC<{ role: UserRole; children: React.ReactNode }> = ({
  role,
  children,
}) => {
  const { user, loading, roleHomePath } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FB]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-teal-500 border-t-transparent" />
      </div>
    );
  }
  if (!user) return <Navigate to={`/auth?role=${role}`} replace />;
  if (user.role !== role) return <Navigate to={roleHomePath(user.role)} replace />;
  return <DashboardLayout>{children}</DashboardLayout>;
};

const AnimatedRoutes: React.FC = () => {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <Routes location={location} key={location.pathname}>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth" element={<AuthPage />} />

              {/* Patient Portal */}
              <Route
                path="/patient/dashboard"
                element={
                  <ProtectedRoute role="patient">
                    <PatientDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/patient/documents"
                element={
                  <ProtectedRoute role="patient">
                    <PatientDocuments />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/patient/documents/:documentId"
                element={
                  <ProtectedRoute role="patient">
                    <DocumentDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/patient/timeline"
                element={
                  <ProtectedRoute role="patient">
                    <PatientTimeline />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/patient/tools"
                element={
                  <ProtectedRoute role="patient">
                    <PatientWorkspace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/patient/doctors"
                element={
                  <ProtectedRoute role="patient">
                    <PatientDoctors />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/patient/sharing"
                element={
                  <ProtectedRoute role="patient">
                    <PatientSharing />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/patient/appointments"
                element={
                  <ProtectedRoute role="patient">
                    <PatientAppointments />
                  </ProtectedRoute>
                }
              />

              {/* Doctor Portal */}
              <Route
                path="/doctor/dashboard"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/patients"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorPatients />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/patients/:patientId"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorPatientRecord />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/documents/:documentId"
                element={
                  <ProtectedRoute role="doctor">
                    <DocumentDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/upload"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorUpload />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/conflicts"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorConflicts />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/verification"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorVerificationWorkspace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/appointments"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorAppointments />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/doctor/profile"
                element={
                  <ProtectedRoute role="doctor">
                    <DoctorProfilePage />
                  </ProtectedRoute>
                }
              />

              {/* Admin Portal */}
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedRoute role="admin">
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute role="admin">
                    <AdminUsers />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/doctors"
                element={
                  <ProtectedRoute role="admin">
                    <AdminDoctors />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AnimatePresence>
  );
};

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BrowserRouter>
          <CustomStethoscopeCursor />
          <AnimatedRoutes />
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  );
};

export default App;
