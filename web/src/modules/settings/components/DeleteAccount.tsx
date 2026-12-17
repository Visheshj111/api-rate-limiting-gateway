import { useState } from "react";
import { useAuth } from "@/modules/auth/hooks/useAuth";
import { PasswordField } from "@/modules/auth/components/PasswordField";
import { useAction } from "../hooks/useAction";
import { deleteAccount } from "../services/account";
import { Section, Feedback } from "./SettingsSection";

export function DeleteAccount() {
  const { signedOut } = useAuth();
  const [currentPassword, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const action = useAction();
  return <Section title="Close your account" description="Permanently remove your profile, preferences, sessions, clients, jobs, traffic records, and saved reports."><form onSubmit={e => { e.preventDefault(); action.run(async () => { await deleteAccount(currentPassword, confirmation); signedOut("Your account has been deleted."); }); }}>
    <fieldset disabled={action.busy} aria-busy={action.busy}><div className="grid sm:grid-cols-2 gap-5"><PasswordField label="Password to delete account" value={currentPassword} onChange={e => setPassword(e.target.value)} /><label><span className="field-label">Type DELETE to confirm</span><input required className="field num" autoComplete="off" value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label></div><p className="mt-4 text-xs text-rose">This cannot be undone.</p><button disabled={action.busy || confirmation !== "DELETE" || !currentPassword} className="btn mt-5 !border-rose/30 !text-rose hover:!bg-[#fbefeb]">{action.busy ? "Deleting…" : "Delete my account"}</button></fieldset><Feedback {...action} />
  </form></Section>;
}
