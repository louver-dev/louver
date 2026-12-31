import type { EnvironmentId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { flagOf, serves } from "@louver/contracts/test-overview";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import { savedByJonas, untouched } from "#test/setup/louver/flag-configs.ts";

import { jonas, kiosk, production } from "./kiosk.ts";
import type { Start } from "./louver.ts";
import { asSomebodyElse } from "./segment-config.ts";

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
export const deleteNewCheckout = asSomebodyElse((client) =>
  client["flags.delete"]({ flagId: flagOf(1).id, projectId: kiosk.id })
);

const {
  id: flagId,
  revision,
  ...details
} = flagOf(1, {
  name: NameSchema.make("New checkout"),
});

const create = (key: typeof details.key) =>
  asSomebodyElse((client) =>
    client["flags.create"]({
      ...Struct.omit(details, ["createdAt", "environments"]),
      key,
      name: NameSchema.make("Night checkout"),
    })
  );

/** Deletes the flag "New checkout" on the server and creates another one with its key, like somebody else in another browser. */
export const replaceNewCheckout = Effect.andThen(
  deleteNewCheckout,
  create(details.key)
);

const { key: nightKey } = flagOf(2);

/** Creates the flag "Night checkout" on the server, like somebody else in another browser. */
export const createNightCheckout = create(nightKey);

/** Opens the flag "Night checkout" without a page load, like a link. */
export const goToNightCheckout = Effect.flatMap(Router.Router, (router) =>
  router.push(
    AppRoute.Flag({
      params: { flagKey: nightKey, projectKey: kiosk.key },
      search: {},
    })
  )
);

/** Saves the name, the description and perhaps the switch for browsers of "New checkout" on the server, like somebody else in another browser. */
export const renameNewCheckout = (
  {
    description,
    clientSide = details.clientSide,
    name,
  }: Readonly<Record<"description" | "name", string>> & {
    readonly clientSide?: boolean;
  },
  expectedRevision = revision
) =>
  asSomebodyElse((client) =>
    client["flags.update"]({
      ...details,
      expectedRevision,
      flagId,
      clientSide,
      description: DescriptionSchema.make(description),
      name: NameSchema.make(name),
    })
  );

/** Changes the description of "New checkout" on the server, like somebody else in another browser. */
export const describeNewCheckout = (description: string) =>
  renameNewCheckout({ description, name: details.name });

/** Saves what "New checkout" serves on the server, like Lena in another browser. */
export const saveNewCheckout = (config: FlagConfig, expectedRevision: number) =>
  asSomebodyElse((client) =>
    client["flags.saveConfig"]({
      config,
      expectedRevision,
      environmentId: production.id,
      flagId: flagOf(1).id,
      projectId: kiosk.id,
    })
  );

/** Turns "New checkout" off on the server, like a save that arrives there late. */
export const turnOffNewCheckout = saveNewCheckout(
  { ...released, on: false },
  revisions.length
);

/** Creates the environment "Canary" on the server, like somebody else in another browser. */
export const createCanary = asSomebodyElse((client) =>
  client["environments.create"]({
    key: EntityKeySchema.make("canary"),
    name: NameSchema.make("Canary"),
    projectId: kiosk.id,
  })
);

/** Deletes an environment on the server, like somebody else in another browser. */
export const deleteEnvironment = (environmentId: EnvironmentId) =>
  asSomebodyElse((client) =>
    client["environments.delete"]({ environmentId, projectId: kiosk.id })
  );
