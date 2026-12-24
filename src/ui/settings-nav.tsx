"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["workspace", "Workspace"], ["brand-voice", "Brand voice"], ["pillars", "Content pillars"], ["signatures", "Signatures"], ["developer", "Developer · MCP & CLI"]];
export function SettingsNav() {
  const path = usePathname();
  return <nav className="subnav" aria-label="Settings">{PAGES.map(([id, label]) => <Link key={id} href={`/settings/${id}`} aria-current={path === `/settings/${id}` ? "page" : undefined}>{label}</Link>)}</nav>;
}
