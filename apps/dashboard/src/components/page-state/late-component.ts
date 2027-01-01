import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";

const isLeaving = Effect.sync(() =>
  document.documentElement.matches("[data-leaving]")
);

const waitWhileLeaving = Effect.suspend(() =>
  Stream.fromEventListener(document, "louver:stay").pipe(Stream.runHead)
).pipe(Effect.when(isLeaving));

class CodeNotLoaded extends Schema.TaggedError<
  CodeNotLoaded,
  { readonly brand: unique symbol }
>()("CodeNotLoaded", { cause: Schema.Defect() }) {}

const runtime = ManagedRuntime.make(Layer.empty);

const codeToLoad = new Set<() => Promise<void>>();

/** Loads the code of all components from `lateComponent`, also of those inside of others. After it, a page that a development server loads again keeps what a person typed. */
export const loadLateCode: Effect.Effect<void> = Effect.suspend(() => {
  const loads = [...codeToLoad];

  codeToLoad.clear();

  return Arr.isReadonlyArrayEmpty(loads)
    ? Effect.void
    : Effect.forEach(loads, (load) => Effect.promise(load), {
        concurrency: "unbounded",
        discard: true,
      }).pipe(Effect.andThen(loadLateCode));
});

/**
 * A component whose code loads when a page first shows it. `name` is its export from the module.
 * On the first visit, the HTML links to the code of every such component that the page shows.
 * Firefox and Safari cancel code that still loads as soon as a person leaves the page. The
 * component then waits, and only fails if the person stays after all.
 */
export const lateComponent = <
  K extends string,
  C extends Component.Mountable.Any,
>(
  name: K,
  load: () => Promise<Readonly<Record<K, C>>>
) => {
  const component = Component.lazy(name, () =>
    Effect.tryPromise({
      catch: (cause) => new CodeNotLoaded({ cause }),
      try: load,
    }).pipe(
      Effect.tapError(() => waitWhileLeaving),
      Effect.map((module) => module[name]),
      runtime.runPromise
    )
  );

  if (import.meta.env.DEV) {
    codeToLoad.add(component.preload);
  }

  return component;
};
