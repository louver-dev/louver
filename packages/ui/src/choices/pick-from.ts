import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

/** Calls `onPick` with the value of the picked item. A value that no item has picks nothing. */
export const pickFrom =
  <V extends string, M>(
    items: readonly { readonly value: V }[],
    onPick: (value: V) => M | undefined
  ) =>
  (picked: string) =>
    Fn.pipe(
      items,
      Arr.findFirst(({ value }) => value === picked),
      Option.map(({ value }) => onPick(value)),
      Option.getOrUndefined
    );
