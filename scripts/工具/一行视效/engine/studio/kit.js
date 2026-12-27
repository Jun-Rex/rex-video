import * as T from 'three';
import {RoomEnvironment} from '../vendor/three/RoomEnvironment.js';
import {RoundedBoxGeometry} from '../vendor/three/RoundedBoxGeometry.js';
import {setupLightingRig, pbrMaterial, PBR_PRESETS, LIGHTING_PRESETS} from '../vendor/motlab/lookdev3d.js';
import * as cam from '../vendor/motion-pack/cam3d.js';
import {E, lerp, seg, sstep as smooth, mulberry32, spring, clamp, TAU} from '../vendor/motion-pack/ease.js';

export async function boot(spec) {
  const {width, height, seconds, fps, seed} = spec;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(40, width / height, .03, 500);
  const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setSize(width, height, false);
  document.body.appendChild(renderer.domElement);

  const {default: build, style = {}} = await import('./scene.mjs');
  const {lighting = 'studio-3pt', shadows = true, ...overrides} = style;
  if (!(lighting in LIGHTING_PRESETS) && lighting !== false) throw Error('Unknown lighting: '+lighting);
  const rig = lighting === false ? null : setupLightingRig(T, scene, renderer, lighting, {
    RoomEnvironment, radius:3, target:[0,0,0], fog:false,
    shadowMapSize:1024, shadowNormalBias:.006, ...overrides
  });
  if (!rig && overrides.background != null) scene.background = new T.Color(overrides.background);
  renderer.shadowMap.enabled = shadows;
  const lens = {az:0, elev:12, dist:10, target:[0,0,0], fov:40, near:.03, far:500,
    screen:[540,540*height/width], shake:[0,0], roll:0, punch:0};
  const view = (opts={}) => cam.applyToThree(T, camera, {...lens, ...opts}, width, height, width/1080);
  const drift = cam.orbit(cam.pushIn(lens, {dur:seconds, ratio:.965}), {dur:seconds, deg:8});
  const pbr = (preset='painted-metal', opts={}) => {
    if (!(preset in PBR_PRESETS)) throw Error('Unknown PBR preset: '+preset);
    return pbrMaterial(T, preset, {textureSize:128, seed, ...opts});
  };
  function place(obj, at=[0,0,0], parent=scene){
    obj.position.set(...at);
    parent.add(obj);
    return obj;
  }
  function mesh(geometry, material, at, parent) {
    const m = material?.isMaterial ? material : new T.MeshStandardMaterial({color:material});
    const obj = new T.Mesh(geometry,m);
    obj.castShadow = obj.receiveShadow = !m.transparent;
    return place(obj, at, parent);
  }
  const group = (at,parent) => place(new T.Group(),at,parent);
  const box = ([x,y,z],m,at,parent,r=0) => mesh(r>0 ? new RoundedBoxGeometry(x,y,z,3,r) : new T.BoxGeometry(x,y,z),m,at,parent);
  const ball = (r,m,at,parent) => mesh(new T.SphereGeometry(r,48,32),m,at,parent);
  const ring = (r,w,m,at,parent) => mesh(new T.TorusGeometry(r,w,12,96),m,at,parent);
  const cylinder = (r,h,m,at,parent,top=r) => mesh(new T.CylinderGeometry(top,r,h,48),m,at,parent);
  function tube(points,r,m,at,parent,closed=false){
    const path=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)),closed);
    return mesh(new T.TubeGeometry(path,Math.max(32,points.length*4),r,10,closed),m,at,parent);
  }
  const random = index => mulberry32((seed+Math.imul(index,0x9e3779b1))>>>0)();
  view(drift(0));
  const animate = await build({...spec, T, scene, camera, renderer, rig, view, lens, cam, group, mesh,
    box, ball, ring, cylinder, tube, pbr, random, lerp, seg, smooth, E, spring, clamp, TAU});
  if(typeof animate!=='function')throw Error('build(kit) must return a function of {t,u,f}');
  const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
  window.frame = async (f) => {
    const t=f/fps;
    view(drift(t));
    await animate({t, u:t/seconds, f});
    renderer.render(scene, camera);
    if (gl.isContextLost()) throw Error('WebGL context lost');
    const jpg=renderer.domElement.toDataURL('image/jpeg',.978);
    const {calls, triangles}=renderer.info.render;
    return {jpg:jpg.split(',')[1],calls,triangles};
  };
  return {three:T.REVISION, renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'WebGL2'};
}
