import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

const outcomes = new Map<number, string>([
  [HttpStatus.fromLiteral("Ok"), "Success"],
  [HttpStatus.fromLiteral("BadRequest"), "BadRequest"],
  [HttpStatus.fromLiteral("Unauthorized"), "Unauthorized"],
]);

/** Names the status of an answer like the Spock models do. */
export const outcomeOfStatus = Effect.map(
  (status: number) => outcomes.get(status) ?? `status ${status}`
);
