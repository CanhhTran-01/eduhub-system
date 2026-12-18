import { X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { useUI } from "../../context/UIContext";
import { useAuth } from "../../context/AuthContext";
import { closePortalDialog } from "../../utils/closePortalDialog";
import "./admin-dialog.css";
export function AppDialog() {
  const { dialog, setDialog } = useUI();
  const [displayedDialog, setDisplayedDialog] = useState(dialog);
  const [busy, setBusy] = useState(false);
  const { role } = useAuth();
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const activeDialog = useRef(dialog);
  const closeSequence = useRef(0);
  useLayoutEffect(() => {
    activeDialog.current = dialog;
    setBusy(false);
    if (dialog) {
      closeSequence.current++;
      setDisplayedDialog(dialog);
      if (panel.current) {
        panel.current.removeAttribute("data-closing");
        panel.current.inert = false;
      }
    } else if (displayedDialog) {
      const sequence = ++closeSequence.current;
      closePortalDialog(panel.current, () => {
        if (closeSequence.current === sequence) setDisplayedDialog(null);
      });
    }
  }, [dialog, displayedDialog]);
  useLayoutEffect(() => {
    if (!displayedDialog) return;
    const trigger = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, [displayedDialog]);
  const admin =
    role === "academic-admin" ||
    role === "system-admin" ||
    role === "student" ||
    role === "lecturer";
  if (!displayedDialog) return null;
  function close() {
    if (busy || activeDialog.current !== displayedDialog) return;
    setDialog(null);
  }
  return (
    <div
      className={"dialog-backdrop" + (admin ? " admin-dialog-backdrop" : "")}
      onClick={close}
    >
      <section
        ref={panel}
        className={["dialog", displayedDialog.className].filter(Boolean).join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
      >
        <button
          ref={closeButton}
          className="close-dialog"
          aria-label="Đóng"
          onClick={close}
        >
          <X size={18} />
        </button>
        <h2 id="dialog-title">{displayedDialog.title}</h2>
        {displayedDialog.content || (
          <>
            <p>{displayedDialog.body}</p>
            <div className="dialog-actions">
              <button className="btn" onClick={close}>
                {displayedDialog.action ? "Hủy" : "Đóng"}
              </button>
              {displayedDialog.action && (
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={async () => {
                    if (busy) return;
                    setBusy(true);
                    try {
                      await displayedDialog.action?.();
                      if (activeDialog.current === displayedDialog) close();
                    } catch (error) {
                      notifyOperationFailure(error, "hoàn tất thao tác đã xác nhận");
                    } finally {
                      if (activeDialog.current === displayedDialog) setBusy(false);
                    }
                  }}
                >
                  {busy ? "Đang xử lý…" : displayedDialog.confirm || "Xác nhận"}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
