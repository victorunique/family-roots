-- Existing generations stay on schema 1 until an administrator switches trees.
-- Older Workers can still initialise schema 1 during the deployment window.
ALTER TABLE people ADD COLUMN given_names TEXT;
ALTER TABLE people ADD COLUMN biography TEXT;
ALTER TABLE family_settings ADD COLUMN person_schema INTEGER NOT NULL DEFAULT 1 CHECK(person_schema IN (1,2));
