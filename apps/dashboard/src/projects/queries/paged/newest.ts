import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

/** The `item` that somebody added last to a list. `isMissed` says that the list loaded after that, and did not show it. */
export const newestSchema = <Item extends Schema.Top>(item: Item) =>
  Schema.Option(Schema.Struct({ isMissed: Schema.Boolean, item }));

/** The `newest` item after an answer of its list. It is gone once the rows have it. */
export const afterAnswer = <Item extends { readonly id: string }>(
  newest: Option.Option<{ readonly isMissed: boolean; readonly item: Item }>,
  current: AsyncResult.AsyncResult<
    { readonly rows: readonly { readonly id: string }[] },
    unknown
  >
) => {
  const hasLoaded = AsyncResult.isSuccess(current);

  return newest.pipe(
    Option.filter(
      ({ item }) =>
        !current.pipe(
          AsyncResult.value,
          Option.exists(({ rows }) =>
            Arr.some(rows, ({ id }) => id === item.id)
          )
        )
    ),
    Option.map(({ isMissed, item }) => ({
      item,
      isMissed: isMissed || hasLoaded,
    }))
  );
};
