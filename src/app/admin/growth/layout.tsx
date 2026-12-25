import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "グロース分析 | TSURILOGUE",
  robots: { index: false, follow: false }
};

export default function GrowthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
