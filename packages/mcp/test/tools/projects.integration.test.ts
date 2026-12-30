import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { App } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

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
        "Only an owner can do this, with a connection that can use everything. Nothing was changed. Tell the user.",
    });

    const allProjects = yield* owner.call("list_projects");

    assert.deepStrictEqual(allProjects, {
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

it.live("a new environment needs a name of its own", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("admin");

    const withTakenName = yield* call("create_environment", {
      key: "live",
      name: "Production",
      project: "shop",
    });

    assert.deepStrictEqual(withTakenName, {
      refused:
        "Another environment of this project already has this name, so nothing was changed. Choose another name, or use the environment that has it.",
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a new project starts with all its environments or not at all", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("owner");

    const create = (...keys: readonly string[]) =>
      call("create_project", {
        environments: Arr.map(keys, (key) => ({ key })),
        key: "blog",
      });

    const refused = yield* create("staging", "staging");
    const created = yield* create("staging", "production");

    assert.deepStrictEqual(refused, {
      refused:
        'The input is not valid, so nothing was saved. Correct these fields and call the tool again:\n- environments.1.key: environment "staging" already exists\n- environments.1.name: another environment already has this name',
    });

    assert.deepStrictEqual(created, { result: { key: "blog", name: "blog" } });

    const allProjects = yield* call("list_projects");

    assert.deepStrictEqual(allProjects, {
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
            environments: [
              { adminsOnly: false, key: "staging", name: "staging" },
              { adminsOnly: false, key: "production", name: "production" },
            ],
            key: "blog",
            name: "blog",
          },
        ],
      },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);
