import { Schema } from "effect";

const IssuesSchema = Schema.Array(
  Schema.Struct({
    message: Schema.String,
    path: Schema.Array(Schema.Union([Schema.String, Schema.Natural])),
  })
);

/** Each issue says what is wrong and where, so that a form can show it at its field. */
export class InvalidConfig extends Schema.TaggedError<
  InvalidConfig,
  { readonly brand: unique symbol }
>()("InvalidConfig", { issues: IssuesSchema }) {}

/** Each issue says what is wrong and where, so that a form can show it at its field. */
export class InvalidFlag extends Schema.TaggedError<
  InvalidFlag,
  { readonly brand: unique symbol }
>()("InvalidFlag", { issues: IssuesSchema }) {}
