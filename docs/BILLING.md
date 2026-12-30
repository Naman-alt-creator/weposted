# Billing

WePosted can sell three monthly plans through [Dodo Payments](https://dodopayments.com). Without a Dodo key there are no plans and no limits, so skip this if you run WePosted for yourself.

| | Starter | Pro | Agency |
|---|---|---|---|
| Price a month | $49 | $99 | $199 |
| Brands | 1 | 3 | 10 |
| Connected channels, in all brands | 5 | 15 | No limit |
| AI drafts | 60 | 200 | 500 |
| AI pictures | 20 | 40 | 80 |
| X posts through your app | 30, 2 with a link | 60, 2 with a link | None: customers connect their own X app |
| Learns from edits | No | Yes | Yes |
| Teammates and approval links | No | No | Unlimited |

One draft is a post with its versions for up to 10 channels. Rewriting it is free. Every picture made counts, also when someone asks for a change to one. Chat replies aren't drafts, but they count toward the month's AI budget. The numbers live in `src/core/plans.ts`; the landing page has them too, and `tests/design.test.ts` checks that they match.

## Set it up

1. In Dodo's **test mode**, create an API key. Set `DODO_PAYMENTS_API_KEY` and leave `DODO_PAYMENTS_MODE=test`.
2. Add your own email to `WEPOSTED_UNLIMITED_EMAILS`. From here on, everyone else needs a plan.
3. `npm run billing:setup` creates the three products. Running it again adds only what's missing.
4. In Dodo, add a webhook for `{WEPOSTED_URL}/api/billing/webhook` with every `subscription.*` event. Set its secret as `DODO_PAYMENTS_WEBHOOK_KEY`.
5. Set `WEPOSTED_SUPPORT_EMAIL`, and read `/terms`, `/privacy` and `/refunds`. They describe the WePosted we host, so change them to fit you.
6. Buy a plan with a [test card](https://docs.dodopayments.com/miscellaneous/test-mode-vs-live-mode), change it and cancel it.
7. For real money, repeat steps 1, 3 and 4 in live mode and set `DODO_PAYMENTS_MODE=live`.

Vercel's free plan doesn't allow commercial use, so move to a paid one before step 7.

## How it stays paid up

Dodo tells WePosted about each change through the webhook. WePosted then asks Dodo for the current state instead of trusting the message, and checks every subscription again each hour in case one was missed. A late payment leaves the plan on for 3 days after the month ends.

## Keeping the margin

Each plan has a budget for AI, hosting, X and payment fees, chosen to leave at least 85% with every limit used up. `tests/billing.test.ts` checks it. When a customer's AI use nears the budget, their drafts move to the lighter model until the month ends. `npm run margins` shows what each customer has really cost so far.
