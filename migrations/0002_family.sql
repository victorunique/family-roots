CREATE TABLE family_settings(
 generation TEXT PRIMARY KEY NOT NULL REFERENCES generations(id),
 name_zh TEXT NOT NULL DEFAULT '', name_en TEXT NOT NULL DEFAULT '',
 description_zh TEXT NOT NULL DEFAULT '', description_en TEXT NOT NULL DEFAULT '',
 timezone TEXT NOT NULL DEFAULT 'UTC', default_focus_id TEXT, logo_media_id TEXT,
 quota_config_json TEXT NOT NULL DEFAULT '{}', visibility_defaults_json TEXT NOT NULL DEFAULT '{}',
 initialized INTEGER NOT NULL DEFAULT 0 CHECK(initialized IN (0,1)),
 version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,
 FOREIGN KEY(generation,default_focus_id) REFERENCES people(generation,id)
);
CREATE TABLE field_visibility(
 generation TEXT NOT NULL REFERENCES generations(id),resource_type TEXT NOT NULL,resource_id TEXT NOT NULL,field_key TEXT NOT NULL,
 visibility TEXT NOT NULL CHECK(visibility IN ('family','admin')),
 PRIMARY KEY(generation,resource_type,resource_id,field_key)
);
CREATE TABLE person_names(
 generation TEXT NOT NULL,id TEXT NOT NULL,person_id TEXT NOT NULL,kind TEXT NOT NULL DEFAULT 'nickname', value TEXT NOT NULL,locale TEXT,visibility TEXT NOT NULL DEFAULT 'family' CHECK(visibility IN ('family','admin')),
 version INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,deleted_at INTEGER,
 PRIMARY KEY(generation,id),FOREIGN KEY(generation,person_id) REFERENCES people(generation,id)
);
CREATE INDEX names_person ON person_names(generation,person_id,deleted_at);
CREATE TABLE sibling_assertions(
 generation TEXT NOT NULL,id TEXT NOT NULL,a_id TEXT NOT NULL,b_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('full','half','unknown')),
 relative_order TEXT NOT NULL DEFAULT 'unknown',certainty TEXT NOT NULL,visibility TEXT NOT NULL CHECK(visibility IN ('family','admin')),
 version INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,deleted_at INTEGER,
 CHECK(a_id<b_id), PRIMARY KEY(generation,id),
 FOREIGN KEY(generation,a_id) REFERENCES people(generation,id), FOREIGN KEY(generation,b_id) REFERENCES people(generation,id)
);
CREATE UNIQUE INDEX siblings_live ON sibling_assertions(generation,a_id,b_id) WHERE deleted_at IS NULL;
CREATE TABLE idempotency_records(scope TEXT NOT NULL,key TEXT NOT NULL,request_hash TEXT NOT NULL,result_ref TEXT NOT NULL,expires_at INTEGER NOT NULL,PRIMARY KEY(scope,key));
CREATE INDEX expiry ON idempotency_records(expires_at);
CREATE TABLE audit_log(
 generation TEXT NOT NULL REFERENCES generations(id),id TEXT NOT NULL,resource_type TEXT NOT NULL,resource_id TEXT NOT NULL,
 action TEXT NOT NULL,actor_role TEXT NOT NULL CHECK(actor_role='admin'),before_json TEXT,after_json TEXT,batch_id TEXT NOT NULL,
 origin TEXT NOT NULL DEFAULT 'local',timestamp INTEGER NOT NULL,redacted INTEGER DEFAULT 0,PRIMARY KEY(generation,id)
);
CREATE INDEX audit_time ON audit_log(generation,timestamp,id);
CREATE INDEX audit_resource ON audit_log(generation,resource_type,resource_id);
CREATE TABLE audit_subjects(generation TEXT NOT NULL,audit_id TEXT NOT NULL,person_id TEXT NOT NULL,
 PRIMARY KEY(generation,audit_id,person_id),FOREIGN KEY(generation,audit_id) REFERENCES audit_log(generation,id));
CREATE TABLE trash_entries(generation TEXT NOT NULL REFERENCES generations(id),id TEXT NOT NULL,resource_type TEXT NOT NULL,resource_id TEXT NOT NULL,deleted_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,delete_batch_id TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(generation,id), UNIQUE(generation,resource_type,resource_id));
INSERT INTO generations(id,state,created_at) VALUES(lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),'active',unixepoch()*1000);
INSERT INTO instance_state(singleton,active_generation) SELECT 1,id FROM generations;
INSERT INTO family_settings(generation,created_at,updated_at) SELECT id,created_at,created_at FROM generations;
