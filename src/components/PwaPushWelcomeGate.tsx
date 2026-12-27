"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { isInstalledPwa } from "@/lib/pwaPushWelcomeRules";
const PwaPushWelcome = dynamic(() => import("./PwaPushWelcome"), { ssr: false });
// Do not load notification/Firebase onboarding code on ordinary public browser visits.
export function PwaPushWelcomeGate() {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(isInstalledPwa());
  }, []);
  return installed ? <PwaPushWelcome /> : null;
}
