import type { Flag } from "#core/flag.ts";
import type { Segment } from "#core/segment.ts";

export interface Ruleset {
  readonly version: number;
  readonly flags: Readonly<Record<string, Flag>>;
  readonly segments: Readonly<Record<string, Segment>>;
}
