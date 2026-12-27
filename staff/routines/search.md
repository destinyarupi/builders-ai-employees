# Look for jobs

1. Call `check_mailbox`. If a company wrote, deal with it first: `set_job_status` when the email says where the job stands, or a reply with `save_draft` when they ask something. The answer also says how many applications you may still prepare, and which saved jobs are good enough and not prepared yet.
2. Call `list_resume_lines`. No approved resume? Say so in one sentence and stop.
3. Load the `job-search` skill and call `search_jobs` with 3 to 8 short phrases from the owner's answers.
4. Little came back? Search once more with other words. Then work with what you have.
5. Open the most promising posts with `read_job_post`, one after the other, and close each one with `score_job` before you open the next.
6. For the best one or two with 4.0 or more, and only while you may still prepare some: load the `application` skill, check that the post is still open, look up the company, call `deep_work`, then `make_resume` and `save_draft`.
7. Finish with a short, plain note to the owner (one or two plain sentences first, no heavy Markdown): what waits for them, why these, how many you passed on, what to check, and any source that could not be read.

Some mornings nothing is good enough. Then prepare nothing and say so. That is a good run.
