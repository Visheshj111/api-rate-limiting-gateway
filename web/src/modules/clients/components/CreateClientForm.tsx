import { useState } from "react";
import { Icon } from "@/shared/ui/Icon";
import { NumberEntry } from "@/shared/ui/NumberEntry";
import { registerClient } from "../services/clients";

export const tiers = ["free", "pro", "enterprise"];
export const algorithms = [{ value: "token_bucket", label: "Token bucket" }, { value: "sliding_window", label: "Sliding window" }];
export const message = (err: unknown) => err instanceof Error ? err.message : "Something went wrong. Please try again.";

export function CreateClientForm({ onCreated }: { onCreated: () => void }) {
  const [form, setForm] = useState({ name: "", tier: "free", rateLimit: 100, windowSeconds: 60, algorithm: "token_bucket" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await registerClient(form); onCreated(); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="panel p-6 mb-5 rise">
      <div className="section-head mb-5"><div><h2>Register an API consumer</h2><p>We’ll generate a unique API key for this client.</p></div></div>
      <fieldset disabled={busy} className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <label><span className="field-label">Client name</span><input autoFocus required maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="field" placeholder="e.g. Checkout service" /></label>
        <label><span className="field-label">Tier</span><select value={form.tier} onChange={e => setForm({ ...form, tier: e.target.value })} className="field capitalize">{tiers.map(t => <option key={t}>{t}</option>)}</select></label>
        <div><span className="field-label">Request limit</span><NumberEntry label="Request limit" value={form.rateLimit} onChange={rateLimit => setForm({ ...form, rateLimit })} /></div>
        <div><span className="field-label">Window in seconds</span><NumberEntry label="Window in seconds" value={form.windowSeconds} onChange={windowSeconds => setForm({ ...form, windowSeconds })} /></div>
        <label><span className="field-label">Algorithm</span><select value={form.algorithm} onChange={e => setForm({ ...form, algorithm: e.target.value })} className="field">{algorithms.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}</select></label>
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-4"><button disabled={busy} className="btn btn-primary">{busy ? "Registering…" : "Create client"}<Icon name="arrow" size={14} /></button>{error && <span role="alert" className="text-rose text-xs">{error}</span>}</div>
    </form>
  );
}
