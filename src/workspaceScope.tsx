import { createContext, useContext } from "react";

export const WorkspaceOwnerContext = createContext<string | undefined>(undefined);

export function usePreferenceKey(key: string) {
  const owner = useContext(WorkspaceOwnerContext);
  return owner ? `${key}:account:${owner}` : key;
}
