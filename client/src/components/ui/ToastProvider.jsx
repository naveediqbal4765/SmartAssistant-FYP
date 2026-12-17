import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import StatusToast from './StatusToast';
import { ToastContext } from './toastContext';

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [actionRegion, setActionRegion] = useState(null);
  const nextId = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(({ variant = 'info', title, message }) => {
    if (!title && !message) return;
    const toast = { id: ++nextId.current, variant, title, message };
    setToasts((current) => {
      if (current.some((item) => item.variant === variant && item.title === title && item.message === message)) {
        return current;
      }
      return [...current, toast];
    });
  }, []);

  const context = useMemo(() => ({ actionRegion, notify }), [actionRegion, notify]);

  return (
    <ToastContext.Provider value={context}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed inset-x-4 top-4 z-[1100] flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-y-auto sm:left-auto sm:w-96" aria-label="Notifications">
          <div ref={setActionRegion} className="flex flex-col gap-3 empty:hidden" />
          {toasts.map((toast) => <StatusToast key={toast.id} toast={toast} onDismiss={dismiss} />)}
        </div>,
        document.body
      )}
    </ToastContext.Provider>
  );
}
