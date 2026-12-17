"use client";

import { usePathname } from "next/navigation";
import { Shell } from "@/shared/layout/Shell";
import { PageSkeleton } from "@/shared/ui/Skeleton";

export default function Loading() {
  const path = usePathname();
  const kind = path === "/clients" || path === "/activity" || path === "/jobs" ? "clients" : path === "/settings" || path === "/lab" ? "settings" : "dashboard";
  return <Shell><PageSkeleton kind={kind} /></Shell>;
}
