import { assert, it } from "@effect/vitest";
import * as LouverMcp from "@louver/mcp";
import * as Effect from "effect/Effect";

import { App, authenticate, serve } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

const shop = { project: "shop" };

const AppWithMembers = serve(
  LouverMcp.layer({
    authenticate,
    membersOf: () =>
      Effect.succeed([
        { id: "ada", name: "Ada", role: "owner" },
        { id: "bot", role: "viewer" },
      ]),
  })
);

it.live("a viewer sees who can see their project", () =>
  Effect.gen(function* () {
    const viewer = yield* connect("viewer");
    const stranger = yield* connect("stranger");

    const forViewer = yield* viewer.call("list_members", shop);

    assert.deepStrictEqual(forViewer, {
      result: {
        members: [
          { name: "Ada", role: "owner", userId: "ada" },
          { role: "viewer", userId: "bot" },
        ],
      },
    });

    const forStranger = yield* stranger.call("list_members", shop);

    assert.property(forStranger, "refused");
  }).pipe(Effect.scoped, Effect.provide(AppWithMembers))
);

it.live("an app that does not tell its users has no tool for them", () =>
  Effect.gen(function* () {
    const { toolNames } = yield* connect("owner");

    const ownerTools = yield* toolNames;

    assert.notInclude(ownerTools, "list_members");
  }).pipe(Effect.scoped, Effect.provide(App))
);
