import * as Louver from "@louver/effect/Louver";

/** The flags of a second environment. */
export class StagingFlags extends Louver.Service<StagingFlags>()(
  "test/StagingFlags"
) {}
