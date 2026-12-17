import { useState } from "react";
import { useAuth } from "@/modules/auth/hooks/useAuth";
import type { Admin } from "@/modules/auth/services/session";
import { PasswordField } from "@/modules/auth/components/PasswordField";
import { useAction } from "../hooks/useAction";
import { updateProfile } from "../services/account";
import { Section, Feedback } from "./SettingsSection";

export function Profile({ admin }: { admin: Admin }) {
  const { setAdmin } = useAuth();
  const [form, setForm] = useState({ name: admin.name, username: admin.username, email: admin.email, phone: admin.phone, avatar: admin.avatar });
  const [password, setPassword] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [processing, setProcessing] = useState(false);
  const action = useAction();
  async function photo(file?: File) {
    if (!file) return;
    setPhotoError(""); setProcessing(true);
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) throw new Error("Choose a PNG, JPEG, or WebP smaller than 2 MB.");
      const image = await createImageBitmap(file);
      try {
        const canvas = document.createElement("canvas"); canvas.width = canvas.height = 256;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image editing is unavailable in this browser.");
        const side = Math.min(image.width, image.height);
        context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
        setForm(f => ({ ...f, avatar: canvas.toDataURL("image/webp", .85) }));
      } finally { image.close(); }
    } catch (err) { setPhotoError(err instanceof Error ? err.message : "Couldn’t read that image."); }
    finally { setProcessing(false); }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    action.run(async () => {
      const result = await updateProfile(form, form.email.trim().toLowerCase() !== admin.email ? password : undefined);
      setAdmin(result.admin); setForm({ name: result.admin.name, username: result.admin.username, email: result.admin.email, phone: result.admin.phone, avatar: result.admin.avatar }); setPassword("");
    }, "Profile saved.");
  }
  return <Section title="Personal details" description="Make yourself at home. These details belong to your account."><form onSubmit={submit}>
    <fieldset disabled={action.busy || processing} aria-busy={action.busy || processing}>
      <div className="flex flex-wrap items-center gap-4 pb-6 mb-6 border-b border-line"><span className="client-avatar !w-16 !h-16 !rounded-full overflow-hidden !text-lg">{form.avatar ? <img src={form.avatar} alt="Profile preview" className="w-full h-full object-cover" /> : form.name.slice(0, 2).toUpperCase()}</span><div><label className="btn !text-xs cursor-pointer">{processing ? "Preparing photo…" : "Upload photo"}<input type="file" aria-label="Upload profile photo" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { photo(e.target.files?.[0]); e.target.value = ""; }} /></label>{form.avatar && <button type="button" onClick={() => setForm({ ...form, avatar: null })} className="ml-3 text-xs text-muted underline">Remove</button>}<p className="mt-2 text-[10px] text-muted">PNG, JPEG, or WebP · Up to 2 MB</p></div></div>
      {photoError && <p role="alert" className="error mb-5">{photoError}</p>}
      <div className="grid sm:grid-cols-2 gap-5">{[{ key: "name", label: "Full name", autoComplete: "name", max: 100 }, { key: "username", label: "Username", autoComplete: "username", max: 24 }, { key: "email", label: "Email address", autoComplete: "email", max: 100 }, { key: "phone", label: "Phone number (optional)", autoComplete: "tel", max: 24 }].map(field => <label key={field.key}><span className="field-label">{field.label}</span><input required={field.key !== "phone"} type={field.key === "email" ? "email" : field.key === "phone" ? "tel" : "text"} autoComplete={field.autoComplete} maxLength={field.max} minLength={field.key === "username" ? 3 : undefined} pattern={field.key === "username" ? "[A-Za-z0-9_\\-]+" : undefined} className="field" value={form[field.key as keyof Omit<typeof form, "avatar">]} onChange={e => setForm({ ...form, [field.key]: e.target.value })} /></label>)}</div>
      <p className="mt-3 text-[11px] text-muted">Usernames need a letter and 3–24 characters. Reserved names are unavailable.</p>
      {form.email.trim().toLowerCase() !== admin.email && <div className="mt-5"><PasswordField label="Current password to change email" value={password} onChange={e => setPassword(e.target.value)} /><p className="mt-2 text-[11px] text-muted">Changing your email signs out your other sessions.</p></div>}
      <button className="btn btn-primary mt-6" disabled={action.busy || processing}>{action.busy ? "Saving…" : "Save changes"}</button>
    </fieldset><Feedback {...action} />
  </form></Section>;
}
