import type { KnownFlags } from "@louver/contracts/flag/list/arrange";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";

import { UserNames } from "#server/audit/audit.ts";

const peopleIn = Fn.memoize((flags: KnownFlags["flags"]) =>
  Fn.pipe(
    flags,
    Arr.flatMap(({ environments, maintainerId }) => [
      maintainerId,
      ...Arr.map(environments, ({ lastChange }) => lastChange?.actorId),
    ]),
    Arr.map((id) => Option.fromNullishOr(id)),
    Arr.getSomes,
    HashSet.fromIterable,
    Arr.fromIterable
  )
);

/** Reads the names of the people who look after these flags or changed them last. */
export const nameReader = Effect.map(
  UserNames,
  (namesOf) => (flags: KnownFlags["flags"]) => namesOf(peopleIn(flags))
);
