import type { Client } from "../../database/types/documents.js";

type Policy = Pick<Client, "rateLimit" | "windowSeconds" | "algorithm">;

export function policyUpdate(changes: Partial<Policy>) {
  const fields = Object.entries(changes).map(([key, value]) => [key, { $literal: value }]);
  const policyChanges = (["rateLimit", "windowSeconds", "algorithm"] as const)
    .filter(key => changes[key] !== undefined)
    .map(key => ({ $ne: ["$" + key, changes[key]] }));
  const revision = policyChanges.length
    ? { $cond: [{ $or: policyChanges }, { $add: ["$revision", 1] }, "$revision"] }
    : "$revision";
  return { ...Object.fromEntries(fields), revision };
}
