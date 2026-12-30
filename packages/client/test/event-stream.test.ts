import { describe, expect, it } from "vite-plus/test";

import { eventReader } from "#client/event-stream.ts";

describe(eventReader, () => {
  it.each(["\n", "\r\n"])(
    "reads the same events in chunks of any size when lines end with %j",
    async (end) => {
      const lines = [": keepalive", "", "data:one", "", "data:two", "", ""];
      const text = lines.join(end);

      const readings = await Promise.all(
        Array.from(text, async (_, index) => {
          const size = index + 1;
          const events: string[] = [];

          const reader = eventReader((event) => {
            events.push(event);
          }).getWriter();

          await Promise.all(
            Array.from(
              { length: Math.ceil(text.length / size) },
              async (_chunk, at) => {
                await reader.write(text.slice(at * size, (at + 1) * size));
              }
            )
          );

          return events.join(",");
        })
      );

      expect(new Set(readings)).toStrictEqual(new Set(["one,two"]));
    }
  );
});
