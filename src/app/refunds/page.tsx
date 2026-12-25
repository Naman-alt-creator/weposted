import type { Metadata } from "next";
import { Contact, Legal } from "@/ui/legal";

export const metadata: Metadata = { title: "Refunds and cancelling" };
export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Legal at="refunds" title="Refunds and cancelling" intro="Ask within 7 days of your first payment and you get all of it back.">
      <section><h2>Your first 7 days</h2><p>If WePosted isn&apos;t for you, write to <Contact /> within 7 days of your first payment. You get a full refund and don&apos;t need to give a reason. It goes back to the card you paid with, usually within 5 to 10 business days, and your plan ends.</p></section>
      <section><h2>After that</h2><p>Later payments aren&apos;t refunded, but you can cancel any time in Settings under Plan. You keep your plan until the month you paid for ends, and you aren&apos;t charged again.</p></section>
      <section><h2>Changing plan</h2><p>Moving to a bigger plan starts right away, and you pay the new price less what is left of your current month. Moving to a smaller one starts when your paid month ends.</p></section>
      <section><h2>If something went wrong</h2><p>If you were charged twice, or charged after you cancelled, tell us whenever you notice and we pay it back. The law where you live may give you more rights than this page, and those still apply.</p></section>
    </Legal>
  );
}
