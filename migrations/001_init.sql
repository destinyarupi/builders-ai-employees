-- Initial schema for Builder's AI Employees.
-- Contains table definitions only; no personal records are inserted here.
-- Employee IDs are validated by slug pattern so adding a new employee requires
-- no schema migration.

CREATE TABLE settings (
  key   text PRIMARY KEY,
  value text NOT NULL,
  at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE employee_threads (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee   text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  title      text NOT NULL,
  kind       text NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat', 'routine', 'draft')),
  is_sample  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX employee_threads_emp_idx ON employee_threads (employee, updated_at DESC);
ALTER TABLE employee_threads ENABLE ROW LEVEL SECURITY;

CREATE TABLE employee_chats (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread_id   bigint REFERENCES employee_threads (id) ON DELETE CASCADE,
  employee    text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  routine_key text,
  draft_id    bigint,
  question    text NOT NULL,
  answer      text,
  status      text NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued', 'working', 'done', 'failed')),
  steps       jsonb NOT NULL DEFAULT '[]'::jsonb,
  usage       jsonb NOT NULL DEFAULT '{}'::jsonb,
  cost        double precision NOT NULL DEFAULT 0 CHECK (cost >= 0),
  error       text,
  is_sample   boolean NOT NULL DEFAULT false,
  asked_at    timestamptz NOT NULL DEFAULT now(),
  started_at  timestamptz,
  finished_at timestamptz
);
CREATE INDEX employee_chats_emp_idx ON employee_chats (employee, asked_at DESC);
CREATE INDEX employee_chats_thread_idx ON employee_chats (thread_id, id ASC);
-- Enforce at most one active chat and one active routine/draft job per employee in Postgres.
CREATE UNIQUE INDEX employee_chats_one_chat_working
  ON employee_chats (employee)
  WHERE status = 'working' AND routine_key IS NULL AND draft_id IS NULL;
CREATE UNIQUE INDEX employee_chats_one_job_working
  ON employee_chats (employee)
  WHERE status = 'working' AND (routine_key IS NOT NULL OR draft_id IS NOT NULL);
ALTER TABLE employee_chats ENABLE ROW LEVEL SECURITY;

CREATE TABLE employee_notes (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee  text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  kind      text NOT NULL CHECK (kind ~ '^[a-z][a-z0-9_-]{1,31}$'),
  body      text NOT NULL,
  is_sample boolean NOT NULL DEFAULT false,
  at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX employee_notes_emp_idx ON employee_notes (employee, kind, id ASC);
CREATE UNIQUE INDEX employee_notes_one_voice
  ON employee_notes (employee)
  WHERE kind = 'voice' AND is_sample = false;
ALTER TABLE employee_notes ENABLE ROW LEVEL SECURITY;

CREATE TABLE employee_log (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee  text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  told      text CHECK (told IS NULL OR told ~ '^[a-z][a-z0-9_-]{1,31}$'),
  kind      text NOT NULL DEFAULT 'note'
            CHECK (kind IN ('note', 'did', 'owner', 'question', 'answer')),
  body      text NOT NULL,
  answers   bigint REFERENCES employee_log (id) ON DELETE SET NULL,
  is_sample boolean NOT NULL DEFAULT false,
  at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX employee_log_at_idx ON employee_log (at DESC);
ALTER TABLE employee_log ENABLE ROW LEVEL SECURITY;

CREATE TABLE employee_routines (
  employee      text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  routine_key   text NOT NULL CHECK (routine_key ~ '^[a-z][a-z0-9_-]{1,31}$'),
  enabled       boolean NOT NULL DEFAULT false,
  days          text[] NOT NULL,
  run_time      text NOT NULL CHECK (run_time ~ '^\d{2}:\d{2}$'),
  last_run_on   date,
  last_run_at   timestamptz,
  last_status   text CHECK (last_status IS NULL OR last_status IN ('done', 'skipped', 'failed')),
  avg_cost      double precision CHECK (avg_cost IS NULL OR avg_cost >= 0),
  measured_runs integer NOT NULL DEFAULT 0 CHECK (measured_runs >= 0),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (employee, routine_key)
);
ALTER TABLE employee_routines ENABLE ROW LEVEL SECURITY;

CREATE TABLE employee_drafts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee     text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  kind         text NOT NULL CHECK (kind IN ('email', 'message', 'letter', 'answers', 'post', 'followup')),
  target_table text CHECK (target_table IS NULL OR target_table IN ('jobs', 'outreach', 'research', 'posts')),
  target_id    bigint,
  recipient    text,
  account      text,
  subject      text,
  body         text NOT NULL,
  files        jsonb NOT NULL DEFAULT '[]'::jsonb,
  planned_at   timestamptz,
  notes        text,
  sources      jsonb NOT NULL DEFAULT '[]'::jsonb,
  status       text NOT NULL DEFAULT 'waiting'
               CHECK (status IN ('waiting', 'sending', 'sent', 'unsure', 'returned', 'dropped', 'sent_by_hand')),
  fingerprint  text,
  send_key     text UNIQUE,
  send_error   text,
  sending_at   timestamptz,
  sent_at      timestamptz,
  is_sample    boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX employee_drafts_emp_idx ON employee_drafts (employee, status, updated_at DESC);
ALTER TABLE employee_drafts ENABLE ROW LEVEL SECURITY;

CREATE TABLE employee_questions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee    text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  question    text NOT NULL,
  answer      text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'dismissed')),
  is_sample   boolean NOT NULL DEFAULT false,
  asked_at    timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);
CREATE INDEX employee_questions_emp_idx ON employee_questions (employee, status, asked_at DESC);
ALTER TABLE employee_questions ENABLE ROW LEVEL SECURITY;

CREATE TABLE passed_on (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee   text NOT NULL CHECK (employee ~ '^[a-z][a-z0-9_-]{1,31}$'),
  kind       text NOT NULL CHECK (kind IN ('job', 'company')),
  ref_key    text NOT NULL,
  company    text NOT NULL,
  title      text,
  url        text,
  reason     text NOT NULL,
  is_sample  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee, kind, ref_key)
);
CREATE INDEX passed_on_emp_idx ON passed_on (employee, created_at DESC);
ALTER TABLE passed_on ENABLE ROW LEVEL SECURITY;

