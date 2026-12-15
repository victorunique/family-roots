import { savePerson } from "./people";
import { type C, sql, ok, input, fail } from "./core";
import { mutate, checkVersion, fresh } from "./store";
import { settingsInput, type Settings } from "../../../packages/domain";
import { visible } from "./memories";
async function logoAvailable(c: C, id: string) {
  return !!(await sql(
    c,
    `SELECT 1 FROM memories m JOIN objects o ON o.id=m.id AND o.generation=m.generation WHERE m.generation=? AND m.id=? AND o.mime LIKE 'image/%' AND o.state='ready' AND ${visible}`,
    c.var.session.active_generation,
    id,
    +(c.var.session.role === "admin"),
  ).first());
}
async function settings(c: C) {
  const row = await sql(
    c,
    "SELECT name_zh as nameZh,name_en as nameEn,description_zh as descriptionZh,description_en as descriptionEn,timezone,default_focus_id as defaultFocusId,logo_media_id as logoMediaId,initialized,version FROM family_settings WHERE generation=?",
    c.var.session.active_generation,
  ).first<Settings>();
  if (!row) fail(503, "UNAVAILABLE");
  if (row.logoMediaId && !(await logoAvailable(c, row.logoMediaId)))
    row.logoMediaId = null;
  return { ...row, initialized: Boolean(row.initialized) };
}
export async function getSettings(c: C) {
  const value = await settings(c);
  await fresh(c);
  return ok(
    c,
    !value.initialized && c.var.session.role === "viewer"
      ? { initialized: false }
      : value,
  );
}
export const updateSettings = (c: C) =>
  mutate(c, async (add, audit) => {
    const prior = await settings(c);
    checkVersion(c, prior.version);
    const { firstPerson, focusFirst, ...body } = input(c, settingsInput);
    const g = c.var.session.active_generation;
    const logo =
      body.logoMediaId === undefined
        ? (prior.logoMediaId ?? null)
        : body.logoMediaId;
    if (logo && !(await logoAvailable(c, logo))) fail(422, "DEPENDENCIES");
    let focus =
      body.defaultFocusId === undefined
        ? prior.defaultFocusId
        : body.defaultFocusId;
    if (
      focus &&
      !(await sql(
        c,
        "SELECT id FROM people WHERE generation=? AND id=? AND deleted_at IS NULL",
        g,
        focus,
      ).first())
    )
      fail(422, "DEPENDENCY_CONFLICT");
    if (firstPerson) {
      if (prior.initialized) fail(409, "VERSION_CONFLICT");
      const person = savePerson(c, firstPerson, add, audit);
      if (focusFirst) focus = person;
    }
    const version = prior.version + 1;
    add(
      sql(
        c,
        "UPDATE family_settings SET person_schema=2,name_zh=?,name_en=?,description_zh=?,description_en=?,timezone=?,default_focus_id=?,logo_media_id=?,initialized=1,version=?,updated_at=? WHERE generation=?",
        body.nameZh,
        body.nameEn,
        body.descriptionZh,
        body.descriptionEn,
        body.timezone,
        focus,
        logo,
        version,
        Date.now(),
        g,
      ),
    );
    audit("settings", "family", prior, {
      ...body,
      initialized: true,
      defaultFocusId: focus,
      logoMediaId: logo,
      version,
    });
    return { id: "family", version };
  });
