import { AGENTS } from "@/core/ai-agents";
import { baseUrl } from "@/core/media";
import { load } from "@/server/page";
import { CopyButton } from "@/ui/feedback";
import { ConnectedAgents, Keys } from "@/ui/keys";
import type { ApiKey, Workspace } from "@/ui/types";

export const metadata = { title: "Developer · MCP & CLI" };

export default async function KeysPage() {
  const [all, { timezone }] = await Promise.all([load<ApiKey[]>("keys.list"), load<Workspace>("workspace.get")]);
  const agents = all.filter((k) => k.sentTo), keys = all.filter((k) => !k.sentTo), address = `${baseUrl()}/api/mcp`;
  return (
    <>
      <h2 className="big">Developer</h2>
      <section className="section"><div><h2>AI agents</h2><p className="muted">Use this brand from ChatGPT, Claude, Codex and others. Give the agent this address, and it asks you to sign in.</p></div>
        <div className="mcp-address"><code>{address}</code><CopyButton text={address} /></div>
        {agents.length > 0 ? <ConnectedAgents list={agents} timezone={timezone} /> : <p className="muted">No agent is connected to this brand yet.</p>}
        <p><a className="link" href="/mcp#connect">Steps for {AGENTS.length} agents</a></p>
      </section>
      <section className="section"><div><h2>API keys</h2><p className="muted">For your own scripts, the command line, and agents that can&apos;t sign in through a browser.</p></div><Keys keys={keys} timezone={timezone} /></section>
      <section className="section"><h2>Use a key</h2>
        <h3>Command line</h3>
        <code className="terminal">{`node cli/weposted.mjs login\nnode cli/weposted.mjs posts list`}</code>
        <h3>AI agents, over MCP</h3>
        <code className="terminal">{`${address}\nAuthorization: Bearer <your key>`}</code>
        <p className="muted">Every action in the app is also in the API. <a className="link" href="/api/v1/openapi.json">See the API description</a></p>
      </section>
    </>
  );
}
