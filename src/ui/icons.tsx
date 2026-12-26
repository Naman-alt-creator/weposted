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
  updown: "M7 8l3-3 3 3M7 12l3 3 3-3",
  minus: "M5 10h10",
  send: "M10 16V4.5M5.5 9L10 4.5 14.5 9",
  todo: "M3.5 5.5L5 7l2.5-3M3.5 14L5 15.5l2.5-3M10.5 6H17M10.5 14H17",
  folder: "M3 6a1.5 1.5 0 0 1 1.5-1.5h3l2 2h6A1.5 1.5 0 0 1 17 8v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14z",
  file: "M5.5 3h6l3.5 3.5V16a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11.5 3v3.5H15M7.5 10.5h5M7.5 13.5h3",
  library: "M4 4h5v5H4zM11 4h5v5h-5zM4 11h5v5H4zM11 11h5v5h-5z",
  calendar: "M4 5.5h12V16H4zM4 9h12M7.5 3.5v3M12.5 3.5v3",
  week: "M4 5h12M4 10h12M4 15h7",
  clock: "M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM10 6.5V10l2.5 1.5",
  bell: "M5.5 13.5V9a4.5 4.5 0 0 1 9 0v4.5l1.5 1H4zM8.5 17h3",
  chat: "M4 4.5h12v9H9L5.5 16.5v-3H4z",
  write: "M4 16h3l8.5-8.5-3-3L4 13zM11 6l3 3",
  person: "M10 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4.5 16.5c.6-2.6 2.8-4 5.5-4s4.9 1.4 5.5 4",
  people: "M7.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM3 15.5c.5-2.2 2.3-3.3 4.5-3.3s4 1.1 4.5 3.3M12.8 5.3a2.5 2.5 0 0 1 0 4.5M14.3 12.5c1.4.5 2.3 1.5 2.7 3",
  pause: "M7.5 5v10M12.5 5v10",
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 2.2 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
);

export const Mark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M2 9h2M6 5v8M10 2v14M14 6v6" /></svg>
);

/** Platforms with an icon in public/platforms. */
export const PLATFORM_ICONS = new Set(["beehiiv", "bluesky", "devto", "discord", "dribbble", "facebook", "farcaster", "ghost", "github", "googlebusiness", "hashnode", "instagram", "kick", "lemmy", "linkedin", "linkedinpages", "listmonk", "mastodon", "medium", "mewe", "nostr", "pinterest", "producthunt", "reddit", "skool", "slack", "substack", "telegram", "threads", "tiktok", "tumblr", "twitch", "vk", "webhook", "whop", "wordpress", "x", "youtube"]);
/** A platform's icon: a tile in its own colour. Platforms without one show their first letter. */
export const Glyph = ({ id, name, bare, size }: { id: string; name: string; bare?: boolean; size?: "s" | "l" }) => (
  <span className={`glyph${bare ? " bare" : ""}${size ? ` ${size}` : ""}`} aria-hidden>
    {PLATFORM_ICONS.has(id) ? <img src={`/platforms/${id}.svg`} width="16" height="16" alt="" /> : name[0]}
  </span>
);
