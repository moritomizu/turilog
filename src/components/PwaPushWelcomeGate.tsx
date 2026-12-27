"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
const PwaPushWelcome = dynamic(() => import("./PwaPushWelcome"), { ssr: false });
// Do not load notification/Firebase onboarding code on ordinary public browser visits.
export function PwaPushWelcomeGate() {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  }, []);
  return installed ? <PwaPushWelcome /> : null;
}
