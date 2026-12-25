import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { MemberSchema } from "@louver/contracts/project/member";
import { ProjectSchema } from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { UserIdSchema, UserSchema } from "@louver/contracts/user/user";
import * as DateTime from "effect/DateTime";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

const createdAt = DateTime.toDateUtc(
  DateTime.makeUnsafe("2026-01-01T00:00:00Z")
);

export const lena = UserSchema.make({
  id: UserIdSchema.make("lena"),
  name: "Lena Hofmann",
  email: "lena@kiosk.example",
  owner: true,
  createdAt,
});

export const jonas = UserSchema.make({
  id: UserIdSchema.make("jonas"),
  name: "Jonas Öztürk",
  email: "jonas@kiosk.example",
  owner: false,
  createdAt,
});

export const mira = UserSchema.make({
  id: UserIdSchema.make("mira"),
  name: "Mira Baumann",
  email: "mira@kiosk.example",
  owner: false,
  createdAt,
});

/** Has no role in the project. */
export const tom = UserSchema.make({
  id: UserIdSchema.make("tom"),
  name: "Tom Keller",
  email: "tom@kiosk.example",
  owner: false,
  createdAt,
});

export const kiosk = ProjectSchema.make({
  id: ProjectIdSchema.make("019c0000-0000-7000-8000-000000000001"),
  key: EntityKeySchema.make("kiosk"),
  name: NameSchema.make("Kiosk"),
  createdAt,
});

export const projectCalls = RpcGroup.make(
  Rpc.make("projects.create", {
    error: Schema.Union([Forbidden, KeyTaken, Unauthorized]),
    payload: Struct.pick(ProjectSchema.fields, ["key", "name"]),
    success: ProjectSchema,
  }),
  Rpc.make("projects.list", {
    error: Unauthorized,
    success: Schema.Array(ProjectSchema),
  })
);

const environment = (number: number, key: string, name: string) =>
  EnvironmentSchema.make({
    id: EnvironmentIdSchema.make(
      `019c0000-0000-7000-8000-00000000020${number}`
    ),
    projectId: kiosk.id,
    key: EntityKeySchema.make(key),
    name: NameSchema.make(name),
    adminsOnly: false,
    version: 1,
    createdAt,
  });

export const production = environment(1, "production", "Production");
export const staging = environment(2, "staging", "Staging");

/** The roles in the project. Lena has none, because an owner can do everything. */
export const members = [
  MemberSchema.make({ projectId: kiosk.id, role: "editor", userId: jonas.id }),
  MemberSchema.make({ projectId: kiosk.id, role: "viewer", userId: mira.id }),
];
