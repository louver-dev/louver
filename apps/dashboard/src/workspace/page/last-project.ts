import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { EntityKeySchema } from "@louver/contracts/key";
import { ProjectByKeySchema } from "@louver/contracts/list/projects/answer";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const LastSchema = Schema.Option(
  Schema.Struct({
    answer: Schema.Option(ProjectByKeySchema),
    key: EntityKeySchema,
    seen: Schema.Option(ProjectIdSchema),
  })
);

/** A model with the last project in it. */
export interface WithLast {
  readonly last: typeof LastSchema.Type;
}

const isMissing = ({ project }: typeof ProjectByKeySchema.Type) =>
  Option.isNone(project);

const withAnswer = (
  { last }: WithLast,
  answer: Option.Option<typeof ProjectByKeySchema.Type>
) => ({ last: Option.map(last, (known) => ({ ...known, answer })) });

const seenIn = (project: typeof ProjectSchema.Type) => ({
  answer: Option.some({ project: Option.some(project) }),
  key: project.key,
  seen: Option.some(project.id),
});

const answerOf = ({ last }: WithLast) =>
  Option.flatMap(last, ({ answer }) => answer);

/**
 * The project that the person opened last, with what the server said about it since then. It is a part of
 * the model of the page, and a page without a project shows it too. It remembers which project the
 * person saw at the key, also after the server said that it is missing.
 */
export const LastProject = {
  /** What the server said about the project since the person came to it. */
  answerOf,
  Schema: LastSchema,
  /** The server sent the project that the person is at. After they gave it up there is none, so the rows from before do not bring it back. */
  found: ({ last }: WithLast, project: typeof ProjectSchema.Type) => ({
    last: Option.map(last, () => seenIn(project)),
  }),
  /** The key of the last project, unless it is missing. */
  keyOf: ({ last }: WithLast) =>
    last.pipe(
      Option.filter(({ answer }) => !Option.exists(answer, isMissing)),
      Option.map(({ key }) => key)
    ),
  /** Whether the last project is the one with this `id`, as far as the person has seen it. */
  isSeen: ({ last }: WithLast, id: ProjectId) =>
    Option.exists(last, ({ seen }) => Option.contains(seen, id)),
  /** The server said that there is no such project for the person. */
  missed: (model: WithLast) =>
    withAnswer(model, Option.some({ project: Option.none() })),
  /** The person came to the project with this key, and the server has said nothing yet. */
  opened: (key: Option.Option<EntityKey>) => ({
    last: Option.map(key, (wanted) => ({
      answer: Option.none(),
      key: wanted,
      seen: Option.none(),
    })),
  }),
  /** The person came to this project, which the tab knows already. */
  openedKnown: (project: typeof ProjectSchema.Type) => ({
    last: Option.some(seenIn(project)),
  }),
  /** The page asks the server again. */
  unanswered: (model: WithLast) => withAnswer(model, Option.none()),
};
