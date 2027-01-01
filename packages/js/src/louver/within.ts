/**
 * Waits for an answer, but not forever.
 *
 * @param time - The longest wait in milliseconds.
 * @param answer - What to wait for.
 * @param late - Says what to return or to throw after this time.
 * @returns The answer, or the result of `late`.
 */
export const within = async <Value>(
  time: number,
  answer: Promise<Value>,
  late: () => Value
) => {
  const { promise: timeIsUp, resolve } = Promise.withResolvers<undefined>();
  const timer = setTimeout(resolve, time);

  const answerLate = async () => {
    await timeIsUp;

    return late();
  };

  try {
    return await Promise.race([answer, answerLate()]);
  } finally {
    clearTimeout(timer);
  }
};