CREATE TABLE jobs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company     text NOT NULL,
  title       text NOT NULL,
  contact     text,
  email       text,
  url         text,
  source      text,
  status      text NOT NULL DEFAULT 'saved'
              CHECK (status IN ('saved', 'applied', 'interview', 'offer', 'rejected', 'withdrawn')),
  pay         text,
  place       text,
  posted_on   date,
  score       double precision CHECK (score IS NULL OR (score >= 1 AND score <= 5)),
  score_parts jsonb NOT NULL DEFAULT '{}'::jsonb,
  gap         text,
  resume_file text,
  sent_on     date,
  next_step   text,
  due_at      timestamptz,
  notes       text,
  is_sample   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_updated_idx ON jobs (updated_at DESC);
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;

CREATE TABLE outreach (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company         text NOT NULL,
  title           text,
  contact         text,
  email           text,
  url             text,
  source          text,
  status          text NOT NULL DEFAULT 'to_contact'
                  CHECK (status IN ('to_contact', 'sent', 'replied', 'call', 'won', 'closed')),
  reason          text,
  reason_kind     text CHECK (reason_kind IS NULL OR reason_kind IN ('complaint', 'broken', 'funding', 'change')),
  reason_on       date,
  country         text,
  timezone        text,
  register_url    text,
  stopped         boolean NOT NULL DEFAULT false,
  bounced         boolean NOT NULL DEFAULT false,
  sent_on         date,
  follow_up_count integer NOT NULL DEFAULT 0 CHECK (follow_up_count >= 0),
  next_step       text,
  due_at          timestamptz,
  notes           text,
  is_sample       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outreach_updated_idx ON outreach (updated_at DESC);
ALTER TABLE outreach ENABLE ROW LEVEL SECURITY;

CREATE TABLE research (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title          text NOT NULL,
  who            text,
  problem        text,
  how_often      text,
  cost_to_them   text,
  example        text,
  case_against   text,
  proof          jsonb NOT NULL DEFAULT '[]'::jsonb,
  pay_today      text,
  rivals         text,
  pricing        text,
  build_scope    text,
  build_stack    text,
  build_steps    text,
  build_by_owner text,
  launch_where   text,
  launch_posts   text,
  verdict        text CHECK (verdict IS NULL OR verdict IN ('build', 'drop')),
  verdict_why    text,
  status         text NOT NULL DEFAULT 'new'
                 CHECK (status IN ('new', 'build', 'later', 'no', 'dropped')),
  notes          text,
  is_sample      boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX research_updated_idx ON research (updated_at DESC);
ALTER TABLE research ENABLE ROW LEVEL SECURITY;

CREATE TABLE posts (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title           text NOT NULL,
  body            text,
  drafted         text,
  owner_body      text,
  owner_edited_at timestamptz,
  platform        text CHECK (platform IS NULL OR platform IN ('linkedin_personal', 'linkedin_company', 'x', 'x_personal', 'instagram', 'instagram_personal', 'threads', 'newsletter', 'website')),
  topic           text CHECK (topic IS NULL OR topic IN ('work', 'news', 'funny', 'launch')),
  status          text NOT NULL DEFAULT 'idea'
                  CHECK (status IN ('idea', 'draft', 'approved', 'scheduled', 'posted', 'skipped')),
  post_at         timestamptz,
  media           text,
  url             text,
  impressions     bigint CHECK (impressions IS NULL OR impressions >= 0),
  likes           bigint CHECK (likes IS NULL OR likes >= 0),
  comments        bigint CHECK (comments IS NULL OR comments >= 0),
  shares          bigint CHECK (shares IS NULL OR shares >= 0),
  notes           text,
  is_sample       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX posts_updated_idx ON posts (updated_at DESC);
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;

CREATE TABLE shots (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title      text NOT NULL,
  media      text NOT NULL DEFAULT 'photo' CHECK (media IN ('photo', 'clip')),
  seconds    integer CHECK (seconds IS NULL OR seconds > 0),
  hold       text CHECK (hold IS NULL OR hold IN ('upright', 'sideways')),
  post_id    bigint REFERENCES posts (id) ON DELETE SET NULL,
  notes      text,
  status     text NOT NULL DEFAULT 'wanted' CHECK (status IN ('wanted', 'done', 'skipped')),
  is_sample  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shots_updated_idx ON shots (updated_at DESC);
ALTER TABLE shots ENABLE ROW LEVEL SECURITY;
