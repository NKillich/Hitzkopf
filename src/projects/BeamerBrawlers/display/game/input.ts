import { PHYS } from '../../shared/config';
import { BTN, type InputPacket } from '../../shared/protocol';

/**
 * Eingabe eines Spielers mit Input-Puffer: Ein Tastendruck wird mit dem
 * aktuellen Simulations-Frame gemerkt und gilt `PHYS.inputBufferFrames` lang
 * (≈ 100 ms), auch wenn die Figur gerade noch nicht handeln kann.
 */
export class PlayerInput {
  x = 0;
  y = 0;
  btns = 0;
  private pressed: Record<number, number> = { [BTN.JUMP]: -999, [BTN.ATTACK]: -999, [BTN.SPECIAL]: -999, [BTN.SHIELD]: -999 };
  /** Joystick-Richtung zum Zeitpunkt des Drucks – für Richtungs-Angriffe */
  private pressedDir: Record<number, { x: number; y: number }> = {};
  lastPacket = 0;
  /** Richtung kommt von Tasten (Steuerkreuz/Tastatur) statt von einem analogen Joystick */
  digital = false;
  /** Doppeltipp in dieselbe Richtung → Rennen, solange gehalten */
  dash = false;
  private dir = 0;
  private lastDir = 0;
  private lastRelease = -999;

  /** Neues Paket vom Handy. `frame` = aktueller Sim-Frame. */
  apply(p: InputPacket, frame: number) {
    const [x, y, b] = p;
    this.x = clamp(x / 100);
    this.y = clamp(y / 100);
    for (const bit of [BTN.JUMP, BTN.ATTACK, BTN.SPECIAL, BTN.SHIELD]) {
      if (b & bit && !(this.btns & bit)) {
        this.pressed[bit] = frame;
        this.pressedDir[bit] = { x: this.x, y: this.y };
      }
    }
    this.btns = b;
    this.digital = (b & BTN.DPAD) !== 0;
    this.trackDash(frame);
    this.lastPacket = performance.now();
  }

  /** Doppeltipp erkennen (Taste loslassen und innerhalb weniger Frames wieder in dieselbe Richtung drücken). */
  private trackDash(frame: number) {
    const d = Math.abs(this.x) > 0.5 ? (Math.sign(this.x) as -1 | 1) : 0;
    if (d === this.dir) return;
    if (d !== 0) {
      // gedrückt
      this.dash = this.dir === 0 && this.lastDir === d && frame - this.lastRelease <= DASH_WINDOW;
      if (this.dir !== 0) this.lastDir = 0; // direkter Richtungswechsel zählt nicht
    } else {
      // losgelassen
      this.lastDir = this.dir;
      this.lastRelease = frame;
      this.dash = false;
    }
    this.dir = d;
  }

  held(bit: number) {
    return (this.btns & bit) !== 0;
  }

  /** Wurde `bit` in den letzten Frames gedrückt? Verbraucht den Druck. */
  consume(bit: number, frame: number): { x: number; y: number } | null {
    if (frame - this.pressed[bit] <= PHYS.inputBufferFrames) {
      this.pressed[bit] = -999;
      // Richtung: aktuelle, falls deutlich, sonst die beim Drücken
      const cur = { x: this.x, y: this.y };
      const at = this.pressedDir[bit] ?? cur;
      return Math.hypot(cur.x, cur.y) >= Math.hypot(at.x, at.y) ? cur : at;
    }
    return null;
  }

  /** Frame des letzten Drucks (ohne zu verbrauchen) – für Abrollen */
  pressedAt(bit: number): number {
    return this.pressed[bit] ?? -999;
  }

  clear() {
    this.x = this.y = this.btns = 0;
    this.digital = this.dash = false;
    this.dir = this.lastDir = 0;
  }
}

function clamp(v: number) {
  return Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
}

/** Zeitfenster für den Doppeltipp (Frames, ≈ 0,25 s) */
const DASH_WINDOW = 15;

export type StickDir = 'up' | 'down' | 'side' | 'neutral';

export function stickDir(x: number, y: number): StickDir {
  const ax = Math.abs(x),
    ay = Math.abs(y);
  if (ay >= PHYS.stickDirThreshold && ay > ax) return y < 0 ? 'up' : 'down';
  if (ax >= PHYS.stickDeadzone) return 'side';
  return 'neutral';
}

export function deadzone(v: number) {
  return Math.abs(v) < PHYS.stickDeadzone ? 0 : v;
}
