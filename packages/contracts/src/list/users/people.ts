import * as Schema from "effect/Schema";

import { ProjectIdSchema } from "#contracts/id.ts";
import { ListPageSchema } from "#contracts/list/answer.ts";
import { SearchQuestionSchema } from "#contracts/list/question.ts";
import { UserSchema } from "#contracts/user/user.ts";

const { email, id, name } = UserSchema.fields;

/**
 * What somebody looks for a person for. It decides who can be found, and who may ask.
 *
 * - `LogOfInstallation`: all users, for owners.
 * - `LogOfProject`: the members of the project, the owners, and whoever else is in its log because they changed something, for everybody who sees the project.
 * - `Maintainer`: the members of the project and the owners, for everybody who sees the project.
 * - `NewMember`: the users without a role in the project who are no owners, for its admins.
 */
export const PeoplePurposeSchema = Schema.TaggedUnion({
  LogOfInstallation: {},
  LogOfProject: { projectId: ProjectIdSchema },
  Maintainer: { projectId: ProjectIdSchema },
  NewMember: { projectId: ProjectIdSchema },
});

/** A search for people. */
export const PeopleQuestionSchema = Schema.Struct({
  ...SearchQuestionSchema.fields,
  purpose: PeoplePurposeSchema,
});

/** The first people that a search found. They have their `email` only for a `NewMember`, and only then the search looks at it. */
export const PeoplePageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  rows: Schema.Array(
    Schema.Struct({ email: Schema.optionalKey(email), id, name })
  ),
});
