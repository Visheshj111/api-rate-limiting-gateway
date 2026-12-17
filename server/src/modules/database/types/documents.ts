export interface Admin {
  adminId: number;
  name: string;
  username: string;
  email: string;
  passwordHash: string;
  phone: string;
  avatar: string | null;
  notifications: { securityAlerts: boolean; trafficAlerts: boolean; productUpdates: boolean };
  authVersion: number;
  createdAt: Date;
}

export interface Session {
  sessionId: string;
  adminId: number;
  remember: boolean;
  expiresAt: Date;
}

export type Algorithm = "token_bucket" | "sliding_window";

export interface Client {
  clientId: number;
  adminId: number;
  name: string;
  apiKey: string;
  apiKeyHash: string;
  tier: string;
  rateLimit: number;
  windowSeconds: number;
  algorithm: Algorithm;
  revision: number;
  createdAt: Date;
}

export interface GatewayRoute {
  routeId: number;
  adminId: number;
  name: string;
  slug: string;
  upstreamUrl: string;
  method: "ANY" | "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  rateLimit: number;
  windowSeconds: number;
  algorithm: Algorithm;
  timeoutMs: number;
  enabled: boolean;
  revision: number;
  createdAt: Date;
}

export interface RequestLog {
  logId: number;
  clientId: number;
  adminId?: number;
  endpoint: string;
  status: "allowed" | "blocked";
  algorithmUsed: Algorithm;
  routeId: number | null;
  responseStatus: number | null;
  durationMs: number | null;
  createdAt: Date;
}

export interface Job {
  jobId: number;
  clientId: number;
  adminId?: number;
  jobType: string;
  payload: Record<string, unknown> | null;
  status: "queued" | "processing" | "completed" | "failed";
  retryCount: number;
  createdAt: Date;
  completedAt: Date | null;
}

export interface Report {
  reportId: number;
  adminId: number;
  reportType: string;
  dateFrom: string;
  dateTo: string;
  generatedAt: Date;
}
