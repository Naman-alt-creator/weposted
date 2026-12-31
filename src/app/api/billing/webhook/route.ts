import { after } from "next/server";
import { handleWebhook, verifyWebhook } from "@/core/billing";
import { wakeQuietly } from "@/worker/serverless";

/** Dodo Payments tells WePosted here that a subscription changed. */
export async function POST(req: Request) {
  const body = await req.text();
  const id = verifyWebhook(req.headers, body);
  if (!id) return new Response("Not signed by Dodo Payments.", { status: 401 });
  try {
    await handleWebhook(id, JSON.parse(body));
    if (process.env.VERCEL) after(wakeQuietly); // a new plan can put the agents to work
    return Response.json({ received: true });
  } catch (e) {
    console.error("[billing]", e instanceof Error ? e.message : e);
    return new Response("Try again later.", { status: 500 }); // Dodo sends it again
  }
}
export const maxDuration = 300;
