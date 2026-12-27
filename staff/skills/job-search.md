# Finding and judging jobs

## Search phrases

- 3 to 8 short phrases, one to three words each, such as "ai automation" or "support engineer". Long phrases find nothing.
- Take them from the job titles and skills in the owner's answers. Mix titles and skills.
- Never put a place, a pay or "remote" in a phrase. The server filters places by itself.

## Which posts to open

Pick by title, company, place and date together. Newer first. Skip two posts of the same company unless they are really different jobs. A title proves nothing, so never score from it.

## Three things that end it at once

Give `knock_out` instead of a score:

- `closed`: the post says so, or its page is gone.
- `place`: the owner cannot get this job from where they live. Look for "must be based in", "US only", "authorized to work", time zones nobody could cover. "Remote" alone does not say from where.
- `fake`: money or a bank card is asked for, the contact is only on a chat app, the pay is far too high for the work, or the company cannot be found.

## The five scores

Each score is a whole number from 1 to 5 with one honest sentence. The server works out the total.

| Part | 5 | 3 | 1 |
| --- | --- | --- | --- |
| `resume` | Every must-have is proven by an approved line | Two must-haves are missing | Another profession |
| `role` | Most of the day is the work the owner wants | Half of it | Hardly any |
| `pay` | At or above what the owner asks | The post does not say | Below the lowest pay |
| `warnings` | None | A few vague spots | Several clear signs |
| `culture` | Proof that they treat people well | Unknown | Proof that they do not |

- One gap the owner could close in a week or two makes `resume` a 4.
- Warning signs: a vague company, the same post repeated for months, unpaid test work beyond what the owner accepts, "wear many hats" next to a long list of senior duties.
- Compare pay in the same unit. A year is 12 months or about 2,000 hours.
- Do not be kind. A saved job costs the owner time. A 3 that you call a 4 ends in a no.

## The gap and the reason

- `gap` is the main thing missing, in words the owner can use: "They ask for three years of Go. Your lines show none."
- Between 3 and 4, `why` must hold a real reason to look anyway, such as a dream company or a pay far above the rest. "Interesting role" is not a reason.

## A post the owner gave you

Open its page with `web_fetch`, then call `read_job_post` with url, company and title, and score it like any other. Tell the owner the score, the gap and what you would do.
