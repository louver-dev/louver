import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Str from "effect/String";
import { createTrace } from "vitest-spock";

const actionOf = (name: string, args: readonly string[]) => {
  const step = Str.camelToSnake(name);
  const arg = Arr.findFirst(args, (each) => Str.endsWith(`_${each}`)(step));

  return Option.match(arg, {
    onNone: () => ({ action: step, args: [] }),
    onSome: (each) => ({
      action: Str.slice(0, -each.length - 1)(step),
      args: [each],
    }),
  });
};

/**
 * Records what happens to a world in a trace for Spock. Each of the `actions` gives the world after
 * it, or nothing when it cannot happen now. The name of an action can end with one of the `args`, so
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
          const step = actionOf(name, args);

          trace.step(step.action, step.args, observe(next));

          return next;
        },
      });
    });

    return trace;
  };
