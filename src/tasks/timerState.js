import { createContext, useContext, useEffect, useState } from "react";
export const LONG_RUN_SECONDS = 10 * 3600; // П-32: a session running longer than 10 hours is highlighted, never stopped
const TimerContext = createContext({ timer: null, received: 0 });
export const TimerProvider = TimerContext.Provider;
export const useTimer = () => useContext(TimerContext);
export function elapsedNow(timer, received, now = Date.now()) {
  if (!timer) return 0;
  return Math.max(0, Number(timer.elapsed_seconds) || 0) + (timer.state === "running" ? Math.max(0, Math.floor((now - received) / 1000)) : 0);
}
export function useTick(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}
