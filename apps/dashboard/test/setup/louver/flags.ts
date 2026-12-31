import { FoundFlagSchema, NoFlagSchema } from "@louver/contracts/flag/by-key";
import { RevisionConflict } from "@louver/contracts/flag/config";
import { FlagNotFound, VariantInUse } from "@louver/contracts/flag/flag";
import { FlagPageSchema } from "@louver/contracts/flag/list/answer";
import type { KnownFlags } from "@louver/contracts/flag/list/arrange";
import { findUses } from "@louver/contracts/flag/list/find-uses";
import { filterOptions, pageOf } from "@louver/contracts/flag/list/page";
import { hitsOf } from "@louver/contracts/flag/list/search-hits";
import { SegmentUsesSchema } from "@louver/contracts/flag/list/segment-uses";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { SamePageSchema } from "@louver/contracts/list/answer";
import { Forbidden } from "@louver/contracts/project/access";
import { kioskIds, serves } from "@louver/contracts/test-overview";
import type { UserId } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";
import * as Option from "effect/Option";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { HandlersOf } from "./calls.ts";
import { mentionedIn, versionOf } from "./live-server.ts";
import type { Flags, ProjectVersions } from "./live-server.ts";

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

const inEach = (
  environments: readonly { readonly id: EnvironmentId }[],
  flag: typeof FlagOverviewSchema.Type
) => ({
  ...flag,
  environments: Arr.map(environments, ({ id: environmentId }) =>
    Arr.findFirst(
      flag.environments,
      (known) => known.environmentId === environmentId
    ).pipe(
      Option.getOrElse(() => serves({ environmentId, on: false, revision: 0 }))
    )
  ),
});

export interface ListStart {
  /** Answers the calls for a page of the list and for the version of the project in place of this server. */
  readonly answers?: {
    readonly page: (
      ...call: Parameters<HandlersOf<"flags">["flags.page"]>
    ) => Effect.Effect<
      typeof FlagPageSchema.Type | typeof SamePageSchema.Type,
      Effect.Error<ReturnType<HandlersOf<"flags">["flags.page"]>>
    >;
    readonly version: ProjectVersions;
  };
  /** Whether only admins can change flags in production. The server takes nobody for an admin. */
  readonly isForAdmins?: boolean;
  /** Who lost the role in the project a moment ago, so the list of members still has them. */
  readonly leaver?: UserId;
  readonly rivalDetails?: RivalDetails;
}

/** The handlers for the list of flags. `names` has the names of all people, and `environmentsOf` the environments of a project. A new flag goes into `flags`, and every variant of a flag is in use in production. */
export const listHandlers = (
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  {
    environmentsOf,
    names,
  }: {
    readonly environmentsOf: (
      projectId: ProjectId
    ) => Effect.Effect<readonly { readonly id: EnvironmentId }[]>;
    readonly names: Effect.Effect<KnownFlags["names"]>;
  },
  { answers, isForAdmins = false, leaver, rivalDetails: rival }: ListStart
) => {
  const everythingIn = (projectId: ProjectId) =>
    Effect.gen(function* () {
      const all = yield* SubscriptionRef.get(flags);

      return {
        known: {
          items: Arr.filter(all, (flag) => flag.projectId === projectId),
          names: yield* names,
        },
        version: versionOf(all),
      };
    });

  return {
    "flags.byKey": Effect.fnUntraced(function* ({
      key,
      known: before,
      projectId,
    }) {
      const { known, version } = yield* everythingIn(projectId);
      const places = yield* environmentsOf(projectId);

      return Option.match(
        Arr.findFirst(known.items, (other) => other.key === key),
        {
          onNone: () => NoFlagSchema.make({ version }),
          onSome: (found) => {
            const flag = inEach(places, found);

            const people = mentionedIn(known.names, flag);

            const digest = String(Hash.hash({ flag, people }));

            return digest === before
              ? SamePageSchema.make({ version })
              : FoundFlagSchema.make({ digest, flag, people, version });
          },
        }
      );
    }),
    "flags.count": ({ projectId }) =>
      Effect.map(everythingIn(projectId), ({ known, version }) => ({
        total: known.items.length,
        version,
      })),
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
        id: FlagIdSchema.make("019c0000-0000-7000-a000-000000000101"),
        revision: 1,
      };

      yield* SubscriptionRef.update(
        flags,
        Arr.append({ ...created, environments: [] })
      );

      return created;
    }),
    "flags.delete": Effect.fnUntraced(function* ({ flagId }) {
      if (isForAdmins) {
        return yield* new Forbidden({ needs: "admin" });
      }

      const known = yield* SubscriptionRef.get(flags);

      if (!Arr.some(known, ({ id }) => id === flagId)) {
        return yield* new FlagNotFound({ flagId });
      }

      return yield* SubscriptionRef.set(
        flags,
        Arr.filter(known, ({ id }) => id !== flagId)
      );
    }),
    "flags.existing": ({ places, projectId }) =>
      Effect.gen(function* () {
        const { known } = yield* everythingIn(projectId);
        const environments = yield* environmentsOf(projectId);
        const inProject = Arr.map(environments, ({ id }) => id);
        const flagIds = Arr.map(known.items, ({ id }) => id);

        return Arr.filter(
          places,
          ({ environmentId, flagId }) =>
            Arr.contains(inProject, environmentId) &&
            Arr.contains(flagIds, flagId)
        );
      }),
    "flags.filterOptions": (question) =>
      Effect.map(everythingIn(question.projectId), ({ known }) =>
        filterOptions(known, question)
      ),
    "flags.hits": (question) =>
      Effect.map(everythingIn(question.projectId), ({ known, version }) => ({
        ...hitsOf(known, question),
        version,
      })),
    "flags.page":
      answers?.page ??
      (({ known: before, ...question }) =>
        Effect.gen(function* () {
          const { projectId } = question;
          const { known, version } = yield* everythingIn(projectId);
          const places = yield* environmentsOf(projectId);
          const placed = Arr.map(known.items, (flag) => inEach(places, flag));
          const page = pageOf({ ...known, items: placed }, question);
          const digest = String(Hash.hash(page));

          return digest === before
            ? SamePageSchema.make({ version })
            : FlagPageSchema.make({ ...page, digest, version });
        })),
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
            environmentId: kioskIds.environment,
            variant: id,
          })),
        });
      }

      return yield* change(details);
    }),
  } satisfies Pick<
    HandlersOf<"flags">,
    | "flags.byKey"
    | "flags.count"
    | "flags.create"
    | "flags.delete"
    | "flags.existing"
    | "flags.filterOptions"
    | "flags.hits"
    | "flags.page"
    | "flags.update"
  >;
};

/** The flags that use a segment. */
export type Uses = Parameters<typeof findUses>[0]["uses"];

/** Answers which of the `flags` use a segment that has these `uses`. The project has the `environments`. */
export const usesAnswer = (
  {
    environments,
    uses,
  }: {
    readonly environments: readonly { readonly id: EnvironmentId }[];
    readonly uses: Uses;
  },
  flags: Flags,
  {
    known,
    ...question
  }: Parameters<typeof findUses>[2] & {
    readonly known?: string | undefined;
  }
) => {
  const places = Arr.map(environments, ({ id }) => ({ environmentId: id }));
  const used = findUses({ uses, environments: places }, flags, question);
  const digest = String(Hash.hash(used));
  const answer = { digest, places: used, version: versionOf(flags) };

  return digest === known
    ? SamePageSchema.make(answer)
    : SegmentUsesSchema.make(answer);
};
