import { createContext } from "react";

export const PointCloudViewContext = createContext<{ suggestion: boolean }>({ suggestion: false });

export const PointCloudViewProvider = PointCloudViewContext.Provider;
