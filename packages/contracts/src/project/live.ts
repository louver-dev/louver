import * as Schema from "effect/Schema";

/** What the live stream of a project sends. `ProjectChanged` comes at the start and whenever something in the project changed, and has only the new version of the project. `SignOfLife` comes every 15 seconds: if you get nothing for longer, connect again. */
export const ProjectNewsSchema = Schema.TaggedUnion({
  ProjectChanged: { version: Schema.String },
  SignOfLife: {},
});
