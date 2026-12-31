import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import type { openApp } from "#test/setup/browser.ts";

const { role } = HtmlLocator;

type FieldName = "Maintainer" | "Person";

/** The search in the open list of a field for a person. */
export const personSearch = role("combobox", { name: "Search people" });

/** A field for a person. */
export const personField = (name: FieldName) => role("combobox", { name });

/** The people in the open list of a field, or only the one with this name. */
export const personIn = (name: FieldName, person?: RegExp | string) =>
  role("option", person === undefined ? {} : { name: person }).pipe(
    Locator.inside(role("listbox", { name }))
  );

/** Opens the list of a field with the keyboard. */
export const openPeople = (
  app: Effect.Success<typeof openApp>,
  name: FieldName
) => app.keydown(personField(name), "ArrowDown");

/** Opens a field, searches for a person, and picks the first one with the Enter key. */
export const pickPerson = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  name: FieldName,
  person: string
) {
  yield* openPeople(app, name);

  yield* app.type(personSearch, person);

  yield* app.keydown(personSearch, "Enter");
});
