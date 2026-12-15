// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import "../../packages/i18n";
import type { Person } from "../../packages/domain";
import {
  PersonCombobox,
  MultiPersonPicker,
  disambiguate,
} from "../../apps/web/src/components/PersonCombobox";
import { AlertDialog } from "../../apps/web/src/components/AlertDialog";

afterEach(() => {
  cleanup();
});

const people: Person[] = [
  {
    id: "p-10001",
    givenNames: "Robin",
    surname: "Oak",
    version: 1,
    birthDate: { kind: "year", year: 1990 },
  },
  {
    id: "p-20002",
    givenNames: "Alex",
    surname: "Oak",
    version: 1,
    birthDate: { kind: "year", year: 1962 },
  },
  {
    id: "p-30003",
    givenNames: "Robin",
    surname: "Oak",
    version: 1,
    birthDate: { kind: "year", year: 2018 },
  },
];

const label = (p: Person) => `${p.givenNames} ${p.surname}`.trim();

test("disambiguate hides internal IDs for unique names and shows birth year for duplicates", () => {
  expect(disambiguate(people[1]!, people, label)).toBe("");
  expect(disambiguate(people[0]!, people, label)).toBe("1990");
  expect(disambiguate(people[2]!, people, label)).toBe("2018");
});

test("PersonCombobox searches by name, supports keyboard navigation and clear button", () => {
  const choose = vi.fn();
  render(
    <PersonCombobox
      title="Focus person"
      people={people}
      value="p-10001"
      label={label}
      choose={choose}
      allowEmpty
    />,
  );
  const input = screen.getByRole("combobox", { name: "Focus person" });
  expect((input as HTMLInputElement).value).toBe("Robin Oak");
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "ArrowUp" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(choose).toHaveBeenCalledWith("p-10001");

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "Alex" } });
  const option = screen.getByRole("option", { name: /Alex Oak/ });
  expect(option.textContent).not.toContain("20002");
  fireEvent.mouseDown(option);
  expect(choose).toHaveBeenCalledWith("p-20002");

  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: "Escape" });
  fireEvent.mouseDown(screen.getByRole("button", { name: "Clear" }));
  expect(choose).toHaveBeenCalledWith("");
});

test("MultiPersonPicker adds and removes people as accessible chips", () => {
  const onChange = vi.fn();
  render(
    <MultiPersonPicker
      title="People"
      people={people}
      value={["p-10001"]}
      label={label}
      onChange={onChange}
    />,
  );
  expect(screen.getByText("Robin Oak")).toBeTruthy();
  const input = screen.getByRole("combobox", { name: "People" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "Alex" } });
  fireEvent.mouseDown(screen.getByRole("option", { name: /Alex Oak/ }));
  expect(onChange).toHaveBeenCalledWith(["p-10001", "p-20002"]);
  fireEvent.click(screen.getByRole("button", { name: /Robin Oak/ }));
  expect(onChange).toHaveBeenCalledWith([]);
});

test("AlertDialog confirms, cancels, handles Escape, and renders nothing when closed", () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const { rerender } = render(
    <AlertDialog
      open={false}
      title="Confirm removal"
      message="Remove this link?"
      confirmLabel="Confirm"
      cancelLabel="Cancel"
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  expect(screen.queryByRole("alertdialog")).toBeNull();
  rerender(
    <AlertDialog
      open
      title="Confirm removal"
      message="Remove this link?"
      confirmLabel="Confirm"
      cancelLabel="Cancel"
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  const dialog = screen.getByRole("alertdialog");
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledTimes(2);
});
