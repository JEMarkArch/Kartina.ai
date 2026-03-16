"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import type { ClientRole } from "@/lib/permissions";
import { canAccess, type Permission } from "@/lib/permissions";

export interface ClientInfo {
  id: string;
  name: string;
  slug: string;
  role: ClientRole;
}

interface ClientContextValue {
  clients: ClientInfo[];
  currentClient: ClientInfo | null;
  role: ClientRole;
  loading: boolean;
  switchClient: (clientId: string) => void;
  createClient: (name: string) => Promise<ClientInfo | null>;
  refreshClients: () => Promise<void>;
  can: (permission: Permission) => boolean;
}

const ClientCtx = createContext<ClientContextValue | null>(null);

const COOKIE_NAME = "kartina_client_id";

function setCookie(name: string, value: string, days = 365) {
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)};path=/;expires=${expires};SameSite=Lax`;
}

function getCookie(name: string): string | undefined {
  const match = document.cookie.match(
    new RegExp("(?:^|; )" + name + "=([^;]*)")
  );
  return match ? decodeURIComponent(match[1]) : undefined;
}

export function ClientProvider({
  children,
  initialClients,
  initialClientId,
}: {
  children: ReactNode;
  initialClients?: ClientInfo[];
  initialClientId?: string;
}) {
  const [clients, setClients] = useState<ClientInfo[]>(initialClients ?? []);
  const [currentId, setCurrentId] = useState<string | undefined>(
    initialClientId
  );
  const [loading, setLoading] = useState(!initialClients);

  const fetchClients = useCallback(async () => {
    try {
      const res = await fetch("/api/workspaces");
      if (!res.ok) return;
      const data = await res.json();
      const list: ClientInfo[] = (data.workspaces ?? []).map(
        (w: Record<string, unknown>) => ({
          id: w.id as string,
          name: w.name as string,
          slug: w.slug as string,
          role: w.role as ClientRole,
        })
      );
      setClients(list);
      if (!currentId && list.length > 0) {
        const cookieId = getCookie(COOKIE_NAME);
        const match = list.find((c) => c.id === cookieId);
        const id = match ? match.id : list[0].id;
        setCurrentId(id);
        setCookie(COOKIE_NAME, id);
      }
    } finally {
      setLoading(false);
    }
  }, [currentId]);

  useEffect(() => {
    if (!initialClients) {
      fetchClients();
    } else {
      if (!currentId && initialClients.length > 0) {
        const cookieId =
          typeof window !== "undefined" ? getCookie(COOKIE_NAME) : undefined;
        const match = initialClients.find((c) => c.id === cookieId);
        const id = match ? match.id : initialClients[0].id;
        setCurrentId(id);
        if (typeof window !== "undefined") setCookie(COOKIE_NAME, id);
      }
      setLoading(false);
    }
  }, [initialClients, currentId, fetchClients]);

  const currentClient = clients.find((c) => c.id === currentId) ?? null;
  const role: ClientRole = currentClient?.role ?? "viewer";

  function switchClient(clientId: string) {
    setCurrentId(clientId);
    setCookie(COOKIE_NAME, clientId);
    window.location.reload();
  }

  async function createClient(name: string): Promise<ClientInfo | null> {
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const ws = data.workspace;
    const newClient: ClientInfo = {
      id: ws.id,
      name: ws.name,
      slug: ws.slug,
      role: "admin",
    };
    setClients((prev) => [...prev, newClient]);
    switchClient(ws.id);
    return newClient;
  }

  return (
    <ClientCtx.Provider
      value={{
        clients,
        currentClient,
        role,
        loading,
        switchClient,
        createClient,
        refreshClients: fetchClients,
        can: (permission: Permission) => canAccess(role, permission),
      }}
    >
      {children}
    </ClientCtx.Provider>
  );
}

export function useClient(): ClientContextValue {
  const ctx = useContext(ClientCtx);
  if (!ctx) {
    throw new Error("useClient must be used within <ClientProvider>");
  }
  return ctx;
}
