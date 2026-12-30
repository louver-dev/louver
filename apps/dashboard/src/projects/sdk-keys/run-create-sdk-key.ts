import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { staleSettings } from "#dashboard/projects/changes/change-problem.ts";
import { RunDeleteSdkKey } from "#dashboard/projects/changes/sdk-key.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { takeBackUnseen } from "#dashboard/session/take-back.ts";

/** Makes an SDK key. The answer has the whole key, which nobody can read again. If the person leaves before that, it deletes the key again. */
export class RunCreateSdkKey extends UiRpc.CommandService<RunCreateSdkKey>()(
  "projects/RunCreateSdkKey",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    tag: "sdkKeys.create",
  }
) {
  static readonly live = this.toLayer(
    Effect.gen(function* () {
      const create = yield* RunCreateSdkKey;
      const remove = yield* RunDeleteSdkKey;

      return (args) =>
        takeBackUnseen(create(args), ({ key: { id, name } }) => ({
          name,
          takeBack: remove({
            environmentId: args.environmentId,
            projectId: args.projectId,
            sdkKeyId: id,
          }),
          thing: "sdkKey",
        }));
    })
  ).pipe(Layer.provide([changeLayer(this), RunDeleteSdkKey.live]));
}
