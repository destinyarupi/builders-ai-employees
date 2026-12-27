# Follow up on applications

1. Call `check_mailbox`. If the mailbox could not be read, write nothing, say so in your final note, and stop.
2. Go through the emails first. For each one, decide what it is:
   - It says where the job stands: `set_job_status` with their exact words, and the next step for the owner, such as the day of a call.
   - It asks the owner something: load the `application` skill, call `deep_work`, and save one draft with step `reply`.
   - It is a plain "we got it": `set_job_status` with `applied`.
3. Then the follow-ups that are due. Load the `application` skill and call `deep_work`. Nobody saved as contact yet? Look for the recruiter or hiring manager once and use `save_contact`. Save one draft with step `followup` for each job, and bring something new.
4. Finish with a short, plain note to the owner (one or two plain sentences first, no heavy Markdown): who wrote and what they want, how many drafts wait, and which follow-ups you skipped and why.
