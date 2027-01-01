import { assert, it } from "@effect/vitest";
import { logTo } from "@louver/server/test-log";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { mcpWith, serve } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

it.live("an error of Louver is not in the log as a refusal", () =>
  Effect.gen(function* () {
    const lines: string[] = [];
    const broken = mcpWith(() => Effect.die(new Error("no members")));

    yield* connect("viewer").pipe(
      Effect.flatMap(({ call }) => call("list_members", { project: "shop" })),
      Effect.scoped,
      Effect.provide(serve(broken).pipe(Layer.provideMerge(logTo(lines))))
    );

    const log = Arr.join(lines, "\n");

    assert.include(log, "no members");

    assert.include(log, "The assistant called list_members: defect");

    assert.notInclude(log, "refused");
  })
);
