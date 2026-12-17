import { useCallback, useEffect, useRef, useState } from 'react';

export function useSpringClose(onClose: () => void, delayMs = 160) {
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      onCloseRef.current();
    }, delayMs);
  }, [closing, delayMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  return {
    closing,
    handleClose,
    backdropClass: closing ? 'animate-modal-backdrop-out pointer-events-none' : 'animate-modal-backdrop-in',
    panelClass: closing ? 'animate-modal-spring-out' : 'animate-modal-spring-in',
  };
}
