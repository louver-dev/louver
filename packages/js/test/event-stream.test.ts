import { describe, expect, it } from "vite-plus/test";

import { eventReader } from "#js/event-stream.ts";

describe(eventReader, () => {
  it.each(["\n", "\r\n"])(
    "reads the same events in chunks of any size when lines end with %j",
    async (end) => {
      const lines = [": keepalive", "", "data:one", "", "data:two", "", ""];
      const text = lines.join(end);

      const readings = await Promise.all(
        Array.from(text, async (_, index) => {
          const size = index + 1;
          const chunks = Math.ceil(text.length / size);
          const events: string[] = [];
          let signsOfLife = 0;

          const reader = eventReader(
            (event) => {
              events.push(event);
            },
            () => {
              signsOfLife += 1;
            }
          ).getWriter();

          await Promise.all(
            Array.from({ length: chunks }, async (_chunk, at) => {
              await reader.write(text.slice(at * size, (at + 1) * size));
            })
          );

          return `${events.join(",")} ${signsOfLife - chunks}`;
        })
      );

      expect(new Set(readings)).toStrictEqual(new Set(["one,two 0"]));
    }
  );
});
