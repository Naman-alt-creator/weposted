// What this server's GitHub App may do, in the shape GitHub makes one from (docs/CODING_AGENT.md).
export const manifestFor = (site: string, back: string) => ({
  name: `WePosted ${new URL(site).hostname}`.slice(0, 34),
  url: site,
  redirect_url: back,
  callback_urls: [`${site}/api/github/callback`],
  setup_url: `${site}/api/github/setup`,
  setup_on_update: true,
  public: true,
  request_oauth_on_install: false,
  default_permissions: { contents: "write", pull_requests: "write" },
  default_events: [],
});

type Made = { id: number; slug: string; client_id: string; client_secret: string; pem: string };
/** The App GitHub made, as the settings this server reads. */
export const namesFrom = (a: Made) => ({ GITHUB_APP_ID: String(a.id), GITHUB_APP_SLUG: a.slug, GITHUB_APP_CLIENT_ID: a.client_id, GITHUB_APP_CLIENT_SECRET: a.client_secret, GITHUB_APP_PRIVATE_KEY: a.pem.trim().replace(/\r?\n/g, "\\n") });
