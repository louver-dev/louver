import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";

import { setUpOwner } from "./app.ts";
import type { startApp } from "./app.ts";

const named = (key: string, name: string) => ({
  key: EntityKeySchema.make(key),
  name: NameSchema.make(name),
});

const onAndOff = {
  defaultVariants: { off: "off", on: "on" },
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} as const;

const flags = [
  named("express-delivery", "Express delivery"),
  named("gift-cards", "Gift cards"),
  named("new-checkout", "New checkout"),
];

/** Fills a new installation with its first user, a project, two environments and three flags. */
export const addExample = Effect.fnUntraced(function* (
  app: Effect.Success<ReturnType<typeof startApp>>
) {
  const { rpc } = yield* setUpOwner(app);

  const { id: projectId } = yield* rpc(
    "projects.create",
    named("kiosk", "Kiosk")
  );

  yield* rpc("environments.create", {
    projectId,
    ...named("production", "Production"),
  });

  yield* rpc("environments.create", {
    projectId,
    ...named("staging", "Staging"),
  });

  yield* Effect.forEach(
    flags,
    (flag) =>
      rpc("flags.create", {
        projectId,
        ...flag,
        ...onAndOff,
        clientSide: true,
        description: DescriptionSchema.make(""),
        maintainerId: null,
        tags: [],
      }),
    { concurrency: 1 }
  );
});
