(function (G) {
  'use strict';
  const K = (G.KOE = G.KOE || {});

  function create() {
    let quality = 2;
    let last = null;
    let duration = 0;
    let frames = 0;
    let healthy = 0;
    let lastCleanup = -Infinity;

    function resetSample() {
      last = null;
      duration = 0;
      frames = 0;
      healthy = 0;
    }

    function sample(now, active) {
      if (!active) {
        resetSample();
        return { quality, cleanup: false };
      }
      if (last === null || now <= last || now - last > 5000) {
        resetSample();
        last = now;
        return { quality, cleanup: false };
      }
      const delta = now - last;
      last = now;
      duration += delta;
      frames++;
      if (duration < 5000) return { quality, cleanup: false };

      const fps = frames * 1000 / duration;
      let cleanup = false;
      if (fps < 28) {
        healthy = 0;
        if (quality > 0) {
          quality--;
        } else if (now - lastCleanup >= 10000) {
          cleanup = true;
          lastCleanup = now;
        }
      } else {
        if (fps > 45 && quality < 2) {
          healthy += duration;
          if (healthy >= 15000) {
            quality++;
            healthy = 0;
          }
        } else healthy = 0;
      }
      duration = 0;
      frames = 0;
      return { quality, cleanup };
    }

    return { sample, resetSample };
  }

  K.performance = { create };
})(typeof window !== 'undefined' ? window : globalThis);
