import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";

const storageKey = "louver:list-height";

const ArgsSchema = Schema.Struct({ question: Schema.Finite });

type Args = typeof ArgsSchema.Type;

const KeptHeightSchema = Schema.fromJsonString(
  Schema.Struct({ ...ArgsSchema.fields, height: Schema.Finite })
);

const encode = Schema.encodeOption(KeptHeightSchema);
const decode = Schema.decodeUnknownOption(KeptHeightSchema);

const write = Option.liftThrowable((text: string) => {
  sessionStorage.setItem(storageKey, text);
});

const read = Option.liftThrowable(() => sessionStorage.getItem(storageKey));

const keepHeight = (place: Element, { question }: Args) => {
  const { height } = place.getBoundingClientRect();

  return encode({ height, question }).pipe(Option.flatMap(write));
};

const heightBefore = ({ question }: Args) =>
  read().pipe(
    Option.flatMap(decode),
    Option.filter((kept) => kept.question === question),
    Option.match({ onNone: () => "", onSome: ({ height }) => `${height}px` })
  );

const listen = (place: Element, args: Args) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const listening = new AbortController();

      globalThis.addEventListener(
        "pagehide",
        () => {
          keepHeight(place, args);
        },
        { signal: listening.signal }
      );

      return listening;
    }),
    (listening) =>
      Effect.sync(() => {
        listening.abort();
      })
  );

/**
 * Remembers how high a list is when its page goes away. After a reload, `--kept-height` on the
 * element around the list is that height, so the page is long enough to go back to its place,
 * however high the rows are. `question` is a hash of what the rows on the page answer, and another
 * one takes the height away. The browser keeps the hash and not the text, because a search can be
 * the email of a person.
 */
export const KeepRoom = Mount.makeStream(
  "KeepRoom",
  { args: ArgsSchema },
  (room: HTMLElement, first, changes) => {
    const place = room.parentElement;

    if (place === null) {
      return Stream.empty;
    }

    place.style.setProperty("--kept-height", heightBefore(first));

    return Stream.switchMap(changes, (args) => {
      if (args.question !== first.question) {
        place.style.removeProperty("--kept-height");
      }

      return Stream.callback<never>(() => listen(place, args));
    });
  }
);
