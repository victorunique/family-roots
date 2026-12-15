import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Crosshair,
  FolderMinus,
  FolderPlus,
  Plus,
  UserRound,
  Waypoints,
  X,
} from "lucide-react";
import type { Person, Session } from "../../../../packages/domain";
import { roles, type RelativeRole } from "../RelativeFields";
import { Portrait } from "../Timeline";

export function TreeInspector({
  person,
  name,
  session,
  kinship,
  isFocus,
  isFolded,
  isAdmin,
  onClose,
  onFocus,
  onToggleFold,
  onViewRelationship,
  onAddRelative,
}: {
  person: Person;
  name: string;
  session: Session;
  kinship?: string | undefined;
  isFocus: boolean;
  isFolded: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onFocus: () => void;
  onToggleFold: () => void;
  onViewRelationship: () => void;
  onAddRelative?: ((role: RelativeRole) => void) | undefined;
}) {
  const { t } = useTranslation();

  return (
    <aside className="tree-inspector" aria-label={name}>
      <div className="inspector-head">
        <div className="inspector-identity">
          <Portrait p={person} s={session} label={name} />
          <div>
            <h3>{name}</h3>
            {kinship && <span className="fnode-kin">{kinship}</span>}
            {isFocus && <small>◎ {t("centre")}</small>}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("close")}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="inspector-actions">
        <Link className="secondary" to={"/people/" + person.id}>
          <UserRound aria-hidden="true" />
          {t("profile")}
        </Link>
        <button type="button" onClick={onFocus}>
          <Crosshair aria-hidden="true" />
          {t("focus")}
        </button>
        <button type="button" onClick={onViewRelationship}>
          <Waypoints aria-hidden="true" />
          {t("viewRelationship")}
        </button>
        <button type="button" onClick={onToggleFold}>
          {isFolded ? (
            <FolderPlus aria-hidden="true" />
          ) : (
            <FolderMinus aria-hidden="true" />
          )}
          {t(isFolded ? "unfold" : "fold")}
        </button>
      </div>
      {isAdmin && onAddRelative && (
        <div className="inspector-add">
          <small>{t("connections")}</small>
          <div className="inspector-add-grid">
            {roles.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => onAddRelative(role)}
              >
                <Plus aria-hidden="true" />
                {t("add_" + role)}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
