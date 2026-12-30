import { load } from "@/server/page";
import { PlanPage } from "@/ui/plan";
import type { Billing } from "@/ui/types";

export const metadata = { title: "Plan" };

export default async function Page({ searchParams }: { searchParams: Promise<{ paid?: string; subscription_id?: string }> }) {
  const [billing, { paid, subscription_id }] = await Promise.all([load<Billing>("billing.get"), searchParams]);
  if (!billing.on) return <><h2 className="big">Plan</h2><p className="note"><b>No limits here</b>You run WePosted yourself, so every feature is included. You pay the AI service and the networks directly.</p></>;
  return <PlanPage billing={billing} paid={paid ? (/^[\w-]{1,100}$/.test(subscription_id ?? "") ? subscription_id! : "") : undefined} support={process.env.WEPOSTED_SUPPORT_EMAIL || null} />;
}
