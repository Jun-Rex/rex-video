import {AbsoluteFill, OffthreadVideo, staticFile} from 'remotion';
import {useGlobalTime} from '../lib/time';
import {fade} from '../lib/motion';
import {fps, width, height, master} from '../timeline';

export const Clip = ({row, tail}) => {
  const sec = useGlobalTime();
  const frame = Math.round(sec * fps) - row.from;
  const opacity = row.overlap ? fade(frame, 0, Infinity, row.overlap).o : 1;
  const volume = row.volume * Math.sin(Math.PI / 2 *
    Math.min(opacity, tail ? (row.frames - frame) / tail : 1));
  const video = {src: staticFile(row.path), playbackRate: row.speed, trimBefore: row.start * fps};
  const size = {width: '100%', height: '100%'};
  return <AbsoluteFill style={{opacity, overflow: 'hidden'}}>
    {row.width * height !== row.height * width &&
      <OffthreadVideo {...video} muted style={{...size, position:'absolute', objectFit:'cover',
        filter:'blur(52px) brightness(72%) saturate(72%)', transform:'scale(1.12)'}}/>}
    <OffthreadVideo {...video} style={{...size, position:'absolute', objectFit:'contain'}}
      muted={master || !row.audio} volume={volume}/>
  </AbsoluteFill>;
};
