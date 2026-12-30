import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { repositoryRoot } from "#test/setup/fixture-project.ts";

const Miniflare = Schema.fromJsonString(
  Schema.Struct({ dependencies: Schema.Struct({ workerd: Schema.String }) })
);

const Varlock = Schema.fromJsonString(
  Schema.Struct({ version: Schema.String })
);

const versionsIn = (dockerfile: string, download: RegExp) =>
  Arr.map(
    Arr.fromIterable(Str.matchAll(dockerfile, download)),
    ({ groups }) => groups?.["version"]
  );

layer(NodeServices.layer)("Docker image", (it) => {
  it.effect(
    "has the workerd and Varlock that the tests of the Worker run",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const root = yield* repositoryRoot;
        const read = (file: string) => fs.readFileString(path.join(root, file));

        const dockerfile = yield* read("infra/docker/Dockerfile");

        const { dependencies } = yield* read(
          "packages/db/node_modules/miniflare/package.json"
        ).pipe(Effect.flatMap(Schema.decodeEffect(Miniflare)));

        const { version } = yield* read(
          "apps/worker/node_modules/varlock/package.json"
        ).pipe(Effect.flatMap(Schema.decodeEffect(Varlock)));

        assert.deepStrictEqual(
          versionsIn(dockerfile, /workerd-linux-\w+-(?<version>[\d.]+)\.tgz/gu),
          Arr.replicate(dependencies.workerd, 2)
        );

        assert.deepStrictEqual(
          versionsIn(dockerfile, /varlock@(?<version>[\d.]+)\//gu),
          Arr.replicate(version, 2)
        );
      })
  );
});
