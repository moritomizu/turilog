"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GrowthInboxBell } from "@/components/GrowthInboxBell";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { TsuriLogLogo } from "@/components/TsuriLogLogo";
import { getLocaleFromPathname, localizePath, stripLocaleFromPathname } from "@/lib/i18n";

export function PageHeader({
  title,
  actionHref,
  actionLabel,
  titleAs = "h1"
}: {
  title: string;
  actionHref?: string;
  actionLabel?: string;
  titleAs?: "h1" | "div";
}) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const TitleTag = titleAs;
  const showBell = ["/catches", "/ranking", "/map", "/analysis", "/profile"].includes(stripLocaleFromPathname(pathname));
  return (
    <header className="sticky top-0 z-20 border-b border-teal-100 bg-foam/95 px-4 py-3 backdrop-blur dark:border-slate-700 dark:bg-slate-950/95">
      <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <Link href={localizePath("/", locale)} className="flex min-w-0 items-center justify-self-start text-ink dark:text-white" aria-label="TSURILOGUE TOP">
          <TsuriLogLogo className="h-9 w-32 max-w-[34vw] sm:h-[3.6rem] sm:w-[13.2rem] sm:max-w-[48vw]" />
        </Link>
        <TitleTag className={`${showBell ? "max-w-[25vw]" : "max-w-[32vw]"} truncate text-center text-sm font-bold text-ink dark:text-white sm:max-w-[44vw]`}>{title}</TitleTag>
        <div className="flex min-w-0 items-center justify-self-end gap-1 sm:gap-2">
        {showBell && <GrowthInboxBell />}
        {actionHref && actionLabel ? (
          <Link href={localizePath(actionHref, locale)} className={`justify-self-end rounded bg-water whitespace-nowrap ${showBell ? "px-2 text-xs sm:px-3 sm:text-sm" : "px-3 text-sm"} py-2 font-bold text-white`}>
            {actionLabel}
          </Link>
        ) : (
          <LocaleSwitcher compact className="justify-self-end" />
        )}
        </div>
      </div>
    </header>
  );
}
