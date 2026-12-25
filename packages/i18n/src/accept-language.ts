import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Str from "effect/String";

const languageRange =
  /^(?<name>[a-z]{1,8})(?:-[\w-]*)?(?:\s*;\s*q=(?<weight>[\d.]+))?$/iu;

const heaviestFirst = Order.mapInput(
  Order.flip(Order.Number),
  (range: { readonly weight: number }) => range.weight
);

const parseRange = (range: string) =>
  Option.map(
    Str.match(Str.trim(range), languageRange),
    ([, name = "", weight = "1"]) => ({
      name: Str.toLowerCase(name),
      weight: Option.getOrElse(Num.parse(weight), () => 0),
    })
  );

/** The languages that the header `Accept-Language` asks for, the most wanted first and without regions. */
export const acceptedLanguages = (header: string) =>
  Fn.pipe(
    Str.split(header, ","),
    Arr.map((range) => parseRange(range)),
    Arr.getSomes,
    Arr.filter(({ weight }) => weight > 0),
    Arr.sortBy(heaviestFirst),
    Arr.map(({ name }) => name)
  );
