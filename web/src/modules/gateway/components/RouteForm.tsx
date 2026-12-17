import { useId, useState } from "react";
import { NumberEntry } from "@/shared/ui/NumberEntry";
import { Icon } from "@/shared/ui/Icon";
import { createRoute, updateRoute, type Route } from "../services/routes";

export const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Couldn’t save the route. Please try again.";

const editableFields = [
  "name",
  "upstreamUrl",
  "method",
  "rateLimit",
  "windowSeconds",
  "algorithm",
  "timeoutMs",
] as const;

export function RouteForm({
  route,
  origins,
  onCancel,
  onSaved,
}: {
  route?: Route;
  origins: string[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const slugId = useId();
  const [initialForm] = useState(() => ({
    name: route?.name ?? "",
    slug: route?.slug ?? "",
    upstreamUrl: route?.upstreamUrl ?? (origins[0] ? origins[0] + "/" : ""),
    method: route?.method ?? "ANY",
    rateLimit: route?.rateLimit ?? 30,
    windowSeconds: route?.windowSeconds ?? 60,
    algorithm: route?.algorithm ?? "sliding_window",
    timeoutMs: route?.timeoutMs ?? 5000,
  }));
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (route) {
        const changedFields = editableFields.filter(
          (field) => form[field] !== initialForm[field],
        );
        if (changedFields.length) {
          const patch = Object.fromEntries(
            changedFields.map((field) => [field, form[field]]),
          );
          await updateRoute(route.routeId, patch);
        }
      } else {
        await createRoute(form);
      }
      onSaved();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="panel p-5 sm:p-6 mb-5">
      <div className="section-head mb-5">
        <div>
          <h2>{route ? "Edit route" : "Connect a service"}</h2>
          <p>The destination must belong to an operator-approved origin.</p>
        </div>
        <button
          type="button"
          className="btn !text-xs"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
      <fieldset
        disabled={busy}
        className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        <label>
          <span className="field-label">Route name</span>
          <input
            autoFocus
            className="field"
            required
            maxLength={100}
            placeholder="Orders API"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <div>
          <label htmlFor={slugId} className="field-label">
            Gateway slug
          </label>
          <input
            id={slugId}
            aria-describedby={slugId + "-hint"}
            className="field num"
            required
            minLength={2}
            maxLength={64}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="orders"
            readOnly={!!route}
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
          />
          <p id={slugId + "-hint"} className="mt-1 text-[10px] text-muted">
            {route
              ? "The public path stays the same when you edit."
              : "Unique across this gateway. Lowercase letters, numbers, and hyphens."}
          </p>
        </div>
        <label>
          <span className="field-label">Upstream URL</span>
          <input
            className="field"
            type="url"
            required
            maxLength={1000}
            list="gateway-origins"
            value={form.upstreamUrl}
            onChange={(e) => setForm({ ...form, upstreamUrl: e.target.value })}
          />
          <datalist id="gateway-origins">
            {origins.map((origin) => (
              <option key={origin} value={`${origin}/`} />
            ))}
          </datalist>
        </label>
        <label>
          <span className="field-label">HTTP method</span>
          <select
            className="field"
            value={form.method}
            onChange={(e) => setForm({ ...form, method: e.target.value })}
          >
            {["ANY", "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].map(
              (method) => (
                <option key={method}>{method}</option>
              ),
            )}
          </select>
        </label>
        <div>
          <span className="field-label">Route request limit</span>
          <NumberEntry
            label="Route request limit"
            value={form.rateLimit}
            onChange={(rateLimit) => setForm({ ...form, rateLimit })}
          />
        </div>
        <div>
          <span className="field-label">Route window in seconds</span>
          <NumberEntry
            label="Route window in seconds"
            value={form.windowSeconds}
            onChange={(windowSeconds) => setForm({ ...form, windowSeconds })}
          />
        </div>
        <label>
          <span className="field-label">Route algorithm</span>
          <select
            className="field"
            value={form.algorithm}
            onChange={(e) => setForm({ ...form, algorithm: e.target.value })}
          >
            <option value="sliding_window">Sliding window</option>
            <option value="token_bucket">Token bucket</option>
          </select>
        </label>
        <label>
          <span className="field-label">Timeout in milliseconds</span>
          <input
            className="field num"
            type="number"
            required
            min={100}
            max={20000}
            value={form.timeoutMs}
            onChange={(e) =>
              setForm({ ...form, timeoutMs: Number(e.target.value) })
            }
          />
        </label>
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : route ? "Save route" : "Create route"}
          <Icon name="arrow" size={14} />
        </button>
        {error && (
          <span role="alert" className="text-rose text-xs">
            {error}
          </span>
        )}
      </div>
    </form>
  );
}
