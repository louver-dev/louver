import * as Num from "effect/Number";
import * as Order from "effect/Order";

/** Sorts names as people of a language expect it. */
export const nameOrder = (language: string) => {
  const collator = new Intl.Collator(language, {
    numeric: true,
    sensitivity: "base",
  });

  return Order.make<string>((one, other) =>
    Num.sign(collator.compare(one, other))
  );
};
