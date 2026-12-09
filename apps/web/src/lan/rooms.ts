/** Rooms: a group chat hosted by one phone and announced to everyone on the Wi-Fi. */
export interface RoomMember { id: string; name: string; host?: boolean }
export interface RoomInfo {
  id: string; name: string; host: string; hostName: string; count?: number;
  mine?: boolean; connected?: boolean; pending?: boolean; members?: RoomMember[];
}
export interface RoomsState { nearby: RoomInfo[]; current?: RoomInfo | null }
export interface RoomFile { name: string; size?: number; mime?: string; fileId?: string; count?: number }
export interface RoomMessage { room: string; id: string; text: string; from: string; name: string; ts: number; mine: boolean; file?: RoomFile }

export const emptyRooms: RoomsState = { nearby: [], current: null };

/** Adds a room message once, in time order, keeping at most `cap` per room. */
export function addRoomMessage(prev: Record<string, RoomMessage[]>, msg: RoomMessage, cap = 1000): Record<string, RoomMessage[]> {
  if (!msg || !msg.room || !msg.id) return prev;
  const list = prev[msg.room] || [];
  if (list.some(m => m.id === msg.id)) return prev;
  const next = [...list, msg];
  if (list.length && list[list.length - 1].ts > msg.ts) next.sort((a, b) => a.ts - b.ts);
  return { ...prev, [msg.room]: next.slice(-cap) };
}

/** Normalises a rooms event from native: nearby sorted by name, the current room kept separately. */
export function readRooms(ev: { nearby?: RoomInfo[]; current?: RoomInfo | null }): RoomsState {
  const nearby = Array.isArray(ev.nearby) ? ev.nearby.filter(r => r && r.id && r.name) : [];
  nearby.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { nearby, current: ev.current && ev.current.id ? ev.current : null };
}

export function memberLine(room: RoomInfo): string {
  const n = room.members?.length ?? room.count ?? 1;
  return n === 1 ? '1 person' : `${n} people`;
}

export function closedText(reason?: string): string {
  if (reason === 'ended') return 'The host ended the room.';
  if (reason === 'full') return 'That room is full.';
  if (reason === 'lost') return 'Lost the room’s host, so you left the room.';
  return 'That room has closed.';
}
