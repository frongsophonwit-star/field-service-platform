import { safeStorageGet, safeStorageSet } from './safeStorage';

export interface ClientTicket {
  id: string;
  tenantId: string;
  siteCode: string;
  title: string;
  priority: 'NORMAL' | 'URGENT';
  status: 'OPEN' | 'IN_PROGRESS' | 'SIGNED_OFF';
  createdAt: string;
  signedBy?: string;
  signedAt?: string;
}

const KEY = 'tf_client_portal_tickets_v1';

export function getSiteTickets(tenantId: string, siteCode: string): ClientTicket[] {
  const all = safeStorageGet<ClientTicket[]>(KEY, []);
  return Array.isArray(all)
    ? all.filter((t) => t.tenantId === tenantId && t.siteCode === siteCode)
    : [];
}

export function createSiteTicket(
  input: Omit<ClientTicket, 'id' | 'status' | 'createdAt'>
): ClientTicket {
  const all = safeStorageGet<ClientTicket[]>(KEY, []);
  const item: ClientTicket = {
    ...input,
    id: 'TK-' + Date.now().toString(36).toUpperCase(),
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  };
  safeStorageSet(KEY, [item, ...(Array.isArray(all) ? all : [])]);
  return item;
}

export function signOffTicket(ticketId: string, signedBy: string) {
  const all = safeStorageGet<ClientTicket[]>(KEY, []);
  const next = (Array.isArray(all) ? all : []).map((t) =>
    t.id === ticketId
      ? { ...t, status: 'SIGNED_OFF' as const, signedBy, signedAt: new Date().toISOString() }
      : t
  );
  safeStorageSet(KEY, next);
}
