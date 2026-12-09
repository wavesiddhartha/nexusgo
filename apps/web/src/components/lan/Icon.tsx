'use client';

import {
  ArrowUp, Ban, Bell, Camera, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleStop,
  CircleUser, CircleX, Clock, CloudOff, Copy, Download, Ellipsis, ExternalLink, Eye, File, FileText, Flag, FolderOpen, Heart,
  Image, Images, Info, Lock, Megaphone, MessageCircle, MessagesSquare, Mic, Music, Palette, Pause, Pencil, Pin, Play, Plus,
  Reply, RotateCw, Search, Send, ShieldCheck, Smartphone, Smile, Sparkles, Trash2, User, Users, Wifi, X, MailOpen, CircleDot,
  Video, Link, BellOff, HardDrive, Share2, ArrowDown, type LucideIcon, Star, Clipboard, QrCode } from 'lucide-react';

/**
 * NexusGo UI icons: Lucide (ISC, https://lucide.dev), outline only.
 * One system: 20 px in rows, chips and inline controls; 24 px in bars;
 * one thin 1.5 stroke everywhere; colour always comes from `currentColor` (black ink).
 */
const ICONS = {
  add: Plus, 'alert-circle': CircleAlert, 'arrow-undo': Reply, 'arrow-up': ArrowUp, ban: Ban, camera: Camera,
  chatbubble: MessageCircle, chatbubbles: MessagesSquare, checkmark: Check, 'checkmark-circle': CircleCheck, 'checkmark-done': CheckCheck,
  'chevron-back': ChevronLeft, 'chevron-down': ChevronDown, 'chevron-forward': ChevronRight, close: X, 'close-circle': CircleX,
  'cloud-offline': CloudOff, 'color-palette': Palette, copy: Copy, document: File, 'document-text': FileText, download: Download,
  'ellipsis-horizontal': Ellipsis, eye: Eye, flag: Flag, 'folder-open': FolderOpen, happy: Smile, heart: Heart, image: Image,
  images: Images, 'information-circle': Info, 'lock-closed': Lock, megaphone: Megaphone, mic: Mic, 'musical-notes': Music,
  notifications: Bell, open: ExternalLink, pause: Pause, pencil: Pencil, people: Users, person: User, 'person-circle': CircleUser,
  'phone-portrait': Smartphone, pin: Pin, play: Play, reload: RotateCw, search: Search, send: Send, 'shield-checkmark': ShieldCheck,
  sparkles: Sparkles, 'stop-circle': CircleStop, time: Clock, trash: Trash2, wifi: Wifi,
  'mail-open': MailOpen, 'circle-dot': CircleDot, videocam: Video, link: Link, 'notifications-off': BellOff, storage: HardDrive, share: Share2, 'arrow-down': ArrowDown, star: Star, clipboard: Clipboard, qr: QrCode,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

/** Snap to the system sizes: 16 only for tiny inline marks, otherwise 20 or 24. */
function snap(size: number) { return size <= 16 ? 16 : size <= 21 ? 20 : 24; }

export function Icon({ name, size = 24, className, style, label, weight = 1.5 }: { name: IconName; size?: number; className?: string; style?: React.CSSProperties; label?: string; weight?: number }) {
  const Glyph = ICONS[name];
  const px = snap(size);
  return (
    <Glyph size={px} strokeWidth={weight} absoluteStrokeWidth={false} className={className} style={style}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable={false} />
  );
}
