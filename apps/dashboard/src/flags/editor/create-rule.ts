import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Random from "effect/Random";
import * as Command from "effect/ui/Command";

import { EditableConditionSchema } from "#dashboard/flag-config/editable/condition.ts";

import { EditorMessage } from "./editor-message.ts";

const base = 36;
const length = 12;

/** Gives a new rule its id. It works also without HTTPS, where the browser has no `crypto.randomUUID`. */
export const CreateRule = Command.make(
  "CreateRule",
  { args: { condition: EditableConditionSchema } },
  ({ condition }) =>
    Random.nextIntBetween(0, base - 1).pipe(
      Effect.replicateEffect(length),
      Effect.map((digits) =>
        EditorMessage.CompletedCreateRule({
          condition,
          id: Arr.join(
            Arr.map(digits, (digit) => digit.toString(base)),
            ""
          ),
        })
      )
    )
);
