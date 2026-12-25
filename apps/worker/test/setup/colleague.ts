import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Random from "effect/Random";
import * as Schedule from "effect/Schedule";

import type { openBrowser } from "./app.ts";

const wholeWeight = 100_000;

/**
 * Somebody else who works on the flags of the first project. Every two seconds they save another
 * share for a flag, until the caller interrupts them.
 */
export const workBeside = Effect.fnUntraced(function* ({
  rpc,
}: Pick<Effect.Success<ReturnType<typeof openBrowser>>, "rpc">) {
  const [project] = yield* rpc("projects.list", undefined);

  if (project === undefined) {
    return;
  }

  const projectId = project.id;
  const environments = yield* rpc("environments.list", { projectId });
  const flags = yield* rpc("flags.list", { projectId });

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

  yield* save.pipe(Effect.ignore, Effect.repeat(Schedule.spaced("2 seconds")));
});
