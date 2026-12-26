import { applyLiveEvent } from "@louver/contracts/flag/live";
import { EntityKeySchema } from "@louver/contracts/key";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { PublicServer, address } from "./public-server.ts";

const flagKey = "new-checkout";

export const flagName = NameSchema.make("New checkout");

const decodeRuleset = Schema.decodeEffect(Schema.fromJsonString(RulesetSchema));

/** Creates a project with one flag, which is off. */
export const addFlag = Effect.fnUntraced(function* (project: string) {
  const {
    owner: { rpc },
  } = yield* PublicServer;

  const { id: projectId } = yield* rpc("projects.create", {
    key: EntityKeySchema.make(project),
    name: NameSchema.make("Kiosk"),
  });

  const { id: environmentId } = yield* rpc("environments.create", {
    key: EntityKeySchema.make("production"),
    name: NameSchema.make("Production"),
    projectId,
  });

  const { id: flagId } = yield* rpc("flags.create", {
    clientSide: true,
    defaultVariants: { off: "off", on: "on" },
    description: DescriptionSchema.make(""),
    key: EntityKeySchema.make(flagKey),
    maintainerId: null,
    name: flagName,
    tags: [],
    variants: [
      { id: "on", value: true },
      { id: "off", value: false },
    ],
    projectId,
  });

  return { environmentId, flagId, projectId };
});

/**
 * Creates a flag and keeps two connections open: one of the dashboard and one of an SDK. `turn`
 * turns the flag on or off, and `next` waits until both connections say if the flag is on.
 */
export const watchFlag = Effect.fnUntraced(function* (project: string) {
  const { owner } = yield* PublicServer;
  const flag = yield* addFlag(project);
  const { environmentId, projectId } = flag;

  const { secret } = yield* owner.rpc("sdkKeys.create", {
    environmentId,
    projectId,
    kind: "server",
    name: NameSchema.make("Mail service"),
  });

  const dashboard = owner.live("flags.watch", { projectId }).pipe(
    Stream.map((event) => applyLiveEvent([], event)),
    Stream.filter(Arr.isReadonlyArrayNonEmpty),
    Stream.map(([{ environments }]) => environments[0]?.on)
  );

  const sdk = HttpClientRequest.get(`${address}/louver/sdk/rulesets`).pipe(
    HttpClientRequest.bearerToken(secret),
    HttpClient.execute,
    HttpClientResponse.stream,
    Stream.decodeText,
    Stream.splitLines,
    Stream.filter(Str.startsWith("data:")),
    Stream.mapEffect((line) => decodeRuleset(Str.slice("data:".length)(line))),
    Stream.map(({ flags }) => flags[flagKey]?.on)
  );

  const page = yield* Stream.toQueue(dashboard, { capacity: "unbounded" });
  const service = yield* Stream.toQueue(sdk, { capacity: "unbounded" });

  return {
    next: Effect.all([Queue.take(page), Queue.take(service)], {
      concurrency: 1,
    }),
    turn: (on: boolean, expectedRevision: number) =>
      owner.rpc("flags.saveConfig", {
        ...flag,
        config: {
          fallthrough: { type: "variant", variant: "on" },
          offVariant: "off",
          rules: [],
          targets: [],
          on,
        },
        expectedRevision,
      }),
  };
});
