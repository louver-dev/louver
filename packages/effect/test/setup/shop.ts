import { Flag } from "@louver/effect";
import * as Embedded from "@louver/effect/embedded";
import { Management } from "@louver/effect/management";
import * as Sqlite from "@louver/effect/sqlite/node";
import { Description, Key, Name } from "@louver/effect/text";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

export const shop = { environment: "production", project: "shop" };

export const App = Embedded.layer(shop).pipe(
  Layer.provideMerge(Management.layer),
  Layer.provideMerge(Sqlite.layerFromFile(":memory:"))
);

export const color = Flag.make("color", {
  default: "grey",
  schema: Schema.String,
});

export const createColor = Effect.fnUntraced(function* ({
  clientSide,
}: {
  readonly clientSide: boolean;
}) {
  const { environmentByKey, flags } = yield* Management;
  const ref = yield* environmentByKey(shop);

  const { id: flagId } = yield* flags.create({
    clientSide,
    defaultVariants: { off: "red", on: "blue" },
    description: Description.make(""),
    key: Key.make(color.key),
    name: Name.make("Color"),
    projectId: ref.projectId,
    variants: [
      { id: "red", value: "red" },
      { id: "blue", value: "blue" },
    ],
  });

  return { ...ref, flagId };
});

export const turnOn = Effect.fnUntraced(function* (
  ref: Effect.Success<ReturnType<typeof createColor>>
) {
  const { flags } = yield* Management;
  const { config, revision } = yield* flags.getConfig(ref);

  yield* flags.saveConfig({
    ...ref,
    config: {
      ...config,
      on: true,
      targets: [{ keys: ["ada"], kind: "user", variant: "red" }],
    },
    expectedRevision: revision,
  });
});

/** Waits until the stream emits the value. */
export const awaitValue = <A>(stream: Stream.Stream<A>, expected: A) =>
  stream.pipe(
    Stream.filter((value) => value === expected),
    Stream.runHead,
    Effect.timeout("10 seconds")
  );
