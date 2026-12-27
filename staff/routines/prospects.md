# Find new companies

1. Call `check_mailbox` first. If someone waits for an answer, load the `first-email` skill, call `deep_work` and write those answers before anything else.
2. The answer also says how many first emails and how many new companies are still allowed. If either is zero, finish with a short note.
3. If the owner added companies that have no message yet, start with those.
4. Load the `outreach` skill. Look for companies in the group the owner picked, in the countries they allow. Skip every company that is already on the list.
5. For each good one, save it with `save_company`. If the server refuses the reason, find a better one or drop the company.
6. Load the `first-email` skill, call `deep_work`, and save one first message for each saved company with `save_draft`, step `first`.
7. Stop at the limit, or earlier when nothing more is good enough.
8. Finish with a short, plain note to the owner (one or two plain sentences first, no heavy Markdown): how many messages wait for them, which company is the strongest and why, and what you were not sure about.
