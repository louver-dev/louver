import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";

class CodeNotLoaded extends Schema.TaggedError<
  CodeNotLoaded,
  { readonly brand: unique symbol }
>()("CodeNotLoaded", { cause: Schema.Defect() }) {}

const runtime = ManagedRuntime.make(Layer.empty);

/**
 * A component whose code loads when a page first shows it. `name` is its export from the module.
 * On the first visit, the HTML links to the code of every such component that the page shows.
 */
export const lateComponent = <
  K extends string,
  C extends Component.Mountable.Any,
>(
  name: K,
  load: () => Promise<Readonly<Record<K, C>>>
) =>
  Component.lazy(name, () =>
    Effect.tryPromise({
      catch: (cause) => new CodeNotLoaded({ cause }),
      try: load,
    }).pipe(
      Effect.map((module) => module[name]),
      runtime.runPromise
    )
  );
