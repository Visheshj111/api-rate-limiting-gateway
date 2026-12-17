import type { NextRequest } from "next/server";
import { forwardApiRequest } from "@/shared/services/forwardApiRequest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  return forwardApiRequest(request, path);
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };
