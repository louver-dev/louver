import type { Store } from "@louver/client/store";
import { createContext } from "react";

export const StoreContext = createContext<Store | null>(null);
