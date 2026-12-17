import { useState } from "react";
import { useAuth } from "@/modules/auth/hooks/useAuth";
import { PasswordField, PasswordHint } from "@/modules/auth/components/PasswordField";
import { useAction } from "../hooks/useAction";
import { updatePassword } from "../services/account";
import { Section, Feedback } from "./SettingsSection";

export function Security() {
  const { signedOut } = useAuth();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [confirmPassword, setConfirm] = useState("");
  const action = useAction();
  return <Section id="security" title="Security" description="Change your password using your current one. You’ll sign in again on every device."><form onSubmit={e => { e.preventDefault(); action.run(async () => { if (newPassword !== confirmPassword) throw new Error("New passwords do not match."); await updatePassword(currentPassword, newPassword, confirmPassword); signedOut("Password changed. Sign in with your new password."); }); }}>
    <fieldset disabled={action.busy} aria-busy={action.busy} className="space-y-5"><PasswordField label="Current password" value={currentPassword} onChange={e => setCurrent(e.target.value)} /><div className="grid sm:grid-cols-2 gap-5"><PasswordField label="New password" fresh value={newPassword} onChange={e => setNew(e.target.value)} /><PasswordField label="Confirm new password" fresh value={confirmPassword} onChange={e => setConfirm(e.target.value)} /></div><PasswordHint /><button className="btn btn-primary" disabled={action.busy}>{action.busy ? "Checking & updating…" : "Update password"}</button></fieldset><Feedback {...action} />
  </form></Section>;
}
