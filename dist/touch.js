/* Cancel Safari's native tap default without delaying game pointer events. */
(() => {
  let tap = null;
  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { tap = null; return; }
    const point = event.touches[0];
    tap = { x: point.clientX, y: point.clientY, time: event.timeStamp };
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', event => {
    if (!tap || event.touches.length !== 1) { tap = null; return; }
    const point = event.touches[0];
    if (Math.hypot(point.clientX - tap.x, point.clientY - tap.y) > 10) tap = null;
  }, { capture: true, passive: true });
  document.addEventListener('touchcancel', () => { tap = null; }, { capture: true, passive: true });
  document.addEventListener('touchend', event => {
    const start = tap;
    tap = null;
    if (!start || event.touches.length || event.changedTouches.length !== 1) return;
    const point = event.changedTouches[0];
    if (event.timeStamp - start.time > 500 || Math.hypot(point.clientX - start.x, point.clientY - start.y) > 10) return;
    const target = event.target;
    if (target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if (!event.cancelable) return;
    // Non-passive touchend cancellation stops double-tap zoom and the native click.
    // Restore one click for controls; the board handles pointer events.
    event.preventDefault();
    const control = target.closest('button,a[href],label,summary');
    if (control && !control.disabled) control.click();
  }, { capture: true, passive: false });
  document.addEventListener('dblclick', event => {
    if (!event.target.closest('input,textarea,select,[contenteditable="true"]')) event.preventDefault();
  }, { capture: true, passive: false });
})();
