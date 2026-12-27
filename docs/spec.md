# Product specification: Builder's AI Employees

The days, times and numbers here are starting values. Each one is a setting the owner can change. "You" means the owner.

> Note on scope for this repository:
> - "Build it" on a Product Researcher finding gives a build brief you can copy into a coding tool (there is no separate task list).
> - The Social Media Manager reads a small "What I did" box on its page, the shared log, and its setup answers (no separate task list).
> - Monday trends use web search in v1. Direct YouTube, Instagram, and X reading APIs, plus voice note transcription, are marked for later.

### General setup questions

1. Which employee do you want first? *Suggested: Product Researcher.*
2. What will you name each one? *Suggested: keep the job title.*
3. What do you do, who is it for, and what proof do you have? Employees may only claim what is written here.
4. What must never appear in anything they write?
5. Which time zone are you in? Every routine runs on it.
6. What is the most you want to spend on AI in a month? *Suggested: $20.*

Each employee also has its own questions. They are at the end of its section.

## What each one does

| Employee | What it brings you | What you do |
| --- | --- | --- |
| Product Researcher | One problem worth solving each week, with proof and a build brief | Build it, later, or no |
| Client Outreach | Companies with a fresh reason to write to them, a personal first email, follow-ups | Approve each email |
| Career Manager | Open roles that fit, a fitted resume, a letter, answers for the form, follow-ups | Choose, then press submit on the form |
| Social Media Manager | Post ideas, drafts in your voice, photo requests, weekly trends | Approve each post |

### What makes an employee start

All four start in the same ways:

1. **The clock.** Each routine has its days and a time. This is how most of the work happens, without you asking.
2. **You, in a chat.** For example: "Look for jobs again, only part-time ones."
3. **The Run now button** on a routine.
4. **A button on an item**, such as Prepare it, Write to them, Build it or Write it.
5. **A draft you send back** with a note. It changes that draft in the same chat.

Nothing else wakes them. A new job on a board does not start a search. The next routine finds it.

### The week at a glance

| Employee | Routine | Days | Time |
| --- | --- | --- | --- |
| Career Manager | Look for jobs | Monday to Friday | 07:30 |
| Career Manager | Follow up on applications | Monday, Wednesday, Friday | 09:00 |
| Client Outreach | Find new companies | Tuesday, Thursday | 08:00 |
| Client Outreach | Write follow-ups that are due | Monday to Friday | 09:00 |
| Client Outreach | Weekly numbers | Friday | 15:00 |
| Product Researcher | Check the watchlist | Monday | 08:00 |
| Product Researcher | One full report | Friday | 08:00 |
| Social Media Manager | Trends | Monday | 05:30 |
| Social Media Manager | Write your next personal post | Sunday, Tuesday, Thursday | 06:30 |
| Social Media Manager | Write your next company post | Monday, Wednesday | 06:30 |
| Social Media Manager | Weekly review | Friday | 16:00 |

### Product Researcher

Finds problems people would pay to have solved, and brings proof and a build plan. It writes to nobody, so it is the easiest one to start with.

**When it runs:** one full report on Friday at 08:00, and a look at the watchlist on Monday at 08:00. You can also save an idea of your own, and it takes that one first.

#### How many

| What | Number |
| --- | --- |
| Reports | 1 idea a week, researched fully |
| Sources for each idea | Several, with every link opened |
| Things on the watchlist | 8 at most |

#### One Friday, step by step

1. It reads its old findings, so it never brings the same idea twice.
2. It takes your saved idea, or looks for a new problem.
3. It names one type of person and one job they do, and reads how they complain in their own words using official public APIs (Hacker News via Algolia and Software Recommendations on Stack Exchange) plus web search and web fetch for Reddit, review sites, and app reviews.
4. It checks who already pays, in money or in hours, and what the existing tools cost and miss.
5. It argues against the idea: platform rules, a big company that could add it for free, people who complain but never switch.
6. If the idea is weak, it saves it as a drop with one line why, and keeps looking in the same run.
7. For a good one, the stronger model weighs it and writes the build plan. It opens the official docs and prices of every service it names.

#### How it decides

There are two verdicts, build or drop. "Build" needs all of this:

