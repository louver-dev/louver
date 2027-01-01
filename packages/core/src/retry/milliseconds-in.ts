const second = 1000;

/**
 * Returns the time between two loads.
 *
 * @param refreshSeconds - The setting of the app.
 * @returns The time in milliseconds. Throws a `RangeError` if the setting is not a number of 0 or more.
 */
export const millisecondsIn = (refreshSeconds: number) => {
  if (refreshSeconds >= 0) {
    return refreshSeconds * second;
  }

  throw new RangeError("`refreshSeconds` has to be a number of 0 or more");
};
