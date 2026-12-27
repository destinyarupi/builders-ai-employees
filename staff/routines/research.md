# Weekly product research report

Run the weekly Product Researcher workflow step by step:

1. Call `list_findings` first to read all existing findings (including dropped ones) and check whether the owner submitted an idea to research first. Never repeat an idea already covered.
2. Load the `problem-research` skill with `load_skill`.
3. If `list_findings` shows a queued owner idea (from setup or "Research my idea"), research that idea first. Otherwise pick one specific type of person and one concrete job they struggle with, respecting the owner's setup answers and off-limits list.
4. Search public sources using `search_forums` (Hacker News, n8n, OpenAI, Software Recommendations) and `read_app_reviews` (1 to 3 star App Store reviews), plus `web_search` and `web_fetch` for Reddit, review sites, and official product pricing pages. If any forum source is unavailable, keep going with the others and mention which one was down in your final note.
5. Check what people already pay (money or hours), what existing tools cost and miss, and argue honestly against the idea.
6. If the idea does not clear the Build bar, call `save_finding` with `verdict: "drop"` and a clear one-line `verdict_why`, then look for another problem in the same run while you still have steps. Near the end of your steps, stop and say honestly if nothing met the bar.
7. Only when an idea looks strong enough for a `build` verdict, call `deep_work`, open the official documentation and pricing page of every service you plan to recommend, and call `save_finding` with `verdict: "build"` and all five report parts plus verified opened proof links.
8. Finish with a short, plain note to the owner: what you did, what is waiting for their decision (build, drop, or nothing good enough), any source that was down, and what to check first.
