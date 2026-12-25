import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { ProjectSchema } from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import { UserIdSchema, UserSchema } from "@louver/contracts/user/user";
import * as DateTime from "effect/DateTime";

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
