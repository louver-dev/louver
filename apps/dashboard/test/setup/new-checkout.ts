import { DescriptionSchema, NameSchema } from "@louver/contracts/text";

import { savedByJonas, untouched } from "./flag-configs.ts";
import { jonas, kiosk } from "./kiosk.ts";
import type { Start } from "./louver.ts";
import { flagOf, serves } from "./overview.ts";

/** What the flag "New checkout" serves in production: one rule and one exception. */
export const released = {
  ...untouched,
  fallthrough: { type: "variant" as const, variant: "off" },
  on: true,
  rules: [
    {
      conditions: [
        { negate: false, segment: "beta", type: "segment" as const },
      ],
      id: "r1",
      serve: {
        kind: "user",
        split: [
          { variant: "on", weight: 12_500 },
          { variant: "off", weight: 87_500 },
        ],
        type: "rollout" as const,
      },
    },
  ],
  targets: [{ keys: ["ann"], kind: "user", variant: "on" }],
};

const revisions = savedByJonas([{ ...untouched, on: true }, released]);

/** The address of the flag "New checkout". */
export const flagPage = "/projects/kiosk/flags/flag-1";

/** Lena is signed in, and Jonas released "New checkout" in two steps. */
export const withNewCheckout: Start = {
  flags: [
    flagOf(1, {
      description: DescriptionSchema.make("The new way to pay."),
      environments: [
        serves({
          fallthrough: released.fallthrough,
          lastChange: { actorId: jonas.id, createdAt: kiosk.createdAt },
          revision: revisions.length,
          rules: 1,
          targets: 1,
        }),
      ],
      name: NameSchema.make("New checkout"),
    }),
  ],
  isSignedIn: true,
  revisions,
};
