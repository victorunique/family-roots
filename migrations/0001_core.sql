CREATE TABLE generations (
  id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('staging','active','retired','abandoned')),
  created_at INTEGER NOT NULL,
  retired_at INTEGER
);
CREATE UNIQUE INDEX one_active_generation ON generations(state) WHERE state='active';
CREATE TABLE instance_state (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  active_generation TEXT NOT NULL REFERENCES generations(id),
  data_revision INTEGER NOT NULL DEFAULT 0 CHECK(data_revision>=0),
  graph_revision INTEGER NOT NULL DEFAULT 0 CHECK(graph_revision>=0),
  auth_epoch INTEGER NOT NULL DEFAULT 0 CHECK(auth_epoch>=0),
  maintenance_job TEXT
);
CREATE TABLE people (
  generation TEXT NOT NULL REFERENCES generations(id),
  id TEXT NOT NULL,
  name_zh TEXT, name_en TEXT, surname TEXT, pinyin TEXT,
  gender TEXT NOT NULL DEFAULT 'unknown' CHECK(gender IN ('male','female','other','unknown')),
  gender_label TEXT,
  birth_date_json TEXT CHECK(birth_date_json IS NULL OR json_valid(birth_date_json)),
  birth_place TEXT,
  life_status TEXT NOT NULL DEFAULT 'unknown' CHECK(life_status IN ('living','deceased','unknown')),
  death_date_json TEXT CHECK(death_date_json IS NULL OR json_valid(death_date_json)),
  country TEXT, city TEXT, ancestral_place TEXT, bio_zh TEXT, bio_en TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  PRIMARY KEY(generation,id)
);
CREATE INDEX people_live ON people(generation,deleted_at,id);
CREATE TABLE parent_edges (
  generation TEXT NOT NULL, id TEXT NOT NULL,
  parent_id TEXT NOT NULL, child_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('biological','adoptive','step','guardian','unknown')),
  status TEXT NOT NULL CHECK(status IN ('current','historical','unknown')),
  certainty TEXT NOT NULL CHECK(certainty IN ('confirmed','reported','uncertain')),
  start_date_json TEXT CHECK(start_date_json IS NULL OR json_valid(start_date_json)),
  end_date_json TEXT CHECK(end_date_json IS NULL OR json_valid(end_date_json)),
  visibility TEXT NOT NULL CHECK(visibility IN ('family','admin')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  CHECK(parent_id<>child_id),
  PRIMARY KEY(generation,id),
  FOREIGN KEY(generation,parent_id) REFERENCES people(generation,id),
  FOREIGN KEY(generation,child_id) REFERENCES people(generation,id)
);
CREATE INDEX parent_edges_out ON parent_edges(generation,parent_id,deleted_at,child_id);
CREATE INDEX parent_edges_in ON parent_edges(generation,child_id,deleted_at,parent_id);
CREATE UNIQUE INDEX parent_edges_unique_current
  ON parent_edges(generation,parent_id,child_id,kind)
  WHERE deleted_at IS NULL AND status IN ('current','unknown');
CREATE TABLE partner_edges (
  generation TEXT NOT NULL, id TEXT NOT NULL,
  a_id TEXT NOT NULL, b_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('marriage','partnership','unknown')),
  status TEXT NOT NULL CHECK(status IN ('current','separated','divorced','widowed','ended','unknown')),
  certainty TEXT NOT NULL CHECK(certainty IN ('confirmed','reported','uncertain')),
  start_date_json TEXT CHECK(start_date_json IS NULL OR json_valid(start_date_json)),
  end_date_json TEXT CHECK(end_date_json IS NULL OR json_valid(end_date_json)),
  visibility TEXT NOT NULL CHECK(visibility IN ('family','admin')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  CHECK(a_id<b_id), PRIMARY KEY(generation,id),
  FOREIGN KEY(generation,a_id) REFERENCES people(generation,id),
  FOREIGN KEY(generation,b_id) REFERENCES people(generation,id)
);
CREATE INDEX partner_a ON partner_edges(generation,a_id,deleted_at);
CREATE INDEX partner_b ON partner_edges(generation,b_id,deleted_at);
CREATE UNIQUE INDEX partner_current_unique ON partner_edges(generation,a_id,b_id,kind)
 WHERE deleted_at IS NULL AND status IN ('current','separated','unknown');
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('viewer','admin')),
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER,
  auth_version TEXT NOT NULL, auth_epoch INTEGER NOT NULL,
  csrf_hash TEXT NOT NULL, reconfirmed_until INTEGER,
  CHECK(expires_at>created_at)
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE mutation_guard (
  id TEXT PRIMARY KEY NOT NULL,
  expected_generation TEXT NOT NULL, expected_revision INTEGER NOT NULL,
  session_hash TEXT NOT NULL, auth_epoch INTEGER NOT NULL,
  auth_version TEXT NOT NULL, now_ms INTEGER NOT NULL
);
CREATE TRIGGER require_active_revision BEFORE INSERT ON mutation_guard
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM instance_state s JOIN sessions a ON a.token_hash=NEW.session_hash
    WHERE s.singleton=1 AND s.active_generation=NEW.expected_generation
      AND s.data_revision=NEW.expected_revision AND s.maintenance_job IS NULL
      AND s.auth_epoch=NEW.auth_epoch AND a.auth_epoch=s.auth_epoch
      AND a.auth_version=NEW.auth_version AND a.role='admin'
      AND a.revoked_at IS NULL AND a.expires_at>NEW.now_ms
  ) THEN RAISE(ABORT,'FR_MUTATION_GUARD') END;
END;
