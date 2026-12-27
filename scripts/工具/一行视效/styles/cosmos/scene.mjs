// Rex Video · cosmos. Solar colours and apparent scale are art-directed.
// Includes adapted orbit integration and orbital speed from Marco Pragliola
// (c) 2026, MIT, see LICENSE.black-hole. No third-party sky textures.
// Injected psrdnoise2 by S. Gustavson and I. McEwan, MIT, see LICENSE.psrdnoise.
export const style = {lighting:false,shadows:false};

export function describe(prompt='') {
  return {
    palette:/蓝|青|冰/.test(prompt)?'冰蓝':/紫|红|粉/.test(prompt)?'紫红':'橙金',
    orbit:/向左|往左|左转|左绕/.test(prompt)?'向左':'向右',
    move:/拉远|远离|后退|退出/.test(prompt)?'拉远':/俯冲|冲向|冲近|靠近|逼近|推进/.test(prompt)?'俯冲':'掠过'
  };
}

const vertexShader = `
varying vec2 st;
void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}
`;

const noise = `
//
// psrdnoise2.glsl
//
// Authors: Stefan Gustavson (stefan.gustavson@gmail.com)
// and Ian McEwan (ijm567@gmail.com)
// Version 2021-12-02, published under the MIT license (see below)
//
// Copyright (c) 2021 Stefan Gustavson and Ian McEwan.
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the "Software"),
// to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense,
// and/or sell copies of the Software, and to permit persons to whom the
// Software is furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
// THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
// FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
// DEALINGS IN THE SOFTWARE.
//

//
// Periodic (tiling) 2-D simplex noise (hexagonal lattice gradient noise)
// with rotating gradients and analytic derivatives.
//
// This is (yet) another variation on simplex noise. Unlike previous
// implementations, the grid is axis-aligned and slightly stretched in
// the y direction to permit rectangular tiling.
// The noise pattern can be made to tile seamlessly to any integer period
// in x and any even integer period in y. Odd periods may be specified
// for y, but then the actual tiling period will be twice that number.
//
// The rotating gradients give the appearance of a swirling motion, and
// can serve a similar purpose for animation as motion along z in 3-D
// noise. The rotating gradients in conjunction with the analytic
// derivatives allow for "flow noise" effects as presented by Ken
// Perlin and Fabrice Neyret.
//


//
// 2-D tiling simplex noise with rotating gradients and analytical derivative.
// "vec2 x" is the point (x,y) to evaluate,
// "vec2 period" is the desired periods along x and y, and
// "float alpha" is the rotation (in radians) for the swirling gradients.
// The "float" return value is the noise value, and
// the "out vec2 gradient" argument returns the x,y partial derivatives.
//
// Setting either period to 0.0 or a negative value will skip the wrapping
// along that dimension. Setting both periods to 0.0 makes the function
// execute about 15% faster.
//
// Not using the return value for the gradient will make the compiler
// eliminate the code for computing it. This speeds up the function
// by 10-15%.
//
// The rotation by alpha uses one single addition. Unlike the 3-D version
// of psrdnoise(), setting alpha == 0.0 gives no speedup.
//
float psrdnoise(vec2 x, vec2 period, float alpha, out vec2 gradient) {

	// Transform to simplex space (axis-aligned hexagonal grid)
	vec2 uv = vec2(x.x + x.y*0.5, x.y);

	// Determine which simplex we're in, with i0 being the "base"
	vec2 i0 = floor(uv);
	vec2 f0 = fract(uv);
	// o1 is the offset in simplex space to the second corner
	float cmp = step(f0.y, f0.x);
	vec2 o1 = vec2(cmp, 1.0-cmp);

	// Enumerate the remaining simplex corners
	vec2 i1 = i0 + o1;
	vec2 i2 = i0 + vec2(1.0, 1.0);

	// Transform corners back to texture space
	vec2 v0 = vec2(i0.x - i0.y * 0.5, i0.y);
	vec2 v1 = vec2(v0.x + o1.x - o1.y * 0.5, v0.y + o1.y);
	vec2 v2 = vec2(v0.x + 0.5, v0.y + 1.0);

	// Compute vectors from v to each of the simplex corners
	vec2 x0 = x - v0;
	vec2 x1 = x - v1;
	vec2 x2 = x - v2;

	vec3 iu, iv;
	vec3 xw, yw;

	// Wrap to periods, if desired
	if(any(greaterThan(period, vec2(0.0)))) {
		xw = vec3(v0.x, v1.x, v2.x);
		yw = vec3(v0.y, v1.y, v2.y);
		if(period.x > 0.0)
			xw = mod(vec3(v0.x, v1.x, v2.x), period.x);
		if(period.y > 0.0)
			yw = mod(vec3(v0.y, v1.y, v2.y), period.y);
		// Transform back to simplex space and fix rounding errors
		iu = floor(xw + 0.5*yw + 0.5);
		iv = floor(yw + 0.5);
	} else { // Shortcut if neither x nor y periods are specified
		iu = vec3(i0.x, i1.x, i2.x);
		iv = vec3(i0.y, i1.y, i2.y);
	}

	// Compute one pseudo-random hash value for each corner
	vec3 hash = mod(iu, 289.0);
	hash = mod((hash*51.0 + 2.0)*hash + iv, 289.0);
	hash = mod((hash*34.0 + 10.0)*hash, 289.0);

	// Pick a pseudo-random angle and add the desired rotation
	vec3 psi = hash * 0.07482 + alpha;
	vec3 gx = cos(psi);
	vec3 gy = sin(psi);

	// Reorganize for dot products below
	vec2 g0 = vec2(gx.x,gy.x);
	vec2 g1 = vec2(gx.y,gy.y);
	vec2 g2 = vec2(gx.z,gy.z);

	// Radial decay with distance from each simplex corner
	vec3 w = 0.8 - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2));
	w = max(w, 0.0);
	vec3 w2 = w * w;
	vec3 w4 = w2 * w2;

	// The value of the linear ramp from each of the corners
	vec3 gdotx = vec3(dot(g0, x0), dot(g1, x1), dot(g2, x2));

	// Multiply by the radial decay and sum up the noise value
	float n = dot(w4, gdotx);

	// Compute the first order partial derivatives
	vec3 w3 = w2 * w;
	vec3 dw = -8.0 * w3 * gdotx;
	vec2 dn0 = w4.x * g0 + dw.x * x0;
	vec2 dn1 = w4.y * g1 + dw.y * x1;
	vec2 dn2 = w4.z * g2 + dw.z * x2;
	gradient = 10.9 * (dn0 + dn1 + dn2);

	// Scale the return value to fit nicely into the range [-1,1]
	return 10.9 * n;
}

float flow(vec2 p, float loops,float a) {
  vec2 grad;
  return psrdnoise(p,vec2(loops,0.),a,grad);
}
`;

