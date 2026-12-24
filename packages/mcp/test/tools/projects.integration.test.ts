import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { App } from "../setup/app.ts";
import { connect } from "../setup/client.ts";

it.live("an owner sets up a project, and an admin adds environments", () =>
  Effect.gen(function* () {
    const owner = yield* connect("owner");
    const admin = yield* connect("admin");
    const blog = { key: "blog", name: "Our blog" };

    yield* owner.call("create_project", blog);

    yield* admin.call("create_environment", {
      key: "staging",
      project: "blog",
    });

    const refused = yield* admin.call("create_project", { key: "other" });

    assert.deepStrictEqual(refused, {
      refused:
        "Only an owner can do this. Ask an owner of this Louver installation to do it.",
    });

    assert.deepStrictEqual(yield* owner.call("list_projects"), {
      result: {
        projects: [
          {
            environments: [
              { adminsOnly: false, key: "production", name: "production" },
            ],
            key: "shop",
            name: "shop",
          },
          {
            ...blog,
            environments: [
              { adminsOnly: false, key: "staging", name: "staging" },
            ],
          },
        ],
      },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);
