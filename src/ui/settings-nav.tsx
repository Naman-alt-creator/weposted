"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const PAGES = [["workspace", "Brand and times"], ["brand-voice", "Brand voice"], ["pillars", "Content pillars"], ["signatures", "Signatures"], ["approvals", "Approval links"], ["plan", "Plan"], ["developer", "Developer · MCP & CLI"], ["account", "Your account"]];
export function SettingsNav({ paid }: { paid: boolean }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On a phone the pages are one scrolling line: keep the open one in view.
  useEffect(() => { const [n, a] = [nav.current, nav.current?.querySelector<HTMLElement>("[aria-current]")]; if (n && a) n.scrollLeft = a.offsetLeft - n.offsetLeft - 16; }, [path]);
  return <nav ref={nav} className="subnav" aria-label="Settings">{PAGES.filter(([id]) => paid || id !== "plan").map(([id, label]) => <Link key={id} href={`/settings/${id}`} aria-current={path === `/settings/${id}` ? "page" : undefined}>{label}</Link>)}</nav>;
}
