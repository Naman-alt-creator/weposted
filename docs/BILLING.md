# Billing

WePosted can sell two monthly plans through [Dodo Payments](https://dodopayments.com). Without a Dodo key there are no plans and no limits, so skip this if you run WePosted for yourself.

| | Starter | Pro |
|---|---|---|
| Price a month | $109 | $199 |
| AI drafts | 60 | 90 |
| AI pictures | 10 | 30 |
| Articles | 10 | 30 |
| Reddit replies | 20 | 60 |
| Questions tracked in AI answers, asked twice a month | 20 | 30 |
| Pull requests with site fixes, up to 5 in each | 6 | 30 |
| Pages read in each SEO check | 50 | 200 |
| Competitors' sites watched | 3 | 10 |
| Posts from GitHub releases | No | Yes |
| New versions of pages that lose clicks in Google | No | Yes |
| No limits on AI work with their own OpenAI key | No | Yes |
| X posts through your app | 60, without links | 90, without links |
| Learns from edits | No | Yes |
| Space for pictures, videos and documents | 5 GB | 10 GB |

Both plans are for one person and one brand, with one account on each channel. Your own server has the same rule, and no monthly amounts.

One draft is a post with its versions for up to 8 channels. Rewriting it is free. Every picture made counts, also when someone asks for a change to one. The first reply in a Reddit community also reads its rules, which are then remembered for three months. Pro reads up to 15 new communities a month, Starter 4. On a server that charges, the GEO agent asks one AI, the one that writes. Chat replies aren't drafts, but they count toward the month's AI budget. The numbers live in `src/core/plans.ts`; the price list and the comparisons read them from there.

A post from a release uses a draft, and a new version of a page uses an article, so both stay inside the amounts above.

**Their own OpenAI key.** Someone on Pro can add one in Settings under Plan, when this server writes with OpenAI. It is tried with one short question, stored encrypted and never shown again. From then on all AI work for their brand runs on it, also work you gave to another service, and none of it counts toward the plan. Pages read, competitors, tracked questions and X posts keep their limits. If OpenAI refuses the key or the account is out of credit, they go back to the plan's amounts and are told once.

## Set it up

1. In Dodo's **test mode**, create an API key. Set `DODO_PAYMENTS_API_KEY` and leave `DODO_PAYMENTS_MODE=test`.
2. Add your own email to `WEPOSTED_UNLIMITED_EMAILS`. From here on, everyone else needs a plan.
3. `npm run billing:setup` creates the two products. Running it again adds only what's missing. If your Dodo account also sells something else, add a brand for WePosted there first and set its id as `DODO_PAYMENTS_BRAND_ID` for this command.
4. In Dodo, add a webhook for `{WEPOSTED_URL}/api/billing/webhook` with every `subscription.*` event. Set its secret as `DODO_PAYMENTS_WEBHOOK_KEY`.
5. Set `WEPOSTED_SUPPORT_EMAIL`, and read `/terms`, `/privacy` and `/refunds`. They describe the WePosted we host, so change them to fit you.
6. Buy a plan with a [test card](https://docs.dodopayments.com/miscellaneous/test-mode-vs-live-mode), change it and cancel it.
7. For real money, repeat steps 1, 3 and 4 in live mode and set `DODO_PAYMENTS_MODE=live`. Plans bought in test mode stop counting then. Dodo has to approve your website, identity and bank account first.
8. To open sign-in to everyone, empty `WEPOSTED_ALLOWED_EMAILS`. Do this last: without payments nobody has a limit, so strangers could use up your AI money.

Vercel's free plan doesn't allow commercial use, so move to a paid one before step 7.

## How it stays paid up

Dodo tells WePosted about each change through the webhook. WePosted then asks Dodo for the current state instead of trusting the message, and checks every subscription again each hour in case one was missed. A late payment leaves the plan on for 3 days after the month ends.

## Keeping the margin

Each plan has a budget for AI, hosting, X and payment fees, chosen to leave at least 90% with every limit used up. `tests/billing.test.ts` checks it. When a customer's AI use nears the budget, new posts and articles move to the lighter model until the month ends. `npm run margins` shows what each customer has really cost so far.
