import { useRef, useState } from "react";
import type { Session } from "../../../packages/domain";
import { api, queries } from "./api";
export function useWrite(s: Session) {
  const [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false);
  const attempt = useRef({ data: "", key: "" });
  async function write(
    path: string,
    body: unknown,
    method = "POST",
    version?: number,
  ) {
    const data = JSON.stringify([path, body, method, version]);
    if (attempt.current.data !== data)
      attempt.current = { data, key: crypto.randomUUID() };
    setBusy(true);
    setError(null);
    try {
      const receipt = await api<{ id: string; version: number }>(
        path,
        s,
        body,
        method,
        version,
        attempt.current.key,
      );
      attempt.current.data = "";
      await queries.invalidateQueries();
      return receipt;
    } catch (err) {
      setError(err);
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { write, busy, error };
}
