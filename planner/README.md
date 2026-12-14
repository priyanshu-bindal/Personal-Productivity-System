This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.


## AI expense companion

Apply `supabase/migrations/009_expense_ai.sql` after the existing migrations.
Copy the expense settings from `.env.example` into your environment. Set
`OPENAI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` on the server to enable model
calls. The service-role key handles usage accounting and the daily cap.
Expense, classification, and summary operations run as the signed-in user under RLS.

- **Local.** Saving an expense returns its classification and any useful
  message before model work begins. User corrections take precedence over
  cached classifications and dictionary rules. Unknown items display Mixed
  pending classification. Overview estimates possible savings as the average
  price of one purchase from the highest-spend repeated Want.
- **Model.** `OPENAI_MODEL` defaults to `gpt-6-luna`. Automatic calls are eligible
  for unknown items, Wants on their third or later repeat that month, a purchase
  at least twice the median of other purchases in its category that month, or
  a category crossing 80% or 100% of its monthly budget. **Why?** can request a
  separate cached explanation. Corrected and muted items stay quiet.
  Description, amount, and category form the feedback hash.
- **Period summary.** Opening Weekly summary triggers a request. The API also
  supports monthly summaries. Periods use India time and weeks start Monday.
  Results and attempted fallbacks are cached against active expenses for the
  period. Summaries run on demand.
- **Limits.** `EXPENSE_AI_DAILY_CAP` defaults to 30 attempts per user per UTC day.
  Set it to 0 for local-only behavior. Each model request has an eight-second
  deadline with one retry for invalid output within the same deadline and cap.
  An unknown item with a failed provider attempt keeps its Mixed fallback.
  `ai_usage_log` records the model, latency, and token counts when available.

POST `/api/expense-agent` accepts a Supabase cookie session or
`Authorization: Bearer <access-token>`. Example request bodies are
`{"mode":"instant","expenseId":"<uuid>"}`,
`{"mode":"explain","expenseId":"<uuid>"}`, and
`{"mode":"summary","period":"week"}` (also `"month"`).

At GPT-6 Luna standard pricing of $0.10 per million input tokens and $0.50 per
million output tokens, 1,000 expenses with a 10% model call rate and 600 input
plus 150 output tokens per call cost about **$0.014**. If all 1,000 expenses
call the model once under those assumptions, the estimate is **$0.135**.
Explanations, summaries, and retries add to that total.
[GPT-6 Luna pricing](https://developers.openai.com/api/docs/models/gpt-6-luna)

### Manual test checklist

Use a test account with an empty month so past purchases and budgets do not
affect the expected counts. Run `npm run test:expense-insights` with Node 22.18+
for the engine checks.

- [ ] Save Milk at ₹40 twice. Both show a Need chip. The usage log stays empty.
- [ ] Save Chips at ₹20 three times. The first two display local feedback.
  The third shows a ₹60 repeat total, a loading state and one provider attempt.
  Save Gil gappe and Gol gappe to check spelling matches.
- [ ] Save an unknown item twice at the same price. Verify one classification
  attempt and no extra attempt on the second save. Submit concurrent instant
  requests for another unknown item to check deduplication.
- [ ] Open **Why?** on a known item and reopen it to check cached feedback.
  Test a Bearer request as the owner, then check that another account gets 404.
- [ ] Change Chips to Need using the keyboard. Check the confirmation, matching
  rows, later entries, and absence of AI comments. Mute a different item and
  check that its future chips stay hidden.
- [ ] Cross 80% and 100% of a category budget. Set the daily cap to 0 and save
  an unknown item. Verify that it saves without a usage entry.
- [ ] Use an invalid OpenAI key or block OpenAI from the server. Verify the
  expense saves and retains local feedback. In browser offline mode, open
  **Why?** and check the offline fallback.
- [ ] Edit only the date or note in the test database. Verify stored feedback
  and its hash remain unchanged. Edit the amount and verify both are cleared.
- [ ] Open and reopen Weekly summary. Verify one model call. Add, edit, or
  trash an expense and reopen to check refreshed totals. Check every Money
  page after trashing or restoring an expense.
- [ ] Check rows, menus, and popovers at phone and desktop widths. Enable
  reduced motion and verify static chips and spending totals.
