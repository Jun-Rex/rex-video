import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { FILM } from './film-config';
import { SHOTS } from './shots';
import { Ending } from './lib/Ending';
import { Captions } from './lib/Captions';
import { ShotStart } from './lib/time';
import { Join } from './lib/Join';

export const Film = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    {SHOTS.map(({ id, from, to, Shot }) => {
      const a = Math.round(from * FILM.fps), b = Math.round(to * FILM.fps);
      if (b <= a) throw new Error(`镜头 ${id} 的起止秒不对：${from}–${to}`);
      return (
        <Sequence key={id} name={id} from={a} durationInFrames={b - a}>
          <ShotStart.Provider value={a / FILM.fps}><Shot /></ShotStart.Provider>
        </Sequence>
      );
    })}
    {SHOTS.map(({id,from,join}) => join && <Join key={id} {...join} at={from}/>)}
    {FILM.ending && <Ending t0={FILM.seconds-3}/>}
    {FILM.voice && <Audio src={staticFile('audio/配音.wav')} />}
    {FILM.bgm && <Audio src={staticFile('audio/垫乐.wav')} />}
    {FILM.captions && <Captions />}
  </AbsoluteFill>
);
