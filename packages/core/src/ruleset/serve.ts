/** The weight of all users. The weights of a rollout add up to this, so a percent has three decimals. */
export const wholeWeight = 100_000;

/** What to serve: one variant, or a part of the users for each variant. */
export type Serve =
  | { readonly type: "variant"; readonly variant: string }
  | {
      readonly type: "rollout";
      /** The kind in the context whose key decides the part, such as `user`. */
      readonly kind: string;
      readonly split: readonly {
        readonly variant: string;
        /** 100,000 is everyone, so 20 percent are 20,000. All weights together have to be 100,000. */
        readonly weight: number;
      }[];
    };
