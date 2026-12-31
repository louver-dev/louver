import * as Schema from "effect/Schema";

const PersonNameSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

/** The people that an answer mentions, each once. Somebody whom an owner removed is missing. */
export const MentionedPeopleSchema = Schema.Array(PersonNameSchema);
