import * as Predicate from "effect/Predicate";
import type * as KitCombobox from "effect/ui/kit/Combobox";

const nextResult = "\0next";

/**
 * Lets Enter wait for the results of the typed text. While the `items` still belong to an earlier
 * text, set `onEarlyEnter`. Enter after typing then sends that instead of a pick, and an item that
 * the person goes to is still picked. Give the `choices` to the combobox, and `pick` the value that
 * it says is picked.
 */
export const earlyEnter = <
  M,
  Item extends { readonly label: string; readonly value: string },
>(options: {
  readonly items: readonly Item[];
  readonly onEarlyEnter: M | undefined;
  readonly onPick: (value: string) => M;
  readonly typed: string;
}) => {
  const { items, onEarlyEnter, onPick, typed } = options;

  return {
    choices:
      onEarlyEnter === undefined
        ? items
        : [{ label: typed, value: nextResult }, ...items],
    pick: (value: KitCombobox.ComboboxValue) => {
      if (value === nextResult) {
        return onEarlyEnter;
      }

      return Predicate.isString(value) ? onPick(value) : undefined;
    },
  };
};
