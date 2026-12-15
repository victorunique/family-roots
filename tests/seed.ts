import type { Env } from "../apps/worker/src/core";
import { fixture } from "../fixtures/family";
export async function seed(env: Env) {
  const { people, edges } = fixture();
  const g = await env.DB.prepare(
    "SELECT active_generation FROM instance_state",
  ).first("active_generation");
  for (const [data, sql] of [
    [
      people,
      `INSERT INTO people(generation,id,given_names,surname,gender,created_at,updated_at) SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.givenNames'),json_extract(value,'$.surname'),json_extract(value,'$.gender'),1,1 FROM json_each(?)`,
    ],
    [
      edges,
      `INSERT INTO parent_edges(generation,id,parent_id,child_id,kind,status,certainty,visibility,created_at,updated_at) SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.parentId'),json_extract(value,'$.childId'),'biological','current','confirmed','family',1,1 FROM json_each(?)`,
    ],
  ] as const) {
    for (let i = 0; i < data.length; i += 100)
      await env.DB.prepare(sql)
        .bind(g, JSON.stringify(data.slice(i, i + 100)))
        .run();
  }
  return { people, edges };
}
