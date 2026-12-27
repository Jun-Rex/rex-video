# 离线三维镜头

Agent 根据一句话写一个独立模块。运行器在本机浏览器读它，按帧调用动作函数，直接把画面送进 FFmpeg。[最小示例](demo.mjs) 是一个摆锤。模型形状和轨迹由场景代码决定。记录中的 `elapsed` 从启动命令算起，不包括理解提示词和写场景。

## 运行

从引擎根目录执行。依赖见[环境与重建](../README.md#环境与重建)。需要现成的 Node、Playwright、Chromium、FFmpeg 和 ffprobe。早期原型实测为 Node 22.22.1、Playwright 1.65.0、Chromium 153.0.8010.12、FFmpeg 9.0.1 和 Apple Metal。移机带上引擎目录，设置 BRUSH 指向本地画笔。若本机已经能从当前项目加载 Playwright 及其浏览器，省略下面第一行。否则可分别将 `PLAYWRIGHT_PATH` 和 `CHROME_PATH` 设为本机 Playwright 模块目录及 Chromium 可执行文件，`TMPDIR_VFX` 可指向已存在的临时目录。

```bash
export PLAYWRIGHT_PATH="$BRUSH/node_modules/playwright-core"
node studio/render.mjs studio/demo.mjs --prompt '铜框内的瓷球缓缓摆动' --frames 0,135,269,0 --out renders/demo-sample
node studio/render.mjs studio/demo.mjs --prompt '铜框内的瓷球缓缓摆动' --out renders/demo-film
```

每次选一个全新的输出目录。默认竖屏 1080×1920，30 fps，9 秒，种子 73。支持 `--wide`、`--fps 24`、`--seconds 8`、`--seed 15`，总帧数须为正整数。可用 `--audio 自有音效.wav` 指定普通本地 WAV，短音轨补静音，长音轨截到片尾，输出 AAC 48 kHz。未给音轨时输出静音画面。带 `--frames` 只保存指定帧 JPG，重复编号时会比较图像摘要。

`job.json` 记录输入、参数与源码指纹。程序在新目录里保留当次 `scene.mjs`，音频只记摘要。查看 `run.jsonl` 里的实测时间、设备、每秒抽样摘要、流信息及异常。完整导出并通过规格检查后生成 `film.mp4`。失败可能保留 `incomplete.mp4`。有文件不等于验收通过。

渲染器采用离线浏览器上下文，只提供该场景和明确列出的模块，没有监听端口。场景代码在浏览器内执行，禁止引入其他本地文件、远程资源和动态脚本。只运行自己检查过的本地代码。用户授权的音频只交给本机 FFmpeg。运行器不会执行提示词、下载工具或访问模型。

## 场景接口

```js
export const style = {lighting:'golden-backlight',background:'#071830'};
export default function build({box,pbr,view,smooth}) {
  const tile=box([1.4,1.4,.3],pbr('copper'),[0,0,0],undefined,.06);
  return ({t,u,f})=>{
    tile.rotation.y=Math.PI*smooth(.15,.85,u);
    view({az:18-36*u,dist:6,elev:12});
  };
}
```

- `build(k)` 每次任务调用一次，可异步。返回函数接收 `{t,u,f}`，依次为秒数、进度和帧号。首帧为 0，末帧为总帧数减一，`t=f/30`，`u=t/seconds`。每帧按绝对时间计算位姿。不要逐帧累加、读取墙钟或使用非确定的随机数。
- `k` 提供 `T`（Three.js r186）、`scene, camera, renderer, rig`，以及 `prompt, width, height, fps, seconds, seed`。右手系，Y 向上，默认相机在正 Z 一侧。把主体放在原点附近，宽度约 3 个单位。默认会缓慢推进并环绕。需要自定运镜，就在动作函数里调用 `view({az,elev,dist,target:[0,0,0],fov,roll,screen:[540,960]})`，角度单位为度。也能直接设置相机。可用 `cam.orbit(lens,{dur:seconds,deg:32})` 先构造函数，在动作里执行 `view(move(t))`。
- `group(at,parent)`、`mesh(geometry,material,at,parent)`、`box([宽,高,深],m,at,parent,圆角半径)`、`ball(半径,m,at,parent)`、`ring(大半径,管半径,m,at,parent)`、`cylinder(底半径,高,m,at,parent,顶半径)`、`tube(坐标数组,半径,m,at,parent,是否闭合)` 直接加入场景，返回 Three.js 对象。默认 `at=[0,0,0]`、`parent=scene`。圆环平放在 XY 平面，圆柱沿 Y 轴。材质可用颜色、Three.js 材质或 `pbr('gold',{roughness:.26})`。大量同材质物体请共用材质和几何，必要时使用 `T.InstancedMesh`。
- 可选的模块导出 `style` 传入 `lighting`、`background`、`target`、`radius`、`exposure`、`envIntensity`、`shadows` 等。默认三点布光与室内环境反射。常用 `studio-3pt`、`neon-wet-noir`、`golden-backlight`，`lighting:false` 适合自建灯光。详细 [布光和材质预设](../vendor/motlab/lookdev3d.js)。
- `random(i)` 按整数编号给固定随机值，`lerp(a,b,u)` 插值，`seg(t,a,b)` 截取归一进度，`smooth(a,b,t)` 缓入缓出，另有 `E, spring, clamp, TAU`。见 [运动曲线](../vendor/motion-pack/ease.js) 和 [运镜](../vendor/motion-pack/cam3d.js)。
- 代码保留 [Three.js](../vendor/three/LICENSE)、[motlab](../vendor/motlab/LICENSE-MIT)、[motion-pack](../vendor/motion-pack/LICENSE) 各自许可，使用自带的源码和程序几何，不附带外部音视频。
