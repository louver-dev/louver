import { assert, it } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { App, environmentIdOf, production } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

const ref = { flag: "new-checkout", project: "shop" };
const newCheckout = { key: "new-checkout", project: "shop" };

it.live("an update changes only the fields that it names", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    const created = yield* call("create_flag", {
      ...newCheckout,
      description: "The new checkout",
      tags: ["payment"],
    });

    const { flag: version } = yield* versionsOf(ref);

    const updated = yield* call("update_flag", {
      ...ref,
      clientSide: true,
      expectedVersion: version,
      maintainerId: "ada",
    });

    const { flag: newVersion } = yield* versionsOf(ref);

    const flag = {
      clientSide: false,
      defaultVariants: { off: "off", on: "on" },
      description: "The new checkout",
      key: "new-checkout",
      maintainerId: null,
      name: "new-checkout",
      tags: ["payment"],
      variants: [
        { id: "on", value: true },
        { id: "off", value: false },
      ],
      version,
    };

    const changed = {
      ...flag,
      clientSide: true,
      maintainerId: "ada",
      version: newVersion,
    };

    assert.deepStrictEqual(created, { result: flag });

    assert.deepStrictEqual(updated, { result: changed });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a refused change of a flag names what stands in the way", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    yield* call("create_flag", newCheckout);

    yield* call("turn_flag", { ...ref, ...production, on: true });

    const { flag: expectedVersion } = yield* versionsOf(ref);

    const taken = yield* call("create_flag", newCheckout);

    const used = yield* call("update_flag", {
      ...ref,
      defaultVariants: { off: "off", on: "off" },
      expectedVersion,
      variants: [{ id: "off", value: false }],
    });

    assert.deepStrictEqual(taken, {
      refused:
        "This key is already in use, so nothing was created. Choose another key, or use what already has this key.",
    });

    assert.deepStrictEqual(used, {
      refused:
        'Environments still use variants that you want to remove, so nothing was saved: "on" in the environment "production". Change their configurations with save_flag_config first, then call this tool again.',
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a new text has a limit, and an old longer one stays usable", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");
    const flags = yield* Flags;
    const oldName = Str.repeat("a", 101);
    const old = { flag: "old", project: "shop" };

    yield* call("create_flag", { key: "old", project: "shop" });

    const { projectId } = yield* environmentIdOf("production");

    const list = yield* flags.list(projectId);

    const {
      id: flagId,
      revision: expectedRevision,
      ...flag
    } = Arr.getUnsafe(list, 0);

    yield* flags.update({
      ...flag,
      name: NameSchema.make(oldName),
      expectedRevision,
      flagId,
    });

    const { flag: expectedVersion } = yield* versionsOf(old);

    const updated = yield* call("update_flag", {
      ...old,
      tags: ["shop"],
      expectedVersion,
    });

    const { refused: name } = yield* call("create_flag", {
      ...newCheckout,
      name: oldName,
    });

    const { refused: description } = yield* call("create_flag", {
      ...newCheckout,
      description: Str.repeat("a", 2001),
    });

    assert.deepNestedInclude(updated, {
      "result.name": oldName,
      "result.tags": ["shop"],
    });

    assert.include(name, "100");

    assert.include(description, "2000");
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a flag with too many variants is refused with the limit", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    const created = yield* call("create_flag", {
      ...newCheckout,
      defaultVariants: { off: "plan-0", on: "plan-1" },
      variants: Arr.makeBy(51, (index) => ({
        id: `plan-${index}`,
        value: index,
      })),
    });

    assert.deepStrictEqual(created, {
      refused:
        "The input is not valid, so nothing was saved. Correct these fields and call the tool again:\n- variants: This flag can have at most 50 variants",
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);
