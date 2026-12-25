// Thin single-line icons, always in the text color.
const PATHS = {
  close: "M5 5l10 10M15 5L5 15",
  left: "M12 4l-6 6 6 6",
  right: "M8 4l6 6-6 6",
  plus: "M10 4v12M4 10h12",
  more: "M5 10h.01M10 10h.01M15 10h.01",
  down: "M6 8l4 4 4-4",
  check: "M4.5 10.5l3.5 3.5 7.5-8",
  menu: "M4 6h12M4 10h12M4 14h12",
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 2.2 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
);

export const Mark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M2 9h2M6 5v8M10 2v14M14 6v6" /></svg>
);

/** Platforms with an icon in public/platforms. */
export const PLATFORM_ICONS = new Set(["bluesky", "devto", "discord", "dribbble", "facebook", "ghost", "github", "googlebusiness", "hashnode", "instagram", "lemmy", "linkedin", "linkedinpages", "mastodon", "medium", "pinterest", "producthunt", "reddit", "slack", "substack", "telegram", "threads", "tiktok", "tumblr", "twitch", "vk", "webhook", "wordpress", "x", "youtube"]);
/** A platform's icon. Platforms without one show their first letter. */
export const Glyph = ({ id, name, bare, size }: { id: string; name: string; bare?: boolean; size?: "s" | "l" }) => (
  <span className={`glyph${bare ? " bare" : ""}${size ? ` ${size}` : ""}`} aria-hidden>
    {PLATFORM_ICONS.has(id) ? <img src={`/platforms/${id}.svg`} width="16" height="16" alt="" /> : name[0]}
  </span>
);
