/** Takes a `text/event-stream`, however the network cuts it, and hands over the data of each event. */
export const eventReader = (onEvent: (data: string) => void) => {
  let data: string[] = [];
  let rest = "";

  return new WritableStream<string>({
    write: (chunk) => {
      const lines = `${rest}${chunk}`.split(/\r?\n/u);
      rest = lines.pop() ?? "";

      for (const line of lines) {
        if (line.startsWith("data:")) {
          data.push(line.slice("data:".length));
        } else if (line === "" && data.length > 0) {
          onEvent(data.join("\n"));
          data = [];
        }
      }
    },
  });
};
