import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import type { Site } from "./public-server.ts";
import { PublicServer } from "./public-server.ts";
import { outputOf } from "./repository.ts";

/** The lines in the log of Louver, or of the proxy. */
export const linesOf = Effect.fnUntraced(function* (
  program: Exclude<keyof Site, "authority">
) {
  const { site } = yield* PublicServer;
  const log = yield* outputOf("docker", ["logs", site[program].getId()]);

  return Str.split(log, "\n");
});

/** Waits for a line with the `text`. */
export const lineWith = (
  program: Exclude<keyof Site, "authority">,
  text: string
) =>
  linesOf(program).pipe(
    Effect.map(Arr.findFirst(Str.includes(text))),
    Effect.repeat({ until: Option.isSome }),
    Effect.map(Option.getOrThrow)
  );
