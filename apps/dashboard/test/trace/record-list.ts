import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Random from "effect/Random";

import { browserAt } from "#test/setup/browser.ts";
import { arcadeOf, kiosk } from "#test/setup/kiosk.ts";

import { handServer } from "./hand-server.ts";

/** The projects that the server has when the app opens. */
export const firstProjects = [arcadeOf(1), kiosk];

export interface Recorder<A, E, R> {
  readonly recordAny: (picks: readonly number[]) => Effect.Effect<A, E, R>;
  readonly recordSteps: (steps: readonly string[]) => Effect.Effect<A, E, R>;
}

/**
 * Records what happens to the list of flags, with a server that answers nothing by itself. `open`
 * opens the app in a browser at `url`, which shows the list, and gives its recorder.
 *
 * - `recordAny`: runs a step for each of the picks, which picks from the steps that are possible then. The same picks always give the same recording.
 * - `recordSteps`: runs these steps in this order.
 */
export const recordList = <A, E, R, E2, R2>(
  url: string,
  open: (
    server: Effect.Success<typeof handServer>
  ) => Effect.Effect<Recorder<A, E, R>, E2, R2>
) => {
  const record = (
    steps: readonly unknown[],
    run: (recorder: Recorder<A, E, R>) => Effect.Effect<A, E, R>
  ) =>
    handServer.pipe(
      Effect.flatMap((server) =>
        open(server).pipe(
          Effect.flatMap(run),
          Effect.provide(
            server.client.pipe(
              Layer.provideMerge(
                browserAt(url, {
                  answers: server.answers,
                  isSignedIn: true,
                  projects: firstProjects,
                })
              )
            )
          )
        )
      ),
      Effect.scoped,
      Random.withSeed(Arr.join(Arr.map(steps, String), " "))
    );

  return {
    recordAny: (picks: readonly number[]) =>
      record(picks, ({ recordAny }) => recordAny(picks)),
    recordSteps: (...steps: readonly string[]) =>
      record(steps, ({ recordSteps }) => recordSteps(steps)),
  };
};
