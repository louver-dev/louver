import * as Louver from "@louver/effect/Louver";

/** What the shop says about its users. */
export const shopUsers = {
  groups: ["beta", "staff"],
  plan: ["free", "pro"],
  seats: "number",
} as const;

/** The flags of an app that describes its users. */
export class Shop extends Louver.Service<Shop>()("test/Shop", {
  user: shopUsers,
}) {}
