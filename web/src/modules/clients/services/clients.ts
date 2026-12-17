import { api } from "@/shared/services/api";

export type Client = { clientId: number; name: string; apiKey: string; tier: string; rateLimit: number; windowSeconds: number; algorithm: string };
export type ClientInput = Omit<Client, "clientId" | "apiKey">;

export function listClients(signal?: AbortSignal) {
  return api<Client[]>("/api/clients", { signal });
}

export function registerClient(body: ClientInput) {
  return api<Client>("/api/clients", { method: "POST", body });
}

export function updateClient(id: number, body: Partial<ClientInput>) {
  return api<Client>(`/api/clients/${id}`, { method: "PATCH", body });
}

export function removeClient(id: number) {
  return api<void>(`/api/clients/${id}`, { method: "DELETE" });
}
