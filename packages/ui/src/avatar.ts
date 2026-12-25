import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

const initials = (name: string) => {
  const [first, second = ""] = Str.split(Str.trim(name), /\s+/u);

  return Str.toUpperCase(Str.takeLeft(first, 1) + Str.takeLeft(second, 1));
};

/** The initials of a person. Screen readers skip them, so write the name beside them. */
export const Avatar = <M>(html: Html.H<M>, name: string) =>
  html.span
    .class(
      "grid size-6 flex-none place-items-center rounded-sm bg-ink text-[0.65625rem] font-bold tracking-[0.02em] text-page"
    )
    .attr("aria-hidden", "true")
    .children(initials(name));
