// Prevents native page gestures while leaving canvas pointer gestures and list scrolling intact.
export function installViewportGuards(doc = document) {
  const block = (event) => event.preventDefault();
  doc.addEventListener('gesturestart', block, { passive: false });
  doc.addEventListener('gesturechange', block, { passive: false });
  doc.addEventListener('touchmove', (event) => {
    if (event.touches.length > 1 && !event.target.closest?.('#war-canvas, #custom-editor-canvas')) {
      event.preventDefault();
    }
  }, { passive: false });
  doc.addEventListener('selectstart', (event) => {
    if (!event.target.closest?.('input, textarea, [contenteditable="true"]')) event.preventDefault();
  });
}
