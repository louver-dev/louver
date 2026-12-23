import type { Condition } from "~/ruleset/condition.ts";
import type { KeyList } from "~/ruleset/segment.ts";
import type { Serve } from "~/ruleset/serve.ts";

/** A value that JSON can represent. A variant of a flag has such a value. */
export type Json =
  | boolean
  | number
  | string
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };

export interface Variant {
  readonly id: string;
  readonly value: Json;
}

export interface Target extends KeyList {
  readonly variant: string;
}

export interface Rule {
  readonly id: string;
  readonly conditions: readonly Condition[];
  readonly serve: Serve;
}

export interface FlagConfig {
  readonly on: boolean;
  readonly offVariant: string;
  readonly targets: readonly Target[];
  readonly rules: readonly Rule[];
  readonly fallthrough: Serve;
}

export interface Flag extends FlagConfig {
  readonly clientSide: boolean;
  readonly salt: string;
  readonly variants: readonly Variant[];
}
