import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";
import * as Router from "effect/ui/Router";

import { LouverClient } from "../../src/api/services/louver-client.ts";
import { AppRoute } from "../../src/routes.ts";
import { jonas, kiosk, production } from "./kiosk.ts";
import type { Start } from "./louver.ts";
import { savedByJonas, untouched } from "./louver/flag-configs.ts";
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

/** Opens the history of "New checkout" without a page load, like a link. */
export const goToHistory = Effect.flatMap(Router.Router, (router) =>
  router.push(
    AppRoute.Flag({
      params: { flagKey: flagOf(1).key, projectKey: kiosk.key },
      search: { view: "history" },
    })
  )
);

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

/** Deletes the flag "New checkout" on the server, like somebody else in another browser. */
export const deleteNewCheckout = LouverClient.pipe(
  Effect.flatMap((client) =>
    client["flags.delete"]({ flagId: flagOf(1).id, projectId: kiosk.id })
  ),
  Effect.provide(LouverClient.layer)
);

const {
  id: flagId,
  revision,
  ...details
} = flagOf(1, {
  name: NameSchema.make("New checkout"),
});

/** Deletes the flag "New checkout" on the server and creates another one with its key, like somebody else in another browser. */
export const replaceNewCheckout = LouverClient.pipe(
  Effect.tap(deleteNewCheckout),
  Effect.flatMap((client) =>
    client["flags.create"]({
      ...Struct.omit(details, ["createdAt", "environments"]),
      name: NameSchema.make("Night checkout"),
    })
  ),
  Effect.provide(LouverClient.layer)
);

/** Changes the description of "New checkout" on the server, like somebody else in another browser. */
export const describeNewCheckout = (description: string) =>
  LouverClient.pipe(
    Effect.flatMap((client) =>
      client["flags.update"]({
        ...details,
        description: DescriptionSchema.make(description),
        expectedRevision: revision,
        flagId,
      })
    ),
    Effect.provide(LouverClient.layer)
  );

/** Turns "New checkout" off on the server, like a save that arrives there late. */
export const turnOffNewCheckout = LouverClient.pipe(
  Effect.flatMap((client) =>
    client["flags.saveConfig"]({
      config: { ...released, on: false },
      environmentId: production.id,
      expectedRevision: revisions.length,
      flagId: flagOf(1).id,
      projectId: kiosk.id,
    })
  ),
  Effect.provide(LouverClient.layer)
);
