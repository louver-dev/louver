import { assert } from "@effect/vitest";
import { InvalidProject } from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import { Audit } from "@louver/server/audit";
import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  createProject,
  isDefect,
  named,
  newId,
  outcomeOf,
} from "../setup/shop.ts";

onEachDatabase(Services, (it) => {
  it.effect("creates, renames and deletes a project", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const first = yield* createProject;
      const second = yield* createProject;
      const renamed = { ...first, name: NameSchema.make("Shop") };

      assert.strictEqual(
        yield* outcomeOf(projects.create(named(second.key))),
        "KeyTaken"
      );

      assert.deepStrictEqual(
        yield* projects.rename({ name: renamed.name, projectId: first.id }),
        renamed
      );

      assert.deepStrictEqual((yield* projects.list).slice(-2), [
        renamed,
        second,
      ]);

      yield* projects.delete(second.id);

      assert.deepStrictEqual((yield* projects.list).at(-1), renamed);
    })
  );

  it.effect("creates a project with its first environments", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const projects = yield* Projects;
      const first = [named("staging"), named("production")];

      const { id: projectId } = yield* projects.create({
        ...named(yield* newId),
        environments: first,
      });

      assert.deepStrictEqual(
        Arr.map(yield* environments.list(projectId), ({ key, name }) => ({
          key,
          name,
        })),
        first
      );
    })
  );

  it.effect("creates nothing if two environments are the same", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const before = yield* projects.list;

      const { issues } = yield* projects
        .create({
          ...named(yield* newId),
          environments: [
            named("staging"),
            named("production"),
            named("staging"),
            { ...named("live"), name: NameSchema.make("name of PRODUCTION ") },
          ],
        })
        .pipe(Effect.flip, Effect.filterOrFail(Schema.is(InvalidProject)));

      assert.deepStrictEqual(issues, [
        {
          message: 'environment "staging" already exists',
          path: ["environments", 2, "key"],
        },
        {
          message: "another environment already has this name",
          path: ["environments", 2, "name"],
        },
        {
          message: "another environment already has this name",
          path: ["environments", 3, "name"],
        },
      ]);

      assert.deepStrictEqual(yield* projects.list, before);
    })
  );
});

const failsForEnvironments = Layer.succeed(Audit, {
  record: ({ _tag }) =>
    _tag === "environment.created" ? Effect.die("no space left") : Effect.void,
});

onEachDatabase(Services.pipe(Layer.provide(failsForEnvironments)), (it) => {
  it.effect("creates no project without its environments", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const before = yield* projects.list;

      assert.isTrue(
        yield* isDefect(
          projects.create({
            ...named(yield* newId),
            environments: [named("staging")],
          })
        )
      );

      assert.deepStrictEqual(yield* projects.list, before);
    })
  );
});
