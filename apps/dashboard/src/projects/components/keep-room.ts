import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";

const storageKey = "louver:list-heights";
const mostLists = 20;

const ArgsSchema = Schema.Struct({ question: Schema.Finite });

const HeightsSchema = Schema.Struct({
  height: Schema.Finite,
  list: Schema.Finite,
}).pipe(Schema.Array, Schema.fromJsonString);

const encode = Schema.encodeOption(HeightsSchema);
const decode = Schema.decodeUnknownOption(HeightsSchema);

const write = Option.liftThrowable((text: string) => {
  sessionStorage.setItem(storageKey, text);
});

const read = Option.liftThrowable(() => sessionStorage.getItem(storageKey));

const readHeights = () =>
  read().pipe(
    Option.flatMap(decode),
    Option.getOrElse(() => [])
  );

const keepHeight = (place: Element, list: number) => {
  const { height } = place.getBoundingClientRect();
  const others = Arr.filter(readHeights(), (kept) => kept.list !== list);
  const heights = Arr.takeRight([...others, { height, list }], mostLists);

  return encode(heights).pipe(Option.flatMap(write));
};

const heightBefore = (list: number) =>
  Arr.findFirst(readHeights(), (kept) => kept.list === list).pipe(
    Option.match({ onNone: () => "", onSome: ({ height }) => `${height}px` })
  );

const listen = (onLeave: () => void) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const listening = new AbortController();

      globalThis.addEventListener("pagehide", onLeave, {
        signal: listening.signal,
      });

      return listening;
    }),
    (listening) =>
      Effect.sync(() => {
        listening.abort();

        onLeave();
      })
  );

const hasRoom = Stream.make(true);

/**
 * Remembers how high a list is when it goes away. When it comes back, also after a reload,
 * `--kept-height` on the element around the list is that height, so the page is long enough to go back
 * to its place, however high the rows are. `question` is a hash of the kind of the list and what its
 * rows answer, and another one takes the height away. The browser keeps the hash and not the text,
 * because a search can be the email of a person.
 *
 * It tells once that the element has its height. Hold `Router.unsettled` until then.
 */
export const KeepRoom = Mount.makeStream(
  "KeepRoom",
  { args: ArgsSchema },
  (room: HTMLElement, first, changes) => {
    const place = room.parentElement;

    if (place === null) {
      return hasRoom;
    }

    const page = Hash.string(location.pathname);
    const listOf = ({ question }: typeof first) => Hash.combine(question, page);

    let asked = first;

    place.style.setProperty("--kept-height", heightBefore(listOf(first)));

    const leaving = Stream.callback<never>(() =>
      listen(() => {
        keepHeight(place, listOf(asked));
      })
    );

    const asking = Stream.runForEach(changes, (args) =>
      Effect.sync(() => {
        if (args.question !== asked.question) {
          place.style.removeProperty("--kept-height");
        }

        asked = args;
      })
    );

    return hasRoom.pipe(
      Stream.concat(Stream.merge(leaving, Stream.fromEffectDrain(asking)))
    );
  }
);
