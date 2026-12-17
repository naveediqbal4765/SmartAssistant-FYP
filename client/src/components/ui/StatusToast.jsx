import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import StatusAlert from './StatusAlert';

export default function StatusToast({ toast, onDismiss }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (hovered || focused) return undefined;
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.variant === 'error' ? 9000 : 6000);
    return () => window.clearTimeout(timer);
  }, [focused, hovered, onDismiss, toast.id, toast.variant]);

  return (
    <div className="pointer-events-auto" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <StatusAlert variant={toast.variant} className="motion-modal-in flex gap-2 shadow-lg" flush>
        <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
          <div className="min-w-0" role={toast.variant === 'error' ? 'alert' : 'status'}>
            {toast.title && <p className="font-semibold">{toast.title}</p>}
            {toast.message && <p className="whitespace-pre-line break-words text-sm">{toast.message}</p>}
          </div>
          <button type="button" onClick={() => onDismiss(toast.id)} className="shrink-0 rounded-md p-1 hover:bg-black/5" aria-label="Dismiss notification">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </StatusAlert>
    </div>
  );
}
