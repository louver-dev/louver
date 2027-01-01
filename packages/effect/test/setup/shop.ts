import * as Louver from "@louver/effect/Louver";

/** The flags of an app that describes its users. */
export class Shop extends Louver.Service<Shop>()("test/Shop", {
  user: {
    groups: ["beta", "staff"],
    plan: ["free", "pro"],
    seats: "number",
  },
}) {}
