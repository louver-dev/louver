import { Louver } from "@louver/effect";

/** The flags of a second environment. */
export class StagingFlags extends Louver.Service<StagingFlags>()(
  "test/StagingFlags"
) {}
