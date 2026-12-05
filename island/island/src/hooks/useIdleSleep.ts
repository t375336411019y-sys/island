import { useCallback, useEffect, useRef } from "react";

/** rAF-цикл, который засыпает, когда step() вернул true (нет изменений). wake() будит его. */
export function useSleepingLoop(step: (t: number) => boolean) {
  const raf = useRef(0);
  const running = useRef(false);
  const stepRef = useRef(step);
  stepRef.current = step;

  const tick = useCallback((t: number) => {
    if (stepRef.current(t)) { running.current = false; return; } // сон: кадры больше не планируются
    raf.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => () => { cancelAnimationFrame(raf.current); running.current = false; }, []);

  return useCallback(() => {
    if (!running.current) { running.current = true; raf.current = requestAnimationFrame(tick); }
  }, [tick]);
}
