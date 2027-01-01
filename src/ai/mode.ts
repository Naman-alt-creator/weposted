// Which AI this server is set up with. Apart from ask.ts, so the plans can look without loading every service.
const KEYS = {
  claude: () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
  openai: () => Boolean(process.env.OPENAI_API_KEY),
};
export type ServiceId = keyof typeof KEYS;
export const hasKey = (id: ServiceId) => KEYS[id]();

/** WEPOSTED_AI names the service. On "auto" the first one with a key is used, and with no key the app gives sample text. */
export function aiMode(): ServiceId | "demo" {
  const m = (process.env.WEPOSTED_AI ?? "auto").trim().toLowerCase();
  if (m === "demo" || m in KEYS) return m as ServiceId | "demo";
  return (Object.keys(KEYS) as ServiceId[]).find(hasKey) ?? "demo";
}
