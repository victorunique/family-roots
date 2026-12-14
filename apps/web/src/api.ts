import { QueryClient } from "@tanstack/react-query";
import type {
  Meta,
  ApiSuccess,
  ApiError,
  Session,
} from "../../../packages/domain";
export const queries = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 60000 } },
});
export class Failure extends Error {
  constructor(
    public code: string,
    public delay = 0,
  ) {
    super(code);
  }
}
let requests = new AbortController();
export function requestSignal() {
  return requests.signal;
}
export function reset() {
  requests.abort();
  requests = new AbortController();
  queries.clear();
}
export async function api<T>(
  path: string,
  session?: Session,
  body?: unknown,
  method = body ? "POST" : "GET",
  version?: number,
  key?: string,
  meta?: Meta,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body)
    headers["Content-Type"] =
      body instanceof Blob ? body.type : "application/json";
  if (session) headers["X-CSRF-Token"] = session.csrfToken;
  if (version) headers["If-Match"] = '"v' + version + '"';
  if (key) headers["Idempotency-Key"] = key;
  const signal = requests.signal;
  try {
    const response = await fetch("/api/v1/" + path, {
      method,
      headers,
      body: body instanceof Blob ? body : body ? JSON.stringify(body) : null,
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (!response.ok) {
      const { error } = (await response.json()) as ApiError;
      if (
        response.status === 401 &&
        error.code !== "INVALID_CREDENTIALS" &&
        session
      )
        window.dispatchEvent(new Event("expired"));
      throw new Failure(
        error.code,
        Number(response.headers.get("Retry-After")),
      );
    }
    if (response.status === 204) return undefined as T;
    const payload = (await response.json()) as ApiSuccess<T>;
    if (meta) Object.assign(meta, payload.meta);
    return payload.data;
  } catch (err) {
    if (err instanceof Failure || signal.aborted) throw err;
    throw new Failure(key ? "RESULT_UNKNOWN" : "OFFLINE");
  }
}
export function safePath(path: string) {
  return /^\/(?:admin(?:\/(?:setup|settings|data(?:\/(?:export|import(?:\/[a-f0-9-]+)?))?|audit|trash|maintenance|records|kinship|relationships|events|stories|media|transfer|people\/(?:new|[a-f0-9-]+\/edit)))?|people(?:\/[a-f0-9-]+)?|tree(?:\/print)?|relationships|memories|stories(?:\/[a-f0-9-]+)?|events)?$/.test(
    path,
  )
    ? path
    : "/";
}
