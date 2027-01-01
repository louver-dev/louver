import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { MemberSchema } from "@louver/contracts/project/member";
import { ProjectSchema } from "@louver/contracts/project/project";
import { createdAt, kioskIds } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import { UserIdSchema, UserSchema } from "@louver/contracts/user/user";
import * as Str from "effect/String";

export const lena = UserSchema.make({
  id: kioskIds.lena,
  name: "Lena Hofmann",
  email: "lena@kiosk.example",
  owner: true,
  twoFactorEnabled: false,
  createdAt,
});

export const jonas = UserSchema.make({
  id: kioskIds.jonas,
  name: "Jonas Öztürk",
  email: "jonas@kiosk.example",
  owner: false,
  twoFactorEnabled: false,
  createdAt,
});

export const mira = UserSchema.make({
  id: UserIdSchema.make("mira"),
  name: "Mira Baumann",
  email: "mira@kiosk.example",
  owner: false,
  twoFactorEnabled: false,
  createdAt,
});

/** Has no role in the project. */
export const tom = UserSchema.make({
  id: UserIdSchema.make("tom"),
  name: "Tom Keller",
  email: "tom@kiosk.example",
  owner: false,
  twoFactorEnabled: false,
  createdAt,
});

/** One of many people, who has no role in the project. */
export const personOf = (number: number) =>
  UserSchema.make({
    ...tom,
    id: UserIdSchema.make(`person-${number}`),
    name: `Person ${number}`,
    email: `person-${number}@kiosk.example`,
  });

export const kiosk = ProjectSchema.make({
  id: kioskIds.project,
  key: EntityKeySchema.make("kiosk"),
  name: NameSchema.make("Kiosk"),
  createdAt,
});

export const bakery = ProjectSchema.make({
  id: ProjectIdSchema.make("019c0000-0000-7000-8000-000000000002"),
  key: EntityKeySchema.make("bakery"),
  name: NameSchema.make("Bakery"),
  createdAt,
});

/** One of many projects. Its name comes before "Kiosk", so with ten of them Kiosk is not among the first projects. */
export const arcadeOf = (number: number) =>
  ProjectSchema.make({
    id: ProjectIdSchema.make(
      `019c0000-0000-7000-8000-0000000009${Str.padStart(String(number), 2, "0")}`
    ),
    key: EntityKeySchema.make(`arcade-${number}`),
    name: NameSchema.make(`Arcade ${number}`),
    createdAt,
  });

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
