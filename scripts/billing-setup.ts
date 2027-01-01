// Creates the paid plans in Dodo Payments: npm run billing:setup. Safe to run again; it only adds what is missing.
import { dodo, dodoUrl, PLAN_TAG } from "../src/core/billing";
import { PLANS } from "../src/core/plans";

const MONTHLY = { payment_frequency_count: 1, payment_frequency_interval: "Month", subscription_period_count: 20, subscription_period_interval: "Year" };
type Product = { product_id: string; brand_id?: string; name: string; price?: number; metadata?: Record<string, unknown> };

async function main() {
  if (!process.env.DODO_PAYMENTS_API_KEY) throw new Error("Set DODO_PAYMENTS_API_KEY first.");
  console.log(`Using ${dodoUrl()}`);
  const { items } = await dodo<{ items: Product[] }>("GET", "/products?page_size=100&recurring=true");
  const brand_id = process.env.DODO_PAYMENTS_BRAND_ID || undefined; // one Dodo account can sell several products
  for (const p of PLANS) {
    const has = items.find((x) => x.metadata?.[PLAN_TAG] === p.id && x.price === p.price && (!brand_id || x.brand_id === brand_id));
    if (has) {
      console.log(`${p.name}: already there (${has.product_id})`);
      continue;
    }
    const made = await dodo<Product>("POST", "/products", {
      name: `WePosted ${p.name}`, brand_id, tax_category: "saas", metadata: { [PLAN_TAG]: p.id },
      description: `${p.drafts} AI drafts and ${p.extras.article} articles a month, for one brand with one account on each channel.`,
      price: { type: "recurring_price", currency: "USD", price: p.price, discount: 0, purchasing_power_parity: false, tax_inclusive: false, ...MONTHLY },
    });
    console.log(`${p.name}: made at $${p.price / 100} a month (${made.product_id})`);
  }
  const address = (process.env.WEPOSTED_URL ?? "https://your-address").replace(/\/+$/, "");
  console.log(`\nNow add a webhook in Dodo for ${address}/api/billing/webhook with every subscription event, and set its secret as DODO_PAYMENTS_WEBHOOK_KEY.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
