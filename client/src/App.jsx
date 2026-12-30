import { useState, useEffect, useLayoutEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import TaskRequests from './pages/TaskRequests';
import Profile from './pages/Profile';
import VolunteerProfileView from './pages/VolunteerProfileView';
import ForgotPassword from './pages/ForgotPassword';
import SocialLoginHandler from './pages/SocialLoginHandler';
import PrivacySettings from './pages/PrivacySettings';
import ActivityLogs from './pages/ActivityLogs';
import CallRemindersPage from './pages/CallRemindersPage';
import CommunicationHub from './features/communication/CommunicationHub';
import ChatPage from './features/communication/chat/pages/ChatPage';
import GroupPage from './features/communication/groups/GroupPage';
import GroupCallInviteHandler from './features/communication/groups/GroupCallInviteHandler';
import CallsPage from './features/communication/calls/CallsPage';
import MedicationPage from './features/health/medications/MedicationPage';
import HealthVaultPage from './features/health/vault/HealthVaultPage';
import AppointmentPage from './features/health/appointments/AppointmentPage';
import TelemetryDashboard from './features/health/telemetry/TelemetryDashboard';
import DrugInteractionPage from './features/health/interactions/DrugInteractionPage';
import WellnessDashboard from './features/wellness-rehab/pages/WellnessDashboard';
import ExerciseLibraryPage from './features/wellness-rehab/pages/ExerciseLibraryPage';
import ActiveSessionPage from './features/wellness-rehab/pages/ActiveSessionPage';
import NutritionPage from './features/wellness-rehab/pages/NutritionPage';
import TravelAssistance from './features/travel/TravelAssistance';
import JourneyTrackingProvider from './features/travel/JourneyTrackingProvider';
import CommunityRidesPage from './features/travel/CommunityRidesPage';
import CaregiverJourneyTracker from './features/travel/CaregiverJourneyTracker';
import CommunityHub from './features/community/CommunityHub';
import ForumsPage from './features/community/forums/ForumsPage';
import ForumDetailPage from './features/community/forums/ForumDetailPage';
import EventsPage from './features/community/events/EventsPage';
import ActivitiesPage from './features/community/activities/ActivitiesPage';
import AnnouncementsPage from './features/community/announcements/AnnouncementsPage';
import AutoReplySettingsPage from './features/community/autoreply/AutoReplySettingsPage';
import AdaptiveAssistanceProvider from './features/adaptive-assistance/core/AdaptiveAssistanceProvider';
import AdaptiveGlobalDock from './features/adaptive-assistance/components/AdaptiveGlobalDock';
import AdaptiveAssistanceHub from './features/adaptive-assistance/pages/AdaptiveAssistanceHub';
import AccessibilitySettingsPage from './features/adaptive-assistance/pages/AccessibilitySettingsPage';
import VoiceCommandsPage from './features/adaptive-assistance/pages/VoiceCommandsPage';
import ScreenReaderPage from './features/adaptive-assistance/pages/ScreenReaderPage';
import GestureControlPage from './features/adaptive-assistance/pages/GestureControlPage';
import ObjectIdentifierPage from './features/adaptive-assistance/pages/ObjectIdentifierPage';
import CaregiverAdaptivePage from './features/adaptive-assistance/pages/CaregiverAdaptivePage';
import VolunteerBriefingsPage from './features/adaptive-assistance/pages/VolunteerBriefingsPage';
import EmergencyGuidePage from './features/emergency/EmergencyGuidePage';
import HelpSeniorsPage from './features/volunteer/HelpSeniorsPage';
import ImpactStatsPage from './features/volunteer/ImpactStatsPage';
import { disconnectChatSocket, getChatSocket } from './features/communication/chat/services/socket';
import { CallStateProvider } from './features/communication/calls/CallStateContext';
import GlobalCallHandler from './features/communication/calls/GlobalCallHandler';
import { NotificationProvider, useNotificationState } from './features/communication/notifications/NotificationContext';
import AutoNotificationConsumer from './features/communication/notifications/AutoNotificationConsumer';
import GlobalSeniorReminderPopups from './features/health/reminders/GlobalSeniorReminderPopups';
import ActionableTaskNotifications from './features/tasks/ActionableTaskNotifications';
import SosButton from './features/emergency/SosButton';
import ActionableEmergencyNotifications from './features/emergency/ActionableEmergencyNotifications';
import CaregiverEmergencyNotifications from './features/emergency/CaregiverEmergencyNotifications';
import AppShell from './components/layout/AppShell';
import { GlobalDialogProvider } from './components/ui/GlobalDialogProvider';
import ToastProvider from './components/ui/ToastProvider';

function ScrollToTopOnRouteChange() {
  const location = useLocation();

  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname, location.search]);

  return null;
}

