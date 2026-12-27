import { Composition } from 'remotion';
import { Film } from './Film';
import { FILM } from './film-config';

// 只有一个合成：全片。看某一段用 still / render 的 --frames 参数，不另建合成。
export const Root = () => (
  <Composition id="film" component={Film} durationInFrames={Math.round(FILM.seconds * FILM.fps)}
    fps={FILM.fps} width={1920} height={1080} />
);
