-- Part 3: Routines, persistent 6-hour source cache, Product Researcher fields,
-- owner idea queue, and duplicate Run-now protection.

CREATE TABLE source_cache (
  url        text PRIMARY KEY,
  status     integer NOT NULL,
  body       text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX source_cache_expires_idx ON source_cache (expires_at);
ALTER TABLE source_cache ENABLE ROW LEVEL SECURITY;

ALTER TABLE employee_routines
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS last_summary text,
  ADD COLUMN IF NOT EXISTS last_cost double precision CHECK (last_cost IS NULL OR last_cost >= 0),
  ADD COLUMN IF NOT EXISTS last_chat_id bigint REFERENCES employee_chats (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS schedule_armed_at timestamptz,
  ADD COLUMN IF NOT EXISTS deferred_due_on date;

ALTER TABLE employee_chats
  ADD COLUMN IF NOT EXISTS is_manual boolean NOT NULL DEFAULT false;

-- Prevent the same routine from being queued or running twice at the same time.
CREATE UNIQUE INDEX IF NOT EXISTS employee_chats_one_routine_active
  ON employee_chats (employee, routine_key)
  WHERE routine_key IS NOT NULL AND is_sample = false AND status IN ('queued', 'working');

ALTER TABLE research
  ADD COLUMN IF NOT EXISTS v1_days integer CHECK (v1_days IS NULL OR (v1_days >= 1 AND v1_days <= 365)),
  ADD COLUMN IF NOT EXISTS monthly_cost double precision CHECK (monthly_cost IS NULL OR monthly_cost >= 0),
  ADD COLUMN IF NOT EXISTS owner_idea boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS watchlist_notes text,
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false;

CREATE TABLE research_ideas (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  idea               text NOT NULL,
  status             text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'in_progress', 'used')),
  claimed_by_chat_id bigint REFERENCES employee_chats (id) ON DELETE SET NULL,
  finding_id         bigint REFERENCES research (id) ON DELETE SET NULL,
  is_sample          boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  used_at            timestamptz
);
CREATE INDEX research_ideas_status_idx ON research_ideas (status, id ASC);
ALTER TABLE research_ideas ENABLE ROW LEVEL SECURITY;
