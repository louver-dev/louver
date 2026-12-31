import { assert, it } from "@effect/vitest";
import { Management } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Str from "effect/String";

import { App, Mcp, serve } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

const dateAt = Fn.flow(DateTime.makeUnsafe, DateTime.toDateUtc);

const FixedTimes = Management.pipe(
  Effect.map((management) => ({
    ...management,
    flags: {
      ...management.flags,
      page: Fn.flow(
        management.flags.page,
        Effect.map((page) => ({
          ...page,
          flags: Arr.map(page.flags, (flag) => ({
            ...flag,
            configuredAt: flag.configuredAt && dateAt("2026-03-01T00:30:00Z"),
            createdAt: dateAt("2026-01-31T23:30:00Z"),
          })),
        }))
      ),
    },
  })),
  Layer.effect(Management)
);

const WithFixedTimes = Mcp.pipe(Layer.provide(FixedTimes), serve);

it.live("the list has what the assistant needs to choose a flag", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("admin");

    yield* call("create_environment", { key: "staging", project: "shop" });

    yield* call("create_flag", {
      key: "new-checkout",
      project: "shop",
      clientSide: true,
      maintainerId: "ada",
      tags: ["payment"],
    });

    yield* call("create_flag", {
      project: "shop",
      description: "Finds products",
      key: "search",
    });

    yield* call("turn_flag", {
      flag: "new-checkout",
      project: "shop",
      environment: "staging",
      on: true,
    });

    const list = yield* call("list_flags", { project: "shop" });

    assert.deepStrictEqual(list, {
      result: {
        flags: [
          {
            clientSide: true,
            configuredAt: "2026-03-01",
            createdAt: "2026-01-31",
            hasDescription: false,
            key: "new-checkout",
            maintainerId: "ada",
            name: "new-checkout",
            onIn: ["staging"],
            tags: ["payment"],
          },
          {
            createdAt: "2026-01-31",
            key: "search",
            name: "search",
            onIn: [],
            tags: [],
          },
        ],
        tags: ["payment"],
        total: 2,
      },
    });
  }).pipe(Effect.scoped, Effect.provide(WithFixedTimes))
);

it.live("the server refuses a search that is too long", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("viewer");

    const answer = yield* call("list_flags", {
      project: "shop",
      search: Str.repeat(1001)("a"),
    });

    assert.hasAllKeys(answer, ["refused"]);

    assert.include(answer.refused, "at most 1000");
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the assistant learns that a list does not show every flag", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    const keys = Arr.makeBy(
      52,
      (index) => `flag-${Str.padStart(2, "0")(String(index))}`
    );

    yield* Effect.forEach(
      [...keys, "search"],
      (key) => call("create_flag", { key, project: "shop" }),
      { concurrency: 1 }
    );

    const list = (page: Readonly<Record<string, string>>) =>
      call("list_flags", { project: "shop", ...page });

    const first = yield* list({});

    assert.deepNestedInclude(first, {
      "result.flags.length": 50,
      "result.nextAfter": "flag-49",
      "result.note":
        "These are 50 of 53 flags. There are more pages. For the next one, pass nextAfter as after. To find one flag, pass words of its key, name or tags as search. Do not say that a flag does not exist before you searched for it or read all pages.",
      "result.total": 53,
    });

    const last = yield* list({ after: "flag-49", search: "flag" });

    assert.deepNestedInclude(last, {
      "result.flags.length": 2,
      "result.flags[0].key": "flag-50",
      "result.flags[1].key": "flag-51",
      "result.note":
        "These are 2 of 52 flags that fit the search. This is the last page. If you did not read the pages before it, call list_flags without after with the same search.",
      "result.total": 52,
    });

    assert.notNestedProperty(last, "result.nextAfter");

    const nothing = yield* list({ search: "chekout" });

    assert.deepStrictEqual(nothing, {
      result: {
        flags: [],
        note: "No flag has all of these words in its key, name or tags. Before you say that a flag does not exist, try fewer or other words, or call list_flags without search.",
        tags: [],
        total: 0,
      },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);
