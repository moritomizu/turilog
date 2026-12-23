import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Catch Intelligence | 実証実験",
  description: "TSURILOGUEの実証実験用記録・比較分析。",
  robots: { index: false, follow: false }
};
export default function ResearchLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