const skyShader = noise+`
uniform float seed;
varying vec2 st;
// Procedural galactic dust and a multi-scale star catalogue, in equirectangular coordinates.
vec3 hash(vec2 c) {
  vec3 q=fract(vec3(c.x,c.y,c.y)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.xxy+q.yzz)*q.zyx);
}
vec3 stars(vec2 uv,float cells,float cutoff,float brightness) {
  vec2 p=uv*vec2(cells,.5*cells);
  vec2 key=floor(p);
  vec3 rng=hash(key+seed);
  vec2 d=fract(p)-(.18+.64*rng.xy);
  float v=smoothstep(cutoff,1.,rng.z);
  float r=length(d)*4096./cells;
  float core=exp(-r*r/(1.+v*.45));
  float haze=.035*exp(-.4*r);
  vec3 hue=mix(vec3(.42,.65,1.),vec3(1.,.67,.4),rng.x);
  return v*v*brightness*(haze+core)*hue;
}
void main(){
  vec2 uv=st;
  uv.x+=seed*.02;
  vec2 q=uv*vec2(5.,4.);
  float lane=uv.y-.53-.115*sin(6.2831853*(uv.x+.11));
  float a=flow(q,5.,0.);
  float b=flow(q*3.,15.,0.);
  lane+=.035*a+.026*b;
  float fog=0.;
  for (int i=0;i<6;i++) {
    float f=exp2(float(i));
    fog+=flow((q*6.+.9*vec2(a,b))*f,30.*f,1.2)/pow(f,.76);
  }
  float band=exp(-abs(lane)*20.)*exp(1.56*fog+1.6*a);
  float dust=smoothstep(-.4,1.,b+.5*fog);
  vec3 col=vec3(.00052,.00085,.0024)+vec3(.001,.002,.005)*(.5+.5*b);
  col+=.065*band*mix(vec3(.15,.43,.91),vec3(.85,.49,.35),dust);
  col+=(.34+.8*band)*(stars(uv,840.,.941,.86)+stars(uv,310.,.91,2.)+stars(uv,84.,.86,6.2));
  gl_FragColor=vec4(col,1.);
}
`;

