import { nobody } from "@louver/contracts/flag/maintainer";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { jonas, kiosk, lena, production } from "./kiosk.ts";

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
    createdAt: kiosk.createdAt,
    defaultVariants: { off: "off", on: "on" },
    description: DescriptionSchema.make(""),
    environments: [],
    key: EntityKeySchema.make(`flag-${number}`),
    maintainerId: lena.id,
    name: NameSchema.make(`Flag ${number}`),
    projectId: kiosk.id,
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
    environmentId: production.id,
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
                  actorId: lena.id,
                  createdAt: DateTime.toDateUtc(
                    DateTime.makeUnsafe(`2026-02-0${day}T00:00:00Z`)
                  ),
                },
                on: state !== "off",
                rules: state === "partial" ? 1 : 0,
              }),
            ],
      maintainerId: { jonas: jonas.id, lena: lena.id, nobody }[maintainer],
      name: NameSchema.make(name),
      tags: Arr.filter(Str.split(tags, " "), (tag) => Str.isNonEmpty(tag)),
    })
  );
