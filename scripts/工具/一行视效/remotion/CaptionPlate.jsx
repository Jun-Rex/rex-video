import {Img, staticFile} from 'remotion';
import {FONT} from './kit';

// Remain inside the measured Rex Video rectangle when a user edits a subtitle.
const line = (text, size, font, weight, width, color) => {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = weight + ' ' + size + 'px ' + font;
  const fit = Math.min(1, width / Math.max(1, ctx.measureText(text).width));
  return <div style={{fontFamily: font, fontWeight: weight, fontSize: size * fit,
    whiteSpace: 'pre', color, textAlign: 'center', lineHeight: 1.16}}>{text}</div>;
};

export const CaptionPlate = ({cue}) => {
  const plate = cue.plate;
  const {slot, x, y, width, height, font_px: sizes} = plate;
  const rect = {position: 'absolute', left: x, top: y, width, height};
  if (plate.path && cue.text === plate.text && cue.en === plate.en) {
    return <Img data-slot={slot} src={staticFile(plate.path)} style={rect}/>;
  }
  if (!cue.text && !cue.en) return null;
  const inner = width - height * .32;
  return <div data-slot={slot} style={{...rect, display:'flex', flexDirection:'column',
    justifyContent:'center', alignItems:'center', gap:height * .045, overflow:'hidden',
    borderRadius:height * .1, background:'rgba(10,14,24,.776)'}}>
    {cue.text && line(cue.text, sizes[0], FONT, 600, inner, '#fff')}
    {cue.en && line(cue.en, sizes[1], '"Helvetica Neue", sans-serif', 500, inner, '#dce6f2')}
  </div>;
};
