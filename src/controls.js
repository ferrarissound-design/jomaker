import { app } from './ui.js';
export function bindControls({ pause, isPaused }) {
  const input = { left: false, right: false, jump: false, jumpHeld: false },
    keys = new Set(),
    touches = new Map();
  const clearInput = () => {
    keys.clear();
    touches.clear();
    input.left = input.right = input.jump = input.jumpHeld = false;
    for (const b of controlButtons) b.classList.remove('pressed');
  };
  const playArea = app.querySelector('.playing .viewport');
  const blockNativeSelection = (e) => e.preventDefault();
  const blockGameZoom = (e) => e.preventDefault();
  const blockPinchMove = (e) => {
    if (e.touches?.length > 1) e.preventDefault();
  };
  playArea.addEventListener('contextmenu', blockNativeSelection);
  playArea.addEventListener('selectstart', blockNativeSelection);
  playArea.addEventListener('dragstart', blockNativeSelection);
  playArea.addEventListener('touchmove', blockPinchMove, { passive: false });
  window.addEventListener('gesturestart', blockGameZoom, { capture: true, passive: false });
  window.addEventListener('gesturechange', blockGameZoom, { capture: true, passive: false });
  window.addEventListener('gestureend', blockGameZoom, { capture: true, passive: false });
  const controlButtons = [...app.querySelectorAll('[data-input]')];
  const sync = () => {
    const active = [...touches.values()];
    input.left = keys.has('ArrowLeft') || keys.has('KeyA') || active.includes('left');
    input.right = keys.has('ArrowRight') || keys.has('KeyD') || active.includes('right');
    input.jumpHeld = keys.has('ArrowUp') || keys.has('KeyW') || keys.has('Space') || active.includes('jump');
    for (const b of controlButtons) b.classList.toggle('pressed', active.includes(b.dataset.input));
  };

  const releasePointer = (pointerId) => {
    if (!touches.has(pointerId)) return;
    touches.delete(pointerId);
    sync();
  };
  // iOS Safari can occasionally drop the final pointerup after a browser gesture.
  // Touch Events are kept as an independent final-release fallback so a direction
  // can never remain latched after every finger has left the screen.
  const finalTouchRelease = (e) => {
    if (e.touches.length === 0) {
      touches.clear();
      sync();
    }
  };
  for (const b of controlButtons) {
    b.oncontextmenu = (e) => e.preventDefault();
    b.ondragstart = (e) => e.preventDefault();
    b.onpointerdown = (e) => {
      if (isPaused()) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      releasePointer(e.pointerId);
      touches.set(e.pointerId, b.dataset.input);
      try {
        b.setPointerCapture(e.pointerId);
      } catch {}
      if (b.dataset.input === 'jump') input.jump = true;
      sync();
    };
    b.onpointermove = (e) => {
      if (!touches.has(e.pointerId)) return;
      const r = b.getBoundingClientRect(),
        pad = 14;
      if (
        e.clientX < r.left - pad ||
        e.clientX > r.right + pad ||
        e.clientY < r.top - pad ||
        e.clientY > r.bottom + pad
      ) {
        releasePointer(e.pointerId);
        try {
          if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
        } catch {}
      }
    };
    b.onpointerup = (e) => releasePointer(e.pointerId);
    b.onpointercancel = (e) => releasePointer(e.pointerId);
    b.onlostpointercapture = (e) => releasePointer(e.pointerId);
    b.onpointerleave = (e) => {
      if (!b.hasPointerCapture?.(e.pointerId)) releasePointer(e.pointerId);
    };
  }
  const endPointer = (e) => releasePointer(e.pointerId);
  const allowed = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyA', 'KeyD', 'KeyW', 'Space'];
  const down = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.code === 'Escape') {
      if (!e.repeat) {
        e.preventDefault();
        pause(!isPaused());
      }
      return;
    }
    if (isPaused() || !allowed.includes(e.code)) return;
    e.preventDefault();
    // A held key can continue to auto-repeat through a pause or orientation
    // change. Wait for a fresh press after the input state has been reset.
    if (e.repeat && !keys.has(e.code)) return;
    if (!e.repeat && ['ArrowUp', 'KeyW', 'Space'].includes(e.code)) input.jump = true;
    keys.add(e.code);
    sync();
  };
  const up = (e) => {
    keys.delete(e.code);
    sync();
  };
  const blur = () => {
    clearInput();
    sync();
  };
  const suspend = () => {
    blur();
    if (!isPaused()) pause(true);
  };
  const visibility = () => {
    if (document.hidden) suspend();
  };
  clearInput();
  sync();
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('pointerup', endPointer, true);
  window.addEventListener('pointercancel', endPointer, true);
  window.addEventListener('touchend', finalTouchRelease, { capture: true, passive: true });
  window.addEventListener('touchcancel', finalTouchRelease, { capture: true, passive: true });
  window.addEventListener('blur', blur);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('orientationchange', blur);
  document.addEventListener('visibilitychange', visibility);
  const dispose = () => {
    clearInput();
    playArea.removeEventListener('contextmenu', blockNativeSelection);
    playArea.removeEventListener('selectstart', blockNativeSelection);
    playArea.removeEventListener('dragstart', blockNativeSelection);
    playArea.removeEventListener('touchmove', blockPinchMove, false);
    window.removeEventListener('gesturestart', blockGameZoom, true);
    window.removeEventListener('gesturechange', blockGameZoom, true);
    window.removeEventListener('gestureend', blockGameZoom, true);
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('pointerup', endPointer, true);
    window.removeEventListener('pointercancel', endPointer, true);
    window.removeEventListener('touchend', finalTouchRelease, true);
    window.removeEventListener('touchcancel', finalTouchRelease, true);
    window.removeEventListener('blur', blur);
    window.removeEventListener('pagehide', suspend);
    window.removeEventListener('orientationchange', blur);
    document.removeEventListener('visibilitychange', visibility);
  };
  return { input, clearInput, dispose };
}
