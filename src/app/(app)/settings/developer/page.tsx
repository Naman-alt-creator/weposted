import { baseUrl } from "@/core/media";
import { load } from "@/server/page";
import { Keys } from "@/ui/keys";
import type { ApiKey, Workspace } from "@/ui/types";

export default async function KeysPage() {
  const [keys, { timezone }] = await Promise.all([load<ApiKey[]>("keys.list"), load<Workspace>("workspace.get")]);
  return (
    <>
      <h2 className="big">Developer</h2>
      <section className="section"><div><h2>API keys</h2><p className="muted">A key lets your own scripts, the command line or an AI assistant use this workspace.</p></div><Keys keys={keys} timezone={timezone} /></section>
      <section className="section"><h2>Use a key</h2>
        <h3>Command line</h3>
        <code className="terminal">{`node cli/weposted.mjs login\nnode cli/weposted.mjs posts list`}</code>
        <h3>AI assistants, over MCP</h3>
        <code className="terminal">{`${baseUrl()}/api/mcp\nAuthorization: Bearer <your key>`}</code>
        <p className="muted">Every action in the app is also in the API. <a className="link" href="/api/v1/openapi.json">See the API description</a></p>
      </section>
    </>
  );
}
