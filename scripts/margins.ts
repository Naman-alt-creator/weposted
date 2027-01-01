// What each customer really cost in the paid month so far, next to what they pay: npm run margins. Prints no names or addresses.
import { getDb, schema } from "../src/db";
import { aiSpent, counts, monthAt, planById, usageOf } from "../src/core/plans";
import { platform } from "../src/platforms";

const dollars = (cents: number) => Number((cents / 100).toFixed(2));

async function main() {
  const x = platform("x").charges!;
  const rows = await (await getDb()).select().from(schema.subscriptions);
  const table = [];
  for (const s of rows) {
    const p = planById(s.plan);
    if (!p || !counts(s) || !["active", "past_due"].includes(s.status)) continue;
    const { used } = await usageOf(s.userId);
    const ai = await aiSpent(s.userId, monthAt(s.startsAt).from);
    const posts = (used.paidPosts - used.paidLinks) * x.post + used.paidLinks * x.link;
    const fees = p.price * 0.06 + 40;
    const cost = ai + posts + fees + p.costs.hosting;
    table.push({ customer: s.userId.slice(0, 8), plan: p.name, price: dollars(p.price), ai: dollars(ai), xPosts: dollars(posts), fees: dollars(fees), hosting: dollars(p.costs.hosting), margin: `${Math.round(((p.price - cost) / p.price) * 100)}%` });
  }
  if (!table.length) return console.log("No customers yet.");
  console.table(table);
  console.log("AI is counted from real use. Fees and hosting are the highest we plan for. X's charges for reading numbers are left out (a dollar or two at most).");
}

main().then(() => process.exit(0), (e) => {
  console.error(e);
  process.exit(1);
});
