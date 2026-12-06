// Handy-Helfer: Bildschirm wach halten, Vibration/Blitz, Vollbild.

let wakeLock: { release(): Promise<void> } | null = null;
let fallbackVideo: HTMLVideoElement | null = null;

/** Hält den Bildschirm an. Wake Lock API (braucht HTTPS) oder ein unsichtbares Video als Ersatz. */
export async function keepAwake() {
  const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
  if (nav.wakeLock && window.isSecureContext) {
    try {
      wakeLock = await nav.wakeLock.request('screen');
      return;
    } catch {
      /* weiter zum Ersatz */
    }
  }
  startFallbackVideo();
}

function startFallbackVideo() {
  if (fallbackVideo) {
    void fallbackVideo.play().catch(() => {});
    return;
  }
  // Unsichtbares, stummes Video aus einem Mini-Canvas. Laufende Videos verhindern
  // auf vielen Handys das automatische Abschalten des Bildschirms.
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 2;
    const g = c.getContext('2d')!;
    let t = 0;
    setInterval(() => {
      g.fillStyle = t++ % 2 ? '#0B0B12' : '#0C0B12';
      g.fillRect(0, 0, 2, 2);
    }, 1000);
    const stream = (c as HTMLCanvasElement & { captureStream?: (fps: number) => MediaStream }).captureStream?.(1);
    if (!stream) return;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.srcObject = stream;
    v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;left:0;top:0';
    document.body.appendChild(v);
    fallbackVideo = v;
    void v.play().catch(() => {});
  } catch {
    /* nicht verfügbar */
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (wakeLock || fallbackVideo)) void keepAwake();
});

export const canVibrate = typeof navigator.vibrate === 'function';

/** Treffer-Feedback: Vibration (Android) und immer ein kurzer roter Blitz. */
export function hitFeedback(dmg: number, strong: boolean) {
  if (canVibrate) navigator.vibrate(strong ? [60, 30, 90] : Math.min(80, 20 + dmg * 3));
  const el = document.getElementById('bb-flash')!;
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
}

export function koFeedback() {
  if (canVibrate) navigator.vibrate([120, 60, 220]);
  hitFeedback(30, true);
}

export function isFullscreen() {
  return !!document.fullscreenElement;
}

export async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      await o?.lock?.('landscape').catch(() => {});
    }
  } catch {
    /* iPhone: kein Vollbild für Webseiten → „Zum Home-Bildschirm“ */
  }
}

export const fullscreenSupported = !!document.documentElement.requestFullscreen;
