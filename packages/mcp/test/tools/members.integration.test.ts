import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { App } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

const shop = { project: "shop" };

it.live("a viewer sees who can see their project", () =>
  Effect.gen(function* () {
    const viewer = yield* connect("viewer");

    const forViewer = yield* viewer.call("list_members", shop);

    assert.deepStrictEqual(forViewer, {
      result: {
        members: [
          { name: "Ada", role: "owner", userId: "ada" },
          { name: "Bob", role: "viewer", userId: "bob" },
        ],
      },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a stranger does not find out who can see a project", () =>
  Effect.gen(function* () {
    const stranger = yield* connect("stranger");

    const forStranger = yield* stranger.call("list_members", shop);

    assert.deepStrictEqual(forStranger, {
      refused:
        'There is no project with the key "shop", or you cannot use it. Call list_projects to see the projects that you can use.',
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);
