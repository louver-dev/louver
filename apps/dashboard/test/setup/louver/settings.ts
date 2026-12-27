import { EnvironmentIdSchema, SdkKeyIdSchema } from "@louver/contracts/id";
import { KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import {
  EnvironmentNotFound,
  EnvironmentRefSchema,
  EnvironmentSchema,
  NameTaken,
} from "@louver/contracts/project/environment";
import {
  AlreadyMember,
  MemberNotFound,
  MemberRefSchema,
  MemberSchema,
} from "@louver/contracts/project/member";
import {
  SdkKeyNotFound,
  SdkKeyRefSchema,
  SdkKeySchema,
} from "@louver/contracts/sdk/key";
import { SdkSecretSchema } from "@louver/contracts/sdk/secret";
import { NameSchema } from "@louver/contracts/text";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { members as firstMembers, production, staging } from "../kiosk.ts";

const { projectId } = EnvironmentRefSchema.fields;

export const settingsCalls = RpcGroup.make(
  Rpc.make("environments.create", {
    error: Schema.Union([Forbidden, KeyTaken, NameTaken]),
    payload: Struct.pick(EnvironmentSchema.fields, [
      "key",
      "name",
      "projectId",
    ]),
    success: EnvironmentSchema,
  }),
  Rpc.make("environments.delete", {
    error: Schema.Union([EnvironmentNotFound, Forbidden]),
    payload: EnvironmentRefSchema,
  }),
  Rpc.make("environments.list", {
    payload: { projectId },
    success: Schema.Array(EnvironmentSchema),
  }),
  Rpc.make("environments.rename", {
    error: Schema.Union([EnvironmentNotFound, Forbidden, NameTaken]),
    payload: { ...EnvironmentRefSchema.fields, name: NameSchema },
    success: EnvironmentSchema,
  }),
  Rpc.make("environments.setAdminsOnly", {
    error: Schema.Union([EnvironmentNotFound, Forbidden]),
    payload: { ...EnvironmentRefSchema.fields, adminsOnly: Schema.Boolean },
    success: EnvironmentSchema,
  }),
  Rpc.make("members.add", {
    error: Schema.Union([AlreadyMember, Forbidden]),
    payload: MemberSchema,
    success: MemberSchema,
  }),
  Rpc.make("members.list", {
    payload: { projectId },
    success: Schema.Array(MemberSchema),
  }),
  Rpc.make("members.listAll", { success: Schema.Array(MemberSchema) }),
  Rpc.make("members.remove", {
    error: Schema.Union([Forbidden, MemberNotFound]),
    payload: MemberRefSchema,
  }),
  Rpc.make("members.set", {
    error: Forbidden,
    payload: MemberSchema,
    success: MemberSchema,
  }),
  Rpc.make("sdkKeys.create", {
    error: Forbidden,
    payload: {
      ...EnvironmentRefSchema.fields,
      ...Struct.pick(SdkKeySchema.fields, ["kind", "name"]),
    },
    success: Schema.Struct({ key: SdkKeySchema, secret: SdkSecretSchema }),
  }),
  Rpc.make("sdkKeys.delete", {
    error: Schema.Union([Forbidden, SdkKeyNotFound]),
    payload: SdkKeyRefSchema,
  }),
  Rpc.make("sdkKeys.list", {
    payload: EnvironmentRefSchema,
    success: Schema.Array(SdkKeySchema),
  })
);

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
  /** Becomes a member after the page has loaded the list. */
  readonly latecomer?: typeof MemberSchema.Type;
  readonly members?: readonly (typeof MemberSchema.Type)[];
}

const isOther = (userId: string) => (member: typeof MemberSchema.Type) =>
  member.userId !== userId;

/** The environments, SDK keys and members of Kiosk. `allowed` fails if the server refuses changes, and `isInside` says whether a person sees the project. */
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
  const keys = yield* Ref.make<readonly (typeof SdkKeySchema.Type)[]>([]);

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

  const handlers = settingsCalls.toLayer({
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
    "environments.list": () =>
      environmentsAre === "broken"
        ? Effect.die("The database is gone")
        : Ref.get(environments),
    "environments.rename": ({ environmentId, name }) =>
      Effect.andThen(
        requireFreeName(name, environmentId),
        change(environmentId, { name })
      ),
    "environments.setAdminsOnly": ({ adminsOnly, environmentId }) =>
      change(environmentId, { adminsOnly }),
    "members.add": Effect.fnUntraced(function* (member) {
      yield* allowed;

      const team = yield* Ref.get(members);

      const known = Arr.findFirst(
        team,
        ({ userId }) => userId === member.userId
      );

      if (Option.isSome(known)) {
        return yield* new AlreadyMember({ role: known.value.role });
      }

      yield* Ref.update(members, Arr.append(member));

      return member;
    }),
    "members.list": () =>
      Ref.getAndUpdate(members, (all) =>
        Arr.unionWith(
          all,
          Arr.fromNullishOr(start.latecomer),
          ({ userId }, other) => userId === other.userId
        )
      ),
    "members.listAll": () => Ref.get(members),
    "members.remove": Effect.fnUntraced(function* ({ userId }) {
      yield* allowed;

      yield* Ref.update(members, Arr.filter(isOther(userId)));
    }),
    "members.set": Effect.fnUntraced(function* (member) {
      yield* allowed;

      yield* Ref.update(members, (all) => [
        ...Arr.filter(all, isOther(member.userId)),
        member,
      ]);

      return member;
    }),
    "sdkKeys.create": Effect.fnUntraced(function* ({ kind, name, ...place }) {
      yield* allowed;

      const { length } = yield* Ref.get(keys);

      const key = SdkKeySchema.make({
        kind,
        name,
        createdAt: yield* DateTime.nowAsDate,
        environmentId: place.environmentId,
        id: SdkKeyIdSchema.make(
          `019c0000-0000-7000-8000-00000000030${length + 1}`
        ),
        lastCharacters: Str.takeRight(secretEnd, 4),
      });

      yield* Ref.update(keys, Arr.append(key));

      return { key, secret: Redacted.make(`louver_${kind}_${secretEnd}`) };
    }),
    "sdkKeys.delete": Effect.fnUntraced(function* ({ sdkKeyId }) {
      yield* allowed;

      yield* Ref.update(
        keys,
        Arr.filter(({ id }) => id !== sdkKeyId)
      );
    }),
    "sdkKeys.list": ({ environmentId }) =>
      Effect.map(
        Ref.get(keys),
        Arr.filter((key) => key.environmentId === environmentId)
      ),
  });

  const isInside = ({ id, owner }: typeof UserSchema.Type) =>
    members.pipe(
      Ref.get,
      Effect.map((all) => owner || Arr.some(all, ({ userId }) => userId === id))
    );

  return { allowed, handlers, isInside };
});
