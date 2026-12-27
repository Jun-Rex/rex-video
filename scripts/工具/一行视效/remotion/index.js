import {createElement} from 'react';
import {Audio, staticFile} from 'remotion';
import {Clip} from './S01';
import {duration, fps, master, shots} from '../timeline';

export const SHOTS = shots.map((row, i) => ({
  id: String(row.key) + ' · ' + (row.id ?? '净片'),
  from: row.from / fps, to: row.to / fps,
  Shot: () => createElement(Clip, {row, tail: shots[i+1]?.overlap ?? 0}),
}));
if (master) SHOTS.push({
  id: '净片母带', from: 0, to: duration,
  Shot: () => createElement(Audio, {src: staticFile('clean.mp4')}),
});
