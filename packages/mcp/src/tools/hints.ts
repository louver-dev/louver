import * as Tool from "effect/ai/Tool";
import * as Context from "effect/Context";

const everyTool = Context.make(Tool.OpenWorld, false).pipe(
  Context.add(Tool.Strict, true)
);

/** For a tool that changes nothing. */
export const reads = everyTool.pipe(
  Context.add(Tool.Readonly, true),
  Context.add(Tool.Destructive, false),
  Context.add(Tool.Idempotent, true)
);

/** For a tool that adds something and leaves the rest as it is. */
export const creates = everyTool.pipe(Context.add(Tool.Destructive, false));

/** For a tool that replaces or deletes something. The same call twice has the effect of one call. */
export const replaces = everyTool.pipe(
  Context.add(Tool.Destructive, true),
  Context.add(Tool.Idempotent, true)
);
