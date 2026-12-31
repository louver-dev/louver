import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";

/** The time, exact to the minute. The browser starts with the time of the server, so both write the same texts. */
export class CurrentTime extends Query.Service<CurrentTime>()(
  "clock/CurrentTime",
  {
    args: {},
    refetchInterval: "1 minute",
    staleTime: "1 minute",
    success: Schema.Date,
  }
) {
  static readonly layer = this.toLayer(() => DateTime.nowAsDate);
}
