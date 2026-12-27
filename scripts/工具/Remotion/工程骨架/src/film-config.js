// 本期全片的设置。新工程.py 建工程时填好时长；配音、垫乐放进 public/audio/ 后把对应开关打开。
export const FILM = {
  seconds: DURATION, // 全片秒数，按实录时间线填写
  fps: 24,
  ending: ENDING, // 仅启用时使用片尾预留的三秒
  voice: false, // public/audio/配音.wav
  bgm: false, // public/audio/垫乐.wav（已压到约 -32 LUFS）
  captions: true, // src/data/captions.json（字幕切条.py 出的 字幕.json）
};
