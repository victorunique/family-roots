CREATE TABLE kinship_overrides(
generation TEXT NOT NULL REFERENCES generations(id),id TEXT NOT NULL,from_person_id TEXT,to_person_id TEXT,relation_key TEXT,
zh TEXT,en TEXT,pinyin TEXT,visibility TEXT NOT NULL CHECK(visibility IN ('family','admin')),
version INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,deleted_at INTEGER,
PRIMARY KEY(generation,id),FOREIGN KEY(generation,from_person_id) REFERENCES people(generation,id),
FOREIGN KEY(generation,to_person_id) REFERENCES people(generation,id),
CHECK((relation_key IS NULL AND from_person_id IS NOT NULL AND to_person_id IS NOT NULL) OR
(relation_key IS NOT NULL AND from_person_id IS NULL AND to_person_id IS NULL)));
CREATE UNIQUE INDEX pair_override ON kinship_overrides(generation,from_person_id,to_person_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX type_override ON kinship_overrides(generation,relation_key) WHERE deleted_at IS NULL;
CREATE VIEW relations AS
SELECT generation,id,'parent' AS type,parent_id AS x,child_id AS y,kind,status,certainty,visibility,version,start_date_json AS start,end_date_json AS end,NULL AS ordering,deleted_at FROM parent_edges
UNION ALL SELECT generation,id,'partner',a_id,b_id,kind,status,certainty,visibility,version,start_date_json,end_date_json,NULL,deleted_at FROM partner_edges
UNION ALL SELECT generation,id,'sibling',a_id,b_id,kind,NULL,certainty,visibility,version,NULL,NULL,relative_order,deleted_at FROM sibling_assertions;
