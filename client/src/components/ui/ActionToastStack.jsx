import { useContext } from 'react';
import { createPortal } from 'react-dom';
import { ToastContext } from './toastContext';

export default function ActionToastStack({ children }) {
  const { actionRegion } = useContext(ToastContext);
  return actionRegion && createPortal(
    <div className="pointer-events-auto flex flex-col gap-3 empty:hidden">{children}</div>,
    actionRegion
  );
}
