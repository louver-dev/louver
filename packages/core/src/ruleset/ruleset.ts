import type { Flag } from "~/ruleset/flag.ts";
import type { Segment } from "~/ruleset/segment.ts";

export interface Ruleset {
  readonly version: number;
  readonly flags: Readonly<Record<string, Flag>>;
  readonly segments: Readonly<Record<string, Segment>>;
}