const orbitShader = noise+`
uniform vec3 uCam, uFwd, uRight, uUp, uCold, uHot;
uniform vec2 uRes, centre;
uniform float uTime, seed;
uniform sampler2D atlas;
const float R_IN=3.04, R_OUT=15., R_FAR=85.;
const int MAX_STEPS=80;
const float TWO_PI_BH=6.28318530718;

vec4 shadeDisk(vec3 p,vec3 vel) {
  float r=length(p.xz);
  if(r<R_IN||r>R_OUT)return vec4(0.);
  // Circular velocity and observed intensity adapted from Pragliola's shadeDisk.
  float beta=min(sqrt(.5/max(r-1.,.05)),.95);
  vec3 tang=normalize(vec3(-p.z,0.,p.x));
  float gamma=inversesqrt(1.-beta*beta);
  float doppler=1./(gamma*(1.+beta*dot(tang,vel)));
  float g=doppler*sqrt(1.-1./r);
  float omega=sqrt(.5/(r*r*r));
  float phi=(atan(p.z,p.x)-omega*(uTime*4.+11.))/TWO_PI_BH+seed*.02;
  float altitude=log(r/R_IN);
  float shear=phi+.56*altitude;
  float f1=flow(vec2(6.*shear,9.*altitude),6.,.62*uTime);
  float f2=flow(vec2(12.*shear,38.*altitude+.42*f1),12.,.46*uTime);
  float f3=flow(vec2(24.*shear,95.*altitude+f2),24.,.37*uTime);
  float f4=flow(vec2(58.*shear,205.*altitude+1.23*f2),58.,.27*uTime);
  float clumps=flow(vec2(32.*shear+f2,26.*altitude+.36*f1),32.,.52*uTime);
  float strands=exp(.81*f1+.92*f2+.45*f3+.125*f4+.49*clumps);
  float profile=pow(R_IN/r,2.4)*smoothstep(0.,.2,r-R_IN);
  float edge=smoothstep(R_IN,R_IN+.28,r)*(1.-smoothstep(8.,R_OUT,r));
  float energy=profile*pow(g,2.3)*strands;
  vec3 colour=mix(uCold,uHot,clamp(.1+1.03*energy+.25*(g-.7),0.,1.));
  colour+=vec3(.22,.26,.34)*smoothstep(.63,2.,energy);
  float alpha=edge*min(.96,(.55+.49*strands));
  return vec4(colour*energy*6.8,alpha);
}

vec3 trace(vec2 q){
  vec3 vel=normalize(uFwd+.72*(q.x*uRight+q.y*uUp));
  vec3 col=vec3(0.);
  float trans=1.;
  bool escaped=false;
  float r0=length(uCam);
  vec3 e1=uCam/r0;
  float h=length(cross(uCam,vel));
  if (h < 1e-4) {
    escaped=dot(uCam,vel)>0.;
  } else {
    vec3 e2=normalize(vel-dot(vel,e1)*e1);
    float u=1./r0, w=-dot(vel,e1)/h;
    const float dphi=.134, cd=cos(dphi), sd=sin(dphi);
    float c=1.,s=0.,last=e1.y;
    // Schwarzschild RK4 orbit stepping adapted from index.html at 3f11f729.
    for(int i=0;i<MAX_STEPS;i++){
      float k1u = w,              k1w = -u + 1.5 * u * u;
      float u2 = u + .5 * dphi * k1u, w2 = w + .5 * dphi * k1w;
      float k2u = w2,             k2w = -u2 + 1.5 * u2 * u2;
      float u3 = u + .5 * dphi * k2u, w3 = w + .5 * dphi * k2w;
      float k3u = w3,             k3w = -u3 + 1.5 * u3 * u3;
      float u4 = u + dphi * k3u,  w4 = w + dphi * k3w;
      float k4u = w4,             k4w = -u4 + 1.5 * u4 * u4;
      float un = u + dphi / 6. * (k1u + 2. * k2u + 2. * k3u + k4u);
      float wn = w + dphi / 6. * (k1w + 2. * k2w + 2. * k3w + k4w);

      if(!(un<1.))break;
      float cn=c*cd-s*sd,sn=s*cd+c*sd;
      float nextY=cn*e1.y+sn*e2.y;
      // Intersect using angular basis before dividing by inverse radius.
      if(last*nextY<0.){
        float t=last/(last-nextY);
        float uc=mix(u,un,t);
        if(uc>1./R_OUT&&uc<1./R_IN){
          vec2 basis=normalize(mix(vec2(c,s),vec2(cn,sn),t));
          vec3 er=e1*basis.x+e2*basis.y;
          vec3 et=-e1*basis.y+e2*basis.x;
          vec4 disk=shadeDisk(er/uc,normalize(uc*et-mix(w,wn,t)*er));
          col+=trans*disk.rgb*disk.a;
          trans*=1.-disk.a;
          if(trans<.013)break;
        }
      }
      u=un;w=wn;c=cn;s=sn;last=nextY;
      if(u<1./R_FAR&&w<0.){
        vel=normalize(-w*(c*e1+s*e2)+u*(-s*e1+c*e2));
        escaped=true;
        break;
      }
    }
  }
  // Higher-order images are angularly undersampled. Filter sky only near the critical ring.
  float impact=h*inversesqrt(1.-h*h/(r0*r0*r0));
  float distanceToRing=abs(impact-2.598076);
  if(escaped){
    vec2 uv=vec2(atan(vel.x,-vel.z)/TWO_PI_BH+.5,acos(clamp(vel.y,-1.,1.))/3.14159265);
    float lod=clamp(-log2(.72*distanceToRing+.018)+.18,0.,4.);
    col+=trans*textureLod(atlas,uv,lod).rgb;
  }
  return col;
}

void main(){
  float res=min(uRes.x,uRes.y);
  vec2 q=(gl_FragCoord.xy-.5*uRes)/res-centre;
  vec3 ray=normalize(uFwd+.72*(q.x*uRight+q.y*uUp));
  float h=length(cross(uCam,ray));
  float r=length(uCam);
  float b=h*inversesqrt(1.-h*h/(r*r*r));
  // Subpixel integration at the critical curve avoids isolated flickering pixels.
  int N=abs(b-2.598076)<.14?8:1;
  vec3 sum=vec3(0.);
  for(int j=0;j<8;j++){
    if(j>=N)break;
    float i=float(j);
    vec2 jitter=(vec2(i,mod(3.*i,8.))-3.5)/8.;
    sum+=trace(q+(N==1?vec2(0.):jitter/res));
  }
  gl_FragColor=vec4(sum/float(N),1.);
}
`;

