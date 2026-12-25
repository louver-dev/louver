import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Str from "effect/String";

import { kiosk, lena, production } from "./kiosk.ts";

const idLength = 12;

const idOf = (number: number) =>
  FlagIdSchema.make(
    `019c0000-0000-7000-8000-${Str.padStart(String(number), idLength, "0")}`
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
