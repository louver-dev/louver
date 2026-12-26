import { assert, it } from "@effect/vitest";
import * as LouverMcp from "@louver/mcp";
import * as Effect from "effect/Effect";

import { App, authenticate, serve } from "../setup/app.ts";
import { connect } from "../setup/client.ts";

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

    assert.deepStrictEqual(yield* viewer.call("list_members", shop), {
      result: {
        members: [
          { name: "Ada", role: "owner", userId: "ada" },
          { role: "viewer", userId: "bot" },
        ],
      },
    });

    assert.property(yield* stranger.call("list_members", shop), "refused");
  }).pipe(Effect.scoped, Effect.provide(AppWithMembers))
);

it.live("an app that does not tell its users has no tool for them", () =>
  Effect.gen(function* () {
    const { toolNames } = yield* connect("owner");

    assert.notInclude(yield* toolNames, "list_members");
  }).pipe(Effect.scoped, Effect.provide(App))
);
