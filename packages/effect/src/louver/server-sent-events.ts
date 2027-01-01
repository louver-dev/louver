import * as Sse from "effect/encoding/Sse";
import * as Stream from "effect/Stream";

/**
 * Reads server-sent events.
 *
 * @param text - The text of the events, in parts of any size.
 * @returns The data of each event. Everything else, such as `retry`, is left out.
 */
export const dataOf = <E, R>(text: Stream.Stream<string, E, R>) =>
  Stream.suspend(() => {
    let complete: string[] = [];

    const parser = Sse.makeParser(
      (event) => {
        if ("data" in event) {
          complete.push(event.data);
        }
      },
      { maxEventSize: Number.POSITIVE_INFINITY }
    );

    return Stream.flatMap(text, (part) => {
      complete = [];

      parser.feed(part);

      return Stream.fromIterable(complete);
    });
  });
