import { RevisionConflict } from "@louver/contracts/flag/config";
import { VariantInUse } from "@louver/contracts/flag/flag";
import type { KnownFlags } from "@louver/contracts/flag/list/arrange";
import { hitsOf } from "@louver/contracts/flag/list/search-hits";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import type { UserId } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { production } from "../kiosk.ts";
import type { HandlersOf } from "./calls.ts";
import { versionOf } from "./live-server.ts";
import type { Flags } from "./live-server.ts";

/** The key that another flag of the project has. */
export const takenKey = EntityKeySchema.make("new-checkout");

/** The key of a flag whose name and second value the server does not accept. */
export const refusedKey = EntityKeySchema.make("refused");

const issues = [
  { message: "not a name", path: ["name"] },
  { message: "not a value", path: ["variants", 1, "value"] },
];

/** What Jonas writes into a flag a moment before the user saves its details for the first time. */
export type RivalDetails = Partial<typeof FlagOverviewSchema.Type>;

const isRivalNeeded = (
  flag: typeof FlagOverviewSchema.Type,
  expectedRevision: number
) => flag.revision === 1 && expectedRevision === 1;

export interface ListStart {
  /** How long the flags take to arrive on each live connection. */
  readonly flagsDelay?: Duration.Input;
  /** Whether only admins can change flags in production. The server takes nobody for an admin. */
  readonly isForAdmins?: boolean;
  /** Who lost the role in the project a moment ago, so the list of members still has them. */
  readonly leaver?: UserId;
  readonly rivalDetails?: RivalDetails;
}

/** The handlers for the list of flags. `names` has the names of all people. A new flag goes into `flags`, and every variant of a flag is in use in production. */
export const listHandlers = (
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  names: Effect.Effect<KnownFlags["names"]>,
  { isForAdmins = false, leaver, rivalDetails: rival }: ListStart
) => {
  const everything = Effect.all(
    { flags: SubscriptionRef.get(flags), names },
    { concurrency: 1 }
  );

  return {
    "flags.create": Effect.fnUntraced(function* (flag) {
      if (flag.key === refusedKey) {
        return yield* new InvalidFlag({ issues });
      }

      if (flag.key === takenKey) {
        return yield* new KeyTaken();
      }

      const created = {
        ...flag,
        createdAt: yield* DateTime.nowAsDate,
        id: FlagIdSchema.make("019c0000-0000-7000-8000-000000000101"),
        revision: 1,
      };

      yield* SubscriptionRef.update(
        flags,
        Arr.append({ ...created, environments: [] })
      );

      return created;
    }),
    "flags.delete": ({ flagId }) =>
      isForAdmins
        ? Effect.fail(new Forbidden({ needs: "admin" }))
        : SubscriptionRef.update(
            flags,
            Arr.filter(({ id }) => id !== flagId)
          ),
    "flags.hits": (question) =>
      everything.pipe(
        Effect.map((all) => ({
          ...hitsOf(all, question),
          version: versionOf(all.flags),
        }))
      ),
    "flags.list": () => SubscriptionRef.get(flags),
    "flags.update": Effect.fnUntraced(function* ({
      expectedRevision,
      flagId,
      ...details
    }) {
      const change = (next: Partial<typeof FlagOverviewSchema.Type>) =>
        SubscriptionRef.updateAndGet(
          flags,
          Arr.map((flag) =>
            flag.id === flagId
              ? { ...flag, ...next, revision: flag.revision + 1 }
              : flag
          )
        ).pipe(Effect.flatMap(savedFlag));

      const savedFlag = (all: Flags) =>
        Arr.findFirst(all, ({ id }) => id === flagId).pipe(
          Effect.fromOption,
          Effect.orDie
        );

      const known = yield* flags.pipe(
        SubscriptionRef.get,
        Effect.flatMap(savedFlag)
      );

      const { revision } =
        rival !== undefined && isRivalNeeded(known, expectedRevision)
          ? yield* change(rival)
          : known;

      if (revision !== expectedRevision) {
        return yield* new RevisionConflict({ currentRevision: revision });
      }

      if (isForAdmins && details.clientSide !== known.clientSide) {
        return yield* new Forbidden({ needs: "admin" });
      }

      if (leaver !== undefined && details.maintainerId === leaver) {
        return yield* new InvalidFlag({
          issues: [{ message: "no role", path: ["maintainerId"] }],
        });
      }

      const missing = Arr.filter(
        known.variants,
        ({ id }) => !Arr.some(details.variants, (variant) => variant.id === id)
      );

      if (Arr.isReadonlyArrayNonEmpty(missing)) {
        return yield* new VariantInUse({
          uses: Arr.map(missing, ({ id }) => ({
            environmentId: production.id,
            variant: id,
          })),
        });
      }

      return yield* change(details);
    }),
  } satisfies Pick<
    HandlersOf<"flags">,
    | "flags.create"
    | "flags.delete"
    | "flags.hits"
    | "flags.list"
    | "flags.update"
  >;
};
