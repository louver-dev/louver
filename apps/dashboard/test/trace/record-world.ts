import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Str from "effect/String";
import { createTrace } from "vitest-spock";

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
 * A step that `pick` does not choose from the `possible` ones is left out.
 */
export const recordWorld =
  <World, Name extends string>(options: {
    readonly actions: Readonly<
      Record<Name, (world: World) => Option.Option<World>>
    >;
    readonly args: readonly string[];
    readonly begin: World;
    readonly observe: (world: World) => Parameters<typeof createTrace>[0];
  }) =>
  <A>(
    steps: readonly A[],
    pick: (step: A, possible: readonly Name[]) => Option.Option<Name>
  ) => {
    const { actions, args, begin, observe } = options;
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
