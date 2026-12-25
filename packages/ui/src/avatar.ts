import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

const graphemes = new Intl.Segmenter();

const firstLetter = (word: string) =>
  Arr.head(Arr.fromIterable(graphemes.segment(word))).pipe(
    Option.map(({ segment }) => segment),
    Option.getOrElse(() => "")
  );

const initials = (name: string) => {
  const [first, second = ""] = Str.split(Str.trim(name), /\s+/u);

  return Str.toUpperCase(firstLetter(first) + firstLetter(second));
};

/** The initials of a person. Screen readers skip them, so write the name beside them. */
export const Avatar = <M>(html: Html.H<M>, name: string) =>
  html.span
    .class(
      "grid size-6 flex-none place-items-center rounded-sm bg-ink text-[0.65625rem] font-bold tracking-[0.02em] text-page"
    )
    .attr("aria-hidden", "true")
    .children(initials(name));
