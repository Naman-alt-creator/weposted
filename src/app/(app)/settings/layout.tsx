import type { Metadata } from "next";
import { SettingsTabs } from "@/ui/settings-tabs";

export const metadata: Metadata = { title: "Settings" };
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <><div className="section" style={{ gap: 24 }}><h1>Settings</h1><SettingsTabs /></div><div className="stack" style={{ maxWidth: 760 }}>{children}</div></>;
}
