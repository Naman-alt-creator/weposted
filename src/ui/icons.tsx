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

/** Platforms with an icon in public/platforms. */
export const PLATFORM_ICONS = new Set(["bluesky", "discord", "dribbble", "facebook", "instagram", "linkedin", "medium", "pinterest", "reddit", "slack", "substack", "telegram", "threads", "tiktok", "twitch", "vk", "x", "youtube"]);
/** A platform's icon. Platforms without one show their first two letters. */
export const Glyph = ({ id, name, bare }: { id: string; name: string; bare?: boolean }) => (
  <span className={`glyph${bare ? " bare" : ""}`} aria-hidden>
    {PLATFORM_ICONS.has(id) ? <img src={`/platforms/${id}.svg`} width="16" height="16" alt="" /> : name.slice(0, 2)}
  </span>
);
