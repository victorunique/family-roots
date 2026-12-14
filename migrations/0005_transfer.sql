CREATE TABLE imports(id TEXT PRIMARY KEY NOT NULL REFERENCES generations(id),owner TEXT NOT NULL,revision INTEGER NOT NULL,counts TEXT NOT NULL,seq INTEGER NOT NULL DEFAULT 0);
CREATE TABLE import_parts(job TEXT NOT NULL REFERENCES imports(id),seq INTEGER NOT NULL,hash TEXT NOT NULL,PRIMARY KEY(job,seq));
CREATE TRIGGER require_stage BEFORE INSERT ON import_parts
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM imports i JOIN generations g ON i.id=g.id WHERE i.id=NEW.job AND i.seq=NEW.seq AND g.state='staging')
 THEN RAISE(ABORT,'FR_STAGE') END;
 UPDATE imports SET seq=seq+1 WHERE id=NEW.job;
END;
