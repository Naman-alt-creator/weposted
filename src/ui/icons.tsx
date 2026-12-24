// Thin single-line icons, always in the text color.
const PATHS = {
  home: "M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-5h-5v5H4a1 1 0 0 1-1-1z",
  create: "M4 16l.8-3.4L13.6 3.8a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2L7.4 15.2z",
  calendar: "M4 5h12v11H4zM4 8.5h12M7.5 3v3.5M12.5 3v3.5",
  analytics: "M4 16V10M10 16V4M16 16v-8",
  settings: "M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4",
  bell: "M5 13.5V9a5 5 0 0 1 10 0v4.5l1 1.5H4zM8.5 17h3",
  close: "M5 5l10 10M15 5L5 15",
  left: "M12 4l-6 6 6 6",
  right: "M8 4l6 6-6 6",
  plus: "M10 4v12M4 10h12",
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
);

export const Mark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M2 9h2M6 5v8M10 2v14M14 6v6" /></svg>
);

const GLYPHS: Record<string, React.ReactNode> = {
  linkedin: <path d="M3.5 6.5v7M3.5 3.2v.1M7.5 13.5v-7M7.5 9.5c0-4 5-4 5 0v4" />,
  x: <path d="M3 3l10 10.5M13 3L3 13.5" />,
  instagram: <><rect x="2.5" y="2.5" width="11" height="11" rx="3" /><circle cx="8" cy="8" r="2.6" /><path d="M11.2 4.8v.1" /></>,
  threads: <path d="M12.6 6C11.8 3.6 10.2 2.5 8 2.5 4.8 2.5 3.2 4.7 3.2 8s1.6 5.5 4.8 5.5c2.6 0 4.3-1.4 4.3-3.2 0-3.8-6.6-3.5-6.6-.9 0 2.3 4.2 2.2 4.2-1.4 0-2.4-2.6-2.7-3.7-1.3" />,
  substack: <path d="M3 3h10M3 5.7h10M3 8.4h10v5.1l-5-2.7-5 2.7z" />,
};
/** A platform's mark. Platforms without a drawn one show their first two letters. */
export const Glyph = ({ id, name, bare }: { id: string; name: string; bare?: boolean }) => (
  <span className={`glyph${bare ? " bare" : ""}`} aria-hidden>
    {GLYPHS[id] ? <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">{GLYPHS[id]}</svg> : name.slice(0, 2)}
  </span>
);
