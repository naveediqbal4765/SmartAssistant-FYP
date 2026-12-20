import ToastMessage from '../../components/ui/ToastMessage';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import Button from '../../components/ui/Button';
import { createReminder } from '../reminders/reminderApi';

export default function TravelReminderForm({ journeyId, companionRequestId, destination }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [title, setTitle] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const submittingRef = useRef(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submittingRef.current) return;
    const scheduledAt = new Date(scheduledTime);
    if (!title.trim() || !(scheduledAt.getTime() > Date.now())) {
      setError('Enter a title and a future date and time.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      await createReminder({
        title: title.trim(),
        scheduledAt: scheduledAt.toISOString(),
        ...(journeyId ? { journeyId } : { companionRequestId })
      });
      setScheduledTime('');
      setOpen(false);
      setSaved(true);
    } catch (err) {
      setError(err.response?.data?.msg || 'Could not set travel reminder.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setSaved(false);
            setError('');
            setTitle(destination ? `Journey to ${destination}` : 'Travel reminder');
            setOpen(true);
          }}
        >
          <Bell size={14} /> Set reminder
        </Button>
        {saved && <ToastMessage variant="success">Reminder set.</ToastMessage>}
        {saved && <Link to="/reminders" className="text-sm font-semibold text-green-800 underline">View reminders</Link>}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-gray-200 p-3">
      <fieldset disabled={submitting} className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-gray-900">Travel reminder</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium text-gray-700">
            <span>Reminder title</span>
            <input type="text" required value={title} onChange={(event) => setTitle(event.target.value)} className="w-full rounded-lg border px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm font-medium text-gray-700">
            <span>Remind me at</span>
            <input type="datetime-local" required value={scheduledTime} onChange={(event) => setScheduledTime(event.target.value)} className="w-full rounded-lg border px-3 py-2" />
          </label>
        </div>
        <ToastMessage variant="error">{error}</ToastMessage>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" type="submit">{submitting ? 'Saving…' : 'Save reminder'}</Button>
          <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
