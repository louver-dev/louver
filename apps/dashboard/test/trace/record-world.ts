import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { createTrace } from "vitest-spock";

/** Enough picks for a story of a world whose steps open a page, for `recordAny`. */
export const somePicks = {
  picks: Schema.Array(Schema.Natural).check(
    Schema.isMinLength(30),
    Schema.isMaxLength(80)
  ),
};

/** Enough picks for a long story of a world, for `recordAny`. */
export const manyPicks = {
  picks: Schema.Array(Schema.Natural).check(
    Schema.isMinLength(120),
    Schema.isMaxLength(240)
  ),
};

/** A property test with long stories: few runs, because Spock takes long to compare each trace with its model. */
export const fewRuns = {
  arbitrary: { concurrency: 2, runs: 10 },
  timeout: 60_000,
};

/** How a trace has to follow the `model`: every step changes something, and shows all these `fields`. */
export const likeModel = (model: string, fields: readonly string[]) => ({
  model,
  maxStutters: 0,
  requireFields: [...fields],
});

interface Step {
  readonly action: string;
  readonly args: readonly string[];
}

const splitArgs = ({ action, args }: Step, known: readonly string[]): Step =>
  Arr.findFirst(known, (each) => Str.endsWith(`_${each}`)(action)).pipe(
    Option.match({
      onNone: () => ({ action, args }),
      onSome: (each) =>
        splitArgs(
          {
            action: Str.slice(0, -each.length - 1)(action),
            args: [each, ...args],
          },
          known
        ),
    })
  );

/** Makes the actions of a world for `recordWorld`: what comes `next`, if the step is possible. */
export const stepsOf =
  <World>() =>
  (isPossible: (world: World) => boolean, next: (world: World) => World) =>
  (world: World) =>
    isPossible(world) ? Option.some(next(world)) : Option.none();

/**
 * Records what happens to a world in a trace for Spock. Each of the `actions` gives the world after
 * it, or nothing when it cannot happen now. The name of an action can end with some of the `args`, so
 * `editRules` is the step `edit("rules")`.
 *
 * - `like`: how a trace has to follow the `model`.
 * - `recordAny`: runs a step for each of the `picks`, which picks from the steps that are possible then. `mayRun` can hold a step back, and gets the number of picks after this one.
 * - `recordSteps`: runs these steps in this order.
 */
export const recordWorld = <World, Name extends string>(options: {
  readonly actions: Readonly<
    Record<Name, (world: World) => Option.Option<World>>
  >;
  readonly args: readonly string[];
  readonly begin: World;
  readonly model: string;
  readonly observe: (
    world: World
  ) => NonNullable<Parameters<typeof createTrace>[0]>;
}) => {
  const { actions, args, begin, model, observe } = options;

  const record = <A>(
    steps: readonly A[],
    pick: (step: A, possible: readonly Name[]) => Option.Option<Name>
  ) => {
    const trace = createTrace(observe(begin));

    Arr.reduce(steps, begin, (world, wanted) => {
      const possible = Arr.filter(Record.keys(actions), (name) =>
        Option.isSome(actions[name](world))
      );

      return Option.match(pick(wanted, possible), {
        onNone: () => world,
        onSome: (name) => {
          const next = Option.getOrThrow(actions[name](world));

          const step = splitArgs(
            { action: Str.camelToSnake(name), args: [] },
            args
          );

          trace.step(step.action, [...step.args], observe(next));

          return next;
        },
      });
    });

    return trace;
  };

  return {
    like: likeModel(model, Record.keys(observe(begin))),
    recordAny: (
      picks: readonly number[],
      mayRun: (name: Name, left: number) => boolean = () => true
    ) =>
      record(
        Arr.map(picks, (pick, index) => ({
          left: picks.length - index - 1,
          pick,
        })),
        ({ left, pick }, possible) => {
          const names = Arr.filter(possible, (name) => mayRun(name, left));

          return Arr.get(names, pick % names.length);
        }
      ),
    recordSteps: (...steps: readonly Name[]) =>
      record(steps, (name) => Option.some(name)),
  };
};

/** What can happen to a running app: the arguments of the step for the model, and what to `run`. */
export interface NextStep<E, R> {
  readonly args: readonly unknown[];
  readonly run: Effect.Effect<unknown, E, R>;
}

/**
 * Records what happens to a running app in a trace for Spock. `look` gives what there is to see now,
 * and `observe` what of it goes into the trace. Each of the `steps` gives nothing when it cannot happen
 * now. Only the first word of its name counts, so `read first` is the step `read`.
 * `observeFirst` can say more about the start than `observe` does, such as what the app knows then.
 *
 * - `recordAny`: runs a step for each of the picks, which picks from the steps that are possible then.
 * - `recordSteps`: runs these steps in this order.
 */
export const recorderOf = Effect.fnUntraced(function* <View, E, R, E2, R2>({
  look,
  observe,
  observeFirst = observe,
  steps,
}: {
  readonly look: Effect.Effect<View, E, R>;
  readonly observe: (
    view: View
  ) => NonNullable<Parameters<typeof createTrace>[0]>;
  readonly observeFirst?: (
    view: View
  ) => NonNullable<Parameters<typeof createTrace>[0]>;
  readonly steps: Readonly<
    Record<string, (view: View) => Option.Option<NextStep<E2, R2>>>
  >;
}) {
  const first = yield* look;
  const trace = createTrace(observeFirst(first));

  const recordOn = <A>(
    wanted: readonly A[],
    pick: (wish: A, possible: readonly string[]) => Option.Option<string>
  ) =>
    Effect.forEach(
      wanted,
      Effect.fnUntraced(function* (wish) {
        const view = yield* look;

        const possible = Record.getSomes(
          Record.map(steps, (stepIn) => stepIn(view))
        );

        const name = pick(wish, Record.keys(possible));

        if (Option.isNone(name)) {
          return;
        }

        const { args, run } = yield* Record.get(possible, name.value).pipe(
          Effect.fromOption,
          Effect.orDie
        );

        yield* run;

        const next = yield* look;
        const [action] = Str.split(" ")(name.value);

        trace.step(Str.camelToSnake(action), args, observe(next));
      }),
      { concurrency: 1, discard: true }
    ).pipe(Effect.as(trace));

  return {
    recordAny: (picks: readonly number[]) =>
      recordOn(picks, (pick, possible) =>
        Arr.get(possible, pick % possible.length)
      ),
    recordSteps: (wanted: readonly string[]) =>
      recordOn(wanted, (name) => Option.some(name)),
  };
});
