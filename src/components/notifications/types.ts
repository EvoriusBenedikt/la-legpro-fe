import type { ReactNode } from 'react';

export type ToastKind = 'info' | 'success' | 'warning' | 'invite' | 'error';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
  avatar?: ReactNode;
  createdAt: number;
  totalMs: number;
  remainingMs: number;
  status: 'entering' | 'idle' | 'exiting';
  count?: number;
  anchorEl?: HTMLElement | null;
}

export interface DeckState {
  items: ToastItem[];
  isExpanded: boolean;
  isScrollableActive: boolean;
  isPaused: boolean;
  hasUnseenTop: boolean;
  scrollLimit: number;
}

export interface MorphGhost {
  id: string;
  direction: 'enter' | 'exit';
  kind: ToastKind;
  title: string;
  description?: string;
  fromRect: DOMRect;
  toRect: DOMRect;
  anchorLabel?: string;
  onComplete: () => void;
}
