import type { ProjectSchema } from "@louver/contracts/project/project";
import { SetupCodeSchema, WrongSetupCode } from "@louver/contracts/user/setup";
import { UserSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { kiosk, lena } from "./kiosk.ts";
import { accessCalls, startAccess } from "./louver/access.ts";
import { logCalls, logHandlers, logOf } from "./louver/audit-log.ts";
import type { Entry } from "./louver/audit-log.ts";
import { consentRoutes } from "./louver/consent.ts";
import { flagCalls, startFlags } from "./louver/flag-configs.ts";
import type { FlagsStart } from "./louver/flag-configs.ts";
import { peopleCalls, startPeople } from "./louver/people.ts";
import type { PeopleStart } from "./louver/people.ts";
import { projectCalls, startProjects } from "./louver/projects.ts";
import { sessionRoutes } from "./louver/session.ts";
import { settingsCalls, startSettings } from "./louver/settings.ts";
import type { SettingsStart } from "./louver/settings.ts";

export const sessionCookie = "session=lena";

export const setupCode = "the code from the log";

const calls = RpcGroup.make(
  Rpc.make("setup.isDone", { success: Schema.Boolean }),
  Rpc.make("setup.run", {
    error: WrongSetupCode,
    payload: { code: SetupCodeSchema },
    success: UserSchema,
  })
);

export interface Start extends FlagsStart, PeopleStart, SettingsStart {
  readonly access?: Parameters<typeof startAccess>[0];
  /** The address of the assistant that sent the user to the sign-in. */
  readonly assistant?: string;
  readonly isSetUp?: boolean;
  readonly isSignedIn?: boolean;
  /** The entries of the audit log. A test can add some while the page is open. */
  readonly log?: Ref.Ref<readonly Entry[]>;
  readonly projects?: readonly (typeof ProjectSchema.Type)[];
}

/**
 * The routes of a server that knows Lena and Jonas. Lena is who sends `sessionCookie`, and everybody
 * until Jonas signs in.
 */
export const louverRoutes = (start: Start = {}) =>
  Effect.gen(function* () {
    const access = yield* startAccess(start.access ?? {});
    const flags = yield* startFlags(start);
    const isSetUp = yield* Ref.make(start.isSetUp ?? true);
    const isSignedIn = yield* Ref.make(start.isSignedIn ?? false);
    const settings = yield* startSettings(start);

    const people = yield* startPeople(start, (cookies = "") =>
      Str.includes(sessionCookie)(cookies)
        ? Effect.succeed(true)
        : Ref.get(isSignedIn)
    );

    const projects = yield* startProjects(start.projects ?? [kiosk], {
      ...settings,
      signedIn: people.signedIn,
    });

    const handlers = calls.toLayer({
      "setup.isDone": () => Ref.get(isSetUp),
      "setup.run": Effect.fnUntraced(function* ({ code }) {
        if (Redacted.value(code) !== setupCode) {
          return yield* new WrongSetupCode();
        }

        yield* Ref.set(isSetUp, true);

        return start.user ?? lena;
      }),
    });

    const session = yield* sessionRoutes({
      isSignedIn,
      people,
      assistant: start.assistant,
      endAccess: access.endAll,
    });

    return Layer.mergeAll(
      RpcServer.layerHttp({
        group: calls.merge(
          accessCalls,
          flagCalls,
          logCalls,
          peopleCalls,
          projectCalls,
          settingsCalls
        ),
        path: "/louver/rpc",
        protocol: "http",
      }).pipe(
        Layer.provide([
          handlers,
          access.handlers,
          flags.handlers,
          logHandlers(start.log ?? logOf([])),
          people.handlers,
          projects,
          settings.handlers,
          RpcSerialization.layerNdjson,
        ])
      ),
      isSignedIn.pipe(Ref.get, consentRoutes),
      flags.live,
      session
    );
  }).pipe(Layer.unwrap);
