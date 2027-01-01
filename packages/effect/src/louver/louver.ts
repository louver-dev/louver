import { service } from "./service.ts";

/** What `Louver` offers. */
export interface LouverForEffect {
  /**
   * Makes the service that reads the flags of your app. Its `Changes` is the service that changes them. Make one for each environment.
   *
   * ```ts
   * class Flags extends Louver.Service<Flags>()("app/Flags") {}
   * ```
   */
  readonly Service: typeof service;
}

/** Feature flags as services of your app. */
export const Louver: LouverForEffect = { Service: service };
