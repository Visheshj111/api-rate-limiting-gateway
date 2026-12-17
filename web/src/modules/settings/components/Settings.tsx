"use client";

import { useAuth } from "@/modules/auth/hooks/useAuth";
import { PageSkeleton } from "@/shared/ui/Skeleton";
import { Icon } from "@/shared/ui/Icon";
import { FlipCard } from "./FlipCard";
import { Profile } from "./Profile";
import { Notifications } from "./Notifications";
import { Security } from "./Security";
import { DeleteAccount } from "./DeleteAccount";

export default function Settings() {
  const { admin, session } = useAuth();
  if (!admin) return <PageSkeleton kind="settings" />;
  return <>
    <div className="page-head"><div><div className="eyebrow mb-2">A space that feels like yours</div><h1>Account settings</h1><p>Your details, preferences, and peace of mind.</p></div><span className="badge badge-green"><Icon name="settings" size={13} />Personal account</span></div>
    <div className="grid xl:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
      <div className="space-y-6"><Profile key={admin.adminId} admin={admin} /><Notifications admin={admin} /><Security /><DeleteAccount /></div>
      <aside className="space-y-5 xl:sticky xl:top-6 xl:row-start-auto row-start-1">
        <FlipCard front={<><span className="eyebrow !text-[#61744e] flex justify-between">Workspace member <span className="num">QS / {String(admin.adminId).padStart(3, "0")}</span></span><span className="client-avatar !w-14 !h-14 !rounded-full overflow-hidden mt-8 !bg-white/50 !text-lg">{admin.avatar ? <img src={admin.avatar} alt="" className="w-full h-full object-cover" /> : admin.name.slice(0, 2).toUpperCase()}</span><span className="mt-4 text-xl font-semibold tracking-tight truncate">{admin.name}</span><span className="mt-1 text-xs text-[#63705a] truncate">@{admin.username}</span><span className="mt-auto pt-5 flex justify-between text-[10px] text-[#61744e]">Your account, at a glance <Icon name="arrow" size={14} /></span></>}
          back={<><span className="eyebrow !text-[#61744e]">Behind the card</span><span className="mt-7 text-xs text-[#63705a]">Joined</span><span className="mt-1 text-sm font-medium">{new Date(admin.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</span><span className="mt-5 text-xs text-[#63705a]">This session</span><span className="mt-1 text-sm font-medium">{session?.remember ? "Remembered for up to 30 days" : "Up to 12 hours"}</span><span className="mt-auto pt-5 text-[10px] text-[#61744e]">Tap to return to your profile ↶</span></>} />
        <p className="px-1 text-[11px] leading-relaxed text-muted">A little detail, just for you. Drag or tap the card to flip it. Move your pointer to tilt it, or use Enter when focused.</p>
        <div className="panel p-5"><div className="eyebrow mb-3">Quick links</div><a href="#security" className="flex justify-between py-2 text-xs hover:text-mint">Change password <Icon name="arrow" size={14} /></a><a href="#notifications" className="flex justify-between py-2 text-xs hover:text-mint">Notification preferences <Icon name="arrow" size={14} /></a></div>
      </aside>
    </div>
  </>;
}
