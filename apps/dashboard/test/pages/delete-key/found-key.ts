import { EntityKeySchema } from "@louver/contracts/key";
import { UnwantedKeySchema } from "@louver/contracts/ruleset/key-places";
import type { PlacesSchema } from "@louver/contracts/ruleset/key-places";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk, lena, production } from "#test/setup/kiosk.ts";
import type { startContextKeys } from "#test/setup/louver/rules/context-keys.ts";
import { noPlaces } from "#test/setup/louver/rules/context-keys.ts";
import { ServerRequests } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;

export const ada = "ada@example.com";

const thingOf = (type: "flag" | "segment", key: string) => ({
  type,
  key: EntityKeySchema.make(key),
  name: NameSchema.make(`Name of ${key}`),
  project: Struct.pick(kiosk, ["key", "name"]),
});

const losing = {
  changedRules: 0,
  deletedRules: 0,
  entries: 0,
  environment: production.name,
  rulesAboutParts: 0,
};

/** A flag and a segment with the key of Ada, rules about it in two attributes, three similar keys, and a flag with it in a text. */
export const places: typeof PlacesSchema.Type = {
  ...noPlaces,
  attributes: [
    { attribute: "email", kind: "user" },
    { attribute: "manager", kind: "user" },
  ],
  similar: [
    { key: "Ada@example.com", kind: "user" },
    { key: `${ada}\n`, kind: "user" },
    { key: `\u00A0${ada}`, kind: "user" },
  ],
  texts: [thingOf("flag", "sale")],
  things: [
    {
      ...thingOf("flag", "checkout"),
      inUse: [
        {
          ...losing,
          changedRules: 3,
          deletedRules: 1,
          entries: 2,
          rulesAboutParts: 1,
        },
      ],
      olderVersions: 3,
    },
    { ...thingOf("segment", "testers"), inUse: [], olderVersions: 1 },
  ],
};

/** Opens the page, and searches for a key. */
export const searchFor = Effect.fnUntraced(function* (key: string) {
  const app = yield* openApp;
  const keyField = label("Key", { exact: false });

  yield* app.type(keyField, key);

  yield* app.submit(keyField);

  return app;
});

/** Presses "Delete everywhere", also in the question. */
export const deleteEverywhere = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const press = button("Delete everywhere");

  yield* app.click(press);

  yield* app.click(press.pipe(Locator.inside(role("alertdialog"))));
});

const decodeRequest = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Struct({ payload: UnwantedKeySchema }))
);

/** The key that each search or deletion sent. */
export const sentKeys = Effect.fnUntraced(function* (
  call: "delete" | "search"
) {
  const requests = yield* Effect.flatMap(ServerRequests, Ref.get);

  return yield* Effect.forEach(
    Arr.filter(requests, Str.includes(`"contextKeys.${call}"`)),
    (request) => Effect.map(decodeRequest(request), ({ payload }) => payload),
    { concurrency: 1 }
  );
});

/** The page "Delete a key", for an owner if `user` does not say something else. */
export const atPage = (
  contextKeys: Parameters<typeof startContextKeys>[0],
  user = lena
) => browserAt("/delete-key", { contextKeys, user, isSignedIn: true });
