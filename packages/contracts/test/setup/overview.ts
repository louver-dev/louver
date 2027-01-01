import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { nobody } from "#contracts/flag/maintainer.ts";
import { FlagOverviewSchema } from "#contracts/flag/overview.ts";
import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "#contracts/id.ts";
import { EntityKeySchema } from "#contracts/key.ts";
import { DescriptionSchema, NameSchema } from "#contracts/text/text.ts";
import { UserIdSchema } from "#contracts/user/user.ts";

/** The time when everything in Kiosk was created. */
export const createdAt = DateTime.toDateUtc(
  DateTime.makeUnsafe("2026-01-01T00:00:00Z")
);

/** The ids of the project Kiosk, of two people who look after its flags, and of the environment in which they serve something. */
export const kioskIds = {
  environment: EnvironmentIdSchema.make("019c0000-0000-7000-8000-000000000201"),
  jonas: UserIdSchema.make("jonas"),
  lena: UserIdSchema.make("lena"),
  project: ProjectIdSchema.make("019c0000-0000-7000-8000-000000000001"),
};

const idLength = 12;

const idOf = (number: number) =>
  FlagIdSchema.make(
    `019c0000-0000-7000-9000-${Str.padStart(String(number), idLength, "0")}`
  );

/** A flag of Kiosk that nobody has configured, with other details if you pass them. `number` makes its id. */
export const flagOf = (
  number: number,
  details: Partial<typeof FlagOverviewSchema.Type> = {}
) =>
  FlagOverviewSchema.make({
    id: idOf(number),
    clientSide: false,
    createdAt,
    defaultVariants: { off: "off", on: "on" },
    description: DescriptionSchema.make(""),
    environments: [],
    key: EntityKeySchema.make(`flag-${number}`),
    maintainerId: kioskIds.lena,
    name: NameSchema.make(`Flag ${number}`),
    projectId: kioskIds.project,
    revision: 1,
    tags: [],
    variants: [
      { id: "on", value: true },
      { id: "off", value: false },
    ],
    ...details,
  });

/** What a flag serves in production: `on` for everyone, or something else if you pass it. */
export const serves = (
  details: Partial<
    (typeof FlagOverviewSchema.Type)["environments"][number]
  > = {}
) => {
  const served: (typeof FlagOverviewSchema.Type)["environments"][number] = {
    environmentId: kioskIds.environment,
    fallthrough: { type: "variant", variant: "on" },
    offVariant: "off",
    on: true,
    revision: 1,
    rules: 0,
    targets: 0,
    ...details,
  };

  return served;
};

const someFlags = 9;

/** Some of the details that the flag list searches, filters and sorts by. Make flags from it with `flagsOf`. */
export const FlagsDraftSchema = Schema.Array(
  Schema.Struct({
    day: Schema.Int.check(Schema.isBetween({ maximum: 9, minimum: 1 })),
    maintainer: Schema.Literals(["jonas", "lena", "nobody"]),
    name: Schema.Literals(["Cart", "cart 2", "Search in the cart", "Ämter"]),
    state: Schema.Literals(["new", "off", "on", "partial"]),
    tags: Schema.Literals(["", "App", "App Checkout", "Checkout"]),
  })
).check(Schema.isMaxLength(someFlags));

/** Flags with the keys `flag-1`, `flag-2` and so on. */
export const flagsOf = (drafts: typeof FlagsDraftSchema.Type) =>
  Arr.map(drafts, ({ day, maintainer, name, state, tags }, index) =>
    flagOf(index + 1, {
      environments:
        state === "new"
          ? []
          : [
              serves({
                lastChange: {
                  actorId: kioskIds.lena,
                  createdAt: DateTime.toDateUtc(
                    DateTime.makeUnsafe(`2026-02-0${day}T00:00:00Z`)
                  ),
                },
                on: state !== "off",
                rules: state === "partial" ? 1 : 0,
              }),
            ],
      maintainerId: { jonas: kioskIds.jonas, lena: kioskIds.lena, nobody }[
        maintainer
      ],
      name: NameSchema.make(name),
      tags: Arr.filter(Str.split(tags, " "), (tag) => Str.isNonEmpty(tag)),
    })
  );
