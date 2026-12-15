import { useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Search, X } from "lucide-react";
import type { Person } from "../../../../packages/domain";
import { search } from "../../../../packages/domain/graph";

function birthYear(p: Person): string {
  const b = p.birthDate;
  if (!b) return "";
  if (b.kind === "exact") return b.date.slice(0, 4);
  return "year" in b ? String(b.year) : "";
}

export function disambiguate(
  p: Person,
  all: readonly Person[],
  label: (x: Person) => string,
): string {
  const name = label(p);
  const same = all.filter((x) => label(x) === name);
  if (same.length <= 1) return "";
  const year = birthYear(p);
  if (year) return year;
  return p.id.slice(-4);
}

export function PersonCombobox({
  title,
  people,
  value,
  label,
  choose,
  allowEmpty = false,
  emptyLabel,
  compact = false,
}: {
  title: string;
  people: readonly Person[];
  value: string;
  label: (p: Person) => string;
  choose: (id: string) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const inputId = useId();
  const selected = people.find((p) => p.id === value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);

  const matches = useMemo(
    () =>
      (query.trim() ? search([...people], query) : [...people]).slice(0, 40),
    [people, query],
  );

  const display = open ? query : selected ? label(selected) : "";

  function selectId(id: string) {
    choose(id);
    setQuery("");
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && open && matches[active]) {
      e.preventDefault();
      selectId(matches[active]!.id);
    }
  }

  return (
    <div
      className={compact ? "person-combo compact" : "person-combo"}
      ref={wrap}
    >
      {!compact && <label htmlFor={inputId}>{title}</label>}
      <div className="combo-field">
        <Search className="combo-icon" aria-hidden="true" />
        <input
          id={inputId}
          role="combobox"
          aria-label={compact ? title : undefined}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          value={display}
          placeholder={emptyLabel ?? t("select")}
          onFocus={() => {
            setOpen(true);
            setQuery("");
            setActive(0);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
        />
        {allowEmpty && value ? (
          <button
            type="button"
            className="combo-clear"
            aria-label={t("clear")}
            onMouseDown={(e) => {
              e.preventDefault();
              selectId("");
            }}
          >
            <X aria-hidden="true" />
          </button>
        ) : (
          <ChevronDown className="combo-chevron" aria-hidden="true" />
        )}
      </div>
      {open && (
        <ul id={listId} role="listbox" className="combo-list">
          {allowEmpty && !query && (
            <li
              role="option"
              aria-selected={!value}
              className={!value ? "combo-opt active" : "combo-opt"}
              onMouseDown={(e) => {
                e.preventDefault();
                selectId("");
              }}
            >
              {emptyLabel ?? t("all")}
            </li>
          )}
          {matches.map((p, idx) => {
            const name = label(p);
            const hint = disambiguate(p, people, label);
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={p.id === value}
                className={
                  idx === active || p.id === value
                    ? "combo-opt active"
                    : "combo-opt"
                }
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectId(p.id);
                }}
              >
                <span className="combo-avatar" aria-hidden="true">
                  {Array.from(name)[0] ?? "?"}
                </span>
                <span className="combo-name">{name}</span>
                {hint && <small className="combo-hint">{hint}</small>}
              </li>
            );
          })}
          {!matches.length && <li className="combo-empty">{t("noResults")}</li>}
        </ul>
      )}
    </div>
  );
}

export function MultiPersonPicker({
  title,
  people,
  value,
  label,
  onChange,
}: {
  title: string;
  people: readonly Person[];
  value: readonly string[];
  label: (p: Person) => string;
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const selectedPeople = value
    .map((id) => people.find((p) => p.id === id))
    .filter((p): p is Person => !!p);

  const available = useMemo(() => {
    const rest = people.filter((p) => !value.includes(p.id));
    return (query.trim() ? search(rest, query) : rest).slice(0, 30);
  }, [people, value, query]);

  return (
    <div className="multi-picker">
      <label htmlFor={inputId}>{title}</label>
      {selectedPeople.length > 0 && (
        <div className="chip-list">
          {selectedPeople.map((p) => (
            <button
              key={p.id}
              type="button"
              className="chip"
              onClick={() => onChange(value.filter((id) => id !== p.id))}
            >
              <span>{label(p)}</span>
              <X aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      <div className="combo-field">
        <Search className="combo-icon" aria-hidden="true" />
        <input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          value={query}
          placeholder={t("search")}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
      </div>
      {open && (
        <ul id={listId} role="listbox" className="combo-list">
          {available.map((p) => {
            const name = label(p);
            const hint = disambiguate(p, people, label);
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={false}
                className="combo-opt"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange([...value, p.id]);
                  setQuery("");
                  setOpen(false);
                }}
              >
                <span className="combo-avatar" aria-hidden="true">
                  {Array.from(name)[0] ?? "?"}
                </span>
                <span className="combo-name">{name}</span>
                {hint && <small className="combo-hint">{hint}</small>}
              </li>
            );
          })}
          {!available.length && (
            <li className="combo-empty">{t("noResults")}</li>
          )}
        </ul>
      )}
    </div>
  );
}
