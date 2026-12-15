import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Plus } from "lucide-react";
import {
  personInput,
  type Person,
  type Session,
} from "../../../packages/domain";
import {
  ends,
  sameName,
  displayName,
  type Graph,
  type Relation,
} from "../../../packages/domain/graph";
import { Details } from "./Details";
import { ErrorBox, PersonFields, blank } from "./Forms";
import {
  LinkPreview,
  linkBody,
  linkDraft,
  PersonSearch,
  RelativeFields,
  roles,
  type RelativeRole,
} from "./RelativeFields";
import { useWrite } from "./useWrite";

export function RelativeActions({
  person,
  name,
  add,
}: {
  person: Person;
  name: string;
  add: (role: RelativeRole) => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="relative-actions">
      <div>
        {t("selectedPerson")} <Link to={"/people/" + person.id}>{name}</Link>
      </div>
      <div className="relative-shortcuts">
        {roles.map((role) => (
          <button key={role} onClick={() => add(role)}>
            <Plus aria-hidden="true" />
            {t("add_" + role)}
          </button>
        ))}
      </div>
    </section>
  );
}

export function RelationEditor({
  o,
  p,
  old,
  role,
  existing,
  close,
  saved,
}: {
  o: { s: Session; graph: Graph; label: (p: Person) => string };
  p: Person;
  old?: Relation | undefined;
  role?: RelativeRole | undefined;
  existing?: string | undefined;
  close: () => void;
  saved?: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(() => linkDraft(role, p.id, old));
  const [id, pick] = useState(
    old ? (ends(old).find((k) => k !== p.id) ?? "") : (existing ?? ""),
  );
  const [creating, create] = useState(!old && existing === undefined);
  const [person, setPerson] = useState(blank);
  const [last, setLast] = useState("");
  const { write, error, busy } = useWrite(o.s);
  const candidates = o.graph.people.filter((x) => x.id !== p.id);
  const selected = candidates.find((x) => x.id === id);
  const duplicates = creating
    ? candidates.filter((x) => sameName(person, x))
    : [];
  const canSave =
    draft.role &&
    (creating ? personInput.safeParse(person).success : !!selected);
  const anchor = o.label(p);
  const other = creating
    ? displayName(person, i18n.language) ||
      (person.unknown ? t("relative") : "")
    : selected
      ? o.label(selected)
      : "";
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="relation-dialog"
      aria-labelledby="relation-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canSave || busy) return;
          if (
            creating &&
            (duplicates.length || sameName(person, p)) &&
            !confirm(t("duplicate"))
          )
            return;
          const again =
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
            "again";
          const receipt = await write(
            "relationships" + (old ? "/" + old.id : ""),
            linkBody(p.id, creating ? person : id, draft),
            old ? "PATCH" : "POST",
            old?.version,
          );
          if (!receipt) return;
          saved?.(receipt.id);
          if (!again) return close();
          setLast(receipt.id);
          pick("");
          setPerson(blank);
          setDraft({ ...linkDraft(draft.role), visibility: draft.visibility });
          dialog.current?.scrollTo(0, 0);
          dialog.current?.querySelector<HTMLElement>("h2")?.focus();
        }}
      >
        <h2 id="relation-title" tabIndex={-1}>
          {t(old ? "editLink" : "addFor", {
            name: anchor,
            action: t(draft.role ? "add_" + draft.role : "connections"),
          })}
        </h2>
        {last && <p role="status">{t("done")}</p>}
        <fieldset disabled={busy} className="relative-inputs" key={last}>
          {!old ? (
            <>
              <div className="relative-modes">
                <button
                  type="button"
                  aria-pressed={creating}
                  onClick={() => create(true)}
                >
                  {t("newPerson")}
                </button>
                <button
                  type="button"
                  aria-pressed={!creating}
                  onClick={() => create(false)}
                >
                  {t("linkExisting")}
                </button>
              </div>
              {!creating && !candidates.length && <p>{t("noOtherPerson")}</p>}
              {creating ? (
                <>
                  <PersonFields value={person} set={setPerson} />
                  {duplicates.length > 0 && (
                    <div className="link-preview">
                      <strong>{t("sameNameHint")}</strong>
                      {duplicates.map((x) => (
                        <button
                          key={x.id}
                          type="button"
                          onClick={() => {
                            pick(x.id);
                            create(false);
                          }}
                        >
                          {t("useExisting", { name: o.label(x) })} ·{" "}
                          {x.id.slice(-5)}
                        </button>
                      ))}
                    </div>
                  )}
                  <Details value={person} set={setPerson} />
                </>
              ) : (
                <PersonSearch people={candidates} value={id} choose={pick} />
              )}
            </>
          ) : (
            <b>{other || t("NOT_FOUND")}</b>
          )}
          <RelativeFields
            value={draft}
            set={setDraft}
            anchor={anchor}
            locked={!!old}
          />
        </fieldset>
        <div className="relation-footer">
          <LinkPreview draft={draft} anchor={anchor} other={other} />
          <ErrorBox error={error} />
          <div className="actions">
            <button type="button" disabled={busy} onClick={close}>
              {t("cancel")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!canSave || busy}
            >
              {t(busy ? "saving" : "save")}
            </button>
            {!old && (
              <button type="submit" value="again" disabled={!canSave || busy}>
                {t("saveAnother")}
              </button>
            )}
          </div>
        </div>
      </form>
    </dialog>
  );
}
