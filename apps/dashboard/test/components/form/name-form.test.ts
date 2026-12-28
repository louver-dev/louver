import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { nameAfter } from "../../setup/component-stories.ts";

const NameSchema = Schema.Literals(["", "Kiosk", "Bakery"]);

it.effect.prop(
  "the field for a name keeps what a person typed until Louver saved it, and shows the saved name otherwise",
  {
    saved: Schema.Array(NameSchema).check(Schema.isMaxLength(4)),
    start: NameSchema,
    typed: Schema.Option(NameSchema),
  },
  ({ saved, start, typed }) =>
    Effect.sync(() => {
      const shown = typed.pipe(
        Option.filter((name) => !Arr.contains(saved, name)),
        Option.orElse(() => Arr.last(saved)),
        Option.getOrElse(() => start)
      );

      assert.strictEqual(nameAfter({ saved, start, typed }), shown);
    })
);
