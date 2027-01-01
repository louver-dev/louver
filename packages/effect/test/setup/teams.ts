import * as Louver from "@louver/effect/Louver";

/** What the app says about its teams and their users. */
export const teamsAndUsers = {
  team: { size: "number" },
  user: { plan: ["free", "pro"] },
} as const;

/** The flags of an app that also has teams. */
export class Teams extends Louver.Service<Teams>()("test/Teams", {
  contexts: teamsAndUsers,
}) {}
