Load this skill when researching a product problem, verifying proof links, or writing a build or drop report.

# Problem research and build plans

## Proof rules enforced by the server

1. Every proof link you pass to `save_finding` or `update_finding` must have been opened in this exact run (via `web_fetch` or `search_forums`). Search snippets alone, failed fetches, partial URLs, and pages opened by a colleague are refused.
2. For each proof link, copy the exact words that prove the complaint (`quote`) and the exact public username or author name shown on that page (`who`). The server verifies that BOTH `quote` and `who` appear in the opened page text (ignoring only spacing, quote marks, and capitalization).
3. A `build` verdict requires ALL of these:
   - At least two different people (`who`) on at least two different opened pages (`url`).
   - At least one verified proof item marked `proves_payment: true` whose quote shows people already pay in money or recurring hours, summarized in `pay_today`.
   - `v1_days` within the owner's time limit (default 14 days when skipped).
   - `monthly_cost` within the owner's pre-customer budget (default $20/month when skipped).
   - All five report parts filled in.

## The five parts of a Build report

1. **The problem:** who has it (`who`), what hurts (`problem`), how often (`how_often`), what it costs them (`cost_to_them`), one real example (`example`), and the honest case against it (`case_against`: platform risk, big incumbents adding it for free, switching friction).
2. **The proof:** every opened link with exact quote, author, `proves_payment` where applicable, and why it matters. For Stack Exchange Software Recommendations posts, always attribute Software Recommendations (Stack Exchange, CC BY-SA) with the author and direct link.
3. **Money and rivals:** who pays today (`pay_today`), existing tools and where they fall short (`rivals`), and a starting price (`pricing`).
4. **How to build it:** what version 1 does and leaves out (`build_scope`), tools and official monthly costs (`build_stack`), concrete build steps with rough time each (`build_steps`), and what only the owner can do (`build_by_owner`). Always open the official docs and pricing pages of every service you name.
5. **How to launch it:** where to publish it (`launch_where`) and two concrete post ideas (`launch_posts`).

## Dropping weak ideas

Never lower the bar just to deliver a `build` verdict. If an idea lacks real proof, is too slow to build, costs too much to run, or has a fatal incumbent risk, save it immediately with `verdict: "drop"` and a one-line `verdict_why`, then keep looking in the same run if steps remain.
