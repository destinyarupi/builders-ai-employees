-- Part 4: approval, the sending gateway, and Client Outreach.

-- Drafts: what step this is, what the checks flagged, what the last version said,
-- and the mail thread it belongs to. "version" goes up on every change, so an
-- approval of an older version can never go through.
ALTER TABLE employee_drafts
  ADD COLUMN IF NOT EXISTS step text CHECK (step IS NULL OR step IN ('first', 'followup', 'reply')),
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS previous jsonb,
  ADD COLUMN IF NOT EXISTS return_note text,
  ADD COLUMN IF NOT EXISTS thread_ref text,
  ADD COLUMN IF NOT EXISTS reply_to_ref text,
  ADD COLUMN IF NOT EXISTS sent_text text,
  ADD COLUMN IF NOT EXISTS message_ref text;

-- One company has at most one open draft, also when two runs write at the same moment.
CREATE UNIQUE INDEX IF NOT EXISTS employee_drafts_one_open_per_company
  ON employee_drafts (target_id)
  WHERE target_table = 'outreach' AND is_sample = false
    AND status IN ('waiting', 'returned', 'sending', 'unsure');

ALTER TABLE outreach
  ADD COLUMN IF NOT EXISTS domain text,
  ADD COLUMN IF NOT EXISTS name_key text,
  ADD COLUMN IF NOT EXISTS contact_role text,
  ADD COLUMN IF NOT EXISTS email_source text,
  ADD COLUMN IF NOT EXISTS reason_url text,
  ADD COLUMN IF NOT EXISTS reason_quote text,
  ADD COLUMN IF NOT EXISTS added_by_owner boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS saved_by_chat_id bigint REFERENCES employee_chats (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS thread_ref text,
  ADD COLUMN IF NOT EXISTS last_message_ref text,
  ADD COLUMN IF NOT EXISTS last_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS replied_at timestamptz,
  ADD COLUMN IF NOT EXISTS call_at timestamptz,
  ADD COLUMN IF NOT EXISTS won_at timestamptz,
  ADD COLUMN IF NOT EXISTS mail_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS hold text,
  ADD COLUMN IF NOT EXISTS stopped_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS outreach_one_per_domain
  ON outreach (domain) WHERE domain IS NOT NULL AND is_sample = false;

-- The do-not-contact list. It has no link to the outreach table on purpose:
-- deleting a company must never open the door again.
CREATE TABLE do_not_contact (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('domain', 'email', 'name')),
  value      text NOT NULL,
  why        text NOT NULL CHECK (why IN ('stop', 'bounce')),
  company    text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, value)
);
ALTER TABLE do_not_contact ENABLE ROW LEVEL SECURITY;

-- Every incoming email that belongs to a company we wrote to.
CREATE TABLE outreach_mail (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  outreach_id bigint NOT NULL REFERENCES outreach (id) ON DELETE CASCADE,
  mail_ref    text NOT NULL,
  thread_ref  text,
  sender      text NOT NULL,
  subject     text,
  body        text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('reply', 'stop', 'unclear', 'out_of_office', 'bounce', 'other')),
  answered    boolean NOT NULL DEFAULT false,
  received_at timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outreach_id, mail_ref)
);
CREATE INDEX outreach_mail_company_idx ON outreach_mail (outreach_id, received_at DESC);
ALTER TABLE outreach_mail ENABLE ROW LEVEL SECURITY;
