import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Random from "effect/Random";
import * as Schedule from "effect/Schedule";

import type { openBrowser } from "./app.ts";

const flagsAtWork = 8;
const wholeWeight = 100_000;

/**
 * Somebody else who works on the first flags of the first project. Twice a second they save another
 * share for one of them, until the caller interrupts them.
 */
export const workBeside = Effect.fnUntraced(function* ({
  rpc,
}: Pick<Effect.Success<ReturnType<typeof openBrowser>>, "rpc">) {
  const projects = yield* rpc("projects.page", { query: "", rows: 1 });

  const [project] =
    "rows" in projects
      ? projects.rows
      : yield* Effect.die("The server sent no projects.");

  if (project === undefined) {
    return;
  }

  const projectId = project.id;
  const environments = yield* rpc("environments.list", { projectId });
  const { id: shownId } = yield* Random.choice(environments);

  const page = yield* rpc("flags.page", {
    projectId,
    environmentId: shownId,
    group: "auto",
    language: "en",
    maintainer: [],
    query: "",
    rows: flagsAtWork,
    sort: ["", "name"],
    state: [],
    tag: [],
  });

  const flags = "rows" in page ? page.rows : [];

  const save = Effect.gen(function* () {
    const { id: environmentId } = yield* Random.choice(environments);

    const { id: flagId, variants } = yield* Random.choice(flags);

    const weight = yield* Random.nextIntBetween(0, wholeWeight);
    const place = { environmentId, flagId, projectId };
    const { config, revision } = yield* rpc("flags.getConfig", place);

    const split = Arr.map(Arr.take(variants, 2), ({ id }, index) => ({
      variant: id,
      weight: index === 0 ? weight : wholeWeight - weight,
    }));

    yield* rpc("flags.saveConfig", {
      ...place,
      config: {
        ...config,
        fallthrough: { split, kind: "user", type: "rollout" },
      },
      expectedRevision: revision,
    });
  });

  yield* save.pipe(Effect.ignore, Effect.repeat(Schedule.spaced("500 millis")));
});
