import {
  deleteUser,
  lookalikes,
  readDeletedUser,
} from "@louver/core/change/delete-user";
import {
  changeFlag,
  deleteFlag,
  turnOff,
} from "@louver/core/change/flag-steps";
import { addSdkKey, deleteSdkKey } from "@louver/core/change/sdk-key-steps";
import {
  changeSegment,
  deleteSegment,
} from "@louver/core/change/segment-steps";
import { serve } from "@louver/core/change/serve";
import type { Step } from "@louver/core/change/step";
import type { SavedFlags } from "@louver/core/saved";
import { newSdkKey } from "@louver/core/saved/sdk-key";
import { visibleFlags } from "@louver/core/saved/visible-flags";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import type {
  DamagedFlags,
  DatabaseFailed,
  RulesWouldBeLost,
} from "#effect/errors.ts";
import type { ChangeFailure, Editor } from "#effect/types/editor.ts";

import { attempt, attemptNow } from "./failures.ts";

const withNewSalt = Effect.map((makeStep: (salt: string) => Step) =>
  makeStep(SecureRandom.uuidV4Unsafe())
);

/**
 * Turns the calls of a person into steps. Each call is one piece of work from its first moment, so that the calls keep their order.
 *
 * `change` makes a change for this person, and returns the flags after it. `inTurn` runs a piece of work after all work that started before it. `loadSaved` loads the saved flags. The step of `deleteSdkKey` remembers that it found the key, so each run makes a new step.
 *
 * @returns What the person can do.
 */
export const editorOf = ({
  change,
  inTurn,
  loadSaved,
}: {
  readonly change: (
    step: Step
  ) => Effect.Effect<SavedFlags, ChangeFailure | RulesWouldBeLost>;
  readonly inTurn: <A, E>(work: Effect.Effect<A, E>) => Effect.Effect<A, E>;
  readonly loadSaved: Effect.Effect<SavedFlags, DamagedFlags | DatabaseFailed>;
}) => {
  const edit = (step: ReturnType<typeof attempt<Step>>) =>
    step.pipe(
      Effect.flatMap(change),
      Effect.catchTag("RulesWouldBeLost", Effect.die),
      Effect.asVoid,
      inTurn
    );

  const serveWith = (
    ...[flag, value, options = {}]: Parameters<Editor["serve"]>
  ) =>
    attemptNow(() => serve(flag, { options, value })).pipe(
      withNewSalt,
      Effect.flatMap(change),
      Effect.asVoid,
      inTurn
    );

  return {
    changeFlag: (flag, editFlag) =>
      attemptNow(() => changeFlag(flag, editFlag)).pipe(withNewSalt, edit),
    changeSegment: (key, editSegment) =>
      edit(attemptNow(() => changeSegment(key, editSegment))),
    createSdkKey: (key) => {
      const taken = attemptNow(() => ({ kind: key.kind, name: key.name }));

      return Effect.gen(function* () {
        const { id, secret, toSave } = yield* Effect.map(taken, newSdkKey);
        const at = yield* DateTime.nowAsDate;
        const saved = yield* Effect.promise(() => toSave(at));

        yield* change(addSdkKey(id, saved));

        return Redacted.make(secret);
      }).pipe(Effect.catchTag("RulesWouldBeLost", Effect.die), inTurn);
    },
    deleteFlag: (flag) => edit(attemptNow(() => deleteFlag(flag))),
    deleteSdkKey: (id) => edit(attempt(() => deleteSdkKey(id))),
    deleteSegment: (key) => edit(attemptNow(() => deleteSegment(key))),
    deleteUser: (key, options) =>
      attemptNow(() => readDeletedUser(key, options)).pipe(
        Effect.flatMap((user) =>
          change(deleteUser(user)).pipe(
            Effect.map((saved) => lookalikes(saved, user))
          )
        ),
        Effect.catchTag("RulesWouldBeLost", Effect.die),
        inTurn
      ),
    read: Effect.map(loadSaved, visibleFlags),
    serve: serveWith,
    turnOff: (flag) => attemptNow(() => turnOff(flag)).pipe(withNewSalt, edit),
    turnOn: (flag, options) => serveWith(flag, true, options),
  } satisfies Editor;
};
