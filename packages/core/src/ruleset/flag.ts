import type { Condition } from "./condition.ts";
import type { KeyList } from "./segment.ts";
import type { Serve } from "./serve.ts";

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

/** These users always get the variant. */
export interface Target extends KeyList {
  readonly variant: string;
}

export interface Rule {
  readonly id: string;
  /** All of them have to match. */
  readonly conditions: readonly Condition[];
  readonly serve: Serve;
}

export interface FlagConfig {
  readonly on: boolean;
  /** The id of the variant that everyone gets while the flag is off. */
  readonly offVariant: string;
  /** Exceptions for single users. They come before the rules. */
  readonly targets: readonly Target[];
  /** The first one that matches decides. */
  readonly rules: readonly Rule[];
  /** What everyone else gets. */
  readonly fallthrough: Serve;
}

export interface Flag extends FlagConfig {
  /** Browsers can read the value. */
  readonly clientSide: boolean;
  /** Decides together with the key of a user who is in a percentage. It cannot change. */
  readonly salt: string;
  readonly variants: readonly Variant[];
}
