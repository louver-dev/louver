import type { ProjectSchema } from "@louver/contracts/project/project";
import { WrongSetupCode } from "@louver/contracts/user/setup";
import { Authenticated } from "@louver/rpc/authenticated";
import { CurrentUser } from "@louver/rpc/current-user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Str from "effect/String";

import { startAccess } from "#test/setup/louver/access.ts";
import {
  logHandlers,
  logOf,
  takeNameOut,
} from "#test/setup/louver/audit-log.ts";
import type { Entry } from "#test/setup/louver/audit-log.ts";
import { dashboardCalls } from "#test/setup/louver/calls.ts";
import { consentRoutes } from "#test/setup/louver/consent.ts";
import { startFlags } from "#test/setup/louver/flag-configs.ts";
import type { FlagsStart } from "#test/setup/louver/flag-configs.ts";
import { mentioned } from "#test/setup/louver/live-server.ts";
import { startPeople } from "#test/setup/louver/people/people.ts";
import type { PeopleStart } from "#test/setup/louver/people/people.ts";
import { userListHandlers } from "#test/setup/louver/people/user-list.ts";
import { startProjects } from "#test/setup/louver/projects.ts";
import { sessionRoutes } from "#test/setup/louver/session/session.ts";
import { startSettings } from "#test/setup/louver/settings.ts";
import type { SettingsStart } from "#test/setup/louver/settings.ts";

import { kiosk, lena } from "./kiosk.ts";

export const sessionCookie = "session=lena";

export const setupCode = "the code from the log";

export interface Start extends FlagsStart, PeopleStart, SettingsStart {
  readonly access?: Parameters<typeof startAccess>[0];
  /** The address of the assistant that sent the user to the sign-in. */
  readonly assistant?: string;
  readonly isSetUp?: boolean;
  readonly isSignedIn?: boolean;
  /** The entries of the audit log. A test can add some while the page is open. */
  readonly log?: Ref.Ref<readonly Entry[]>;
  /** Whether Lena is signed in with `sessionCookie` too. */
  readonly otherBrowser?: Ref.Ref<boolean>;
  readonly projects?: readonly (typeof ProjectSchema.Type)[];
}

/**
 * The routes of a server that knows Lena and Jonas. Lena is who sends `sessionCookie`, and everybody
 * until Jonas signs in.
 */
export const louverRoutes = (start: Start = {}) =>
  Effect.gen(function* () {
    const isSetUp = yield* Ref.make(start.isSetUp ?? true);
    const isSignedIn = yield* Ref.make(start.isSignedIn ?? false);
    const log = start.log ?? logOf([]);
    const settings = yield* startSettings(start);

    const otherBrowser = start.otherBrowser ?? (yield* Ref.make(true));

    const people = yield* startPeople({ ...start, log }, (cookies = "") =>
      Ref.get(Str.includes(sessionCookie)(cookies) ? otherBrowser : isSignedIn)
    );

    const flags = yield* startFlags(start, {
      environmentsOf: settings.environmentsOf,
      names: people.names,
    });

    const projects = yield* startProjects(start.projects ?? [kiosk], settings);

    const access = yield* startAccess(start.access ?? {}, projects.visible);

    const authenticated = Layer.succeed(Authenticated, (handler, { headers }) =>
      Effect.provideServiceEffect(
        handler,
        CurrentUser,
        people.signedIn(headers["cookie"])
      )
    );

    const handlers = dashboardCalls.toLayer({
      ...access.handlers,
      ...flags.handlers,
      ...logHandlers(
        log,
        Effect.gen(function* () {
          const names = yield* people.names;
          const visible = yield* projects.visible;

          return {
            ...(yield* flags.existing),
            environment: yield* settings.environments,
            people: mentioned(names, Arr.fromIterable(names.keys())),
            project: Arr.map(visible, (one) => ({ ...one, projectId: one.id })),
          };
        })
      ),
      ...people.handlers,
      ...projects.handlers,
      ...settings.handlers,
      ...userListHandlers({
        start,
        everybody: people.everybody,
        members: settings.members,
        projects: projects.visible,
      }),
      "environments.create": Fn.flow(
        settings.handlers["environments.create"],
        Effect.tap(flags.raiseVersion)
      ),
      "environments.delete": Fn.flow(
        settings.handlers["environments.delete"],
        Effect.tap(flags.raiseVersion)
      ),
      "users.removeName": ({ userId }) => takeNameOut(log, userId),
      "users.removeWithName": ({ userId }) =>
        people.handlers["users.remove"]({ userId }).pipe(
          Effect.catchTag("UserNotFound", () => Effect.void),
          Effect.andThen(takeNameOut(log, userId))
        ),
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
      endOtherSessions: Ref.set(otherBrowser, false),
    });

    return Layer.mergeAll(
      RpcServer.layerHttp({
        disableFatalDefects: true,
        group: dashboardCalls,
        path: "/louver/rpc",
        protocol: "http",
      }).pipe(Layer.provide(handlers)),
      isSignedIn.pipe(Ref.get, consentRoutes),
      flags.live,
      session
    ).pipe(Layer.provide([authenticated, RpcSerialization.layerNdjson]));
  }).pipe(Layer.unwrap);
