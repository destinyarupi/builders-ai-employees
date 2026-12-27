-- Part 5: the Career Manager.

-- The owner's own resume. The file is kept so that it can be read again. Nothing is claimed
-- from it until the owner has checked the lines and approved them.
CREATE TABLE resumes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file_name   text NOT NULL,
  mime        text NOT NULL CHECK (mime IN ('application/pdf', 'text/plain')),
  data        bytea NOT NULL,
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'review', 'approved')),
  header      jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_at timestamptz,
  is_sample   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX resumes_one_approved ON resumes ((true)) WHERE status = 'approved' AND is_sample = false;
CREATE UNIQUE INDEX resumes_one_open ON resumes ((true)) WHERE status IN ('new', 'review') AND is_sample = false;
ALTER TABLE resumes ENABLE ROW LEVEL SECURITY;

-- One line of the resume. Lines with the same entry number belong to the same job or school.
CREATE TABLE resume_lines (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  resume_id bigint NOT NULL REFERENCES resumes (id) ON DELETE CASCADE,
  entry     integer NOT NULL,
  position  integer NOT NULL,
  section   text NOT NULL CHECK (section IN ('job', 'project', 'education', 'skills', 'other')),
  title     text NOT NULL,
  company   text,
  place     text,
  dates     text,
  body      text NOT NULL,
  UNIQUE (resume_id, entry, position)
);
ALTER TABLE resume_lines ENABLE ROW LEVEL SECURITY;

-- Job posts that a search brought back. A post is closed once it is scored, so it is never read twice.
CREATE TABLE job_posts (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref_key        text NOT NULL UNIQUE,
  source         text NOT NULL,
  company        text NOT NULL,
  title          text NOT NULL,
  place          text,
  pay            text,
  posted_on      date,
  url            text NOT NULL,
  detail_url     text,
  body           text NOT NULL,
  opened_chat_id bigint REFERENCES employee_chats (id) ON DELETE SET NULL,
  scored_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_posts_updated_idx ON job_posts (updated_at);
ALTER TABLE job_posts ENABLE ROW LEVEL SECURITY;

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS ref_key text,
  ADD COLUMN IF NOT EXISTS post_text text,
  ADD COLUMN IF NOT EXISTS why text,
  ADD COLUMN IF NOT EXISTS company_url text,
  ADD COLUMN IF NOT EXISTS contact_role text,
  ADD COLUMN IF NOT EXISTS contact_source text,
  ADD COLUMN IF NOT EXISTS prepared_at timestamptz,
  ADD COLUMN IF NOT EXISTS follow_up_count integer NOT NULL DEFAULT 0 CHECK (follow_up_count >= 0),
  ADD COLUMN IF NOT EXISTS thread_ref text,
  ADD COLUMN IF NOT EXISTS last_message_ref text,
  ADD COLUMN IF NOT EXISTS last_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS mail_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS saved_by_chat_id bigint REFERENCES employee_chats (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX jobs_one_per_post ON jobs (ref_key) WHERE ref_key IS NOT NULL AND is_sample = false;

-- The fitted resume of one job, exactly as the owner downloads it.
CREATE TABLE job_resumes (
  job_id     bigint PRIMARY KEY REFERENCES jobs (id) ON DELETE CASCADE,
  file_name  text NOT NULL,
  data       bytea NOT NULL,
  headline   text NOT NULL,
  summary    text NOT NULL,
  lines      jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE job_resumes ENABLE ROW LEVEL SECURITY;

-- Every incoming email that belongs to an application.
CREATE TABLE job_mail (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id      bigint NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  mail_ref    text NOT NULL,
  thread_ref  text,
  sender      text NOT NULL,
  subject     text,
  body        text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('mail', 'notice', 'out_of_office', 'bounce')),
  handled     boolean NOT NULL DEFAULT false,
  received_at timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, mail_ref)
);
CREATE INDEX job_mail_job_idx ON job_mail (job_id, received_at DESC);
ALTER TABLE job_mail ENABLE ROW LEVEL SECURITY;

-- One open draft of each kind for one job, also when two runs write at the same moment.
CREATE UNIQUE INDEX employee_drafts_one_open_per_job
  ON employee_drafts (target_id, (CASE WHEN step IS NULL THEN kind ELSE step END))
  WHERE target_table = 'jobs' AND is_sample = false
    AND status IN ('waiting', 'returned', 'sending', 'unsure');
