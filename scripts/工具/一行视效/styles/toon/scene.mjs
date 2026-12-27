// Star-lamp. Original procedural performance. See SOURCES.json and LICENSE-* for upstream components.
export const style={lighting:false,shadows:true};
const paints={橙:0xff8b2d,红:0xf84f45,黄:0xffc62c,绿:0x3cdeaa,蓝:0x429cfa,粉:0xff8ca8,紫:0xa588fa,白:0xfff5d9};
export function describe(prompt='',seconds=8){
  const s=String(prompt).normalize('NFKC').replace(/\s+/g,'');
  const wave=/挥手|挥挥|招手|招招手|打招呼|问好|再见|拜拜/.test(s);
  const bow=/鞠躬|谢幕|弯腰致谢/.test(s);
  const catchStar=/(?:接|捧|抓|抱|摘|追)[^，。]{0,9}星|(?:星星|流星|星光).{0,9}(?:接|捧|抓|抱|摘)/.test(s);
  if(s&&!wave&&!bow&&!catchStar&&!/星灯机器人|流星|星星/.test(s))throw Error('请指定机器人及接星、挥手或鞠躬动作');
  if(/(?:不|别|不要)(?:用|做|让它)?(?:挥|鞠|接|抱|戴|跳)|鞠躬.{0,6}(?:再|之后|然后|后)挥/.test(s))throw Error('请直接指定动作。组合顺序只支持先挥手再鞠躬');
  if(catchStar&&(wave||bow))throw Error('请将接星与挥手或鞠躬拆成两镜');
  if(/变身|跑步|跳舞|翻跟头|空翻|起飞|变形|踢球|走路|行走|打斗|接住.{0,4}(?:球|花|月亮)|(?:两|[2-9]|[二三四五六七八九])[台个只架](?:卡通|小)*机器人/.test(s))throw Error('仅支持单个小机器人接星、挥手或鞠躬');
  const action=wave&&bow?'wave-bow':wave?'wave':bow?'bow':'catch';
  const day=/白天|白日|晴天|日间|清晨|阳光|上午|午后|正午/.test(s);
  const night=/月夜|暮色|傍晚|星空|夜|月光|月亮/.test(s);
  const clothing=s.replace(/[橙红黄绿蓝粉紫白]色(?:的)?(?:草地|天空|云|云朵|山坡|树林|花朵|星星|流星|星光|围巾|耳朵|月亮|天线)/g,'');
  const color=s.match(/([橙红黄绿蓝粉紫白])色?(?:的)?(?:卡通|迷你|小|兔耳|天线|玩具|外壳|软萌|可爱|色的)*机器人/)?.[1]
    ||clothing.match(/([橙红黄绿蓝粉紫白])色|薄荷(绿)|天(蓝)|奶(白)/)?.[0].replace(/色|薄荷|天|奶/g,'')||'橙';
  const ears=/兔耳|长耳朵|兔子耳/.test(s);
  return {action,color,head:ears?'bunny':'aerial',sky:night||(!day&&action==='catch')?'night':'day',
    cues:action==='catch'?{launch:seconds/2-.39,catch:seconds/2,land:seconds/2+.39}:
      {...(wave?{wave:+(seconds*.19).toFixed(3)}:{}),...(bow?{bow:+(seconds*(wave?.72:.54)).toFixed(3)}:{})}};
}

// Mark contact at the physical catch and footfall. Other cues track the expression holds.
export function events(prompt='',seconds=8){
  const {action,cues}=describe(prompt,seconds);
  const beats=action==='catch'?[[.127*seconds,'发现'],[cues.launch,'起跳'],[cues.catch,'接星'],[cues.land,'落地'],[.816*seconds,'微笑']]:
    [...(cues.wave?[[cues.wave,'挥手']]:[]),...(cues.bow?[[cues.bow,'鞠躬']]:[]),[.921*seconds,'回望']];
  const ms=n=>+n.toFixed(3);
  return beats.map(([start,label],i)=>({start:ms(start),end:ms(beats[i+1]?.[0]??seconds),label}));
}

