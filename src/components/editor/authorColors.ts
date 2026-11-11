export interface AuthorColorTheme {
  index: number;
  name: string;
  bg: string;
  border: string;
  text: string;
  dot: string;
  badgeBg: string;
}

export const AUTHOR_PALETTE: AuthorColorTheme[] = [
  {
    index: 0,
    name: 'Owner Indigo',
    bg: 'rgba(79, 70, 229, 0.12)',
    border: '#4f46e5',
    text: '#4338ca',
    dot: '#4f46e5',
    badgeBg: '#e0e7ff',
  },
  {
    index: 1,
    name: 'Emerald',
    bg: 'rgba(5, 150, 105, 0.12)',
    border: '#059669',
    text: '#047857',
    dot: '#059669',
    badgeBg: '#d1fae5',
  },
  {
    index: 2,
    name: 'Amber',
    bg: 'rgba(217, 119, 6, 0.14)',
    border: '#d97706',
    text: '#b45309',
    dot: '#d97706',
    badgeBg: '#fef3c7',
  },
  {
    index: 3,
    name: 'Rose',
    bg: 'rgba(225, 29, 72, 0.12)',
    border: '#e11d48',
    text: '#be123c',
    dot: '#e11d48',
    badgeBg: '#ffe4e6',
  },
  {
    index: 4,
    name: 'Violet',
    bg: 'rgba(124, 58, 237, 0.12)',
    border: '#7c3aed',
    text: '#6d28d9',
    dot: '#7c3aed',
    badgeBg: '#ede9fe',
  },
  {
    index: 5,
    name: 'Cyan',
    bg: 'rgba(8, 145, 178, 0.12)',
    border: '#0891b2',
    text: '#0e7490',
    dot: '#0891b2',
    badgeBg: '#cffafe',
  },
];

export function hashStringToColorIndex(str: string): number {
  if (!str) return 0;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % AUTHOR_PALETTE.length;
}

export function getAuthorColor(
  colorIndex?: number | null,
  authorName?: string,
): AuthorColorTheme {
  if (colorIndex !== undefined && colorIndex !== null && colorIndex >= 0) {
    const idx = colorIndex % AUTHOR_PALETTE.length;
    return AUTHOR_PALETTE[idx];
  }
  if (authorName) {
    const idx = hashStringToColorIndex(authorName);
    return AUTHOR_PALETTE[idx];
  }
  return AUTHOR_PALETTE[0];
}

