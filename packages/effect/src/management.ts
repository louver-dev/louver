import type { FlagDefinition } from "@louver/core/definition";
import type { ProjectRoles } from "@louver/server/access";
import { Access } from "@louver/server/access";
import { Actor } from "@louver/server/actor";
import { AuditLog } from "@louver/server/audit-log";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { SdkKeys } from "@louver/server/sdk-keys";
import { Segments } from "@louver/server/segments";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { TurnOnOptions } from "#effect/flag/switch.ts";
import { switchesIn } from "#effect/flag/switch.ts";
import type { EnvironmentKeys } from "#effect/project/environment-by-key.ts";
import {
  environmentByKeyIn,
  withDefaults,
} from "#effect/project/environment-by-key.ts";
import { sdkKeysIn } from "#effect/sdk/create-key.ts";

export type { RulesWouldBeLost } from "#effect/flag/foreign-rules.ts";

export type { NotBoolean, TurnOnOptions } from "#effect/flag/switch.ts";

/** The role of a user in each project, by the id of the project. `"everything"` is for an owner. */
export type Roles = "everything" | ProjectRoles;

const everything = { roles: Effect.succeed("everything" as const) };

/**
 * Runs an effect as a user of your app. `Management` checks the roles of this user and records the id with each change.
 *
 * @returns A function that you add to the `pipe` of the effect.
 */
export const actAs = ({
  id,
  roles,
}: {
  readonly id: string;
  /** The role in each project by its id, or `"everything"`. If a role can change while the effect runs, pass an effect. */
  readonly roles: Effect.Effect<Roles> | Roles;
}) =>
  Effect.provideContext(
    Context.make(Actor, id).pipe(
      Context.add(Access, {
        roles: Effect.isEffect(roles) ? roles : Effect.succeed(roles),
      })
    )
  );

/** Changes flags, segments, SDK keys, projects, and environments. Without `actAs`, it allows every call. */
export class Management extends Context.Service<
  Management,
  {
    /** Turns a flag on for everyone, or for a part of the users. If the flag does not exist, it creates the flag. If somebody else set rules or exceptions for the flag, it fails with `RulesWouldBeLost`. */
    readonly turnOn: ReturnType<typeof switchesIn>["turnOn"];
    /** Turns a flag off, so everyone gets `false`. If the flag does not exist, it creates the flag. */
    readonly turnOff: ReturnType<typeof switchesIn>["turnOff"];
    /** Lets browsers read the value of a flag for their user, in all environments of the project. If the flag does not exist, it creates the flag. */
    readonly allowBrowsers: ReturnType<typeof switchesIn>["allowBrowsers"];
    /** Creates a key for another service (`server`) or for browsers (`client`). Save the secret, because nobody can read it again. */
    readonly createSdkKey: ReturnType<typeof sdkKeysIn>;
    /** Returns the ids of an environment and its project. If one of them does not exist, the call creates it. */
    readonly environmentByKey: ReturnType<typeof environmentByKeyIn>;
    /** Reads who changed what. The log is empty without the setting `audit: true`. */
    readonly auditLog: AuditLog["Service"];
    readonly environments: Environments["Service"];
    /** Manages flags. The users belong to your app, so Louver cannot check a `maintainerId` and accepts any id. */
    readonly flags: Flags["Service"];
    readonly projects: Projects["Service"];
    readonly sdkKeys: SdkKeys["Service"];
    /** Manages groups of users that the rules of many flags can use. */
    readonly segments: Segments["Service"];
  }
>()("@louver/effect/management") {
  /**
   * Turns a flag on for everyone, or for a part of the users. If the flag does not exist, it creates the flag. If somebody else set rules or exceptions for the flag, it fails with `RulesWouldBeLost`.
   *
   * @param flag - A flag from `Flag.boolean`.
   * @param options - Who gets `true`.
   * @returns An effect that finishes when Louver stored the change.
   */
  static readonly turnOn = (
    flag: FlagDefinition<boolean>,
    options?: TurnOnOptions
  ) => Effect.flatMap(this, ({ turnOn }) => turnOn(flag, options));

  /**
   * Turns a flag off, so everyone gets `false`. If the flag does not exist, it creates the flag.
   *
   * @param flag - A flag from `Flag.boolean`.
   * @returns An effect that finishes when Louver stored the change.
   */
  static readonly turnOff = (flag: FlagDefinition<boolean>) =>
    Effect.flatMap(this, ({ turnOff }) => turnOff(flag));

  /**
   * Lets browsers read the value of a flag for their user, in all environments of the project. If the flag does not exist, it creates the flag.
   *
   * @param flag - A flag from `Flag.boolean`.
   * @returns An effect that finishes when Louver stored the change.
   */
  static readonly allowBrowsers = (flag: FlagDefinition<boolean>) =>
    Effect.flatMap(this, ({ allowBrowsers }) => allowBrowsers(flag));

  /**
   * Creates a key for another service (`server`) or for browsers (`client`).
   *
   * @param kind - Who uses the key.
   * @param name - A name that helps you to find the key again. Defaults to the kind.
   * @returns The secret. Save it, because nobody can read it again.
   */
  static readonly createSdkKey = (kind: "client" | "server", name?: string) =>
    Effect.flatMap(this, ({ createSdkKey }) => createSdkKey(kind, name));

  /**
   * Stores the changes in the database of your app.
   *
   * @param keys - The project and the environment that the short calls, such as `turnOn`, change.
   * @returns A layer that provides `Management`.
   */
  static readonly layer = (keys: Partial<EnvironmentKeys> = {}) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const auditLog = yield* AuditLog;
        const environments = yield* Environments;
        const flags = yield* Flags;
        const projects = yield* Projects;
        const sdkKeys = yield* SdkKeys;
        const segments = yield* Segments;
        const environmentByKey = environmentByKeyIn({ environments, projects });

        const environment = environmentByKey(withDefaults(keys)).pipe(
          Effect.provideService(Access, everything),
          Effect.orDie
        );

        return {
          ...switchesIn(flags, environment),
          auditLog,
          createSdkKey: sdkKeysIn(sdkKeys, environment),
          environmentByKey,
          environments,
          flags,
          projects,
          sdkKeys,
          segments,
        };
      })
    ).pipe(
      Layer.provide([
        AuditLog.layer,
        Environments.layer,
        Flags.layer,
        Projects.layer,
        SdkKeys.layer,
        Segments.layer,
      ])
    );
}
