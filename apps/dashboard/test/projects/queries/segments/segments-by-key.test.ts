import { expect, layer } from "@effect/vitest";
import { KeySchema } from "@louver/contracts/key";
import { mostKeys } from "@louver/contracts/segment/by-key";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestQuery from "effect/ui/testing/TestQuery";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { SegmentsByKey } from "#dashboard/projects/queries/segments/segments-by-key.ts";
import { browserAt } from "#test/setup/browser.ts";
import { kiosk, production } from "#test/setup/kiosk.ts";
import { beta } from "#test/setup/louver/segments/known.ts";
import { ServerCalls } from "#test/setup/louver/server-mood.ts";
import { staff } from "#test/setup/pages/staff.ts";

const page = SegmentsByKey.layer.pipe(
  Layer.provide(LouverClient.layer),
  Layer.provideMerge(TestQuery.layer())
);

layer(browserAt("/projects", { isSignedIn: true, moreSegments: [staff] }), {
  buildPerTest: true,
})("the segments of a flag with very many keys", (it) => {
  it.effect("come in two parts if one question is too small for them", () =>
    Effect.gen(function* () {
      const calls = yield* ServerCalls;

      const keys = [
        beta.key,
        ...Arr.makeBy(mostKeys - 1, (index) => KeySchema.make(`gone-${index}`)),
        staff.key,
      ];

      const answer = yield* SegmentsByKey.get({
        keys,
        environmentId: production.id,
        projectId: kiosk.id,
      }).pipe(Effect.provide(page));

      const asked = yield* Ref.get(calls);

      expect({
        calls: Arr.countBy(asked, (call) => call === "segments.byKeys"),
        keys: answer.keys.length,
        names: Arr.map(answer.segments, ({ name }) => name),
      }).toStrictEqual({
        calls: 2,
        keys: mostKeys + 1,
        names: [beta.name, staff.name],
      });
    })
  );
});
