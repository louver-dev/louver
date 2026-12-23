export type Serve =
  | { readonly type: "variant"; readonly variant: string }
  | {
      readonly type: "rollout";
      readonly kind: string;
      readonly split: readonly {
        readonly variant: string;
        readonly weight: number;
      }[];
    };
