import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

const confirmedFor = "2 seconds";
const unspoken = "\u00A0";

/** What happens to a control that copies a text. */
export const CopyingMessage = UiSchema.TaggedEnum({
  CompletedCopy: {
    outcome: Schema.Literals(["copied", "failed"]),
    text: Schema.Redacted(Schema.String),
  },
  ExpiredConfirmation: {},
  PressedCopy: {},
});

/** What the last copy did. `isRepeat` changes with every copy. */
export const CopyingSchema = Schema.Struct({
  isRepeat: Schema.Boolean,
  outcome: Schema.Literals(["copied", "failed", "none"]),
});

class CopyRefused extends Schema.TaggedError<
  CopyRefused,
  { readonly brand: unique symbol }
>()("CopyRefused", { cause: Schema.Defect() }) {}

/** The words of a control that copies a text. */
export const CopyTextsSchema = Schema.Struct({
  copied: Schema.String,
  copy: Schema.String,
  failed: Schema.String,
});

/** What screen readers announce, also after a second copy in a row. */
export const announcement = (
  { isRepeat, outcome }: typeof CopyingSchema.Type,
  { copied, failed }: typeof CopyTextsSchema.Type
) =>
  ({ failed, copied: `${copied}${isRepeat ? unspoken : ""}`, none: "" })[
    outcome
  ];

/** Puts a text on the clipboard. */
export const Copy = Command.make(
  "Copy",
  { args: { text: Schema.Redacted(Schema.String) } },
  ({ text }) =>
    Effect.tryPromise({
      catch: (cause) => new CopyRefused({ cause }),
      try: () => navigator.clipboard.writeText(Redacted.value(text)),
    }).pipe(
      Effect.match({
        onFailure: () =>
          CopyingMessage.CompletedCopy({ text, outcome: "failed" }),
        onSuccess: () =>
          CopyingMessage.CompletedCopy({ text, outcome: "copied" }),
      })
    )
);

/** Takes the confirmation away again. */
export const expiry = ({ isRepeat, outcome }: typeof CopyingSchema.Type) => [
  outcome === "copied" &&
    Subscription.make("Expiry", isRepeat, () =>
      Effect.sleep(confirmedFor).pipe(
        Effect.as(CopyingMessage.ExpiredConfirmation()),
        Stream.fromEffect
      )
    ),
];
