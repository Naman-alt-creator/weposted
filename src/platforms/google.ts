// Signing in with Google, shared by YouTube, Google Business Profile, Search Console and Analytics.
import { PlatformError } from "@/core/errors";
import { call, inSeconds, query } from "./http";
import type { OAuthSpec, Tokens } from "./types";

const TOKEN = "https://oauth2.googleapis.com/token";

export function googleOAuth(o: { name: string; envPrefix: string; scopes: string[]; /** One of the permissions is enough. */ some?: boolean; destinations: OAuthSpec["destinations"] }): OAuthSpec {
  const tokens = (d: Record<string, unknown>): Tokens => ({
    accessToken: String(d.access_token), refreshToken: d.refresh_token as string | undefined, expiresAt: inSeconds(d.expires_in), scopes: d.scope as string | undefined,
  });
  return {
    type: "oauth",
    envPrefix: o.envPrefix,
    usesRefreshToken: true,
    refreshBeforeMs: 10 * 60_000, // access lasts an hour
    authorizeUrl: (a) =>
      query("https://accounts.google.com/o/oauth2/v2/auth", {
        response_type: "code", client_id: a.clientId, redirect_uri: a.redirectUri, scope: o.scopes.join(" "), state: a.state,
        code_challenge: a.challenge, code_challenge_method: "S256", access_type: "offline", prompt: "consent",
      }),
    async exchange(a) {
      const { data } = await call(TOKEN, { platform: o.name, form: { grant_type: "authorization_code", code: a.code, client_id: a.clientId, client_secret: a.clientSecret, redirect_uri: a.redirectUri, code_verifier: a.verifier } });
      // Google lets people untick a permission on its own screen.
      const given = String(data.scope ?? "").split(" ");
      if (data.scope && (o.some ? !o.scopes.some((s) => given.includes(s)) : o.scopes.some((s) => !given.includes(s)))) throw new PlatformError("invalid", `${o.name} needs ${o.some ? "at least one box" : "every box"} on Google's screen ticked. Connect again and allow ${o.some ? "what you want to see here" : "all of them"}.`);
      return tokens(data);
    },
    async refresh(a) {
      const { data } = await call(TOKEN, { platform: o.name, form: { grant_type: "refresh_token", refresh_token: a.refreshToken ?? "", client_id: a.clientId, client_secret: a.clientSecret } });
      return tokens(data);
    },
    destinations: o.destinations,
  };
}
