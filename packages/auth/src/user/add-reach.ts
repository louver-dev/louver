import { reachIn } from "@louver/contracts/list/access/reach";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { Projects } from "@louver/server/projects";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

/** Adds to each access token or assistant of the caller which of its chosen projects the caller can see. It reads the projects only if one of them has chosen ones. */
export const reachAdder = Effect.map(Projects, ({ list }) =>
  Effect.fnUntraced(function* <
    Row extends { readonly limits: AccessLimits },
    E,
    R,
  >(load: Effect.Effect<readonly Row[], E, R>) {
    const rows = yield* load;

    if (Arr.every(rows, ({ limits }) => limits.projects === "all")) {
      return rows;
    }

    const projects = yield* list;
    const reachOf = reachIn(projects);

    return Arr.map(rows, (row) =>
      Option.match(reachOf(row.limits), {
        onNone: () => row,
        onSome: (reach) => ({ ...row, reach }),
      })
    );
  })
);
