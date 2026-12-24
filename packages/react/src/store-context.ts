import type { Store } from "@louver/client/store";
import { createContext } from "react";

/** The part of the store that components read flags from. */
export type FlagReader = Pick<Store, "observe">;

export const StoreContext = createContext<FlagReader | undefined>(undefined);
