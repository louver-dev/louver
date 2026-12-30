import * as Effect from "effect/Effect";
import * as MutableRef from "effect/MutableRef";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { AppRoute } from "#dashboard/routes.ts";

class BasePathTaken extends Schema.TaggedError<
  BasePathTaken,
  { readonly brand: unique symbol }
>()("BasePathTaken", {
  basePath: Schema.String,
  taken: Schema.String,
}) {
  override get message() {
    return `This process serves the dashboard at "${this.taken}/", so it cannot serve it at "${this.basePath}/" too.`;
  }
}

const current = MutableRef.make(Option.none<string>());

/** Prints all links under `basePath`. The links know one base path per process, so a second one fails. */
export const takeBasePath = (basePath: string) =>
  Effect.suspend(() => {
    const taken = MutableRef.get(current).pipe(
      Option.getOrElse(() => basePath)
    );

    if (taken !== basePath) {
      return Effect.fail(new BasePathTaken({ basePath, taken }));
    }

    MutableRef.set(current, Option.some(basePath));

    AppRoute.setBase(`${basePath}/`);

    return Effect.void;
  });
