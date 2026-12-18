import type { LoginResponse } from "../types/dto";

export function createSessionStore() {
  let session: LoginResponse | null = null;
  let expiryRevision = 0;
  const listeners = new Set<() => void>();
  return {
    getSession: () => session,
    getExpiryRevision: () => expiryRevision,
    setSession(next: LoginResponse | null, expired = false) {
      if (expired) expiryRevision++;
      session = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    pendingRefresh: null as {
      session: LoginResponse;
      promise: Promise<LoginResponse>;
    } | null,
  };
}
