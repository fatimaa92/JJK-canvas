/**
 * gestures.js
 * Hand landmark classification — gesture detection & palm tracking.
 * Exposes: GestureEngine.classify(lm), GestureEngine.palmCenter(lm, W, H),
 *          GestureEngine.getRawFingers()
 */

const GestureEngine = (() => {

  // Last computed finger extension state [index, middle, ring, pinky]
  let rawFingers = [0, 0, 0, 0];

  /* Euclidean distance between two MediaPipe landmarks (x, y, z). */
  function dist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = (a.z || 0) - (b.z || 0);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /**
   * Classify a hand pose from 21 MediaPipe landmarks.
   * Returns one of: 'open' | 'fist' | 'one' | 'peace' | 'three' | 'none'
   */
  function classify(lm) {
    const wrist = lm[0];
    const tips  = [8, 12, 16, 20];   // fingertip landmark indices
    const mcps  = [5, 9, 13, 17];    // knuckle (MCP) landmark indices

    // A finger is "extended" if its tip is farther from the wrist than its knuckle
    const ext = tips.map((tip, i) =>
      dist(lm[tip], wrist) > dist(lm[mcps[i]], wrist) * 1.25
    );
    rawFingers = ext.map(e => e ? 1 : 0);

    const [ix, mx, rx, px] = ext;

    if ( ix &&  mx &&  rx &&  px) return 'open';   // all four fingers out
    if (!ix && !mx && !rx && !px) return 'fist';   // all four fingers in
    if ( ix && !mx && !rx && !px) return 'one';    // index only
    if ( ix &&  mx && !rx && !px) return 'peace';  // index + middle
    if ( ix &&  mx &&  rx && !px) return 'three';  // index + middle + ring
    return 'none';
  }

  /**
   * Compute the palm centre from wrist + four knuckles.
   * Returns {x, y} in canvas pixel space (already mirrored).
   */
  function palmCenter(lm, W, H) {
    const idx = [0, 5, 9, 13, 17];
    let sx = 0, sy = 0;
    for (const i of idx) {
      sx += (1 - lm[i].x) * W;
      sy +=      lm[i].y  * H;
    }
    return { x: sx / 5, y: sy / 5 };
  }

  /* Returns the last raw finger extension array (used for debug display). */
  function getRawFingers() {
    return rawFingers;
  }

  return { classify, palmCenter, getRawFingers };

})();
