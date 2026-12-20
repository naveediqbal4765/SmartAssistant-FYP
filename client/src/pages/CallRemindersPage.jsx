import { useNavigate } from 'react-router-dom';
import CallReminderPanel from '../components/CallReminderPanel';
import FeaturePage from '../components/ui/FeaturePage';

export default function CallRemindersPage() {
  const navigate = useNavigate();

  return (
    <FeaturePage
      title="Reminders"
      description="Manage your upcoming call and travel reminders."
      backLabel="Back to Dashboard"
      onBack={() => navigate('/dashboard')}
    >
      <CallReminderPanel />
      <CallReminderPanel kind="travel" />
    </FeaturePage>
  );
}
