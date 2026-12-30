import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { createTrace } from "vitest-spock";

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
    like: {
      model,
      maxStutters: 0,
      requireFields: Record.keys(observe(begin)),
    },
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
