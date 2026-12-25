import * as Arr from "effect/Array";
import * as Fn from "effect/Function";

/** Adds a number to every name that more than one item has: `Claude Code 1`, `Claude Code 2`, `Codex`. */
export const numberedNames = <A extends { readonly name: string }>(
  items: readonly A[]
) =>
  Arr.map(items, (item, index) => {
    const isSame = ({ name }: A) => name === item.name;
    const number = Fn.pipe(items, Arr.take(index + 1), Arr.countBy(isSame));

    return {
      item,
      label:
        Arr.countBy(items, isSame) > 1 ? `${item.name} ${number}` : item.name,
    };
  });
