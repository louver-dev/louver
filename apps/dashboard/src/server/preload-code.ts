import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Rec from "effect/Record";
import * as Str from "effect/String";
import type * as Renderer from "effect/ui/Renderer";

const codeLinks = /(?<link><link\b[^>]*\bdata-code-of="[^"]*"[^>]*>)/u;
const components = /(?<=\bdata-code-of=")[^"]*/u;

/**
 * Keeps the links in `template` that load the code of the lazy components in `state`, and removes
 * those for other pages. So the browser loads all code of a page at once.
 */
export const preloadCode = (template: string, state: Renderer.State) => {
  const paths = Rec.keys({ ...state });

  const isShown = (names: string) =>
    Arr.some(Str.split(names, " "), (name) =>
      Arr.some(paths, (path) => Str.includes(`/${name}[`)(path))
    );

  return Fn.pipe(
    Str.split(template, codeLinks),
    Arr.filter((part) => {
      const [names] = components.exec(part) ?? [];

      return names === undefined || isShown(names);
    }),
    Arr.join("")
  );
};
