import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { keepPagesOutOf } from "#dashboard/workspace/browser-history.ts";

it.effect("keeps where the person is and how far they scrolled", () =>
  Effect.gen(function* () {
    const entries: unknown[] = [];

    const writeAs =
      (kind: string) =>
      (...[state, _unused, url]: Parameters<History["pushState"]>) => {
        entries.push([kind, state, url]);
      };

    const history = {
      pushState: writeAs("push"),
      replaceState: writeAs("replace"),
    };

    yield* keepPagesOutOf(history);

    const page = { snapshot: { FlagPage: ["ada@example.com"] } };

    history.replaceState(
      { "effect/ui": { ...page, index: 1 }, "effect/ui/scroll": "a1" },
      "",
      "/flags"
    );

    history.pushState({ "effect/ui": { ...page, index: 2 } }, "", "/users");

    history.pushState(page, "", "/profile");

    expect(entries).toStrictEqual([
      [
        "replace",
        { "effect/ui": { index: 1 }, "effect/ui/scroll": "a1" },
        "/flags",
      ],
      ["push", { "effect/ui": { index: 2 } }, "/users"],
      ["push", null, "/profile"],
    ]);
  })
);