- Two different people with the problem, on two different pages it opened.
- One sign that people pay.
- A first version in two weeks or less.
- Running costs of $20 a month or less before the first customer.

It never lowers this bar to have something to show. If nothing is good enough, it says so.

#### What it hands you

1. **The problem:** who has it, how often, what it costs them, one real example, and the case against it.
2. **The proof:** every link, and what it shows.
3. **Money and rivals:** who pays today, what exists, where it falls short, and a price to start with.
4. **How to build it:** what version one does and leaves out, the tools with costs, the steps with a rough time for each, and what only you can do.
5. **How to launch it:** where to publish it, and two post ideas.

#### What you do

You press Build it, Later, No, or Ask a question. Build it produces a clean build brief ready to copy into your coding tool.

#### The watchlist

On Monday it opens each saved product or subject and compares it with last time: price, new features, bad reviews, a new rival. If that changes an old finding, it updates the finding. With an empty list, the run is skipped and costs nothing.

#### What it needs from you first

**Things:** no accounts. The two official APIs below can be read without a key.

#### Public APIs fetched by the server (checked 2026-12-27)

Every other website (including Reddit, review sites, and app store pages) goes through Claude's `web_search` and `web_fetch` when a page opens. Server fetches allow `https://` only, check the host on every redirect, enforce a timeout and size limit, cache answers for 6 hours, and delete expired cache rows automatically on the clock.

