export function closePortalDialog(
  dialog: HTMLElement | null,
  onClosed: () => void,
) {
  if (!dialog) {
    onClosed();
    return;
  }
  if (dialog.hasAttribute("data-closing")) return;

  const finish = () => {
    if (!dialog.isConnected || !dialog.hasAttribute("data-closing")) return;
    if (dialog instanceof HTMLDialogElement && dialog.open) dialog.close();
    onClosed();
  };

  dialog.dataset.closing = "";
  const animations = dialog.getAnimations?.() ?? [];
  if (animations.length) {
    if (!(dialog instanceof HTMLDialogElement)) dialog.inert = true;
    void Promise.allSettled(
      animations.map((animation) => animation.finished),
    ).then(finish);
  } else {
    finish();
  }
}
