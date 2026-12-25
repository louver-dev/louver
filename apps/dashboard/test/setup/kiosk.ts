import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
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
