import config from './data/edit.json';
import captions from './data/captions.json';
import layout from './data/layout.json';
import source from './data/source.json';

export const {fps, width, height, clips} = source;
const clean = config.mode === 'clean';
let cursor = 0;
const keys = new Set();
export const shots = clean
  ? [{key: 'clean', path: 'clean.mp4', from: 0, to: source.frames, speed: 1,
      start: 0, overlap: 0, frames: source.frames, width, height, volume: 1}]
  : config.shots.map((row, i, rows) => {
    const asset = clips[row.id];
    if (!asset || keys.has(row.key)) throw Error('素材不存在或重复使用了同一镜头 key');
    keys.add(row.key);
    const overlap = i === 0 ? 0 : row.overlap;
    if (!Number.isInteger(row.frames) || row.frames < 1 || !Number.isInteger(overlap) || overlap < 0 ||
        overlap >= row.frames || (i && overlap >= rows[i-1].frames) || !(row.speed > 0) || !(row.start >= 0))
      throw Error('请检查镜头的帧数、速度、入点和叠化长度');
    cursor -= overlap;
    const from = cursor;
    cursor += row.frames;
    return {...row, ...asset, from, to: cursor, overlap};
  });
export const duration = shots[shots.length-1].to / fps;
export const master = source.master_audio && (clean ||
  JSON.stringify(config.shots) === JSON.stringify(source.reference));
export const data = {cues: captions.cues.flatMap((c, i) => {
  const shot = shots.find(x => x.key === c.shot);
  if (!clean && c.shot != null && !shot) return [];
  const delta = shot ? shot.from - source.timeline[c.shot].from_frame : 0;
  const from = Math.round(c.start * fps) + delta;
  const to = Math.round(c.end * fps) + delta;
  return [{...c, plate: layout.layers[i], start: Math.max(from, shot?.from ?? 0) / fps,
    end: Math.min(to, shot?.to ?? source.frames) / fps}];
})};
