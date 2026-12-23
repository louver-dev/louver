import type { Store } from "@louver/client/store";
import { createContext } from "react";

export type FlagReader = Pick<Store, "observe">;

export const StoreContext = createContext<FlagReader | null>(null);
