import { FoundFlagSchema, NoFlagSchema } from "@louver/contracts/flag/by-key";
import { SamePageSchema } from "@louver/contracts/flag/list/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

const { args, error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "flags.byKey",
});

const isFlag = Schema.is(FoundFlagSchema);
const isSame = Schema.is(SamePageSchema);

/**
 * The flag with a key, in every environment, or that no flag has the key. It tells the server what it
 * has already, so an answer without a change is small. `KeptCurrent` says when to load it again.
 */
export class GetFlag extends Query.Service<GetFlag>()("flags/GetFlag", {
  error,
  args: Struct.pick(args.fields, ["key", "projectId"]),
  staleTime: ({ value }) => (isFlag(value) ? "1 minute" : 0),
  success: Schema.Union([FoundFlagSchema, NoFlagSchema]),
}) {
  static readonly layer = this.toLayer(
    Effect.fnUntraced(function* (question) {
      const client = yield* LouverClient;

      const held = yield* Effect.map(GetFlag.peek(question), AsyncResult.value);

      const answer = yield* UiRpc.wrap(
        client["flags.byKey"]({
          ...question,
          ...held.pipe(
            Option.filter(isFlag),
            Option.match({
              onNone: () => ({}),
              onSome: ({ digest }) => ({ known: digest }),
            })
          ),
        })
      );

      if (!isSame(answer)) {
        return answer;
      }

      const known = yield* held.pipe(Effect.fromOption, Effect.orDie);

      return { ...known, version: answer.version };
    })
  );
}
