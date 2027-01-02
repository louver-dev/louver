import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Str from "effect/String";
import { compile } from "tailwindcss";

import tailwind from "tailwindcss/index.css?raw";

const sources = import.meta.glob<string>("../../src/**/*.ts", {
  eager: true,
  import: "default",
  query: "?raw",
});

const placeIn = <E extends Element>(parent: Element, element: E) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      parent.append(element);

      return element;
    }),
    (placed) =>
      Effect.sync(() => {
        placed.remove();
      })
  );

/** An empty place in the page of a real browser, without the styles of the components. So nothing fades out, and what closes is gone at once. */
export const plainPlace = Effect.suspend(() =>
  placeIn(document.body, document.createElement("div"))
);

/** An empty place in the page of a real browser, which has the styles of the components of this package. Both are gone at the end of the scope. */
export const styledPlace = Effect.gen(function* () {
  const compiler = yield* Effect.promise(() => compile(tailwind));
  const sheet = document.createElement("style");

  sheet.textContent = compiler.build(
    Arr.flatMap(Record.values(sources), Str.split(/[\s"]+/u))
  );

  yield* placeIn(document.head, sheet);

  return yield* plainPlace;
});
