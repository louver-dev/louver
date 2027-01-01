import * as Louver from "@louver/effect/Louver";

/** The flags of an app that also has teams. */
export class Teams extends Louver.Service<Teams>()("test/Teams", {
  contexts: { team: { size: "number" }, user: { plan: ["free", "pro"] } },
}) {}
