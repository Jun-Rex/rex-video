// 本期 Remotion 工程的设置。浏览器用本机现成的无界面 Chrome（Playwright 自带那份），不让 Remotion 自己下载。
// 宿主机或别的机器渲染时，用环境变量 REMOTION_CHROME 指到那台机器上的浏览器。
const { Config } = require('@remotion/cli/config');
const fs = require('fs');
const os = require('os');

Config.setEntryPoint('./src/index.jsx');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setCodec('h264');
Config.setColorSpace('bt709');
Config.setCrf(18);
Config.setOverwriteOutput(false);
// 装了几版就用最新那版，旧版文件坏了也不挡路。
const cache = `${os.homedir()}/Library/Caches/ms-playwright`;
const shells = fs.existsSync(cache) ? fs.readdirSync(cache).filter(n => n.startsWith('chromium_headless_shell-')).sort() : [];
const chrome = process.env.REMOTION_CHROME || `${cache}/${shells.at(-1)}/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
if (fs.existsSync(chrome)) Config.setBrowserExecutable(chrome);
Config.setChromiumOpenGlRenderer('angle');
