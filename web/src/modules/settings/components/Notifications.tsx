import { useState } from "react";
import { useAuth } from "@/modules/auth/hooks/useAuth";
import type { Admin } from "@/modules/auth/services/session";
import { BellToggle } from "./BellToggle";
import { useAction } from "../hooks/useAction";
import { savePreferences } from "../services/account";
import { Section, Feedback } from "./SettingsSection";

export function Notifications({ admin }: { admin: Admin }) {
  const { setAdmin } = useAuth();
  const [preferences, setPreferences] = useState(admin.notifications);
  const action = useAction();
  return <Section id="notifications" title="Notifications" description="Choose what you want to hear about."><form onSubmit={e => { e.preventDefault(); action.run(async () => { const result = await savePreferences(preferences); setAdmin(result.admin); }, "Preferences saved."); }}>
    <fieldset disabled={action.busy} aria-busy={action.busy} className="divide-y divide-line">{[{ key: "trafficAlerts", label: "Traffic alerts", detail: "Show a dashboard notice when new requests are blocked." }, { key: "securityAlerts", label: "Account security emails", detail: "Preference for future account and sign-in updates." }, { key: "productUpdates", label: "Product updates", detail: "Optional news and project updates by email." }].map(item => <div key={item.key} className="flex flex-col sm:flex-row items-start justify-between gap-4 py-4 first:pt-0"><span><span className="block text-sm font-medium">{item.label}</span><span className="block mt-1 text-xs leading-relaxed text-muted">{item.detail}</span></span><BellToggle label={item.label} disabled={action.busy} checked={preferences[item.key as keyof typeof preferences]} onChange={checked => setPreferences({ ...preferences, [item.key]: checked })} /></div>)}</fieldset>
    <p className="mt-3 mb-5 text-[11px] leading-relaxed text-muted">Email preferences are saved, but this personal project has no email delivery connected.</p><button className="btn" disabled={action.busy}>{action.busy ? "Saving…" : "Save preferences"}</button><Feedback {...action} />
  </form></Section>;
}
