import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Duration from "effect/Duration";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

const RefusedProjectSchema = Schema.Struct({
  isRepeated: Schema.Boolean,
  since: Schema.Finite,
  stage: Schema.Literals(["asking", "open", "stopped"]),
});

type RefusedProject = typeof RefusedProjectSchema.Type;

/**
 * What a tab knows about each project that the server has refused since the tab opened.
 *
 * - `asking`: it asks which projects the person can see. Show nothing of the project.
 * - `open`: the project was in the answer, so its page can show again.
 * - `stopped`: the project was in the answer too, but the server had refused it twice within a minute. Show nothing until the person tries again.
 *
 * `since` is when that started, in milliseconds.
 */
export const ProjectAccessSchema = Schema.Record(
  ProjectIdSchema,
  RefusedProjectSchema
);

/**
 * What a tab can hear about the projects.
 *
 * - `ArrivedProjects`: projects that the person can see. It says nothing about the others.
 * - `MissedProject`: the server said that the person cannot see this project any more. When a later answer has it again, its page opens, however often the server had refused it.
 * - `PressedRetry`: the person wants to see the page again.
 * - `RefusedProject`: the server refused a request for a project.
 */
export const AccessNews = UiSchema.TaggedEnum({
  ArrivedProjects: {
    at: Schema.Finite,
    projectIds: Schema.Array(ProjectIdSchema),
  },
  MissedProject: { projectId: ProjectIdSchema },
  PressedRetry: {},
  RefusedProject: { at: Schema.Finite, projectId: ProjectIdSchema },
});

const atOnce = Duration.toMillis("1 minute");

const isAgain = (known: RefusedProject | undefined, at: number) =>
  known !== undefined &&
  (known.stage === "open" ? at - known.since < atOnce : known.isRepeated);

const answered = (known: RefusedProject, at: number) =>
  known.stage === "asking" && at >= known.since
    ? ({
        ...known,
        since: at,
        stage: known.isRepeated ? "stopped" : "open",
      } satisfies RefusedProject)
    : known;

const askedAgain = (known: RefusedProject) =>
  known.stage === "open"
    ? known
    : ({
        ...known,
        isRepeated: false,
        stage: "asking",
      } satisfies RefusedProject);

/** What the tab knows after the `news`. While a project is `asking`, ask for the projects, also if the tab has asked before. */
export const hearAccess = (
  access: typeof ProjectAccessSchema.Type,
  news: typeof AccessNews.Type
) =>
  AccessNews.match(news, {
    ArrivedProjects: ({ at, projectIds }) =>
      Rec.map(access, (known, projectId) =>
        Arr.contains(projectIds, projectId) ? answered(known, at) : known
      ),
    MissedProject: ({ projectId }) =>
      Rec.map(access, (known, id) =>
        id === projectId ? askedAgain(known) : known
      ),
    PressedRetry: () => Rec.map(access, askedAgain),
    RefusedProject: ({ at, projectId }) => ({
      ...access,
      [projectId]: {
        isRepeated: isAgain(access[projectId], at),
        since: at,
        stage: "asking",
      } satisfies RefusedProject,
    }),
  });

/** What the tab knows about the project `projectId`: whether nothing of it may show, and since when it knows that. */
export const accessOf = (
  access: typeof ProjectAccessSchema.Type,
  projectId: ProjectId | undefined
) => {
  const known = projectId && access[projectId];

  return {
    isClosed: known !== undefined && known.stage !== "open",
    isStopped: known?.stage === "stopped",
    since: known?.since,
  };
};
