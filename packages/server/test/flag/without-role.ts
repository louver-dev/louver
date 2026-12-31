import { Access } from "@louver/server/access";
import * as Effect from "effect/Effect";

/** Runs something for a person who has no role in any project. */
export const withoutRole = Effect.provideService(Access, {
  roles: Effect.succeed(new Map()),
});
