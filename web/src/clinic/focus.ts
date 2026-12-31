/** After something is handled, the button that opened its dialog is often gone. The keyboard then goes on at this heading, not at the top of the page. */
export function keepPlace(headingId: string) {
  requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    document.getElementById(headingId)?.focus({ preventScroll: true });
  });
}
