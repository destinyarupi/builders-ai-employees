# Weekly watchlist check

Check every item on your saved Watchlist (in your memory under `Watchlist`):

1. Call `list_findings`, then call `read_finding` on any saved finding that relates to the products, rivals, or topics on your watchlist so you can compare new facts against what was saved last time.
2. For each watchlist item (at most 8), open the relevant pages with `web_fetch` or `search_forums` and check for meaningful changes since last time: price changes, new features, fresh bad reviews, or a new rival.
3. If a change affects an earlier finding, call `update_finding` with the update and any newly opened proof links. Never try to overrule an owner's decision; the server keeps their decision and flags the finding for them to look again.
4. Update the watchlist memory note with `remember` (passing `replaces`) if the current state changed.
5. Finish with a short, plain note to the owner: which items you checked, what changed (or that nothing meaningful changed), any findings updated, and any source that was down.
