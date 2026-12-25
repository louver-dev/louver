import { Flag } from "@louver/effect";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/sqlite/node";
import { Description, Key, Name } from "@louver/effect/text";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

export const shop = { environment: "production", project: "shop" };

export const App = Louver.layer({ ...shop, file: ":memory:" });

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
    maintainerId: null,
    name: Name.make("Color"),
    projectId: ref.projectId,
    tags: [],
    variants: [
      { id: "red", value: "red" },
      { id: "blue", value: "blue" },
    ],
  });

  return { ...ref, flagId };
});

export const turnOnExceptForAda = Effect.fnUntraced(function* (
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
export const awaitValue = <A, R>(
  stream: Stream.Stream<A, never, R>,
  expected: A
) =>
  stream.pipe(
    Stream.filter((value) => value === expected),
    Stream.runHead,
    Effect.timeout("10 seconds")
  );