| Source | Host | Endpoint used | Terms and requirements |
| --- | --- | --- | --- |
| Hacker News | `hn.algolia.com` | `/api/v1/search_by_date` | [Algolia HN Search API](https://hn.algolia.com/api) (official keyless public API, 10,000 req/hour per IP) |
| Software Recommendations | `api.stackexchange.com` | `/2.3/search/advanced?site=softwarerecs&filter=withbody` | [Stack Exchange API Terms of Use](https://stackexchange.com/legal/api-terms) (official keyless public API, 300 req/day per IP). Requires visible attribution to Stack Exchange / Software Recommendations, showing the author name and direct link under CC BY-SA, respecting API `backoff` headers and caching (>= 1 minute between identical queries), and never using the data to train or build AI models. |

**Sources intentionally left out of server fetches:** the n8n community forum (its terms prohibit automated access and `robots.txt` blocks `/search`), the OpenAI developer forum (its terms prohibit programmatic data extraction and `robots.txt` blocks `/search`), and Apple's `itunes.apple.com` review RSS/search feeds (`robots.txt` blocks `/*/rss/*` and `/search*`, and the Search API docs do not cover reviews).

**Questions, with a suggested answer to change:**

1. Whose problems should it look at? *Suggested: anyone's, if AI, a small tool or an automation can solve it.*
2. What is off limits? *Suggested: health, banking, crypto, gambling and adult.*
3. What kinds of product? *Suggested: small web tools, AI agents, browser extensions and automation templates. No phone apps at first.*
4. How long may a first version take? *Suggested: two weeks at most.*
5. What may it cost to run before the first customer? *Suggested: $20 a month.*
6. How do you want to earn from it? *Suggested: let it propose a price from what people pay today.*
7. Do you build right away, or first find people who say they would pay?
8. Which idea of your own should it research first?
9. What annoys you in your own work every week? Those often make good first products.

### Client Outreach

Finds businesses with a problem you can fix, and writes to one person there like someone who did the reading.

**When it runs:** new companies on Tuesday and Thursday at 08:00, follow-ups on weekdays at 09:00, and the weekly numbers on Friday at 15:00. You can also ask in the chat, or press Write to them on a company you added yourself.

#### How many

| What | Number |
| --- | --- |
| New companies | 5 each run, so 10 a week |
| People for each company | 1 |
| First email | Under 100 words |
| Follow-ups | 3 at most, 5 days apart |
| Companies with a draft waiting for you | 5 at most. Then it writes no new first emails |

If you want all ten each week, clear the first five before Thursday.

#### One run, step by step

1. It checks for replies first. An answer to a person comes before any new company.
2. It searches the web for companies in the group you picked, and opens their site.
3. It looks for one true, dated reason to write now, on a page it opened itself.
4. It finds the right person and reads what they posted or said in public.
5. It takes only an email address the company has published. If there is none, it writes a message for LinkedIn or the contact form, and you send it.
6. It saves the company with the reason, the date, the page, the country and the time zone.
7. The stronger model writes the email, and it waits for you.

#### How it decides

No reason, no email. A reason also gets old:

| Reason | Stays fresh for |
| --- | --- |
| A public complaint, such as a review about slow replies | 14 days |
| Something broken that it saw on their site, such as a dead booking link | 30 days |
| New funding | 45 days |
| A change: new owner, new location, a launch | 45 days |

A job ad is not a reason, because those belong to the Career Manager. A company is never contacted twice as if it were new.

#### The email

- It opens with one specific thing the person said or did, or something seen on their site.
- Then your own true story that fits that problem, and one easy question.
- No links, files, prices or list of services until they ask.
- If a line could be sent to any other company, it writes that line again.
- The server adds your signature, a line on how to stop the emails, and your postal address.

#### After sending

- Every follow-up brings something new and stays in the same email thread. The mailbox is checked right before.
- A real reply stops the follow-ups. It drafts an answer for you to approve. An out-of-office message does not count as a reply.
- Whoever asks to stop is closed for good on the same day. Read the whole message: "I can't stop laughing, send it" is not a stop.
- An address that bounces gets no more emails.
- On Friday it counts messages, replies, calls and leads, and suggests one thing to try. Under 20 sent messages it shows no percentages, because they would mean nothing.

#### What you do

You approve, edit, send back or drop every email. It leaves when you press Approve and send (or copy and press "I sent it" if no gateway is connected). You see the exact final text first, a list of things to check (a price, a date, a word you banned), and after a rewrite the words that changed.

You can add a company yourself, and mark one as answered, call, won or closed. If nobody can tell whether an answer means "stop", the company waits until you decide, and nothing goes out to it.

#### What it needs from you first

**Things:** an optional sending gateway for your mailbox, a postal address for the footer, and true facts about your work.

**Questions, with a suggested answer to change:**

1. Which group first? *Suggested: one kind of small business, 5 to 30 people, that you understand.*
2. Which countries? *Suggested: one or two, after you check the email rules there.*
3. Who must it never contact? *Suggested: your employer, current clients and anyone close to them.*
4. What is your first small offer and its price? *Suggested: one fix, done in a week, at a fixed price.*
5. What do bigger projects and monthly care cost? It names prices only when they ask.
6. What can you give for free as a first step? *Suggested: a 2-minute video that shows what is broken, only for people who reply.*
7. How many clients can you take at the same time? *Suggested: 2.*
8. Which past work may it mention, and which names must stay out?
9. Which tools do you really know? It must be honest when someone asks.
10. How many new companies a week? *Suggested: 10.*
11. What happens when someone is interested? *Suggested: it drafts a reply, and you approve it. Add a booking link only if you want calls.*
12. Which postal address goes in the footer?
13. How do you sign your emails?
14. Which of your email addresses sends them? Only with a gateway.

**The law:** in the United States every business email needs a truthful subject, a postal address and a way to opt out. [FTC guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) In the United Kingdom you may email limited companies without consent if you say who you are and how to opt out, but most sole traders need to agree first. [ICO guide](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/business-to-business-marketing/) Check the rules of each country you write to.

### Career Manager

Finds open roles, judges them honestly, and prepares the application so that you only have to check it and press submit.

**When it runs:** it searches every weekday at 07:30 and handles follow-ups on Monday, Wednesday and Friday at 09:00. You can also ask for a search in the chat, or press Prepare it on a job it saved.

#### How many

| What | Number |
| --- | --- |
| Search phrases at once | 3 to 8 short ones, such as "ai automation" |
| Age of a job post | 14 days at most, unless you ask for more |
| New roles it gets back from one search | Up to 40, best match first |
| Posts it reads in full each morning | Up to 8 |
| Applications it prepares | Up to 2 a day |
| Applications waiting for you | 5 at most. Then it prepares no more until you clear some |
| Follow-ups for one application | 2 at most |

Some mornings nothing is good enough. Then it prepares nothing and says so.

#### One morning, step by step

1. It reads your answers, your resume, and the jobs and drafts that are already there.
2. It searches all sources at once: Himalayas, Remotive, Remote OK, Jobicy, Arbeitnow (visa jobs in Europe and the UK), this month's "Who is hiring" on Hacker News, and the job pages of companies you like on Greenhouse, Lever and Ashby. If little comes back, it searches once more with other words.
3. The server removes duplicates, every role it judged before, and roles that are only open to people elsewhere.
4. It opens the most promising posts in full. It never judges from a title. It also looks for the same post on the company's own page.
5. It scores each post and closes it, so the same post is never read twice.
6. For the best one or two, it checks that the post is still open and looks up the company. Then it hands the writing to the stronger model.
7. It leaves you a short note: what is waiting, why these, how many it passed, and what to check.

#### How it decides

Three things end it at once: the post is closed, you cannot get the job from your country, or it looks fake. The rest gets a score from 1 to 5 on five parts, each with a reason. The server works out the total.

| Part | Weight | What a 5 means |
| --- | --- | --- |
| Match with your resume | 35% | You have done every must-have and can prove it. One gap you could close in a week or two is a 4 |
| The role | 25% | Most of the day is the work you want |
| Pay | 15% | At or above what you ask. No pay in the post is a 3 |
| Warning signs | 15% | None. A vague company, a post repeated for months, or unpaid test work lowers it |
| Culture | 10% | They treat people well. Unknown is a 3 |

- **4.0 and up:** saved, and the best ones are prepared.
- **3.0 to 3.9:** saved only with a written reason why you should still see it.
- **Below 3.0:** put on the passed list with the reason.

#### What it hands you

- **A resume for this job**, as a PDF. It picks 12 to 20 lines from a list you approved, at least one for each job you had, and writes the headline and summary. The server refuses a number or a tool that is not in your real resume.
- **A letter** of 250 words or less.
- **Answers to the questions on the form.** If only you can know an answer, it writes "Your call" and asks you once.
- **A message to one person**, the recruiter or hiring manager: an email under 120 words if their address is published, or else a LinkedIn message that you send yourself.
- **The score, the reasons and the honest gap**, with a link to the post.

#### What you do

You check the texts, submit the form on the company's site, and press I applied. Most forms block software, so automatic submitting is never built. An email to a recruiter leaves only when you press Approve.

#### Follow-ups

It looks in the mailbox for answers first and updates the job: interview, offer or rejected. If nothing came after five to seven working days and there is a person to write to, it drafts a follow-up with something new in it. When you get an interview, it helps you prepare.

#### Job sources fetched by the server (checked 2026-12-27)

All are public feeds that need no key. Every job keeps the name of its source and a link to the page the source asks for. The 6-hour cache keeps the server under every limit below. The employee tells you when a source did not answer.

| Source | Host | What it asks for |
| --- | --- | --- |
| Himalayas | `himalayas.app` | Visible credit, use its own apply link, do not pass the jobs on to other job boards |
| Remotive | `remotive.com` | At most 4 fetches a day, name it and link back, do not pass the jobs on to other job boards |
| Remote OK | `remoteok.com` | Name it and link back with a normal link, do not use its logo |
| Jobicy | `jobicy.com` | At most one fetch an hour, keep its name and its link |
| Arbeitnow | `www.arbeitnow.com` | Link back |
| Hacker News, "Who is hiring" | `hn.algolia.com` | Same public API as above |
| Greenhouse, Lever, Ashby | `boards-api.greenhouse.io`, `api.lever.co`, `api.eu.lever.co`, `api.ashbyhq.com` | The public job board APIs of the companies you named, up to 25 |

If you turn this app into a public job board, read their terms again: what is fine for your own search is not fine for republishing.

#### Your resume

You upload a PDF or a text file, or paste the text. The employee turns it into lines, and you check, change and approve them. Only approved lines count as true. To read it, the file goes to Claude through your own API key. Each application picks from those lines, and the server compares every number and every tool it knows by name with them. It cannot judge a claim made in ordinary words, so read each text before you use it.

#### What it needs from you first

**Things:** your real resume, and an optional connected mailbox gateway if it may send approved emails and check for answers.

**Questions, with a suggested answer to change:**

1. Which job titles and skills should it search for? *Suggested: five or six titles close to what you have really done.*
2. Remote, hybrid or on site, and in which countries? *Suggested: remote roles open to your country.*
3. Where may you work without a visa? Do you also want jobs that sponsor one? *Suggested: always the plain truth on forms.*
4. Which city and country go on forms? Would you relocate or travel?
5. What pay do you ask for, by the year, month and hour? *Suggested: a bit above the middle when the post names a range.*
6. What is the lowest pay it may apply for?
7. When can you start, and what is your notice period?
8. How many hours a week, and which working hours can you cover?
9. How many years of experience may it claim for each skill? *Suggested: count them from your resume.*
10. What should it say about other work you do, and why you are looking?
11. What goes on questions about gender, ethnicity, health or disability? *Suggested: "Prefer not to say."*
12. Do you agree to a background check? Do you have two references?
13. Would you do an unpaid test task? *Suggested: yes, up to 3 hours.*
14. Which companies or industries should it never apply to?
15. Which companies do you want it to watch? *Suggested: start with 5. The limit is 25.*
16. How many applications a day? *Suggested: 2 at most. A few good ones beat many quick ones.*

### Social Media Manager

Finds ideas, writes posts in your voice, asks you for the photos it needs, and learns from what you change.

**When it runs:** trends on Monday at 05:30, personal posts on Sunday, Tuesday and Thursday at 06:30, company posts on Monday and Wednesday at 06:30, and a review on Friday at 16:00. Each draft is planned for 14:00 the next day. An idea you save without a text is also written up by itself, once.

#### How many

| What | Number |
| --- | --- |
| Personal posts | 3 a week: Monday, Wednesday, Friday |
| Company posts | 2 a week: Tuesday, Thursday |
| Posts waiting for you | 8 at most. Then it writes no new ones |
| Open ideas on the list | 6 at most |
| Open photo and clip requests | 5 at most |
| Trends each week | Up to 5 creators, 5 topics and 3 ready scripts |

#### One post, step by step

1. It looks at what you really did: your "What I did" updates on its page, the shared log, and its setup answers. It also looks at news and open ideas.
2. It picks one true, fresh story. If there is none, it writes nothing and says so.
3. The stronger model writes one version for each platform, in your voice (built from writing samples you paste).
4. If a photo or clip would help, it asks you for one: what to show, photo or clip, upright or sideways, and how many seconds.
5. The notes beside the draft say where every fact comes from.

#### How it decides what to post

- About half of the posts are your real work. The rest is news with your opinion, new tools, and small funny moments that really happened.
- Every product launch gets its own post.
- It does not bring the same kind twice in a row, unless the story is clearly stronger.
- It leaves out a post that a stranger would scroll past.

#### Monday trends

In this version, Monday trends use web search around the topics you set. Each item includes the link, why it worked, and how to use the idea, with Write it and Not for me buttons.

*Later (not in v1):* direct YouTube Data API, Instagram API, and X API trend reading, gallery photo browsing, and voice note transcription.

#### Friday review

It compares its drafts with your final texts and saves what you changed as short lessons. Then it looks at the numbers of the last 30 days, and names one thing to repeat and one to stop. With fewer than 8 posts it gives no averages.

#### What you do

You approve, edit or send back every post. An approved post goes out through your gateway at its planned time, and you can take it back until then. For any other account, and always for Instagram, you copy the text and post it by hand.

#### What it needs from you first

**Things:** pasted writing samples for your voice file, optional gateway for publishing, and real photos or clips you take when requested.

**Questions, with a suggested answer to change:**

1. Which accounts does it write for? Which of them do you post to by hand? *Suggested: start with one platform.*
2. How often, on which days, and at what time? *Suggested: Monday, Wednesday and Friday at 14:00.*
3. What should people know you for? *Suggested: three topics, no more.*
4. What mix of posts do you want? *Suggested: half real work, half news, tools, opinions and funny moments.*
5. What is off limits? *Suggested: client names, your employer, money, politics and where you live.*
6. How should it sound? *Suggested: like you talking, short and honest.*
7. Which pictures may it use? *Suggested: your real photos first, then a simple design in your colors. Never a fake AI photo of you.*
8. Do you want to be on camera? *Suggested: if not, film your screen or workspace for 5 to 15 seconds and record your voice after.*
9. Do you want holiday posts, and for which countries?
10. How much may it spend on reading paid social APIs once added? *Suggested: $0 at first (web search only in v1).*
11. Who approves? *Suggested: you, every post.*

## How it is built

All employees share one engine. They differ in their instructions, tools and records, so adding one takes one new employee file, its text files, and one line in `src/employees/index.ts`.

### Instructions are text files

| File | What it holds | When it is read |
| --- | --- | --- |
| `staff/<employee>.md` | Its job, what good work looks like, what it must not do | Every run |
| `staff/everyone.md` | Shared rules: be honest, show sources, invent nothing, write plainly | Every run |
| `staff/skills/<skill>.md` | How to do one kind of work, such as a cover letter. The first line says when to load it | Only when needed |
| `staff/routines/<routine>.md` | The steps of one scheduled job | When it runs |

### The engine

1. A chat message, a routine or a draft you sent back goes into a queue. The work runs in the background.
2. The server sends Claude the tools, the standing instructions, the last 30 messages, and then what is new: date, notes, what waits on you, the shared log and the request. Keep this order so prompt caching works.
3. Claude picks a tool, the server runs it and sends the result back, until the work is done. Stop after 40 steps.
4. Only add to the message list during a run. Never edit earlier blocks.
5. Save the steps and the cost after every call. A failed run says why and has a Try again button.
6. One chat and one other job at a time for each employee, enforced by a unique index in Postgres.

### Memory

- Each employee keeps short notes: lessons from your edits, your answers, your voice, things to watch. You can read, change and delete them.
- All notes go into every run, so each kind has character and count limits.
- One shared log shows what every employee did and found, so they can use each other's work.
- A question for you waits in your list, four at most for each employee. Your answer is saved so it is not asked again.

### Routines

The server checks once a minute what is due.

- Each routine has days, a time, an on and off switch and a Run now button.
- It starts at most once a day, even after a restart or daylight saving change.
- If the server was off at that time, the routine still starts within three hours. After that it waits for its next day.
- If there is nothing to do, the server skips the run without calling Claude. That costs nothing.
- Every routine ends with a short note to you: what it did, what waits for you, and what to check.

### Approval

- No employee has a tool that sends, publishes, pays or deletes. It can only save a draft.
- Your Approve covers one exact text via a SHA-256 fingerprint of recipient, account, subject, body, files and planned time. If anything changed since you opened it, the server refuses with 409.
- Approve transitions `waiting` to `sending` in one conditional SQL statement. Every send has its own idempotency key. If delivery is uncertain, the draft becomes `unsure` and is never retried automatically.
- Send back, with your note, starts a new run on the same draft.
- Before it sends, the server looks in the mailbox once more. If they answered in the meantime, the follow-up does not leave.
- The format between the app and your gateway is in [gateway.md](gateway.md), with a ready n8n workflow.

### Tables

| Table | What it holds |
| --- | --- |
| `employee_threads`, `employee_chats` | Chats, and each run with its status, steps, cost and error |
| `employee_notes`, `employee_log` | Memory and the shared log |
| `employee_routines` | Days, time, on or off, measured cost |
| `employee_drafts` | Every text that may go out, its approval fingerprint and send status |
| `employee_questions` | Questions for you and your answers |
| `passed_on` | Roles and companies already judged |
| `resumes`, `resume_lines` | The resume you approved, and a newer one while you are still checking it, each with its lines |
| `job_posts` | Job posts a search found, with the full text once opened |
| `job_resumes` | The fitted PDF resume of each application |
| `job_mail` | Emails received about your applications |
| `jobs`, `outreach`, `research`, `posts`, `shots` | The work itself |
| `outreach_mail` | Emails received from companies you wrote to |
| `do_not_contact` | Companies that asked to stop and addresses that bounced. Deleting a company does not remove it from here |
| `settings` | Setup answers, customizations and facts about you |
