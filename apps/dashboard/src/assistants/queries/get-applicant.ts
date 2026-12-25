import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";

import { AuthFailure } from "../../api/services/auth-client.ts";
import { ApplicantSchema, Consent } from "../services/consent.ts";

/** The assistant that asks for access. It fails with `Rejected` if the server does not know it. */
export class GetApplicant extends Query.Service<GetApplicant>()(
  "assistants/GetApplicant",
  {
    args: { clientId: Schema.String },
    error: AuthFailure,
    staleTime: "1 minute",
    success: ApplicantSchema,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      Consent,
      ({ findApplicant }) =>
        ({ clientId }) =>
          findApplicant(clientId)
    )
  );
}
