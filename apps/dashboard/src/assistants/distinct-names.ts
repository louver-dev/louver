import * as Arr from "effect/Array";
import * as Fn from "effect/Function";

/** Adds a detail to every name that more than one item has: `Kiosk (kiosk)`, `Kiosk (kiosk-2)`, `Bakery`. */
export const distinctNames = <A extends { readonly name: string }>(
  items: readonly A[],
  detailOf: (item: A, index: number) => string
) =>
  Arr.map(items, (item, index) => {
    const isSame = ({ name }: A) => name === item.name;

    return {
      item,
      label:
        Arr.countBy(items, isSame) > 1
          ? `${item.name} ${detailOf(item, index)}`
          : item.name,
    };
  });

/** Adds a number to every name that more than one item has: `Claude Code 1`, `Claude Code 2`, `Codex`. */
export const numberedNames = <A extends { readonly name: string }>(
  items: readonly A[]
) =>
  distinctNames(items, ({ name }, index) =>
    Fn.pipe(
      items,
      Arr.take(index + 1),
      Arr.countBy((item) => item.name === name),
      String
    )
  );
