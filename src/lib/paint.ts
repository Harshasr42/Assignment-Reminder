// Work that can wait starts once the first screen is on the display. Handing the screen
// over isn't enough: on a slow phone, busy scripts would still hold it up.

const painted = new Promise<void>((resolve) => {
  if (typeof PerformanceObserver === 'undefined') return resolve();
  new PerformanceObserver(() => resolve()).observe({ type: 'paint', buffered: true });
  setTimeout(resolve, 1500); // nothing is painted while the app is in the background
});

export const afterFirstPaint = () =>
  Promise.all([
    painted,
    // The starting message in index.html may have been painted already, so also wait for
    // the frame with the app itself
    new Promise<void>((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 50));
      setTimeout(resolve, 1500);
    }),
  ]);
