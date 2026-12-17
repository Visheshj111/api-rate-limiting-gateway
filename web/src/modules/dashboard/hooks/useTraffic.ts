import { useCallback, useEffect, useRef, useState } from "react";
import { getTraffic } from "../services/traffic";

export function useTraffic(adminId?: number) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Awaited<ReturnType<typeof getTraffic>> | null>(null);
  const [trafficAlert, setTrafficAlert] = useState(false);
  const [state, setState] = useState("Connecting");
  const [updated, setUpdated] = useState("");
  const lastBlocked = useRef<number | null>(null);
  const active = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    try {
      const result = await getTraffic(controller.signal);
      if (controller.signal.aborted) return;
      if (lastBlocked.current !== null && result.stats.blocked > lastBlocked.current) {
        setTrafficAlert(true);
      }
      lastBlocked.current = result.stats.blocked;
      setData(result);
      setState("Live updates");
      setUpdated(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } catch {
      if (!controller.signal.aborted) setState("Connection interrupted");
    } finally {
      if (active.current === controller) {
        active.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!adminId) return;
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, 2500);
    return () => {
      clearInterval(id);
      active.current?.abort();
      active.current = null;
    };
  }, [load, adminId]);

  return { loading, data, state, updated, trafficAlert, dismissAlert: () => setTrafficAlert(false), load };
}
