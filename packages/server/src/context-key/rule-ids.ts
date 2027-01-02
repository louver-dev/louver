import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { hasWord } from "./key-text.ts";

/** Gives each rule with a key in its id another id. Call it once for a key, and use the function that it returns for all versions: an id then gets the same new one everywhere, so the history still knows that it is one rule. All other rules stay the same objects. */
export const otherIdsMaker = Effect.map(
  SecureRandom.SecureRandom,
  ({ uuidV4 }) =>
    Effect.fnUntraced(function* (key: string) {
      const uuid = yield* uuidV4();
      const start = Str.replaceAll(uuid, "-", "");
      const given = new Map<string, string>();

      const otherIdFor = (id: string) => {
        const other = given.get(id) ?? `${start}${given.size}`;

        given.set(id, other);

        return other;
      };

      return <Rule extends { readonly id: string }>(rules: readonly Rule[]) =>
        Arr.map(rules, (rule) =>
          hasWord(rule.id, key) ? { ...rule, id: otherIdFor(rule.id) } : rule
        );
    })
);
