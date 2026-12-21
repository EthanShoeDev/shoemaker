/*
 * The icon parts follow Lucide (https://lucide.dev):
 *
 * ISC License. Copyright (c) for portions of Lucide are held by Cole Bemis
 * 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are
 * held by Lucide Contributors 2022.
 *
 * Permission to use, copy, modify, and/or distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY
 * SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR
 * IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 */

import { Record } from 'effect';

/** One part of a 24 by 24 stroked icon. */
export type IconPart =
  | { readonly tag: 'path'; readonly d: string }
  | {
      readonly tag: 'circle';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
    }
  | {
      readonly tag: 'ellipse';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
    }
  | {
      readonly tag: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rx: number;
    }
  | { readonly tag: 'polyline' | 'polygon'; readonly points: string };

const path = (d: string): IconPart => ({ tag: 'path', d });

const circle = (cx: number, cy: number, r: number): IconPart => ({
  tag: 'circle',
  cx,
  cy,
  r,
});

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  rx: number,
): IconPart => ({ tag: 'rect', x, y, width, height, rx });

const polyline = (points: string): IconPart => ({ tag: 'polyline', points });

const polygon = (points: string): IconPart => ({ tag: 'polygon', points });

const FILE = [
  path('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'),
  polyline('14 2 14 8 20 8'),
];

/** Every icon a page can name, by name. */
export const ICONS = {
  information: [circle(12, 12, 10), path('M12 16v-4'), path('M12 8h.01')],
  warning: [
    path(
      'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3',
    ),
    path('M12 9v4'),
    path('M12 17h.01'),
  ],
  danger: [
    polygon('7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86'),
    path('M12 8v4'),
    path('M12 16h.01'),
  ],
  rocket: [
    path(
      'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z',
    ),
    path(
      'm12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z',
    ),
    path('M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0'),
    path('M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5'),
  ],
  lightbulb: [
    path(
      'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5',
    ),
    path('M9 18h6'),
    path('M10 22h4'),
  ],
  star: [
    polygon(
      '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2',
    ),
  ],
  heart: [
    path(
      'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z',
    ),
  ],
  check: [polyline('20 6 9 17 4 12')],
  close: [path('M18 6 6 18'), path('m6 6 12 12')],
  plus: [path('M5 12h14'), path('M12 5v14')],
  'right-arrow': [path('M5 12h14'), path('m12 5 7 7-7 7')],
  'left-arrow': [path('M19 12H5'), path('m12 19-7-7 7-7')],
  'chevron-right': [path('m9 18 6-6-6-6')],
  'chevron-down': [path('m6 9 6 6 6-6')],
  external: [
    path('M15 3h6v6'),
    path('M10 14 21 3'),
    path('M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'),
  ],
  'open-book': [
    path('M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z'),
    path('M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'),
  ],
  document: [...FILE, path('M16 13H8'), path('M16 17H8'), path('M10 9H8')],
  folder: [
    path(
      'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
    ),
  ],
  code: [polyline('16 18 22 12 16 6'), polyline('8 6 2 12 8 18')],
  terminal: [polyline('4 17 10 11 4 5'), path('M12 19h8')],
  magnifier: [circle(11, 11, 8), path('m21 21-4.3-4.3')],
  sun: [
    circle(12, 12, 4),
    path('M12 2v2'),
    path('M12 20v2'),
    path('m4.93 4.93 1.41 1.41'),
    path('m17.66 17.66 1.41 1.41'),
    path('M2 12h2'),
    path('M20 12h2'),
    path('m6.34 17.66-1.41 1.41'),
    path('m19.07 4.93-1.41 1.41'),
  ],
  moon: [path('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z')],
  laptop: [
    path(
      'M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16',
    ),
  ],
  menu: [path('M4 6h16'), path('M4 12h16'), path('M4 18h16')],
  copy: [
    rect(8, 8, 14, 14, 2),
    path('M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'),
  ],
  link: [
    path('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'),
    path('M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'),
  ],
  pencil: [
    path('M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'),
    path('m15 5 4 4'),
  ],
  calendar: [
    rect(3, 4, 18, 18, 2),
    path('M16 2v4'),
    path('M8 2v4'),
    path('M3 10h18'),
  ],
  clock: [circle(12, 12, 10), polyline('12 6 12 12 16 14')],
  flag: [
    path('M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z'),
    path('M4 22v-7'),
  ],
  zap: [polygon('13 2 3 14 12 14 11 22 21 10 12 10 13 2')],
  target: [circle(12, 12, 10), circle(12, 12, 6), circle(12, 12, 2)],
  database: [
    { tag: 'ellipse', cx: 12, cy: 5, rx: 9, ry: 3 },
    path('M3 5v14a9 3 0 0 0 18 0V5'),
    path('M3 12a9 3 0 0 0 18 0'),
  ],
  server: [
    rect(2, 2, 20, 8, 2),
    rect(2, 14, 20, 8, 2),
    path('M6 6h.01'),
    path('M6 18h.01'),
  ],
  cloud: [path('M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z')],
  package: [
    path('m7.5 4.27 9 5.15'),
    path(
      'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z',
    ),
    path('m3.3 7 8.7 5 8.7-5'),
    path('M12 22V12'),
  ],
  'git-branch': [
    path('M6 3v12'),
    circle(18, 6, 3),
    circle(6, 18, 3),
    path('M18 9a9 9 0 0 1-9 9'),
  ],
  users: [
    path('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'),
    circle(9, 7, 4),
    path('M22 21v-2a4 4 0 0 0-3-3.87'),
    path('M16 3.13a4 4 0 0 1 0 7.75'),
  ],
  comment: [
    path('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'),
  ],
  lock: [rect(3, 11, 18, 11, 2), path('M7 11V7a5 5 0 0 1 10 0v4')],
  key: [
    circle(7.5, 15.5, 5.5),
    path('m21 2-9.6 9.6'),
    path('m15.5 7.5 3 3L22 7l-3-3'),
  ],
  list: [
    path('M8 6h13'),
    path('M8 12h13'),
    path('M8 18h13'),
    path('M3 6h.01'),
    path('M3 12h.01'),
    path('M3 18h.01'),
  ],
  map: [
    polygon('3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21'),
    path('M9 3v15'),
    path('M15 6v15'),
  ],
} satisfies Record.ReadonlyRecord<string, ReadonlyArray<IconPart>>;

export type IconName = keyof typeof ICONS;

export const ICON_NAMES = Record.keys(ICONS);

/** The icons a file tree draws, which pages don't name. */
export const FILE_ICONS = {
  file: FILE,
  'file-code': [
    ...FILE,
    polyline('10 13 8 15 10 17'),
    polyline('14 13 16 15 14 17'),
  ],
  'file-text': ICONS.document,
  'file-data': [
    ...FILE,
    path('M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1'),
    path(
      'M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1',
    ),
  ],
  'file-image': [
    ...FILE,
    circle(10, 12.5, 1.5),
    path('m20 17-3.09-3.09a2 2 0 0 0-2.82 0L8 20'),
  ],
  'file-lock': [
    ...FILE,
    rect(8, 14, 8, 6, 1),
    path('M10 14v-1.5a2 2 0 0 1 4 0V14'),
  ],
  folder: ICONS.folder,
  'folder-open': [
    path(
      'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2',
    ),
  ],
} satisfies Record.ReadonlyRecord<string, ReadonlyArray<IconPart>>;

export type FileIconName = keyof typeof FILE_ICONS;
