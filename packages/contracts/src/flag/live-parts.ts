import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";

/** What of a project a page can keep current. */
export const LivePartSchema = Schema.Literals(["flags", "segments"]);

/** The parts of a project that a live stream can send, each at most once. Give the `version` of what you know from an earlier stream, and you get only what is different since then. */
export const LivePartsSchema = Schema.Array(
  Schema.Struct({
    part: LivePartSchema,
    version: Schema.optionalKey(Schema.String),
  })
).check(
  Schema.makeFilter(
    (parts) =>
      Arr.dedupeWith(parts, (left, right) => left.part === right.part)
        .length === parts.length,
    { expected: "each part at most once" }
  )
);

/** The server does not remember the version of `part`, so it cannot say what is different, and sends nothing more of this part. Load a snapshot. */
export const ForgottenSchema = Schema.TaggedStruct("Forgotten", {
  part: LivePartSchema,
});