export default function build(k){
  const {T,scene,renderer,view,mesh,group,box,tube,random:r,smooth:S,TAU,clamp,lerp:L,width,height,prompt,seconds}=k;
  const {action,color,sky,head:top}=describe(prompt,seconds);
  const night=sky==='night', bunny=top==='bunny', launch=action==='catch', wave=action.startsWith('wave'), bow=action.endsWith('bow'), wide=width>height;
  const {sin,cos,PI,sqrt,exp}=Math, V=(...v)=>new T.Vector3(...v), up=V(0,1,0);
  const paint=paints[color], ivory=0xfff1d8, dark=0x243249, accent=['红','粉','橙'].includes(color)?0x14b5b7:0xff574a;
  // Three.js MeshToonMaterial requires nearest sampling. Two pale highlights and a blue shadow.
  const ramp=new T.DataTexture(new Uint8Array([10,20,50,144,187,240]),6,1,T.RedFormat);
  ramp.magFilter=ramp.minFilter=T.NearestFilter;ramp.needsUpdate=true;
  const cache=new Map(), toon=c=>{
    if(c.isMaterial)return c;
    if(!cache.has(c))cache.set(c,new T.MeshToonMaterial({color:c,gradientMap:ramp}));
    return cache.get(c);
  };
  const flat=c=>new T.MeshBasicMaterial({color:c});
  // Adapted from three.js r186 OutlineEffect, projected backface extrusion.
  // In pixel space so horizontal and vertical lines stay the same thickness in both formats.
  const ink=new T.ShaderMaterial({side:T.BackSide, uniforms:{pixel:{value:new T.Vector2(2/width,2/height)}},
    vertexShader:`uniform vec2 pixel;
      void main(){
        vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
        vec4 p2=projectionMatrix*modelViewMatrix*vec4(position-normal,1.);
        vec2 n=(p.xy*p2.w-p2.xy*p.w)/pixel;
        p.xy+=n/max(length(n),.000001)*pixel*3.1*p.w;
        gl_Position=p;
      }`,
    fragmentShader:`void main(){
        gl_FragColor=vec4(.009,.014,.044,1.);
        #include <colorspace_fragment>
      }`});
  const outline=o=>{const line=new T.Mesh(o.geometry,ink);line.renderOrder=2;o.add(line);return o};
  const unit=new T.SphereGeometry(1,24,16), shaft=new T.CylinderGeometry(1,1,1,24);
  function oval(parent,c,at,sz,line=false){
    const o=mesh(unit,toon(c),at,parent);o.scale.set(...sz);return line?outline(o):o;
  }
  function cap(parent,c,at,size,edge=.04,line=true){
    const o=box(size,toon(c),at,parent,edge);return line?outline(o):o;
  }
  function sleeve(parent,c,at,rad,len,line=true){
    const o=mesh(shaft,toon(c),at,parent);o.scale.set(rad,len,rad);return line?outline(o):o;
  }
  const key=new T.DirectionalLight(night?0xffefd8:0xffedcf,night?2.7:2.55);
  key.position.set(-3.8,6,4);key.castShadow=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-3.6,right:3.6,top:4,bottom:-3.2,near:.1,far:16});
  key.shadow.camera.updateProjectionMatrix();Object.assign(key.shadow,{bias:-.00035,normalBias:.006,radius:2});
  const fill=new T.HemisphereLight(night?0xadc9ff:0xfffcf1,night?0xc197d7:0xdca797,night?1.42:1.64);
  const rim=new T.DirectionalLight(night?0x5ae6ff:0xffefb2,1.8);rim.position.set(3,4,-6);
  scene.add(fill,key,rim);
  const palette=night?[0x151447,0x5f57b8,0xffaf86,0x373d84,0x184666,0x17616a,0x282852]:[0x249dff,0x7ee3fe,0xffedc8,0x68a6bf,0x54b89b,0x99da58,0x5cb648];
  const [high,mid,horizon,far,near,ground,shade]=palette;
  scene.fog=new T.FogExp2(night?0x594f9e:0xb7e3ec,.060);
  const skyDome=new T.Mesh(new T.SphereGeometry(60,24,16),new T.ShaderMaterial({
    uniforms:{high:{value:new T.Color(high)},mid:{value:new T.Color(mid)},low:{value:new T.Color(horizon)}},
    vertexShader:`void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform vec3 high,mid,low;
      void main(){
        vec2 uv=gl_FragCoord.xy/vec2(${width}.,${height}.);
        vec3 col=mix(low,mid,smoothstep(.28,.65,uv.y));
        col=mix(col,high,smoothstep(.52,.98,uv.y));
        col*=1.-.56*dot(uv-.5,uv-.5);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,side:T.BackSide,depthWrite:false
  }));skyDome.renderOrder=-99;scene.add(skyDome);
  const fogMat=c=>new T.MeshLambertMaterial({color:c});
  const floor=mesh(new T.PlaneGeometry(40,40),fogMat(ground),[0,0,0]);
  floor.rotation.x=-PI/2;floor.castShadow=false;
  const circles=new T.CircleGeometry(1,48);
  function decal(c,x,z,w,d,alpha,y=.003){
    const o=new T.Mesh(circles,new T.MeshBasicMaterial({color:c,transparent:true,opacity:alpha,depthWrite:false}));
    o.position.set(x,y,z);o.rotation.x=-PI/2;o.scale.set(w,d,1);scene.add(o);return o;
  }
  const contact=decal(night?0x100d42:0x226f3c,0,0,.96,.49,.39,.005);
  for(let i=0;i<58;i++)decal(i%3?shade:ivory,r(i+500)*13-6.5,r(i+600)*7-5,.2+.7*r(i+700),.035+.13*r(i+800),i%3?.22:.08);
  for(let i=0;i<18;i++){
    const j=i%9;
    const o=oval(scene,i<9?far:near,[(j-4)*4,-.9,-(i<9?15:9)-r(i)*1.8],[3.7,1.6+r(i+90)*(i<9?3:1.55),3.5]);
    o.castShadow=o.receiveShadow=false;
  }
  // Reuse the fixed point KayKit meshes already checked and packed by Rex Video diorama.
  const models=new Map(),leafColors=night?[0x265099,0x178883,0x315baa]:[0x63bd4a,0x368e65,0xb6dc5d];
  const propMaterial=new T.MeshToonMaterial({vertexColors:true,gradientMap:ramp});
  function prop(id,x,y,z,size,tint){
    const tag=id+tint,cloud=id==='cloud_small';
    if(!models.has(tag)){
      const [,points,idx]=props[id],g=new T.BufferGeometry(),p=[],n=[],colors=[];
      for(let i=0;i<points.length;i+=7){
        p.push(points[i]/8192,points[i+1]/8192,points[i+2]/8192);
        n.push(points[i+3]/127,points[i+4]/127,points[i+5]/127);
        const c=new T.Color(points[i+6]);
        if(cloud)c.set(night?0x6066bc:0xffffef);
        else if(c.g>c.r)c.set(leafColors[tint]).multiplyScalar(.7+.27*points[i+1]/8192);
        colors.push(c.r,c.g,c.b);
      }
      for(const [name,data] of [['position',p],['normal',n],['color',colors]])g.setAttribute(name,new T.Float32BufferAttribute(data,3));
      g.setIndex(idx);models.set(tag,g);
    }
    const o=mesh(models.get(tag),propMaterial,[x,y,z]);o.castShadow=o.receiveShadow=false;o.scale.set(...size);return o;
  }
  const clouds=[];
  for(let i=0;i<24;i++){
    const x=(i-11.5)*1.03+(r(i+81)-.5)*.44,z=-3-r(i+9)*3,h=.64+r(i+29)*1.66;
    prop(i%2?'tree_single_A':'tree_single_B',x,0,z,[h*.79,h,h*.79],i%3).rotation.y=r(i+962)*TAU;
    if(i%4===0){
      const cluster=group([x*1.73,3.14+r(i+43)*2.7,-12-r(i+66)*6]);
      clouds.push([cluster,x*1.73]);
      for(const [dx,dy,wx,h] of [[0,0,2.62,.45],[-.82,.33,1.36,.69],[.49,.54,1.19,.91],[1.39,.2,.85,.53]]){
        cluster.add(prop('cloud_small',dx,dy,0,[wx,h,1],0));
      }
    }
  }
  // Instanced blades and tiny daisies keep the foreground alive without extra draw calls.
  const inst=new T.InstancedMesh(new T.SphereGeometry(1,8,6),new T.MeshLambertMaterial(),2100);
  const pose=new T.Object3D();let count=0;
  function speck(c,x,y,z,a,b,d,angle){
    pose.position.set(x,y,z);pose.rotation.z=angle;pose.scale.set(a,b,d);pose.updateMatrix();
    inst.setMatrixAt(count,pose.matrix);inst.setColorAt(count++,new T.Color(c));
  }
  for(let i=0;i<320;i++){
    const x=(r(2000+i)-.5)*13,z=r(2500+i)*7.5-5;
    if(x*x+z*z<1.7)continue;
    const h=.09+r(3000+i)*.16;
    for(let j=-1;j<=1;j++)speck(j===0?leafColors[2]:ground,x+j*.042,h*.3,z,.028,h*.58,.03,-j*.51);
    if(i%3!==0)continue;
    const col=[0xff9372,0xfff6cd,0xffca45,0xffbce7][i%4];
    for(let j=0;j<5;j++){
      const a=j*TAU/5;speck(col,x-.051*sin(a),h+.051*cos(a),z,.033,.053,.018,a);
    }
    speck(0xffb01e,x,h,z+.022,.035,.035,.018,0);
  }
  inst.count=count;scene.add(inst);
  // A radial alpha texture for real depth-tested glows. No external image files.
  const texels=new Uint8Array(64*64*4);
  for(let j=0;j<4096;j++){
    const a=(j%64-31.5)/32,b=(Math.floor(j/64)-31.5)/32;
    texels.set([255,255,255,Math.round(255*clamp(1-sqrt(a*a+b*b))**2.5)],j*4);
  }
  const glowMap=new T.DataTexture(texels,64,64);glowMap.magFilter=T.LinearFilter;glowMap.needsUpdate=true;
  function halo(p,c,at,size,alpha){
    const o=new T.Sprite(new T.SpriteMaterial({map:glowMap,color:c,opacity:alpha,depthWrite:false,transparent:true,blending:T.AdditiveBlending}));
    p.add(o);o.position.set(...at);o.scale.setScalar(size);return o;
  }
  const twinkles=[],glint=flat(night?0xffffc4:0xfffadc);
  for(let i=0;i<(night?108:22);i++){
    const far=i>21,x=(r(3400+i)-.5)*(far?27:8),y=r(3500+i)*(far?9:2.5)+(far?2:.25),z=far?-14:r(3600+i)*3-2;
    const bit=new T.Mesh(new T.OctahedronGeometry(1),glint);scene.add(bit);
    bit.position.set(x,y,z);twinkles.push([bit,(far?.04:.017)*(.48+r(3700+i))]);
  }
  // Hip pivot drives the torso. Both legs solve in world space, hands in torso space.
  const body=group(),skull=group([0,1.18,.015],body),face=group([0,0,.51],skull);
  cap(body,paint,[0,.28,0],[.83,.75,.61],.19);
  cap(body,dark,[0,.24,-.36],[.7,.55,.25],.1);
  cap(body,ivory,[0,.26,.249],[.61,.51,.19],.085);
  cap(body,dark,[0,.285,.342],[.403,.195,.06],.029,false);
  const cells=Array.from({length:3},(_,i)=>cap(body,flat(i===0?0xffed73:0x58ffd1),[(i-1)*.114,.286,.38],[.087,.113,.024],.011,false));
  sleeve(body,dark,[0,.665,0],.224,.225);
  const muffler=oval(body,accent,[0,.607,0],[.525,.132,.396],true);
  oval(body,accent,[-.407,.589,.168],[.14,.135,.145],true);
  const scarf=group([-.393,.593,.108],body);
  const ribbons=[0,1].map(i=>{
    const piece=group([0,-.019*i,-.066*i],scarf),w=.59+i*.22;
    cap(piece,accent,[-w/2,0,0],[w,.149,.088],.038);
    cap(piece,ivory,[-w+.085,0,0],[.048,.15,.09],.014,false);
    return piece;
  });
  cap(skull,paint,[0,0,-.045],[1.532,1.099,.965],.355);
  cap(skull,ivory,[0,-.025,.213],[1.437,.981,.5],.242);
  cap(skull,0x19233f,[0,-.025,.271],[1.351,.852,.475],.227);
  const glass=flat(0x142239),white=flat(0xffffed),pink=flat(0xff8a83),pupil=flat(0x12304b),cyan=flat(0x7dffe1);
  const eyeRigs=[],ears=[];
  for(const sign of [-1,1]){
    const side=group([sign*.766,-.032,-.01],skull);
    side.rotation.z=-sign*PI/2;
    for(const [c,y,w,h] of [[dark,0,.252,.13],[ivory,.082,.209,.074],[accent,.125,.138,.036]]){
      sleeve(side,c,[0,y,0],w,h,y<.1);
    }
    const e=group([sign*.263,.017,.014],face),iris=group([0,0,.023],e);
    oval(e,white,[0,0,0],[.134,.175,.025]);
    oval(iris,cyan,[0,0,0],[.092,.128,.014]);
    oval(iris,pupil,[0,0,.012],[.082,.113,.013]);
    oval(iris,white,[-.025,.046,.024],[.031,.043,.008]);
    oval(iris,white,[.033,-.064,.024],[.015,.018,.006]);
    const happy=tube([[-.109,-.011,0],[0,.073,0],[.109,-.011,0]],.024,white,[sign*.263,.011,.025],face);
    const brow=cap(face,cyan,[sign*.264,.253,.006],[.139,.034,.022],.011,false);
    eyeRigs.push({e,iris,happy,brow,sign});
    oval(face,pink,[sign*.407,-.167,.001],[.082,.032,.013]);
    for(let i=-1;i<=1;i++)cap(face,white,[sign*.409+.038*i,-.166,.013],[.011,.033,.006],.002,false).rotation.z=-.33;
    if(bunny){
      const ear=group([sign*.307,.436,-.035],skull);
      cap(ear,ivory,[0,.276,0],[.225,.72,.195],.096);
      cap(ear,paint,[0,.297,.069],[.133,.555,.091],.044,false);
      ears.push({ear,sign});
    }
  }
  const smile=tube([[-.105,.022,0],[-.057,-.026,0],[0,-.041,0],[.057,-.026,0],[.105,.022,0]],.019,white,[0,-.151,.023],face);
  const ooh=oval(face,white,[0,-.154,.023],[.055,.064,.012]);
  oval(face,glass,[0,-.154,.026],[.031,.038,.012]).name='mouth-hole';
  const aerial=group([0,.486,-.065],skull);
  aerial.visible=!bunny;
  sleeve(aerial,dark,[0,.058,0],.103,.114);
  sleeve(aerial,dark,[0,.207,0],.028,.25,false);
  const bulb=flat(0xffdd60);
  oval(aerial,bulb,[0,.378,0],[.111,.111,.111],true);
  const beacon=halo(aerial,0xffb431,[0,.384,.06],1,.8);
  const shine=flat(0xfffbcb);
  tube([[-.546,.36,.34],[-.463,.401,.365],[-.343,.411,.377]],.018,shine,undefined,skull);
  // Analytic two-bone IK. Elbows use an outward pole, knees a forward pole.
  // Bone lengths are constant. No accumulating inverse solves or frame-to-frame drift.
  function link(parent,len,rad,c){
    const root=group(undefined,parent);
    sleeve(root,dark,[0,len*.5,0],rad*.73,len*.99);
    sleeve(root,c,[0,len*.54,0],rad,len*.55);
    sleeve(root,ivory,[0,len*.715,0],rad*1.02,len*.084,false);
    return root;
  }
  function limb(parent,sign,arm){
    const a=arm?(wave?.456:.411):.338,b=arm?(wave?.488:.438):.339,rad=arm?.082:.094;
    const first=link(parent,a,rad,ivory),second=link(parent,b,rad*1.23,paint);
    oval(first,dark,[0,0,0],[.121,.121,.121],true);
    const joint=oval(parent,dark,[0,0,0],[.113,.113,.113],true);
    const end=group(undefined,parent);
    if(arm){
      oval(end,ivory,[0,0,0],[.152,.157,.141],true);
      oval(end,ivory,[-sign*.118,.042,.039],[.07,.092,.073],true);
      cap(end,paint,[sign*.027,-.006,.116],[.14,.092,.048],.02,false);
      if(wave&&sign>0){
        end.fingers=group([0,.058,0],end);
        for(const j of [-1,0,1]){
          const finger=oval(end.fingers,ivory,[j*.094,.103-.022*Math.abs(j),0],[.051,.121,.064],true);
          finger.rotation.z=-.16*j;
        }
      }
      oval(first,paint,[0,.065,0],[.139,.147,.14],true);
    }else{
      cap(end,dark,[0,-.099,.054],[.425,.111,.526],.05);
      cap(end,paint,[0,-.013,.057],[.417,.222,.501],.103);
      cap(end,ivory,[0,-.037,.199],[.399,.157,.253],.072);
      cap(end,accent,[0,.067,.12],[.259,.065,.123],.03,false);
    }
    return (p,q,pole)=>{
      const axis=q.clone().sub(p),distance=clamp(axis.length(),Math.abs(a-b)+.00001,a+b-.00001);
      axis.normalize();
      const bend=pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      const along=(a*a-b*b+distance*distance)/(2*distance);
      const mid=p.clone().addScaledVector(axis,along).addScaledVector(bend,sqrt(Math.max(0,a*a-along*along)));
      const tip=p.clone().addScaledVector(axis,distance);
      first.position.copy(p);second.position.copy(mid);joint.position.copy(mid);end.position.copy(tip);
      first.quaternion.setFromUnitVectors(up,mid.clone().sub(p).normalize());
      second.quaternion.setFromUnitVectors(up,tip.clone().sub(mid).normalize());
      return end;
    };
  }
  const limbs=[-1,1].map(sign=>({sign,arm:limb(body,sign,true),leg:limb(scene,sign,false)}));
  // A friendly two-sided bevelled star. Its glow, trail and catch burst are attached in 3D.
  const star=group(),bits=[],trail=[],dust=[];
  star.visible=launch;
  if(launch){
    for(let i=0;i<14;i++){
      const puff=oval(scene,night?0x428a96:0xf2edb5,[0,0,0],[1,1,1]);
      puff.castShadow=puff.receiveShadow=false;
      dust.push(puff);
    }
    const shape=new T.Shape();
    const points=Array.from({length:10},(_,i)=>{
      const radius=i%2?.217:.373, angle=i*PI/5;
      return new T.Vector2(sin(angle)*radius,cos(angle)*radius);
    });
    for(let i=0;i<10;i++){
      const current=points[i],before=current.clone().lerp(points[(i+9)%10],.17),after=current.clone().lerp(points[(i+1)%10],.17);
      if(i===0)shape.moveTo(before.x,before.y);else shape.lineTo(before.x,before.y);
      shape.quadraticCurveTo(current.x,current.y,after.x,after.y);
    }
    shape.closePath();
    outline(mesh(new T.ExtrudeGeometry(shape,{depth:.095,bevelSegments:4,bevelSize:.031,bevelThickness:.04,curveSegments:5}),
      new T.MeshToonMaterial({color:0xffb514,emissive:0x9e3800,gradientMap:ramp}),[0,0,-.048],star));
    const front=mesh(new T.ShapeGeometry(shape),flat(0xffe751),[0,0,.09],star);
    front.scale.setScalar(.955);
    for(const s of [-1,1]){
      oval(star,pupil,[s*.082,.018,.099],[.021,.035,.009]);
      oval(star,pink,[s*.139,-.021,.097],[.032,.016,.006]);
    }
    tube([[-.036,0,0],[0,-.021,0],[.036,0,0]],.009,pupil,[0,-.012,.103],star);
    halo(star,0xffbe1a,[0,0,-.109],2.68,.88);
    const light=new T.PointLight(0xffa03e,1.1,1.93,2);
    star.add(light);light.position.set(0,.124,-.15);
    for(let i=0;i<19;i++)trail.push(halo(scene,i%3?0xffb823:0xffffe6,[0,0,0],.55,.8));
    for(let i=0;i<22;i++){
      const o=group();
      const c=i%2?shine:bulb;
      for(const a of [0,PI/2]){
        const diamond=mesh(new T.OctahedronGeometry(1),c,undefined,o);
        diamond.scale.set(.016,a?.071:.112,.018);diamond.rotation.z=a;
        diamond.castShadow=false;
      }
      bits.push(o);
    }
  }
  const windowed=(v,a,b,c,d)=>S(a,b,v)*(1-S(c,d,v));
  const flight=.78,half=flight/2,g=9.81,peak=g*flight*flight/8;
  const fall=(u)=>{
    // Dip beside the helmet first. Close across the chest only after clearing both eyes.
    const dt=(u-.5)*seconds;
    const freeX=-.923+.236*cos(u*TAU*2.4)+.114*sin(u*TAU*4);
    const freeY=3.418+.217*sin(u*TAU*2.1);
    const arc=S(-1.11,-.157,dt),close=S(-.235,.006,dt);
    return V(L(freeX,-.844,arc)*(1-close),
      L(freeY,.76+peak+.401,arc)+.08*close,
      .508+.578*arc-.233*close);
  };
  const ringDown=(time,freq)=>time<=0?0:exp(-4.4*time)*sin(time*freq);
  return ({u,t})=>{
    const dt=t-seconds/2;
    const air=launch?clamp((dt+half)/flight):0;
    const jump=4*air*(1-air),lift=peak*jump;
    const prep=launch?windowed(dt,-half-.52,-half-.12,-half-.1,-half):0;
    const impact=launch?windowed(dt,half,half+.089,half+.107,half+.36):0;
    const jiggle=launch?ringDown(dt-half,16):0;
    const grab=launch?S(-.591,-.02,dt):0, caught=launch?S(-.134,.03,dt):0;
    const bowing=bow?(wave?windowed(u,.526,.698,.758,.931):windowed(u,.206,.48,.60,.883)):0;
    const waving=wave?windowed(u,.069,.19,bow?.408:.711,bow?.535:.87):0;
    const beat=sin(t*TAU*1.58),breath=sin(t*TAU*.77);
    const show=launch?S(.698,.904,u):0;
    const delight=launch?windowed(u,.754,.819,.943,1):wave?windowed(u,.214,.251,.353,.416):S(.86,.91,u);
    const follow=launch?S(.011,.17,u)*(1-S(-.363,.027,dt)):0;
    const inspect=launch?windowed(u,.547,.678,.707,.824):0;
    const squash=.19*prep+.203*impact+.059*bowing;
    const x=launch?L(.325,-.325,air):0;
    const sway=(.024*sin(t*2.73)-.061*waving+.024*beat*waving)*(1-jump);
    body.position.set(x+sway,.76+lift-squash+.018*breath*(1-jump),-.083*bowing-.048*(impact+prep));
    body.rotation.set(.67*bowing+.14*prep+.092*impact-.032*jump+.02*breath*(1-jump),-.131*follow+.072*waving,.028*breath*(1-jump)+.072*waving+.063*jump);
    skull.rotation.set(-.237*follow+.184*inspect+.153*bowing+.060*jiggle-.072*show,
      -.294*follow+.021*breath,-.075*follow+.124*inspect+.121*show-.11*waving-.065*jiggle);
    aerial.rotation.z=.18*sin(4.3*t)+.2*jump-.24*jiggle;
    beacon.material.opacity=.48+.24*beat+.25*show;
    for(const {ear,sign} of ears){
      ear.rotation.x=-.14+sin(t*4+sign)*.065+.181*jump-.27*jiggle+.137*bowing;
      ear.rotation.z=-sign*(.241+.075*beat+.155*prep+.078*impact)+.091*waving;
    }
    scarf.rotation.y=-.75+.18*sin(t*2);
    ribbons.forEach((o,i)=>o.rotation.z=.28+.25*i+.12*sin(t*6+i)+.35*jump-.21*impact-.64*bowing);
    muffler.rotation.z=.047*breath;
    const blinking=Math.max(...[.077,.305,.633,.968].map(b=>exp(-(((u-b)*seconds/.064)**2))),bowing);
    const surprised=launch&&dt<.12&&u>.127;
    for(const {e,iris,brow,happy,sign} of eyeRigs){
      e.scale.y=Math.max(.069,1-blinking)*(surprised?1.06:1);
      e.visible=delight<.55;happy.visible=!e.visible;
      iris.position.set(-.036*follow-sign*.018*inspect,.034*follow-.035*inspect,.023);
      brow.position.y=.251+.021*follow+.012*beat-.015*inspect;
      brow.rotation.z=-sign*(.194-.43*follow)+.072*beat;brow.visible=e.visible;
    }
    ooh.visible=surprised;face.getObjectByName('mouth-hole').visible=surprised;smile.visible=!surprised;
    smile.scale.set(1+.34*delight,1+.33*delight,1);
    cells.forEach((cell,i)=>cell.visible=!launch||i===0||dt>.121*i);
    const wristY=.401+.042*show-.073*impact+.027*jump;
    const wristZ=.735+.055*show;
    body.updateMatrixWorld(true);
    for(const {sign,arm,leg} of limbs){
      const right=sign>0;
      const anchor=body.localToWorld(V(.207*sign,0,0));
      const boot=leg(anchor,V(x+sign*(.28+.086*jump),.155+lift+jump*(right?.08:.157),jump*(right?.14:-.122)),V(sign*.28,0,1));
      boot.rotation.set((right?-.27:.294)*jump,.14*sign,-sign*.15*jump);
      const wavingHand=right?waving:0;
      const hand=V(sign*(.637+.029*breath+.183*prep),-.183+.023*beat+.15*prep,.117+.036*breath-.346*prep);
      if(wavingHand)hand.lerp(V(1.171+.085*beat,.889-.062*beat,.228),wavingHand);
      if(bowing)hand.lerp(V(.543*sign,-.178,.369),bowing);
      hand.lerp(V(sign*(.342+.255*(1-caught)),wristY,wristZ),grab);
      const mitten=arm(V(.447*sign,.446,0),hand,V(sign*(.794+.241*wavingHand),-.865,-.53));
      mitten.rotation.z=sign*(.17-.35*grab)-wavingHand*(.421*beat+.33);
      if(mitten.fingers){
        mitten.fingers.visible=wavingHand>.12;
        mitten.fingers.scale.y=Math.max(.01,wavingHand);
      }
    }
    contact.position.x=x;contact.material.opacity=.42-.277*jump;
    if(launch){
      const grip=body.localToWorld(V(0,wristY+.051,wristZ+.119));
      star.position.copy(fall(u)).lerp(grip,S(-.144,0,dt));
      star.rotation.set(-.06*grab,.163-.29*show,-.13+.259*sin(6*t)*(1-caught)+.15*show);
      star.scale.setScalar(.583+.417*S(.02,.472,u));
      trail.forEach((o,i)=>{
        const back=(i+1)*.017;
        o.position.copy(fall(Math.max(0,u-back/seconds)));
        o.material.opacity=(1-i/trail.length)*.615*S(0,.087,u)*(1-S(-.089,.03,dt));
        o.scale.setScalar(.59-.023*i);o.visible=o.material.opacity>.01;
      });
      dust.forEach((o,i)=>{
        const life=.32+.24*r(4921+i),a=clamp((dt-half-i*.003)/life);
        const size=(.034+.081*r(4910+i))*sin(PI*a),side=i%2===0?1:-1;
        o.position.set(-.325+side*(.413+a*(.31+.452*r(4940+i))),4*a*(1-a)*(.077+.106*r(i)),.014+.338*sin(i*3));
        o.scale.set(size*1.2,size*.697,size);
        o.visible=size>.001;
      });
      bits.forEach((o,i)=>{
        const p=i<14?clamp(dt/.695):clamp((u-.721)/.28),a=i*2.39996;
        const radius=.246+(1-(1-p)**2)*(.637+r(4800+i)*.753);
        const dx=sin(a)*radius,dy=cos(a)*radius+.235*p;
        o.position.copy(grip).add(V(dx,dy,.077+.308*r(i)));
        const clearFace=1-(1-S(.31,.56,Math.abs(dx)))*S(.29,.53,dy);
        o.scale.setScalar(clearFace*sin(PI*p)**.75*(.65+r(i+32)*.684));o.visible=clearFace>.001&&p>.005&&p<.999;
        o.rotation.z=.4*p+i*.152;
      });
    }
    twinkles.forEach(([o,rad],i)=>{
      const a=rad*(.71+.36*sin(4.5*t+i*.75));o.scale.set(a*.7,a*1.41,a*.7);
    });
    clouds.forEach(([o,x],i)=>o.position.x=x+.088*t+i*.031);
    // Follow the eyes in the hold, pull wide for the jump, then push in on the catch.
    const rise=launch?windowed(dt,-.751,-.084,.104,.805):0;
    const dolly=launch?S(.611,.994,u):S(.792,.994,u);
    const size=wide?(launch?4.81-.473*S(.012,.315,u)+.318*rise-.711*dolly:3.91+.16*bunny-.652*dolly):
      (launch?3.387+.153*S(.185,.404,u)-1.274*dolly:3.093-.472*dolly);
    const fov=wide?32:44;
    const targetX=launch?L(-.104,x,S(.302,.544,u)):.14*waving;
    const targetY=launch?1.876+.212*rise-.267*dolly:1.448+.121*bunny-.133*bowing+.095*dolly;
    const dist=size/(2*Math.tan(fov*PI/360))*(wide?1:height/width);
    view({az:launch?14-22*S(.042,.984,u):12-24*S(.02,.96,u),elev:launch?7-9*rise+2*dolly:8+6*bowing,
      dist,target:[targetX,targetY,.17+.173*dolly],fov,roll:launch?1.8*rise-.89*jiggle:1.05*waving});
  };
}

// KayKit CC0. Fixed point position, normal and RGB, followed by indices.
const props={"tree_single_A":[[0.0,0.0,0.0],[2347,1596,-779,-17,-126,6,29776,2347,1596,-779,68,51,-95,29776,2347,1596,-779,111,51,35,29776,1466,1596,1991,-10,-126,-14,29776,1466,1596,1991,1,51,116,29776,1466,1596,1991,111,51,35,29776,-1440,1595,2009,-110,51,37,29776,-1440,1595,2009,1,51,116,29776,-1440,1595,2009,10,-126,-14,29776,-2355,1594,-749,-110,51,37,29776,-2355,1594,-749,-69,51,-94,29776,-2355,1594,-749,17,-126,5,29776,-15,1594,-2472,-69,51,-94,29776,-15,1594,-2472,0,-126,18,29776,-15,1594,-2472,68,51,-95,29776,-2,8961,-2,-115,38,38,36951,-2,8961,-2,-72,38,-98,36951,-2,8961,-2,1,38,121,36951,-2,8961,-2,71,38,-98,36951,-2,8961,-2,115,38,37,36951,1847,3987,-614,-17,-126,6,29776,1847,3987,-614,71,38,-98,29776,1847,3987,-614,115,38,37,29776,1153,3987,1567,-11,-126,-14,29776,1153,3987,1567,1,38,121,29776,1153,3987,1567,115,38,37,29776,-1135,3987,1581,-115,38,38,29776,-1135,3987,1581,1,38,121,29776,-1135,3987,1581,11,-126,-15,29776,-1855,3986,-590,-115,38,38,29776,-1855,3986,-590,-72,38,-98,29776,-1855,3986,-590,17,-126,5,29776,-13,3986,-1947,-72,38,-98,29776,-13,3986,-1947,0,-126,18,29776,-13,3986,-1947,71,38,-98,29776,1057,4106,-352,-17,-126,6,30033,1057,4106,-352,68,51,-95,30033,1057,4106,-352,-17,-126,6,29776,1057,4106,-352,111,51,35,29776,660,4106,897,-11,-126,-14,30033,660,4106,897,111,51,35,30033,660,4106,897,-11,-126,-14,29776,660,4106,897,1,51,116,29776,-650,4106,905,-110,51,37,29776,-650,4106,905,11,-126,-15,29776,-650,4106,905,1,51,116,30033,-650,4106,905,11,-126,-15,30033,-1062,4105,-338,-69,51,-94,29776,-1062,4105,-338,17,-126,5,29776,-1062,4105,-338,-110,51,37,30033,-1062,4105,-338,17,-126,5,30033,-8,4105,-1115,-69,51,-94,30033,-8,4105,-1115,0,-126,18,30033,-8,4105,-1115,0,-126,18,29776,-8,4105,-1115,68,51,-95,29776,-3,1864,-534,0,-126,18,30545,-3,1864,-534,0,-126,18,29776,-3,1864,-534,-75,7,-102,11496784,-3,1864,-534,74,7,-103,11365455,507,1865,-168,-17,-126,6,30545,507,1865,-168,-17,-126,6,29776,507,1865,-168,74,7,-103,11496784,507,1865,-168,121,7,38,11365455,317,1865,431,-10,-126,-14,30545,317,1865,431,-10,-126,-14,29776,317,1865,431,121,7,38,11496784,317,1865,431,1,7,127,11365455,-311,1865,435,10,-126,-14,29776,-311,1865,435,10,-126,-14,30545,-311,1865,435,-120,7,40,11365455,-311,1865,435,1,7,127,11496784,-509,1864,-162,17,-126,5,29776,-509,1864,-162,17,-126,5,30545,-509,1864,-162,-75,7,-102,11365455,-509,1864,-162,-120,7,40,11496784,1,-840,1,0,-127,0,11430992,1,-840,1,0,-127,0,11365455,1,-840,1,0,-127,0,11430992,1,-840,1,0,-127,0,11365455,1,-840,1,0,-127,0,11430992,-425,-840,595,-120,7,40,11365455,-425,-840,595,0,-127,0,11496784,-425,-840,595,1,7,127,11496784,-695,-841,-221,-75,7,-102,11365455,-695,-841,-221,0,-127,0,11365455,-695,-841,-221,-120,7,40,11496784,434,-840,589,121,7,38,11496784,434,-840,589,0,-127,0,11365455,434,-840,589,1,7,127,11365455,695,-840,-229,74,7,-103,11496784,695,-840,-229,0,-127,0,11365455,695,-840,-229,121,7,38,11365455,-4,-840,-730,-75,7,-102,11496784,-4,-840,-730,0,-127,0,11365455,-4,-840,-730,74,7,-103,11365455],[38,40,5,38,5,2,42,45,7,42,7,4,43,49,9,43,9,6,47,51,12,47,12,10,20,35,53,20,53,33,19,25,22,17,27,24,15,29,26,16,32,30,54,36,1,54,1,14,31,33,52,31,52,48,20,23,39,20,39,37,23,28,46,23,46,41,28,31,50,28,50,44,11,13,55,11,55,71,0,3,63,0,63,60,3,8,68,3,68,64,8,11,72,8,72,67,62,65,86,62,86,91,13,0,59,13,59,56,73,57,92,73,92,83,69,74,85,69,85,80,58,61,89,58,89,94,66,70,82,66,82,88,34,18,21,77,81,84,79,87,81,78,90,87,76,93,90,75,84,93]],"tree_single_B":[[0.0,0.0,0.0],[0,1119,-712,0,-127,-7,24908,0,1119,-712,0,4,-127,9720639,0,1928,-2864,0,40,-120,30033,0,1228,-2758,0,-69,-107,29264,0,1228,-2758,0,-127,-7,25164,0,1524,-2950,0,26,-124,29520,0,1524,-2950,0,-69,-107,29520,418,1119,-576,4,-127,-5,24908,418,1119,-576,75,4,-103,9720639,1683,1928,-2317,71,40,-97,30033,1621,1228,-2231,63,-69,-86,29264,1621,1228,-2231,4,-127,-5,25164,1734,1524,-2386,63,-69,-86,29520,1734,1524,-2386,73,26,-100,29520,677,1119,-220,6,-127,-2,24908,677,1119,-220,121,4,-39,9720639,2724,1928,-885,115,40,-37,30033,2623,1228,-852,101,-69,-33,29264,2623,1228,-852,6,-127,-2,25164,2805,1524,-911,101,-69,-33,29520,2805,1524,-911,118,26,-38,29520,677,1119,220,6,-127,2,24908,677,1119,220,121,4,39,9720639,2724,1928,885,115,40,37,30033,2623,1228,852,101,-69,33,29264,2623,1228,852,6,-127,2,25164,2805,1524,911,101,-69,33,29520,2805,1524,911,118,26,38,29520,418,1119,576,4,-127,5,24908,418,1119,576,75,4,103,9720639,1683,1928,2317,71,40,97,30033,1621,1228,2231,63,-69,86,29264,1621,1228,2231,4,-127,5,25164,1734,1524,2386,63,-69,86,29520,1734,1524,2386,73,26,100,29520,0,1119,712,0,-127,7,24908,0,1119,712,0,4,127,9720639,0,1928,2864,0,40,120,30033,0,1228,2758,0,-69,107,29264,0,1228,2758,0,-127,7,25164,0,1524,2950,0,26,124,29520,0,1524,2950,0,-69,107,29520,-418,1119,576,-4,-127,5,24908,-418,1119,576,-75,4,103,9720639,-1683,1928,2317,-71,40,97,30033,-1621,1228,2231,-63,-69,86,29264,-1621,1228,2231,-4,-127,5,25164,-1734,1524,2386,-73,26,100,29520,-1734,1524,2386,-63,-69,86,29520,-677,1119,220,-6,-127,2,24908,-677,1119,220,-121,4,39,9720639,-2724,1928,885,-115,40,37,30033,-2623,1228,852,-101,-69,33,29264,-2623,1228,852,-6,-127,2,25164,-2805,1524,911,-118,26,38,29520,-2805,1524,911,-101,-69,33,29520,-677,1119,-220,-6,-127,-2,24908,-677,1119,-220,-121,4,-39,9720639,-2724,1928,-885,-115,40,-37,30033,-2623,1228,-852,-101,-69,-33,29264,-2623,1228,-852,-6,-127,-2,25164,-2805,1524,-911,-118,26,-38,29520,-2805,1524,-911,-101,-69,-33,29520,-418,1119,-576,-4,-127,-5,24908,-418,1119,-576,-75,4,-103,9720639,-1683,1928,-2317,-71,40,-97,30033,-1621,1228,-2231,-63,-69,-86,29264,-1621,1228,-2231,-4,-127,-5,25164,-1734,1524,-2386,-73,26,-100,29520,-1734,1524,-2386,-63,-69,-86,29520,0,4732,-1502,0,55,-114,33620,0,4732,-1502,0,-126,-11,29520,883,4732,-1215,67,55,-92,33620,883,4732,-1215,7,-126,-9,29520,-883,4732,-1215,-67,55,-92,33620,-883,4732,-1215,-7,-126,-9,29520,1429,4732,-464,109,55,-35,33620,1429,4732,-464,11,-126,-3,29520,1429,4732,464,109,55,35,33620,1429,4732,464,11,-126,3,29520,883,4732,1215,67,55,92,33620,883,4732,1215,7,-126,9,29520,0,4732,1502,0,55,114,33620,0,4732,1502,0,-126,11,29520,-883,4732,1215,-67,55,92,33620,-883,4732,1215,-7,-126,9,29520,-1429,4732,464,-109,55,35,33620,-1429,4732,464,-11,-126,3,29520,-1429,4732,-464,-109,55,-35,33620,-1429,4732,-464,-11,-126,-3,29520,0,5348,-2272,0,40,-121,34389,0,4793,-2188,0,-69,-107,33620,0,4793,-2188,0,-126,-11,29520,0,5027,-2340,0,26,-124,34132,0,5027,-2340,0,-69,-107,34132,1335,5348,-1838,71,40,-97,34389,1286,4793,-1770,63,-69,-86,33620,1286,4793,-1770,7,-126,-9,29520,1375,5027,-1893,63,-69,-86,34132,1375,5027,-1893,73,26,-100,34132,2160,5348,-702,115,40,-37,34389,2080,4793,-676,101,-69,-33,33620,2080,4793,-676,11,-126,-3,29520,2225,5027,-723,101,-69,-33,34132,2225,5027,-723,118,26,-38,34132,2160,5348,702,115,40,37,34389,2080,4793,676,101,-69,33,33620,2080,4793,676,11,-126,3,29520,2225,5027,723,101,-69,33,34132,2225,5027,723,118,26,38,34132,1335,5348,1838,71,40,97,34389,1286,4793,1770,63,-69,86,33620,1286,4793,1770,7,-126,9,29520,1375,5027,1893,63,-69,86,34132,1375,5027,1893,73,26,100,34132,0,5348,2272,0,40,121,34389,0,4793,2188,0,-69,107,33620,0,4793,2188,0,-126,11,29520,0,5027,2340,0,26,124,34132,0,5027,2340,0,-69,107,34132,-1335,5348,1838,-71,40,97,34389,-1286,4793,1770,-63,-69,86,33620,-1286,4793,1770,-7,-126,9,29520,-1375,5027,1893,-73,26,100,34132,-1375,5027,1893,-63,-69,86,34132,-2160,5348,702,-115,40,37,34389,-2081,4793,676,-101,-69,33,33620,-2081,4793,676,-11,-126,3,29520,-2225,5027,723,-118,26,38,34132,-2225,5027,723,-101,-69,33,34132,-2160,5348,-702,-115,40,-37,34389,-2081,4793,-676,-101,-69,-33,33620,-2081,4793,-676,-11,-126,-3,29520,-2225,5027,-723,-118,26,-38,34132,-2225,5027,-723,-101,-69,-33,34132,-1335,5348,-1838,-71,40,-97,34389,-1286,4793,-1770,-63,-69,-86,33620,-1286,4793,-1770,-7,-126,-9,29520,-1375,5027,-1893,-73,26,-100,34132,-1375,5027,-1893,-63,-69,-86,34132,0,8808,-610,0,75,-103,42844,0,9115,0,0,127,0,43357,0,9074,-305,0,113,-58,43357,359,8808,-494,60,75,-83,42844,179,9074,-247,34,113,-47,43357,580,8808,-189,98,75,-32,42844,290,9074,-94,55,113,-18,43357,580,8808,189,98,75,32,42844,290,9074,94,55,113,18,43357,359,8808,494,60,75,83,42844,179,9074,247,34,113,47,43357,0,8808,610,0,75,103,42844,0,9074,305,0,113,58,43357,-359,8808,494,-60,75,83,42844,-179,9074,247,-34,113,47,43357,-580,8808,189,-98,75,32,42844,-290,9074,94,-55,113,18,43357,-580,8808,-189,-98,75,-32,42844,-290,9074,-94,-55,113,-18,43357,-359,8808,-494,-60,75,-83,42844,-179,9074,-247,-34,113,-47,43357,0,-819,0,0,-127,0,9391931,0,-819,0,0,-127,0,9391931,0,-819,0,0,-127,0,9391931,0,-819,0,0,-127,0,9391931,0,-819,0,0,-127,0,9391931,0,-819,0,0,-127,0,9391931,0,-819,0,0,-127,0,9391931,0,-819,0,0,-127,0,9391931,458,-819,-630,0,-127,0,9391931,458,-819,-630,75,4,-103,9391931,0,-819,-778,0,4,-127,9391931,0,-819,-778,0,-127,0,9391931,740,-819,-241,0,-127,0,9391931,740,-819,-241,121,4,-39,9391931,740,-819,241,0,-127,0,9391931,740,-819,241,121,4,39,9391931,458,-819,630,0,-127,0,9391931,458,-819,630,75,4,103,9391931,0,-819,778,0,4,127,9391931,0,-819,778,0,-127,0,9391931,-458,-819,630,-75,4,103,9391931,-458,-819,630,0,-127,0,9391931,-740,-819,241,-121,4,39,9391931,-740,-819,241,0,-127,0,9391931,-740,-819,-241,-121,4,-39,9391931,-740,-819,-241,0,-127,0,9391931,-458,-819,-630,-75,4,-103,9391931,-458,-819,-630,0,-127,0,9391931],[2,9,13,2,13,5,6,12,10,6,10,3,14,7,11,14,11,18,9,16,20,9,20,13,12,19,17,12,17,10,21,14,18,21,18,25,16,23,27,16,27,20,19,26,24,19,24,17,28,21,25,28,25,32,23,30,34,23,34,27,26,33,31,26,31,24,35,28,32,35,32,39,30,37,40,30,40,34,33,41,38,33,38,31,42,35,39,42,39,46,37,44,47,37,47,40,41,48,45,41,45,38,49,42,46,49,46,53,44,51,54,44,54,47,48,55,52,48,52,45,56,49,53,56,53,60,51,58,61,51,61,54,55,62,59,55,59,52,63,56,60,63,60,67,58,65,68,58,68,61,62,69,66,62,66,59,0,63,67,0,67,4,65,2,5,65,5,68,69,6,3,69,3,66,140,142,144,140,144,143,1,8,170,1,170,171,2,70,72,2,72,9,16,76,78,16,78,23,65,74,70,65,70,2,58,88,74,58,74,65,51,86,88,51,88,58,44,84,86,44,86,51,37,82,84,37,84,44,30,80,82,30,82,37,23,78,80,23,80,30,9,72,76,9,76,16,95,143,145,95,145,100,105,147,149,105,149,110,110,149,151,110,151,115,115,151,153,115,153,120,120,153,155,120,155,125,125,155,157,125,157,130,130,157,159,130,159,135,135,159,140,135,140,90,100,145,147,100,147,105,90,95,99,90,99,93,94,98,96,94,96,91,102,77,73,102,73,97,95,100,104,95,104,99,98,103,101,98,101,96,107,79,77,107,77,102,100,105,109,100,109,104,103,108,106,103,106,101,112,81,79,112,79,107,105,110,114,105,114,109,108,113,111,108,111,106,117,83,81,117,81,112,110,115,118,110,118,114,113,119,116,113,116,111,122,85,83,122,83,117,115,120,123,115,123,118,119,124,121,119,121,116,127,87,85,127,85,122,120,125,128,120,128,123,124,129,126,124,126,121,132,89,87,132,87,127,125,130,133,125,133,128,129,134,131,129,131,126,137,75,89,137,89,132,130,135,138,130,138,133,134,139,136,134,136,131,92,71,75,92,75,137,135,90,93,135,93,138,139,94,91,139,91,136,143,144,146,143,146,145,144,142,141,145,146,148,145,148,147,146,144,141,147,148,150,147,150,149,148,146,141,149,150,152,149,152,151,150,148,141,151,152,154,151,154,153,152,150,141,153,154,156,153,156,155,154,152,141,155,156,158,155,158,157,156,154,141,157,158,160,157,160,159,158,156,141,159,160,142,159,142,140,160,158,141,142,160,141,90,140,143,90,143,95,50,57,185,50,185,183,29,36,179,29,179,178,8,15,174,8,174,170,57,64,187,57,187,185,36,43,181,36,181,179,15,22,176,15,176,174,64,1,171,64,171,187,43,50,183,43,183,181,22,29,178,22,178,176,97,73,71,97,71,92,7,0,4,7,4,11,164,172,169,166,169,173,168,173,175,167,175,177,165,177,180,164,180,182,163,182,184,162,184,186,161,186,188,163,188,172]],"cloud_small":[[0.0,0.0,0.0],[4640,4185,5082,71,64,84,15527920,5183,4708,3480,84,89,36,15725299,2998,5576,4967,39,95,75,16054006,5000,-367,-3656,81,7,-98,13489625,3847,-968,-5081,101,-12,-76,13423832,3422,760,-5328,95,45,-72,13687003,4309,1164,-3683,78,61,-80,13818589,9062,951,-107,109,51,-42,13818589,7901,2672,470,84,90,-31,14673383,9307,915,1885,117,47,18,13752796,-7904,-1893,4843,-107,-38,57,13226710,-6591,-2174,6041,-64,-46,100,13160917,-7493,155,5513,-93,32,81,13555418,-2695,-6774,-1196,-42,-112,-44,11714500,-169,-6058,-2681,19,-111,-59,11780037,-334,-7040,-878,21,-119,-40,11648708,1742,-5604,-2040,59,-102,-48,11845829,116,-5058,-4489,19,-108,-64,11977415,1999,-4575,-3780,64,-96,-53,12108744,-2402,-5798,-2865,-32,-108,-59,11911622,-2129,-4752,-4597,-23,-106,-66,12240330,-8959,1049,-1887,-110,57,26,13752540,-7434,2750,-3487,-75,101,-20,14147296,-8980,1303,-4378,-103,66,-36,13752796,-1367,-175,-7757,-19,17,-124,13555417,-1608,-2009,-7489,-19,-44,-118,13226710,-3793,-1306,-7203,-22,-23,-123,13358039,-4139,-3067,-6128,-23,-84,-93,13029331,-1868,-3587,-6296,-20,-88,-89,12700624,778,-2302,-7517,29,-52,-112,13160917,471,-3885,-6224,23,-93,-83,12437709,-2340,-7073,2347,-31,-116,41,11648708,-507,-7437,1139,20,-125,8,11648707,-921,-6912,2973,11,-109,64,11648708,-2560,-7243,542,-40,-120,-7,11648707,-1159,-341,5692,29,0,124,13489881,431,786,5697,-8,-19,125,13818332,-910,2278,5483,-29,23,122,14344419,-2493,1311,5840,14,47,117,13884125,-2295,3513,4407,-46,68,97,14673126,-3981,2700,4938,-19,90,87,14213089,1942,4709,6016,2,63,110,15790836,9625,-1246,1602,126,-15,11,13358295,9411,-1232,-174,120,-12,-41,13358295,-3982,454,6651,9,35,122,13621211,-2619,-1503,6382,34,-12,122,13292503,4048,-3668,4255,10,-78,100,12832209,2249,-4676,3774,35,-80,92,12306123,4755,-4694,2927,27,-113,52,12503501,2530,2226,-5087,79,79,-61,14015711,2107,3658,-2861,78,82,-58,14673127,3199,2366,-3276,72,86,-60,14278626,1146,5167,-2565,78,80,-61,15330798,177,4616,-4166,51,83,-81,15330798,4,6639,-2146,58,100,-54,16054007,-1071,7406,635,5,124,26,16251129,1377,6814,1518,33,123,-2,16119543,712,6867,-318,56,112,-22,15922421,-372,6694,2538,-15,116,49,15922421,3529,-3761,-2823,69,-88,-61,12371916,3731,-2507,-4137,87,-62,-68,12963795,5245,-3337,-2141,47,-87,-80,12700624,4075,5654,3659,70,100,36,16054007,2156,6592,3311,22,121,31,16185592,-2048,5785,3006,-52,85,78,15593713,-913,4790,4663,-57,66,92,15462127,-3461,7320,-538,-56,114,8,16316922,-3020,6747,1339,-51,101,58,16119799,-3517,4440,2952,-62,79,78,15133420,-3668,5238,-3674,-51,73,-90,15659506,-3731,6904,-2156,-62,100,-48,16251129,-2401,6697,-3099,-17,98,-79,16185592,2355,120,-6839,80,24,-96,13555418,1602,1681,-6679,57,67,-91,13884382,380,2760,-6135,26,87,-89,14410211,-990,3632,-5396,6,82,-97,14870505,-4239,-2711,6365,-2,-50,117,12898002,-5717,-3557,5463,-48,-83,84,12569294,-3009,-4256,5370,-2,-72,105,12174793,-5954,-481,-7034,-28,3,-124,13489625,-8339,-1972,-5753,-86,-48,-80,13226710,-7861,629,-6233,-66,40,-101,13686747,-9526,-538,-4400,-121,-3,-38,13489625,2874,5854,671,60,102,-46,15988214,1990,5496,-903,73,87,-56,15659506,-7923,-2720,-869,-97,-81,16,13095124,-8500,-1108,-72,-123,-23,23,13358295,-9502,-848,-2478,-125,-16,18,13423832,4197,4680,61,57,94,-64,15659506,4330,2837,-1813,48,87,-79,14673383,3093,4050,-1289,63,83,-72,15133420,1294,-6636,1752,56,-110,29,11714500,667,-5936,3491,42,-89,80,11845829,-8211,559,585,-116,48,18,13621211,-8457,-1461,2443,-124,-26,12,13292503,1284,-3350,4730,26,-43,117,12766416,-1006,5896,-3792,26,86,-90,15988214,3685,6129,2322,62,111,-8,16119799,-4636,5330,1411,-88,74,54,15790835,-5159,3394,3271,-61,99,51,14738919,-5629,3480,1230,-93,81,29,14804712,-4931,3566,-4176,-48,89,-77,14673127,-3644,2973,-5384,-25,79,-97,14410211,767,-559,-7888,29,5,-123,13489625,598,1000,-7474,25,51,-114,13752540,2983,-2192,4897,0,-46,118,13160917,6929,-4265,-211,47,-110,-43,12634831,6995,-4452,1652,50,-116,12,12700624,5038,-4858,1140,34,-122,-2,12371916,5007,4986,1700,74,101,-21,15856885,8118,2413,2525,93,80,32,14410212,6011,2753,4648,74,57,86,14673127,7535,1510,4382,79,50,86,13949918,8742,-3169,1859,97,-81,18,13029331,8439,-2631,3578,87,-63,68,13095380,7602,-1384,4841,63,-24,108,13358039,5906,-2775,4953,22,-62,109,13095124,386,3558,6165,-38,25,118,15199212,1954,1940,6243,-7,-16,126,14344419,-6930,2256,3529,-82,92,31,14147296,-8366,546,3124,-117,45,22,13621211,-6476,2442,-5327,-42,91,-78,14015711,2418,-3382,-5404,75,-79,-65,12634831,2710,-1745,-6606,85,-34,-88,13226710,-3175,619,-7024,-21,40,-119,13686747,-6389,-2798,-6234,-38,-76,-95,13095124,-7109,2071,1120,-92,87,13,14015711,-5535,-643,6789,-33,0,123,13424088,8029,673,-1700,80,43,-88,13752796,6518,156,-2658,62,27,-108,13621210,6929,2313,-1188,61,81,-77,14607334,-4417,-4263,-4333,-32,-111,-53,12569294,2888,-5386,2265,49,-109,42,12043208,-4507,-4890,-2338,-56,-109,-34,12240586,-6437,-3971,-1633,-67,-108,-4,12700624,-6766,-4002,-3974,-50,-113,-30,12832209,-7402,2217,-1267,-90,87,22,14015711,1749,-702,5374,0,-35,122,13424088,6599,3557,3003,83,89,36,15133420,5286,-1949,-3154,65,-48,-98,13226709,9213,-1292,3152,113,-16,56,13358039,8659,113,3803,100,23,75,13555418,-1521,7633,-1383,11,124,-24,16382714,3238,-5485,491,57,-113,-12,11977415,3364,-4783,-1252,60,-102,-47,12043208,-7005,-3652,3813,-87,-87,31,12569294,-5588,-4944,2692,-77,-99,20,12043208,575,5945,4490,-25,100,74,15988214,-6089,-4414,623,-83,-96,-9,12371916,1398,3464,-4663,64,89,-64,14673126,-7496,-3093,1560,-101,-77,2,12963538,6908,-3124,-1580,49,-81,-84,12963538,5113,-4409,-692,38,-110,-50,12371916,-4749,5695,-2348,-90,77,-47,15856628,-2204,2295,-6344,-17,71,-104,14147296,-5808,1911,5692,-44,81,87,13949918,-8819,-2712,-3280,-97,-82,-5,13095380,-3315,-6203,3259,-45,-102,60,11714500,-1865,-5694,4310,-2,-85,94,11780293,-265,-4677,4791,30,-57,109,12108744,5552,3549,-558,50,95,-68,15265005,6437,3884,1094,72,102,-23,15396591,-709,1579,-7207,-7,64,-110,13884125,3494,3159,6177,35,23,120,15002091,3368,387,5899,5,-29,124,13686747,4904,1623,5736,42,11,119,14147296,95,-1866,5213,27,-22,122,13226710,8747,-3225,200,95,-79,-32,13029331,-4207,-6259,1633,-73,-103,10,11780037,-4493,-5612,-296,-76,-99,-25,11977415,5628,1742,-2458,53,69,-92,14212833,4705,-1137,5409,6,-34,122,13358295,6345,150,5422,45,5,119,13555418,1600,-6454,-208,60,-110,-23,11714500,-5125,5724,-541,-103,73,13,15922421,-5924,3690,-803,-102,74,15,14804712,7007,-1623,-2612,59,-31,-108,13292502,-4909,1591,-6441,-19,65,-108,13818333,-2362,4526,-4679,-18,74,-102,15330798,8466,-1361,-1687,89,-17,-89,13358039,-5871,3969,-2647,-87,87,-29,14870505,8180,-2703,-1174,77,-67,-75,13095124,-4481,-4871,4339,-44,-97,70,11977415,6688,-3909,3490,44,-100,65,12898002,-1415,-3147,5611,32,-35,118,12700624],[0,2,41,0,41,163,0,111,138,0,138,1,2,0,1,2,1,62,97,62,1,97,1,109,147,41,2,147,2,63,3,4,5,3,5,6,170,129,3,170,3,6,122,123,4,122,4,60,4,3,139,4,139,60,51,6,5,51,5,49,5,72,73,5,73,49,123,72,5,123,5,4,6,51,89,6,89,170,7,128,130,7,130,8,9,7,8,9,8,110,8,161,138,8,138,110,160,161,8,160,8,130,9,42,43,9,43,7,140,42,9,140,9,141,77,11,10,77,10,145,120,94,10,120,10,12,12,10,11,12,11,127,76,127,11,76,11,77,119,120,12,119,12,155,14,15,13,14,13,19,32,34,13,32,13,15,133,19,13,133,13,169,13,34,168,13,168,169,15,14,16,15,16,173,17,18,16,17,16,14,16,18,59,16,59,144,16,144,143,16,143,173,19,20,17,19,17,14,30,122,18,30,18,17,20,28,30,20,30,17,133,131,20,133,20,19,22,23,21,22,21,136,21,23,82,21,82,87,21,87,86,21,86,93,101,121,22,101,22,180,23,22,121,23,121,81,24,25,26,24,26,124,29,25,24,29,24,103,24,162,104,24,104,103,25,28,27,25,27,26,30,28,25,30,25,29,27,125,79,27,79,26,28,20,131,28,131,27,122,30,29,122,29,123,32,33,31,32,31,34,168,34,31,168,31,157,32,15,173,32,173,91,33,32,91,33,91,92,157,31,33,157,33,158,159,158,33,159,33,92,35,36,37,35,37,38,44,45,35,44,35,38,184,166,35,184,35,45,36,118,117,36,117,37,36,35,166,36,166,137,37,117,65,37,65,39,39,40,38,39,38,37,155,44,38,155,38,40,40,39,68,40,68,99,41,117,118,41,118,163,114,113,42,114,42,140,167,43,42,167,42,113,128,7,43,128,43,179,181,179,43,181,43,167,44,127,76,44,76,45,45,76,78,45,78,184,48,46,47,48,47,132,47,92,91,47,91,132,105,95,47,105,47,46,48,183,116,48,116,46,50,51,49,50,49,149,84,90,50,84,50,52,51,50,90,51,90,89,52,54,57,52,57,84,149,53,52,149,52,50,54,52,53,54,53,96,74,75,53,74,53,149,71,142,54,71,54,96,56,57,55,56,55,58,66,67,55,66,55,142,97,83,56,97,56,63,83,84,57,83,57,56,142,55,57,142,57,54,58,147,63,58,63,56,58,64,65,58,65,147,58,55,67,58,67,64,122,60,59,122,59,18,59,61,152,59,152,144,61,59,60,61,60,139,63,2,62,63,62,97,68,39,65,68,65,64,66,174,98,66,98,67,66,70,153,66,153,174,68,64,67,68,67,98,70,71,69,70,69,153,102,101,69,102,69,178,142,71,70,142,70,66,178,69,71,178,71,96,72,103,104,72,104,73,149,49,73,149,73,74,74,73,104,74,104,162,154,75,74,154,74,162,96,53,75,96,75,178,75,154,102,75,102,178,78,76,77,78,77,182,77,145,146,77,146,182,157,158,78,157,78,182,80,81,79,80,79,125,79,81,121,79,121,177,124,26,79,124,79,177,135,156,80,135,80,125,82,23,81,82,81,80,156,87,82,156,82,80,83,88,90,83,90,84,109,88,83,109,83,97,85,86,87,85,87,156,85,134,148,85,148,150,150,94,86,150,86,85,89,90,88,89,88,160,161,160,88,161,88,109,130,170,89,130,89,160,91,173,143,91,143,132,92,47,95,92,95,159,93,86,94,93,94,120,93,120,119,93,119,126,136,21,93,136,93,126,94,150,145,94,145,10,99,68,98,99,98,100,155,40,99,155,99,119,100,126,119,100,119,99,100,98,174,100,174,175,153,69,101,153,101,180,177,121,101,177,101,102,103,72,123,103,123,29,116,171,105,116,105,46,105,171,164,105,164,137,166,95,105,166,105,137,106,107,108,106,108,152,106,151,181,106,181,167,107,113,114,107,114,183,167,113,107,167,107,106,108,48,132,108,132,143,183,48,108,183,108,107,109,1,138,109,138,161,111,112,110,111,110,138,110,112,141,110,141,9,111,0,163,111,163,165,115,141,112,115,112,172,112,111,165,112,165,172,114,115,116,114,116,183,140,141,115,140,115,114,172,171,116,172,116,115,117,41,147,117,147,65,118,36,137,118,137,164,118,164,165,118,165,163,162,24,124,162,124,154,131,135,125,131,125,27,175,136,126,175,126,100,155,12,127,155,127,44,130,128,129,130,129,170,129,176,139,129,139,3,129,128,179,129,179,176,133,134,135,133,135,131,134,85,156,134,156,135,134,133,169,134,169,148,136,175,180,136,180,22,139,176,151,139,151,61,152,108,143,152,143,144,150,148,146,150,146,145,157,182,146,157,146,168,169,168,146,169,146,148,152,61,151,152,151,106,175,174,153,175,153,180,154,124,177,154,177,102,184,78,158,184,158,159,166,184,159,166,159,95,165,164,171,165,171,172,181,151,176,181,176,179]]};
