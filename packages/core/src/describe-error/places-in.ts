const startOfStack = /^[^\n:]+(?:: )?$/u;
const startOfFrame = /^\s+at /u;
const frame = /^\s+at (?:async )?(?:.* \()?(?<place>.+:\d+:\d+)\)?$/u;

/**
 * Finds the places in the code where an error comes from.
 *
 * @param stack - The stack of the error.
 * @param message - The message of the error. It is also at the start of the stack, and a line of it can look like a place.
 * @returns A line with the file and the position for each place, without the name of the function. There is none if the stack does not start with the message.
 */
export const placesIn = (stack: string, message: string) => {
  const lines = stack.split("\n");
  const frames = lines.splice(message.split("\n").length);
  const start = lines.join("\n");
  const places: string[] = [];

  if (
    !start.endsWith(message) ||
    !startOfStack.test(start.slice(0, start.length - message.length))
  ) {
    return places;
  }

  for (const line of frames) {
    if (!startOfFrame.test(line)) {
      break;
    }

    const place = frame.exec(line)?.groups?.["place"];

    if (place !== undefined) {
      places.push(`    at ${place}`);
    }
  }

  return places;
};
