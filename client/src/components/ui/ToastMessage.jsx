import { useEffect } from 'react';
import { useToast } from './toastContext';

export default function ToastMessage({ variant = 'info', title, children }) {
  const notify = useToast();

  useEffect(() => {
    if (children || title) notify({ variant, title, message: children });
  }, [children, notify, title, variant]);

  return null;
}
