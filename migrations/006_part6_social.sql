-- Part 6: the Social Media Manager.

-- An approved post waits for its planned time. The owner can take it back until then.
ALTER TABLE employee_drafts DROP CONSTRAINT IF EXISTS employee_drafts_status_check;
ALTER TABLE employee_drafts ADD CONSTRAINT employee_drafts_status_check
  CHECK (status IN ('waiting', 'approved', 'sending', 'sent', 'unsure', 'returned', 'dropped', 'sent_by_hand'));

CREATE INDEX employee_drafts_planned_idx ON employee_drafts (planned_at) WHERE status = 'approved';

-- One post has at most one open draft, also when two runs write at the same moment.
CREATE UNIQUE INDEX employee_drafts_one_open_per_post
  ON employee_drafts (target_id)
  WHERE target_table = 'posts' AND is_sample = false
    AND status IN ('waiting', 'approved', 'returned', 'sending', 'unsure');

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS added_by_owner boolean NOT NULL DEFAULT false,
  -- An idea of the owner is written up by itself once. This says when that was tried.
  ADD COLUMN IF NOT EXISTS auto_written_at timestamptz,
  ADD COLUMN IF NOT EXISTS posted_at timestamptz,
  ADD COLUMN IF NOT EXISTS saved_by_chat_id bigint REFERENCES employee_chats (id) ON DELETE SET NULL;

-- What the Monday search found. A creator is never brought twice, so their key stays here.
CREATE TABLE trends (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('creator', 'topic', 'script')),
  title      text NOT NULL,
  name_key   text NOT NULL,
  url        text NOT NULL,
  numbers    text,
  why        text NOT NULL,
  how        text NOT NULL,
  script     text,
  status     text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'used', 'no')),
  post_id    bigint REFERENCES posts (id) ON DELETE SET NULL,
  is_sample  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX trends_one_per_creator ON trends (name_key) WHERE kind = 'creator' AND is_sample = false;
CREATE INDEX trends_created_idx ON trends (created_at DESC);
ALTER TABLE trends ENABLE ROW LEVEL SECURITY;
