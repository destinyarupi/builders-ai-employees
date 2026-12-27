# Weekly product research report

Run the weekly Product Researcher workflow step by step:

1. Call `list_findings` first to read all existing findings (including dropped ones) and check whether the owner submitted an idea to research first. Never repeat an idea already covered.
2. Load the `problem-research` skill with `load_skill`.
3. If `list_findings` shows a queued owner idea assigned to this run, research that idea first. Otherwise pick one specific type of person and one concrete job they struggle with, respecting the owner's setup answers and off-limits list.
4. Search official public APIs using `search_forums` (Hacker News via Algolia, Software Recommendations on Stack Exchange), plus `web_search` and `web_fetch` for Reddit, review sites, app reviews, and official product pricing pages. If an API source is unavailable, keep going with the others and mention which one was down in your final note.
5. Check what people already pay (money or recurring hours), what existing tools cost and miss, and argue honestly against the idea.
6. If the idea does not clear the Build bar, call `save_finding` with `verdict: "drop"` and a clear one-line `verdict_why`, then look for another problem in the same run while you still have steps. Near the end of your steps, stop and say honestly if nothing met the bar.
7. Only when an idea looks strong enough for a `build` verdict, call `deep_work`, open the official documentation and pricing page of every service you plan to recommend, and call `save_finding` with `verdict: "build"`, `proves_payment: true` on the paying proof item(s), and all five report parts plus verified opened proof links.
8. Finish with a short, plain note to the owner (one or two plain sentences first, no heavy Markdown): what you did, what is waiting for their decision, any source that was down, and what to check first.
