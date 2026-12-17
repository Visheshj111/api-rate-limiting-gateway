import { createHash } from "node:crypto";
import { httpError } from "../../../lib/errors.js";

const ranges = new Map<string, { compromised: Set<string>; expiresAt: number }>();
const cacheTtl = 15 * 60 * 1000;
const maxRanges = 500;

async function compromisedSuffixes(prefix: string, request: typeof fetch) {
  const cached = request === fetch ? ranges.get(prefix) : undefined;
  if (cached && cached.expiresAt > Date.now()) return cached.compromised;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await request(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { "Add-Padding": "true", "User-Agent": "API Rate Limiting Gateway" }, signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) continue;
      const rows = (await response.text()).trim().split(/\r?\n/);
      if (rows.some(row => !/^[A-F0-9]{35}:\d+$/i.test(row))) continue;
      const compromised = new Set<string>();
      for (const row of rows) {
        const [suffix, count] = row.split(":");
        if (Number(count) > 0) compromised.add(suffix.toUpperCase());
      }
      if (request === fetch) {
        if (ranges.size >= maxRanges) ranges.delete(ranges.keys().next().value!);
        ranges.set(prefix, { compromised, expiresAt: Date.now() + cacheTtl });
      }
      return compromised;
    } catch {
      continue;
    }
  }
  throw httpError(503, "Password safety check is unavailable. Please try again shortly.");
}

export async function checkPassword(password: string, request = fetch) {
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  const compromised = await compromisedSuffixes(hash.slice(0, 5), request);
  if (compromised.has(hash.slice(5)))
    throw httpError(400, "This password appears in a known data breach. Choose a different one.");
}
