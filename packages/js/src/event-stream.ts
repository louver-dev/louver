/**
 * Parses a `text/event-stream` and calls the listener with the data of each event.
 *
 * @param onEvent - Gets the data of each event.
 * @param onSignOfLife - Called for each text, also for one without an event.
 * @returns A stream that you write the text of the response to.
 */
export const eventReader = (
  onEvent: (data: string) => void,
  onSignOfLife: () => void
) => {
  let data: string[] = [];
  let rest = "";

  return new WritableStream<string>({
    write: (chunk) => {
      onSignOfLife();

      const lines = `${rest}${chunk}`.split(/\r?\n/u);

      rest = lines.pop() ?? "";

      for (const line of lines) {
        if (line.startsWith("data:")) {
          data.push(line.slice("data:".length));
        }

        if (line === "" && data.length > 0) {
          onEvent(data.join("\n"));

          data = [];
        }
      }
    },
  });
};
