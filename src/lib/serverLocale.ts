import "server-only";

import { headers } from "next/headers";
import { defaultLocale, isAppLocale, type AppLocale } from "@/lib/i18n";

export async function getServerLocale(): Promise<AppLocale> {
  const locale = (await headers()).get("x-tsurilog-locale") ?? undefined;
  return isAppLocale(locale) ? locale : defaultLocale;
}

export async function getServerPathname(): Promise<string> {
  return (await headers()).get("x-tsurilog-pathname") ?? "/";
}
