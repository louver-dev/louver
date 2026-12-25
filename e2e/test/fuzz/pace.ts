import { clock } from "./page.ts";

const millisOfWindow = 10_000;
const mostChanges = 80;

const memory = { changes: [0], href: "" };

/**
 * Whether the address has changed so often that the next changes have to wait. Chrome ignores a page
 * that changes its history more than 200 times in ten seconds, and each new address counts twice.
 */
export const isTooFast = () => {
  const { href, now } = clock.current;

  if (href !== memory.href) {
    memory.href = href;

    memory.changes.push(now);
  }

  memory.changes = memory.changes.filter((time) => now - time < millisOfWindow);

  return memory.changes.length >= mostChanges;
};
