// Port of OfficialOverlaySticker, OfficialMilestoneStream and OfficialDeviceShowcase
// from vibe-motion/remotion-code-motion-explainer, d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994,
// assets/shot-library/src/OfficialTemplateShots.tsx, MIT, © 2026 Bingo and Vibe Motion contributors.
// Canvas adaptation: responsive layout, no invented people or metrics, projected device,
// measured titles, true alpha and deterministic cue accents.
const {overlaySticker, milestoneStream, deviceShowcase} = (() => {
  const tau = 2 * Math.PI;
  const limit = x => Math.max(0, Math.min(1, x));
  const ease = x => 1 - Math.pow(1 - limit(x), 4);
  const fade = x => { x = limit(x); return x * x * (3 - 2 * x); };

  // Local units: the shorter side is 1000. A seek never depends on a previous frame.
  function scene(draw) {
    return ({g, width, height, progress, props, pulse, brand}) => {
      const scale = Math.min(width, height) / 1000;
      g.save();
      try {
        g.scale(scale, scale);
        draw(g, width / scale, height / scale, limit(progress), props, limit(Number(pulse) || 0), presetTheme(brand));
      } finally {
        g.restore();
      }
    };
  }
  function round(g, x, y, w, h, r, fill) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fillStyle = fill;
    g.fill();
  }
  function ramp(g, coords, stops) {
    const color = g.createLinearGradient(...coords);
    stops.forEach((v, i) => color.addColorStop(i / (stops.length - 1), v));
    return color;
  }
  const sticker = scene((g, w, h, t, {title, note, accent, transparent}, beat, theme) => {
    const {c, blend, bg, ink, label} = theme;
    const paper = c ? blend(bg, c.primary, .06) : '#f6f3e9';
    const lettering = c ? ink(c.foreground, paper) : '#121617';
    if (!transparent) {
      g.fillStyle = ramp(g, [0, 0, w, h], c ? [c.primary, blend(bg, c.secondary, .34)] : ['#44524a', '#0f1415']);
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff1e';
      for (let x = 16; x < w; x += 32)
        for (let y = 16; y < h; y += 32) g.fillRect(x, y, 3, 3);
    }
    const enter = ease(t / 0.27), leave = fade((t - 0.86) / 0.14);
    const s = Math.min(w / 1000, 1.42) * (transparent ? .91 : 1);
    const bump = 0.06 * Math.sin(t * 24) * Math.exp(-7 * t) + 0.022 * beat;
    const size = s * (0.64 + 0.36 * enter - 0.17 * leave + bump);
    g.translate(transparent ? w - 483 * s : w / 2,
                (transparent ? 310 * s : h / 2) - (1 - enter) * 146 - 220 * leave);
    g.scale(size, size);
    g.rotate((1 - enter) * 0.2 - 0.047 - 0.14 * leave);
    g.globalAlpha = (0.18 + 0.82 * fade(t / .105)) * (1 - leave);
    g.save();
    g.shadowColor = '#00000055';
    g.shadowBlur = g.getTransform().a * 38;
    g.shadowOffsetY = g.getTransform().a * 23;
    round(g, -406, -165, 812, 330, 43, accent);
    g.restore();
    round(g, -410, -180, 820, 330, 43, paper);
    round(g, -349, -130, 105 + beat * 55, 15, 9, accent);
    label(g, title, -351, note ? -36 : 0, 93, 695, lettering, 'left', 850);
    if (note) {
      g.setLineDash([8, 9]);
      g.strokeStyle = blend(paper, lettering, .32);
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(-349, 38); g.lineTo(349, 38); g.stroke();
      label(g, note, -348, 93, 41, 690, c ? ink(c.muted, paper) : '#3e4742', 'left', 520);
    }
    g.translate(285, -125);
    g.rotate(t * .5 + enter * .55);
    for (let i = 0; i < 4; i++) {
      round(g, -5, -40, 10, 80, 4, accent);
      g.rotate(tau / 8);
    }
  });

  const milestone = scene((g, w, h, t, {title, target, unit, accent, transparent}, beat, theme) => {
    const {c, bg, blend, ink, label} = theme;
    const paper = bg || '#f6f3e9';
    if (!transparent) { g.fillStyle = paper; g.fillRect(0, 0, w, h); }
    const reveal = ease(t / .21), growth = 1 - (1 - limit(t / .8)) ** 2.4;
    const value = Math.floor(target * growth);
    g.translate(w / 2, h / 2);
    g.scale(.94 + .06 * reveal, .94 + .06 * reveal);
    const base = c ? blend(bg, c.primary, .065) : transparent ? '#131720ec' : '#ffffffb8';
    round(g, -402, -402, 804, 804, 402, base);
    const fg = c ? ink(c.foreground, base) : transparent ? '#ffffff' : '#121617';
    const start = tau * .355, arc = tau * .79;
    for (let i = 0; i <= 100; i++) {
      const reached = i <= growth * 100;
      const length = (i % 10 === 0 ? 69 : 31) + (reached ? beat * 11 : 0);
      g.save(); g.rotate(start + arc * i / 100);
      round(g, 420 - length, -4, length, 8, 4, reached ? accent : fg + '39');
      g.restore();
    }
    g.beginPath(); g.arc(0, 0, 326, start, start + arc * growth);
    g.strokeStyle = accent; g.lineWidth = 6; g.stroke();
    const angle = start + arc * growth;
    round(g, Math.cos(angle) * 326 - 12, Math.sin(angle) * 326 - 12, 24, 24, 12, accent);
    label(g, title, 0, -148 + (1 - reveal) * 35, 52, 468, fg, 'center', 600);
    label(g, value.toLocaleString('en-US'), 0, 0, 177, 563, fg, 'center', 800);
    label(g, unit, 0, 143, 52, 402, fg, 'center', 550, false);
    g.globalAlpha = fade((t - .76) / .1);
    g.lineWidth = 16; g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-42, 304); g.lineTo(-9, 337); g.lineTo(45, 274); g.stroke();
  });

  const device = scene((g, w, h, t, {title, subtitle, accent, transparent}, beat, theme) => {
    const {c, bg, blend, ink, label} = theme;
    const wide = w > h * 1.18;
    if (!transparent) {
      g.fillStyle = ramp(g, [0, 0, w, h], c ? [bg, blend(bg, c.secondary, .08)] : ['#faf9f5', '#e8e8ec']);
      g.fillRect(0, 0, w, h);
      g.fillStyle = ramp(g, [0, h, w, 0], [accent + '09', '#ffffff00', accent + '33']);
      g.fillRect(0, 0, w, h);
    }
    const enter = ease(t / .31);
    const tx = wide ? w * .082 : w / 2, ty = wide ? h * .44 : h * .103;
    const align = wide ? 'left' : 'center', bound = w * (wide ? .42 : .84);
    g.save();
    g.translate(tx, ty + 37 * (1 - enter));
    g.globalAlpha = .24 + .76 * enter;
    const foreground = c ? ink(c.foreground, bg) : transparent ? '#ffffff' : '#121617';
    label(g, title, 0, 0, wide ? 125 : 96, bound, foreground, align, 840);
    label(g, subtitle, 0, wide ? 112 : 88, wide ? 48 : 39, bound, c ? ink(c.muted, bg) : foreground, align, 520);
    g.restore();
    g.translate(w * (wide ? .727 : .5), h * (wide ? .5 : .623) + 30 * (1 - enter));
    const zoom = Math.min(wide ? 1 : 1.31, h * (wide ? .001 : .00076)) * (.91 + .09 * enter);
    g.scale(zoom, zoom);
    g.rotate(-.129 + .25 * fade(t));
    const yaw = -.44 + .76 * fade(t);
    g.transform(Math.cos(yaw), Math.sin(yaw) * .09, 0, .995, 0, 0);
    g.save();
    g.shadowColor = c ? '#00000065' : '#0a092565';
    g.shadowOffsetX = 27 * g.getTransform().a;
    g.shadowOffsetY = 43 * g.getTransform().a;
    g.shadowBlur = 51 * g.getTransform().a;
    round(g, -208 - yaw * 39, -391, 416, 793, 60, '#32323c');
    g.restore();
    round(g, -212, -397, 424, 794, 61, ramp(g, [-212, -397, 212, 397],
      ['#686974', '#fbfbff', '#454855', '#14161e', '#c8c9d4']));
    round(g, -207, -392, 414, 784, 57, '#0b0b10');
    round(g, -194, -379, 388, 758, 47, ramp(g, [-190, -374, 132, 379], c ? [accent, blend(c.primary, '#000000', .47), blend(c.primary, '#000000', .88)] : [accent, '#151235', '#050613']));
    g.clip();
    // Layered animated contour lines on the screen follow cue energy.
    for (let i = 0; i < 44; i++) {
      g.beginPath();
      for (let j = -194; j <= 200; j += 4) {
        const y = (80 + 18 * beat) * Math.sin(j / 111 + t * 6 + i * .061) + 4 * i - 65;
        g.lineTo(j, y);
      }
      g.strokeStyle = ramp(g, [-180, 0, 180, 0], [c ? c.secondary + 'aa' : '#a7dfffaa', '#ffffffef', accent]);
      g.lineWidth = 1.6; g.stroke();
    }
    round(g, -55, -362, 110, 29, 16, '#090912');
    const pos = -153 + 306 * t;
    for (let i = 0; i < 4; i++) round(g, -153 + 78 * i, 254, 72, 41, 9, i <= 4*t ? accent : '#ffffff50');
    round(g, pos - 2, 241, 4, 66, 2, '#ffffff');
    round(g, -60, 351, 120, 5, 3, '#ffffffdd');
    const gleam = -490 + fade(t) * 980;
    g.fillStyle = ramp(g, [gleam-165,-80,gleam+145,120], ['#ffffff00','#ffffff1f','#ffffff00']);
    g.fillRect(-200,-390,400,780);
  });

  return {overlaySticker: sticker, milestoneStream: milestone, deviceShowcase: device};
})();
