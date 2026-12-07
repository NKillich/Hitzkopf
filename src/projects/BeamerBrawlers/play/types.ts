import type { PeerClient } from '../net/client';
import type { FighterStatus, PlayerInfo, RoomState } from '../shared/protocol';
import type { CharacterData } from '../common/figure';

export interface App {
  socket: PeerClient;
  state: RoomState | null;
  me: string | null;
  chars: CharacterData[];
  status: Map<string, FighterStatus>;
  player(): PlayerInfo | undefined;
  isHost(): boolean;
  toast(msg: string): void;
  render(): void;
  /** Gesetzt, wenn die Regie auf diesem Handy läuft: zurück zur Regie */
  onRegie?: () => void;
  /** Lokale Ansicht im Warteraum: Figurenwahl oder Warteraum */
  view: 'figure' | 'room';
}

export interface Screen {
  el: HTMLElement;
  /** Gleicher Schlüssel → Screen bleibt bestehen und bekommt nur `update()` */
  key: string;
  landscape?: boolean;
  update?(): void;
  destroy?(): void;
  onHit?(dmg: number): void;
}
