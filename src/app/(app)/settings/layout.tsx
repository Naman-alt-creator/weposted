import type { Metadata } from "next";
import { approvalLinksOn, billingOn } from "@/core/plans";
import { Head } from "@/ui/head";
import { SettingsNav } from "@/ui/settings-nav";

export const metadata: Metadata = { title: "Settings" };
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <><Head title="Settings" /><div className="page"><div className="settings"><SettingsNav paid={billingOn()} links={approvalLinksOn()} /><div className="stack">{children}</div></div></div></>;
}
