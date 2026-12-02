import { Navigate, Route, Routes } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { AppShell } from '../components/layout/AppShell';
import { RequireAuth } from './RequireAuth';
import DashboardPage from '../pages/DashboardPage';
import PlannerPage from '../pages/PlannerPage';
import FocusPage from '../pages/FocusPage';
import SettingsPage from '../pages/SettingsPage';
import SignInPage from '../pages/SignInPage';
import CoursesPage from '../pages/courses/CoursesPage';
import CourseIntakePage from '../pages/courses/CourseIntakePage';
import CourseWizardPage from '../pages/courses/CourseWizardPage';
import CourseDetailPage from '../pages/courses/CourseDetailPage';
import WebResearchPage from '../pages/WebResearchPage';

export function AppRoutes() {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="app-loading" role="status" aria-live="polite">
        <p>Loading LearnFlow…</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/signin" element={<SignInPage />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="courses" element={<CoursesPage />} />
        <Route path="courses/new" element={<CourseIntakePage />} />
        <Route path="courses/new/wizard" element={<CourseWizardPage />} />
        <Route path="courses/new/review" element={<CourseWizardPage />} />
        <Route path="courses/:courseId" element={<CourseDetailPage />} />
        <Route path="courses/:courseId/edit" element={<CourseWizardPage />} />
        <Route path="planner" element={<PlannerPage />} />
        <Route path="research" element={<WebResearchPage />} />
        <Route path="focus" element={<FocusPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
