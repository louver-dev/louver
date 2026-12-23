import { Effect, Schema, Stream } from "effect";
import { Flag } from "louver";
import { Description, Key, Management, Name } from "louver/management";

export const shop = { environment: "production", project: "shop" };

export const color = Flag.make("color", {
  default: "grey",
  schema: Schema.String,
});

/** The project and the environment that `Embedded.layer` created. */
export const findShop = Effect.gen(function* () {
  const { environments, projects } = yield* Management;

  const all = yield* Effect.forEach(
    yield* projects.list,
    ({ id }) => environments.list(id),
    { concurrency: 1 }
  );

  const [environment, ...others] = all.flat();

  return environment === undefined || others.length > 0
    ? yield* Effect.die("the shop does not have exactly one environment")
    : { environmentId: environment.id, projectId: environment.projectId };
});

export const createColor = Effect.fnUntraced(function* ({
  clientSide,
}: {
  readonly clientSide: boolean;
}) {
  const { flags } = yield* Management;
  const ref = yield* findShop;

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
