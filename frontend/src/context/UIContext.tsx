import { useAuth } from "./AuthContext";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { announce } from "../utils/notifications";
import type { Dialog } from "../types/ui";

const notifyError = (message: string) => announce(message, "error");

function useUIState() {
  const { session } = useAuth();
  const user = session?.user;
  const [scheduleTarget, setScheduleTarget] = useState<number | null>(null);
  const [planningSemesterId, setPlanningSemesterId] = useState<number | null>(
    null,
  );
  const [dialog, setDialog] = useState<Dialog | null>(null);
  useEffect(() => {
    setDialog(null);
    setScheduleTarget(null);
    setPlanningSemesterId(null);
  }, [user]);
  return {
    scheduleTarget,
    setScheduleTarget,
    planningSemesterId,
    setPlanningSemesterId,
    dialog,
    setDialog,
    notify: announce,
    notifyError,
  };
}
const UIContext = createContext<ReturnType<typeof useUIState> | null>(null);
export function UIProvider({ children }: { children: ReactNode }) {
  const state = useUIState();
  return <UIContext.Provider value={state}>{children}</UIContext.Provider>;
}
export function useUI() {
  const context = useContext(UIContext);
  if (!context) throw new Error("useUI phải được dùng bên trong UIProvider.");
  return context;
}