// Nine samples on each axis at half resolution for a soft optical halo.
const blurShader=`
uniform sampler2D inputMap;
uniform vec2 pixel;
varying vec2 st;
void main() {
  vec3 c=texture2D(inputMap,st).rgb*.2;
  for(int i=1;i<=4;i++){
    vec2 d=pixel*float(i);
    float w=float(5-i)/25.;
    c+=(texture2D(inputMap,st+d).rgb+texture2D(inputMap,st-d).rgb)*w;
  }
  gl_FragColor=vec4(c,1.);
}
`;
const finishShader=`
uniform sampler2D plate, soft, broad;
varying vec2 st;
void main(){
  vec3 c=texture2D(plate,st).rgb+.28*texture2D(soft,st).rgb+.23*texture2D(broad,st).rgb;
  vec2 edge=st-.5;
  c*=1.12-.85*dot(edge,edge);
  c=c/(1.+c);
  gl_FragColor=vec4(pow(c,vec3(.45454545)),1.);
}
`;

export default function build({T,width,height,seconds,seed,prompt,scene,camera,renderer}) {
  const {palette,orbit,move}=describe(prompt);
  const colours={
    '橙金':[[1,.15,.016],[1,.76,.42]],
    '紫红':[[.58,.025,.48],[1,.45,.78]],
    '冰蓝':[[.03,.28,1],[.5,.96,1]]
  }[palette];
  const {sin,cos,PI}=Math;
  const shader=(fragmentShader,bindings)=>new T.ShaderMaterial({
    vertexShader,fragmentShader,depthWrite:false,depthTest:false,
    uniforms:Object.fromEntries(Object.entries(bindings).map(([k,value])=>[k,{value}]))
  });
  const plane=new T.PlaneGeometry(2,2);
  const surface=(w,h,config={})=>new T.WebGLRenderTarget(w,h,{
    type:T.HalfFloatType,depthBuffer:false,stencilBuffer:false,...config
  });
  const buffer=surface(width,height);
  const stars=surface(4096,2048,{wrapS:T.RepeatWrapping,generateMipmaps:true,minFilter:T.LinearMipMapLinearFilter});
  const stage=new T.Scene();
  const atlas=shader(skyShader,{seed});
  const quad=new T.Mesh(plane,atlas);
  quad.frustumCulled=false;
  stage.add(quad);
  function draw(program,output){
    quad.material=program;
    renderer.setRenderTarget(output);
    renderer.render(stage,camera);
    renderer.setRenderTarget(null);
  }
  draw(atlas,stars);
  atlas.dispose();
  const eye=new T.Vector3(),fwd=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3();
  const centre=new T.Vector2();
  const rays=shader(orbitShader,{
    uCam:eye,uFwd:fwd,uRight:right,uUp:up,uRes:new T.Vector2(width,height),
    uTime:0,centre,atlas:stars.texture,seed,
    uCold:new T.Vector3(...colours[0]),uHot:new T.Vector3(...colours[1])
  });
  const passes=[];
  function blur(input,divisor,radius){
    const w=Math.round(width/divisor),h=Math.round(height/divisor);
    const tmp=surface(w,h),output=surface(w,h);
    passes.push([shader(blurShader,{inputMap:input.texture,pixel:new T.Vector2(radius/w,0)}),tmp]);
    passes.push([shader(blurShader,{inputMap:tmp.texture,pixel:new T.Vector2(0,radius/h)}),output]);
    return output;
  }
  const soft=blur(buffer,2,1.15),broad=blur(soft,7,2.25);
  const finish=new T.Mesh(plane,shader(finishShader,{plate:buffer.texture,soft:soft.texture,broad:broad.texture}));
  finish.frustumCulled=false;
  scene.add(finish);
  return ({t,u})=>{
    const dir=orbit==='向右'?1:-1;
    const ease=.5-.5*cos(PI*u);
    const mid=sin(PI*u);
    const az=dir*(u*.75+ease*.87-.42);
    const path=move==='拉远'?1-ease:move==='俯冲'?ease:mid;
    const dist=32.-path*19.;
    const elevation=.38-.32*path+.026*sin(PI*2.*u);
    const roll=dir*(.39-.69*ease);
    const R=dist*cos(elevation);
    eye.set(R*sin(az),dist*sin(elevation),R*cos(az));
    fwd.copy(eye).normalize().negate();
    right.set(cos(az),0,-sin(az)).applyAxisAngle(fwd,roll);
    up.crossVectors(right,fwd);
    centre.set(dir*.064*cos(PI*u),.03*cos(2.*PI*u));
    rays.uniforms.uTime.value=t;
    draw(rays,buffer);
    for(const pass of passes)draw(...pass);
  };
}
