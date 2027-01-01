import { EnvironmentIdSchema, SdkKeyIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import { SdkKeysPageSchema } from "@louver/contracts/list/sdk-keys/answer";
import { sdkKeysPageOf } from "@louver/contracts/list/sdk-keys/page";
import { Forbidden } from "@louver/contracts/project/access";
import {
  EnvironmentNotFound,
  EnvironmentSchema,
  NameTaken,
} from "@louver/contracts/project/environment";
import type { MemberSchema } from "@louver/contracts/project/member";
import {
  AlreadyMember,
  MemberNotFound,
} from "@louver/contracts/project/member";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { SdkKeyNotFound, SdkKeySchema } from "@louver/contracts/sdk/key";
import { CurrentUser } from "@louver/rpc/current-user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";

import {
  members as firstMembers,
  production,
  staging,
} from "#test/setup/kiosk.ts";

import type { HandlersOf } from "./calls.ts";

/** The end of the secret of every new SDK key. Its start says which kind it has. */
export const secretEnd = `${Str.repeat(39)("k")}Zm4Q`;

type Environment = typeof EnvironmentSchema.Type;

export interface SettingsStart {
  /** What is wrong with the environments. Without it there are Production and Staging. */
  readonly environmentsAre?: "broken" | "missing";
  /** Whether only admins can change flags in production. The server takes nobody for an admin. */
  readonly isForAdmins?: boolean;
  /** Whether the server refuses every change of the settings, because all admins became viewers a moment ago. */
  readonly isRefusing?: boolean;
  /** Becomes a member a moment before the page adds somebody. */
  readonly latecomer?: typeof MemberSchema.Type;
  readonly members?: readonly (typeof MemberSchema.Type)[];
  /** The SDK keys of production, the oldest first. */
  readonly sdkKeys?: readonly Pick<
    typeof SdkKeySchema.Type,
    "lastCharacters" | "name"
  >[];
}

type Member = typeof MemberSchema.Type;

const isOther =
  (ref: Pick<Member, "projectId" | "userId">) =>
  ({ projectId, userId }: Member) =>
    projectId !== ref.projectId || userId !== ref.userId;

const ownRoleIn = (projectId: ProjectId) =>
  Effect.fnUntraced(function* (all: readonly Member[]) {
    const { id: userId, owner } = yield* CurrentUser;

    const own = Arr.findFirst(
      all,
      Predicate.not(isOther({ projectId, userId }))
    ).pipe(Option.map(({ role }) => ({ role, userId })));

    return yield* own.pipe(
      Option.orElse(() => (owner ? Option.some({ userId }) : Option.none())),
      Effect.fromOption(() => new ProjectNotFound({ projectId }))
    );
  });

/** The id of the SDK key at this place. */
export const sdkKeyId = (index: number) =>
  SdkKeyIdSchema.make(
    `019c0000-0000-7000-8000-${Str.padStart(12, "0")(String(301 + index))}`
  );

const startSdkKeys = Effect.fnUntraced(function* (
  { sdkKeys = [] }: SettingsStart,
  {
    allowed,
    find,
  }: {
    readonly allowed: Effect.Effect<unknown, Forbidden>;
    readonly find: (
      id: Environment["id"]
    ) => Effect.Effect<Environment, EnvironmentNotFound>;
  }
) {
  const keys = yield* Ref.make<readonly (typeof SdkKeySchema.Type)[]>(
    Arr.map(sdkKeys, (key, index) => ({
      ...key,
      createdAt: production.createdAt,
      environmentId: production.id,
      id: sdkKeyId(index),
      kind: "server",
    }))
  );

  const places = yield* Ref.make(sdkKeys.length);

  return {
    "sdkKeys.create": Effect.fnUntraced(function* ({ kind, name, ...at }) {
      yield* allowed;

      const place = yield* Ref.getAndUpdate(places, Num.increment);

      const key = SdkKeySchema.make({
        kind,
        name,
        createdAt: yield* DateTime.nowAsDate,
        environmentId: at.environmentId,
        id: sdkKeyId(place),
        lastCharacters: Str.takeRight(secretEnd, 4),
      });

      yield* Ref.update(keys, Arr.append(key));

      return { key, secret: Redacted.make(`louver_${kind}_${secretEnd}`) };
    }),
    "sdkKeys.delete": Effect.fnUntraced(function* (ref) {
      yield* allowed;

      yield* find(ref.environmentId);

      const all = yield* Ref.get(keys);
      const others = Arr.filter(all, ({ id }) => id !== ref.sdkKeyId);

      if (others.length === all.length) {
        return yield* new SdkKeyNotFound({ sdkKeyId: ref.sdkKeyId });
      }

      return yield* Ref.set(keys, others);
    }),
    "sdkKeys.page": Effect.fnUntraced(function* ({
      environmentId,
      ...question
    }) {
      const all = yield* Ref.get(keys);

      const inEnvironment = Arr.filter(
        all,
        (key) => key.environmentId === environmentId
      );

      return SdkKeysPageSchema.make({
        ...sdkKeysPageOf(inEnvironment, question),
        digest: "",
      });
    }),
  } satisfies HandlersOf<"sdkKeys">;
});

/** The environments and SDK keys of Kiosk, and the members of all projects. `allowed` fails if the server refuses changes, `isInside` says whether the user sees a project, and `requireInside` fails if not. */
export const startSettings = Effect.fnUntraced(function* (
  start: SettingsStart
) {
  const { environmentsAre, isForAdmins = false, isRefusing = false } = start;

  const environments = yield* Ref.make<readonly Environment[]>(
    environmentsAre === "missing"
      ? []
      : [{ ...production, adminsOnly: isForAdmins }, staging]
  );

  const members = yield* Ref.make(start.members ?? firstMembers);

  const isInside = Effect.fnUntraced(function* (projectId: ProjectId) {
    const { id, owner } = yield* CurrentUser;
    const all = yield* Ref.get(members);

    return owner || !Arr.every(all, isOther({ projectId, userId: id }));
  });

  const requireInside = Effect.fnUntraced(function* (projectId: ProjectId) {
    const isVisible = yield* isInside(projectId);

    return isVisible ? undefined : yield* new ProjectNotFound({ projectId });
  });

  const refuse = Ref.update(
    members,
    Arr.map((member) => ({ ...member, role: "viewer" as const }))
  ).pipe(Effect.andThen(new Forbidden({ needs: "admin" })));

  const allowed = Effect.when(refuse, Effect.succeed(isRefusing));

  const find = (environmentId: Environment["id"]) =>
    Ref.get(environments).pipe(
      Effect.flatMap((all) =>
        Effect.fromOption(Arr.findFirst(all, ({ id }) => id === environmentId))
      ),
      Effect.mapError(() => new EnvironmentNotFound({ environmentId }))
    );

  const change = Effect.fnUntraced(function* (
    environmentId: Environment["id"],
    next: Partial<Environment>
  ) {
    yield* allowed;

    const changed = { ...(yield* find(environmentId)), ...next };

    yield* Ref.update(
      environments,
      Arr.map((other) => (other.id === environmentId ? changed : other))
    );

    return changed;
  });

  const requireFreeName = Effect.fnUntraced(function* (
    name: string,
    ownId?: Environment["id"]
  ) {
    const all = yield* Ref.get(environments);

    const isTaken = Arr.some(
      all,
      (other) => other.id !== ownId && other.name === name
    );

    return isTaken ? yield* new NameTaken() : undefined;
  });

  const sdkKeyHandlers = yield* startSdkKeys(start, { allowed, find });

  const handlers = {
    "environments.create": Effect.fnUntraced(function* (details) {
      yield* allowed;

      const known = yield* Ref.get(environments);

      if (Arr.some(known, ({ key }) => key === details.key)) {
        return yield* new KeyTaken();
      }

      yield* requireFreeName(details.name);

      const created = EnvironmentSchema.make({
        ...production,
        ...details,
        createdAt: yield* DateTime.nowAsDate,
        id: EnvironmentIdSchema.make("019c0000-0000-7000-8000-000000000209"),
      });

      yield* Ref.set(environments, [...known, created]);

      return created;
    }),
    "environments.delete": Effect.fnUntraced(function* ({ environmentId }) {
      yield* allowed;

      yield* find(environmentId);

      yield* Ref.update(
        environments,
        Arr.filter(({ id }) => id !== environmentId)
      );
    }),
    "environments.list": ({ projectId }) =>
      environmentsAre === "broken"
        ? Effect.die("The database is gone")
        : environmentsOf(projectId),
    "environments.rename": ({ environmentId, name }) =>
      Effect.andThen(
        requireFreeName(name, environmentId),
        change(environmentId, { name })
      ),
    "environments.setAdminsOnly": ({ adminsOnly, environmentId }) =>
      change(environmentId, { adminsOnly }),
    "members.add": Effect.fnUntraced(function* (member) {
      yield* allowed;

      const team = yield* Ref.updateAndGet(
        members,
        Arr.unionWith(
          Arr.fromNullishOr(start.latecomer),
          ({ projectId, userId }, other) =>
            projectId === other.projectId && userId === other.userId
        )
      );

      const known = Arr.findFirst(team, Predicate.not(isOther(member)));

      if (Option.isSome(known)) {
        return yield* new AlreadyMember({ role: known.value.role });
      }

      yield* Ref.update(members, Arr.append(member));

      return member;
    }),
    "members.ownRole": ({ projectId }) =>
      Effect.flatMap(Ref.get(members), ownRoleIn(projectId)),
    "members.remove": Effect.fnUntraced(function* (ref) {
      yield* allowed;

      yield* requireInside(ref.projectId);

      const all = yield* Ref.get(members);

      if (Arr.every(all, isOther(ref))) {
        return yield* new MemberNotFound({ userId: ref.userId });
      }

      return yield* Ref.set(members, Arr.filter(all, isOther(ref)));
    }),
    "members.set": Effect.fnUntraced(function* (member) {
      yield* allowed;

      yield* Ref.update(members, (all) => [
        ...Arr.filter(all, isOther(member)),
        member,
      ]);

      return member;
    }),
    ...sdkKeyHandlers,
  } satisfies HandlersOf<"environments" | "members" | "sdkKeys">;

  const startWith = (
    projectId: ProjectId,
    picked: readonly Pick<typeof EnvironmentSchema.Type, "key" | "name">[]
  ) =>
    Ref.update(environments, (known) => [
      ...Arr.filter(known, (other) => other.projectId !== projectId),
      ...Arr.map(picked, (details, index) => ({
        ...production,
        ...details,
        id: EnvironmentIdSchema.make(
          `019c0000-0000-7000-8000-00000000031${index}`
        ),
        projectId,
      })),
    ]);

  const environmentsOf = (projectId: ProjectId) =>
    Effect.map(
      Ref.get(environments),
      Arr.filter((environment) => environment.projectId === projectId)
    );

  return {
    environments: Ref.get(environments),
    members: Ref.get(members),
    allowed,
    environmentsOf,
    handlers,
    isInside,
    requireInside,
    startWith,
  };
});
