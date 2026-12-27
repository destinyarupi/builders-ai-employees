-- Fixes from Part 2 review:
-- 1. Exclude sample rows from the active chat/job unique indexes so sample data
--    never blocks real chats or routines.
-- 2. Link answer notes back to employee_questions so re-answering updates the
--    existing note instead of duplicating it.
-- 3. Track retried_by_id on failed runs so pressing Try again twice cannot start
--    two paid retries of the same failed run.

DROP INDEX IF EXISTS employee_chats_one_chat_working;
DROP INDEX IF EXISTS employee_chats_one_job_working;

CREATE UNIQUE INDEX employee_chats_one_chat_working
  ON employee_chats (employee)
  WHERE status = 'working' AND is_sample = false AND routine_key IS NULL AND draft_id IS NULL;

CREATE UNIQUE INDEX employee_chats_one_job_working
  ON employee_chats (employee)
  WHERE status = 'working' AND is_sample = false AND (routine_key IS NOT NULL OR draft_id IS NOT NULL);

ALTER TABLE employee_notes
  ADD COLUMN IF NOT EXISTS question_id bigint REFERENCES employee_questions (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS employee_notes_one_per_question
  ON employee_notes (employee, question_id)
  WHERE question_id IS NOT NULL;

ALTER TABLE employee_chats
  ADD COLUMN IF NOT EXISTS retried_by_id bigint REFERENCES employee_chats (id) ON DELETE SET NULL;
