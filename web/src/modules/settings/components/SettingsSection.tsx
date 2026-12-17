import type { ReactNode } from "react";

export function Feedback({ error, notice }: { error: string; notice: string }) {
  return <>{error && <p role="alert" className="error mt-4">{error}</p>}{notice && <p role="status" className="mt-4 text-xs text-mint">{notice}</p>}</>;
}

export function Section({ title, description, children, id }: { title: string; description: string; children: ReactNode; id?: string }) {
  return <section id={id} className="settings-card scroll-mt-6"><h2>{title}</h2><p>{description}</p>{children}</section>;
}
