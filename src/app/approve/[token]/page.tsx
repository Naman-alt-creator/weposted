import type { Metadata } from "next";
import { readForClient } from "@/core/team";
import { ApprovePage } from "@/ui/approve";
import { Mark } from "@/ui/icons";
import type { ForClient } from "@/ui/types";

export const metadata: Metadata = { title: "Posts to approve", robots: { index: false }, referrer: "no-referrer" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await readForClient(token);
  return (
    <div className="door">
      <header><span className="brand">{page ? page.brand : <><Mark />WePosted</>}</span>{page && <span className="meta">Made with WePosted</span>}</header>
      <main>
        {page ? <ApprovePage token={token} page={JSON.parse(JSON.stringify(page)) as ForClient} /> : <div><h1>This link no longer works</h1><p>It may have expired or been turned off. Ask the person who sent it for a new one.</p></div>}
      </main>
    </div>
  );
}