function AuthenticatedGlobalOverlays({ userRole }) {
  const notificationState = useNotificationState();
  const isSenior = userRole === 'elder' || userRole === 'senior';

  useEffect(() => {
    const socket = getChatSocket();
    const handleVisibilityChange = () => {
      socket.emit(
        document.visibilityState === 'hidden' ? 'user:presence:inactive' : 'user:presence:active'
      );
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  return (
    <>
      <GlobalSeniorReminderPopups
        enabled={isSenior}
        scheduledReminderPopups={notificationState.reminderPopups}
        onDismissScheduledReminder={notificationState.markRead}
      />
      <ActionableTaskNotifications notificationState={notificationState} />
      <AutoNotificationConsumer notificationState={notificationState} />
      <CallStateProvider>
        <GlobalCallHandler />
      </CallStateProvider>
      <GroupCallInviteHandler />
      <SosButton enabled={isSenior} />
      <ActionableEmergencyNotifications
        notificationState={notificationState}
        enabled={userRole === 'volunteer'}
      />
      <CaregiverEmergencyNotifications
        notificationState={notificationState}
        enabled={userRole === 'caregiver'}
      />
      <AdaptiveGlobalDock />
    </>
  );
}

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [logoutTransitioning, setLogoutTransitioning] = useState(false);

  // Check authentication function
  const checkAuth = () => {
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');
    
    console.log('🔐 Auth Check - Token:', !!token, 'User:', !!user);
    
    if (token && user) {
      try {
        const userData = JSON.parse(user);
        setIsAuthenticated(true);
        setUserRole(userData.role);
        return true;
      } catch (e) {
        console.error("Error parsing user data", e);
      }
    }
    
    setIsAuthenticated(false);
    setUserRole(null);
    return false;
  };

  useEffect(() => {
    checkAuth();
    
    // Listen for localStorage changes (for account deletion)
    const handleStorageChange = (e) => {
      if (e.key === 'token' || e.key === 'user') {
        console.log('🔄 Storage changed, rechecking auth...');
        checkAuth();
      }
    };
    
    window.addEventListener('storage', handleStorageChange);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const handleLogin = (user) => {
    console.log('📝 User logged in:', user?.email);
    sessionStorage.setItem('navigation:authEntry', 'true');
    setLogoutTransitioning(false);
    setIsAuthenticated(true);
    setUserRole(user?.role);
  };

  const handleLogout = () => {
    if (logoutTransitioning) return;

    console.log('🚪 User logged out');
    setLogoutTransitioning(true);

    setTimeout(() => {
      disconnectChatSocket();
      setIsAuthenticated(false);
      setUserRole(null);
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      setLogoutTransitioning(false);
    }, 240);
  };

  // Protected Route wrapper component
  const PrivateRoute = ({ children }) => {
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');
    
    if (!token || !user) {
      console.log('🔒 Protected route - redirecting to login');
      return <Navigate to="/login" />;
    }
    return (
      <AppShell role={userRole} onLogout={handleLogout} exiting={logoutTransitioning}>
        {children}
      </AppShell>
    );
  };

  const hasStoredSession = Boolean(localStorage.getItem('token') && localStorage.getItem('user'));
  const shouldUseAuthenticatedProviders = isAuthenticated || hasStoredSession;

  const appRoutes = (
    <Routes>
          {/* Public Routes */}
          <Route 
            path="/login" 
            element={isAuthenticated ? <Navigate to="/dashboard" /> : <Login onLogin={handleLogin} />} 
          />
          <Route 
            path="/forgot-password" 
            element={<ForgotPassword />} 
          />
          
          {/* Protected Routes */}
          <Route 
            path="/dashboard" 
            element={
              <PrivateRoute>
                <Dashboard role={userRole} />
              </PrivateRoute>
            } 
          />
          
          <Route 
            path="/profile" 
            element={
              <PrivateRoute>
                <Profile />
              </PrivateRoute>
            } 
          />

          <Route
            path="/profile/:profileUserId"
            element={
              <PrivateRoute>
                <Profile />
              </PrivateRoute>
            }
          />

          <Route
            path="/volunteers/:volunteerId"
            element={
              <PrivateRoute>
                <VolunteerProfileView />
              </PrivateRoute>
            }
          />
          
          <Route 
            path="/task-request" 
            element={<Navigate to="/task-requests" />} 
          />
          
          <Route 
            path="/request-help" 
            element={<Navigate to="/task-requests" />} 
          />
          
          <Route 
            path="/my-requests" 
            element={<Navigate to="/task-requests" />} 
          />

          <Route 
            path="/task-requests" 
            element={
              <PrivateRoute>
                <TaskRequests />
              </PrivateRoute>
            } 
          />
          
          <Route 
            path="/documents" 
            element={<Navigate to="/health/vault" />}
          />

          <Route
            path="/privacy"
            element={
              <PrivateRoute>
                <PrivacySettings />
              </PrivateRoute>
            }
          />

          <Route
            path="/activity-logs"
            element={
              <PrivateRoute>
                <ActivityLogs />
              </PrivateRoute>
            }
          />

          <Route
            path="/reminders"
            element={
              <PrivateRoute>
                <CallRemindersPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/communication"
            element={
              <PrivateRoute>
                <CommunicationHub />
              </PrivateRoute>
            }
          />

          <Route
            path="/community"
            element={
              <PrivateRoute>
                <CommunityHub />
              </PrivateRoute>
            }
          />

          <Route
            path="/community/forums"
            element={
              <PrivateRoute>
                <ForumsPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/community/forums/:forumId"
            element={
              <PrivateRoute>
                <ForumDetailPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/community/events"
            element={
              <PrivateRoute>
                <EventsPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/community/activities"
            element={
              <PrivateRoute>
                <ActivitiesPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/community/announcements"
            element={
              <PrivateRoute>
                <AnnouncementsPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/community/autoreply"
            element={
              <PrivateRoute>
                <AutoReplySettingsPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/calls"
            element={
              <PrivateRoute>
                <CallsPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/chat"
            element={
              <PrivateRoute>
                <ChatPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/chat/:conversationId"
            element={
              <PrivateRoute>
                <ChatPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/groups"
            element={
              <PrivateRoute>
                <GroupPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/groups/:groupId"
            element={
              <PrivateRoute>
                <GroupPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/health/medications"
            element={
              <PrivateRoute>
                <MedicationPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/health/vault"
            element={
              <PrivateRoute>
                <HealthVaultPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/health/vault/:targetUserId"
            element={
              <PrivateRoute>
                <HealthVaultPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/health/appointments"
            element={
              <PrivateRoute>
                <AppointmentPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/health/telemetry"
            element={
              <PrivateRoute>
                <TelemetryDashboard />
              </PrivateRoute>
            }
          />

          <Route
            path="/health/interactions"
            element={
              <PrivateRoute>
                <DrugInteractionPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/wellness"
            element={
              <PrivateRoute>
                <WellnessDashboard />
              </PrivateRoute>
            }
          />

          <Route
            path="/wellness/library"
            element={
              <PrivateRoute>
                <ExerciseLibraryPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/wellness/session/active"
            element={
              <PrivateRoute>
                <ActiveSessionPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/wellness/nutrition"
            element={
              <PrivateRoute>
                <NutritionPage />
              </PrivateRoute>
            }
          />

          <Route
            path="/travel"
            element={
              <PrivateRoute>
                <TravelAssistance canRequestCompanion={userRole === 'elder'} />
              </PrivateRoute>
            }
          />

          <Route
            path="/rides"
            element={
              <PrivateRoute>
                <CommunityRidesPage role={userRole} />
              </PrivateRoute>
            }
          />

          <Route
            path="/caregiver/journey"
            element={
              <PrivateRoute>
                <CaregiverJourneyTracker />
              </PrivateRoute>
            }
          />

          <Route
            path="/adaptive"
            element={
              <PrivateRoute>
                <AdaptiveAssistanceHub />
              </PrivateRoute>
            }
          />
          <Route
            path="/adaptive/accessibility"
            element={
              <PrivateRoute>
                <AccessibilitySettingsPage />
              </PrivateRoute>
            }
          />
          <Route
            path="/adaptive/voice"
            element={
              <PrivateRoute>
                <VoiceCommandsPage />
              </PrivateRoute>
            }
          />
          <Route
            path="/adaptive/reader"
            element={
              <PrivateRoute>
                <ScreenReaderPage />
              </PrivateRoute>
            }
          />
          <Route
            path="/adaptive/gestures"
            element={
              <PrivateRoute>
                <GestureControlPage />
              </PrivateRoute>
            }
          />
          <Route
            path="/adaptive/vision"
            element={
              <PrivateRoute>
                <ObjectIdentifierPage />
              </PrivateRoute>
            }
          />
          <Route
            path="/adaptive/caregiver"
            element={
              <PrivateRoute>
                <CaregiverAdaptivePage />
              </PrivateRoute>
            }
          />
          <Route
            path="/adaptive/briefings"
            element={
              <PrivateRoute>
                <VolunteerBriefingsPage />
              </PrivateRoute>
            }
          />
          <Route
            path="/emergency/guide"
            element={
              <PrivateRoute>
                <EmergencyGuidePage />
              </PrivateRoute>
            }
          />
          <Route
            path="/volunteer/help-seniors"
            element={
              <PrivateRoute>
                <HelpSeniorsPage />
              </PrivateRoute>
            }
          />
          <Route
            path="/volunteer/impact"
            element={
              <PrivateRoute>
                <ImpactStatsPage />
              </PrivateRoute>
            }
          />
          
          <Route path="/social-login" element={<SocialLoginHandler onLogin={handleLogin} />} />
          

          {/* Default Route */}
          <Route path="/" element={<Navigate to="/login" />} />
    </Routes>
  );

  return (
    <Router>
      <ToastProvider>
        <GlobalDialogProvider>
          <ScrollToTopOnRouteChange />
          <div className={`min-h-screen bg-slate-50 ${isAuthenticated && ['elder', 'senior'].includes(userRole) ? 'senior-sos-layout' : ''}`}>
            {shouldUseAuthenticatedProviders ? (
              <NotificationProvider>
                <AdaptiveAssistanceProvider enabled={isAuthenticated} role={userRole}>
                  <JourneyTrackingProvider enabled={isAuthenticated && userRole === 'elder'}>
                    {appRoutes}
                    {isAuthenticated && <AuthenticatedGlobalOverlays userRole={userRole} />}
                  </JourneyTrackingProvider>
                </AdaptiveAssistanceProvider>
              </NotificationProvider>
            ) : (
              appRoutes
            )}
          </div>
        </GlobalDialogProvider>
      </ToastProvider>
    </Router>
  );
}

export default App;
