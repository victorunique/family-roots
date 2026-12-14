CREATE TABLE memories(
 generation TEXT NOT NULL REFERENCES generations(id),id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('story','event','media')),
 payload TEXT NOT NULL CHECK(json_valid(payload)),version INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,deleted_at INTEGER,
 PRIMARY KEY(generation,id)
);
CREATE INDEX memories_live ON memories(generation,kind,deleted_at,id);
CREATE TABLE objects(
 generation TEXT NOT NULL REFERENCES generations(id), id TEXT NOT NULL,object_key TEXT NOT NULL UNIQUE,
 size INTEGER NOT NULL CHECK(size>0),mime TEXT NOT NULL,sha TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','ready','failed','deleting')),created_at INTEGER NOT NULL,PRIMARY KEY(generation,id)
);
CREATE TRIGGER require_confirmation BEFORE INSERT ON mutation_guard WHEN NEW.id LIKE 'high:%'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM sessions WHERE token_hash=NEW.session_hash AND reconfirmed_until>NEW.now_ms)
 THEN RAISE(ABORT,'FR_RECONFIRM') END;
END;
CREATE TRIGGER protect_quota BEFORE INSERT ON objects
BEGIN
 SELECT CASE WHEN NEW.size+COALESCE((SELECT sum(size) FROM objects),0)>8000000000 THEN RAISE(ABORT,'FR_QUOTA') END;
END;
CREATE TRIGGER reject_restore_cycle AFTER UPDATE OF deleted_at ON parent_edges WHEN OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL
BEGIN
 SELECT CASE WHEN EXISTS(
 WITH RECURSIVE children(id) AS (SELECT NEW.child_id UNION SELECT e.child_id FROM parent_edges e JOIN children d ON e.parent_id=d.id WHERE e.generation=NEW.generation AND e.deleted_at IS NULL)
 SELECT 1 FROM children WHERE id=NEW.parent_id
 ) THEN RAISE(ABORT,'FR_CYCLE') END;
END;
