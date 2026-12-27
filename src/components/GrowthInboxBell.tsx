"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { useEffect, useState } from "react";
import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";
import { getInbox } from "@/lib/growthInboxClient";
import { getLocaleFromPathname, localizePath } from "@/lib/i18n";
let cache: { uid: string; value: number; at: number } | null = null;
export function GrowthInboxBell() {
  const locale = getLocaleFromPathname(usePathname());
  const [signedIn, setSignedIn] = useState(false);
  const [unread, setUnread] = useState<number | null>(null);
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    let active = true;
    let requestId = 0;
    async function load(force = false) {
      const uid = getFirebaseAuth().currentUser?.uid;
      const seq = ++requestId;
      if (!uid) { setSignedIn(false); setUnread(null); cache = null; return; }
      setSignedIn(true);
      if (!force && cache?.uid === uid && Date.now() - cache.at < 30_000) { setUnread(cache.value); return; }
      setUnread(null);
      try {
        const result = await getInbox(true);
        if (!active || seq !== requestId || getFirebaseAuth().currentUser?.uid !== uid) return;
        cache = { uid, value: result.unread, at: Date.now() }; setUnread(result.unread);
      } catch { /* The inbox remains available; never claim zero on failure. */ }
    }
    const stop = onAuthStateChanged(getFirebaseAuth(), () => void load());
    const changed = () => { cache = null; void load(true); };
    const focus = () => void load();
    window.addEventListener("growth-inbox-changed", changed);
    window.addEventListener("focus", focus);
    return () => { active = false; stop(); window.removeEventListener("growth-inbox-changed", changed); window.removeEventListener("focus", focus); };
  }, []);
  if (!signedIn) return null;
  return <Link href={localizePath("/notifications", locale)} aria-label={locale === "en" ? `Notifications${unread === null ? "" : `, ${unread} unread`}` : `お知らせ${unread === null ? "" : `・未読${unread}件`}`} className="relative inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full border border-teal-100 bg-white text-water">
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
    {unread !== null && unread > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-coral px-1 text-center text-[10px] font-black text-white">{unread > 99 ? "99+" : unread}</span>}
  </Link>;
}
