import type { Flag } from "./flag.ts";
import type { Segment } from "./segment.ts";

export interface Ruleset {
  readonly version: number;
  readonly flags: Readonly<Record<string, Flag>>;
  readonly segments: Readonly<Record<string, Segment>>;
}
