// Rex Video origami — one sheet, one articulated surface, one moving camera.
// Original procedural environment. No fetched textures, media, characters or text.
export const style={lighting:'studio-3pt',shadows:true,target:[0,.4,0],radius:8,
  shadowMapSize:2048,shadowSpan:1.41,shadowBias:-.00014,shadowNormalBias:.009,shadowRadius:3};
const PI=Math.PI,D=PI/180,TAU=2*PI,{sin,cos,abs,min,max,pow,sqrt}=Math;
const clamp=x=>min(1,max(0,x));
function ease(a,b,t){
  const u=clamp((t-a)/(b-a));
  return u*u*u*(10+u*(6*u-15));
}
const mix=(a,b,u)=>a+(b-a)*u;
const colors={white:'#fff8e7',red:'#f14e38',yellow:'#ffbd2e',blue:'#5d9de8',green:'#55bb82'};
export function describe(prompt='',seconds=8){
  if(!Number.isInteger(seconds)||seconds<5||seconds>12)throw Error('origami 需 5 到 12 整秒');
  if(typeof prompt!=='string'||!/(船|纸舟|放舟|paper boat)/i.test(prompt)||
    /折鹤|纸鹤|纸飞机|折成花|折成鸟|不要桥|不经过桥|没有桥|不用桥/.test(prompt))throw Error('origami 仅支持一张纸折船、落水和穿过石拱桥');
  const p=prompt.replace(/[「“【][^」”】]+[」”】]/g,'');
  const paper=/红色?的?纸|红船|朱红|赤红/.test(p)?'red':
    /黄(色)?(的)?纸|金纸|黄船|明黄/.test(p)?'yellow':/蓝色?的?纸|蓝船|天蓝|靛蓝/.test(p)?'blue':
    /绿(色)?(的)?纸|绿船|青纸/.test(p)?'green':'white';
  const hour=/夜晚|夜色|夜里|月夜|月光|星夜|深夜|夜幕/.test(p)?'moon':
    /夕阳|晚霞|傍晚|日落|黄昏|落日/.test(p)?'sunset':/清晨|晨光|朝阳|晨雾|日出|清早/.test(p)?'dawn':'day';
  const season=/秋|枫/.test(p)?'autumn':/春|樱花/.test(p)?'spring':'summer';
  const direction=/(向左|往左|从右(?:向|往|到)左|右边.*左边)/.test(p)?-1:1;
  const marks=[[.025,'中折'],[.104,'收左角'],[.151,'收右角'],[.211,'翻起船舷'],
    [.295,'反折船底'],[.36,'撑开'],[.515,'落水'],[.735,'驶入桥洞'],[.859,'离开桥洞']];
  return {paper,hour,season,direction,events:marks.map(([t,label],i)=>({
    start:+(t*seconds).toFixed(4),end:+((marks[i+1]?.[0]??1)*seconds).toFixed(4),label}))};
}

// Material coordinates in the plane of each closed half. The original rectangle
// is 2L by 2(L+H). Each crease clips polygons once, before the first frame.
const L=1.42,H=.984,K=.441;
const crease=[
  {a:[0,L],b:[-L,0],sign:-1,from:.104,to:.188,side:0},
  {a:[0,L],b:[L,0],sign:1,from:.151,to:.231,side:0},
  {a:[-L,0],b:[L,0],sign:-1,from:.211,to:.29,side:1},
  {a:[-L+K,0],b:[-L,K],sign:1,from:.295,to:.361,side:0},
  {a:[L-K,0],b:[L,K],sign:-1,from:.306,to:.373,side:0},
  {a:[-L,K],b:[L,K],sign:1,from:.36,to:.435,side:1,wing:true}
];
function cut(poly,d,sign){
  const out=[];
  for(let j=0;j<poly.length;j++){
    const p=poly[j],q=poly[(j+1)%poly.length],x=sign*d(p),y=sign*d(q);
    if(x>=-1e-8)out.push(p);
    if(x*y<0&&abs(x)>1e-8&&abs(y)>1e-8)out.push(p.map((v,i)=>mix(v,q[i],x/(x-y))));
  }
  return out;
}
function sheet(){
  let pieces=[];
  for(const side of [1,-1]){
    const points=[[-L,-H],[L,-H],[L,L],[-L,L]].map(([x,y])=>[x,y,x,y]);
    pieces.push({side,points,steps:[]});
  }
  for(const [i,{a,b,sign,wing}] of crease.entries()){
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    const nx=-dy/length,ny=dx/length;
    const d=p=>nx*(p[0]-a[0])+ny*(p[1]-a[1]);
    const next=[];
    for(const face of pieces){
      if(wing&&!face.steps.includes(2)){next.push(face);continue}
      for(const s of [-sign,sign]){
        const fragment=cut(face.points,d,s);
        if(fragment.length<3)continue;
        const steps=face.steps.slice();
        if(s===sign){
          steps.push(i);
          if(!wing)for(let j=0;j<fragment.length;j++){
            const p=fragment[j],h=d(p);
            fragment[j]=[p[0]-2*nx*h,p[1]-2*ny*h,p[2],p[3]];
          }
        }
        next.push({side:face.side,points:fragment,steps});
      }
    }
    pieces=next;
  }
  return pieces.map(({side,points,steps})=>({side,steps,source:points.map(p=>[p[2],p[3]])}));
}
export const panels=sheet();
function turn(v,a,b,angle){
  const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);
  const tx=dx/l,ty=dy/l;
  const x=v[0]-a[0],y=v[1]-a[1],z=v[2],u=x*tx+y*ty,h=-x*ty+y*tx;
  const q=h*cos(angle)-z*sin(angle);
  return [a[0]+tx*u-ty*q,a[1]+ty*u+tx*q,h*sin(angle)+z*cos(angle)];
}
// The outer flaps deliberately stop short of flat, so the gunwales enclose a volume.
export function fold(face,u){
  const side=face.side,half=(1-ease(.022,.103,u))*PI/2;
  return face.source.map(([x,y])=>{
    let v=[x,L-(L-y)*cos(half),side*(L-y)*sin(half)];
    for(const i of face.steps){
      const {a,b,from,to,wing}=crease[i];
      let theta=ease(from,to,u)*(wing?1.126:PI);
      if(i===2)theta*=-side;
      if(i===0||i===4)theta*=-1;
      if(wing)theta*=side;
      v=turn(v,a,b,theta);
    }
    return v;
  });
}
function paper(k,root,c){
  const {T}=k;
  const tone=new T.Color(colors[c.paper]);
  const pieces=panels.map((face,i)=>{
    const geo=new T.BufferGeometry();
    const points=new T.BufferAttribute(new Float32Array(3*face.source.length),3);
    geo.setAttribute('position',points);
    const ids=[];
    for(let j=1;j+1<face.source.length;j++)ids.push(0,j,j+1);
    geo.setIndex(ids);
    const wing=face.steps.includes(2),corner=face.steps.includes(0)||face.steps.includes(1);
    const gain=wing?(face.steps.includes(5)?1.05:.664):corner?.775:1;
    const tint=tone.clone().multiplyScalar(gain*(face.side>0?1:.89));
    if(corner&&face.steps.includes(1))tint.lerp(new T.Color('#9fb6dd'),.175);
    if(wing&&!face.steps.includes(5))tint.lerp(new T.Color('#9fb7c3'),.12);
    const m=new T.MeshStandardMaterial({color:tint,roughness:.84,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetUnits:-2*(i+1),emissive:tint,emissiveIntensity:c.hour==='moon'?.13:.039});
    const mesh=k.mesh(geo,m,[0,0,0],root);mesh.frustumCulled=false;
    const stroke=new T.BufferGeometry();
    stroke.setAttribute('position',points);
    stroke.setIndex(face.source.map((_,j)=>j));
    const edge=new T.LineLoop(stroke,new T.LineBasicMaterial({color:'#634939',transparent:true,opacity:.18}));
    edge.frustumCulled=false;root.add(edge);
    return {face,geo,points,m,edge};
  });
  return u=>{
    for(const {face,geo,points,m,edge} of pieces){
      m.color.lerpColors(tone,m.userData.tint??=m.color.clone(),ease(.056,.31,u));
      edge.material.opacity=.245*ease(.065,.31,u);
      fold(face,u).forEach((p,i)=>points.setXYZ(i,...p));
      points.needsUpdate=true;geo.computeVertexNormals();
    }
  };
}

const palettes={
  day:{sky:'#b1d6ca',mist:'#93bfcc',sun:'#ffc387',shade:'#9dc2e1',light:2.65,
    water:'#063d45',rim:'#1c9488',spark:'#fff8d9',bank:'#33533a'},
  dawn:{sky:'#ffe4bb',mist:'#f5d5b5',sun:'#ffddaf',shade:'#98bde0',light:2.31,
    water:'#2d666e',rim:'#80b2aa',spark:'#ffecd2',bank:'#4f6047'},
  sunset:{sky:'#f2a873',mist:'#db9982',sun:'#ffa85c',shade:'#acc9ed',light:3.15,
    water:'#164358',rim:'#549092',spark:'#ffba68',bank:'#4e4b38'},
  moon:{sky:'#1d3764',mist:'#153966',sun:'#b7ddff',shade:'#72a1f6',light:1.33,
    water:'#071c38',rim:'#127382',spark:'#b7eefc',bank:'#10283b'}
};
function setLight(k,c,P){
  const {T,scene,rig,renderer}=k,night=c.hour==='moon';
  scene.background=new T.Color(P.sky);scene.fog=new T.FogExp2(P.mist,night?.027:.019);
  scene.environmentIntensity=night?.16:.276;
  renderer.toneMappingExposure=night?.939:.951;
  const {key,fill,ambient,rim}=rig.lights;
  key.position.set(-17,19,-5);key.color.set(P.sun);key.intensity=P.light;
  key.shadow.radius=3.5;key.shadow.camera.near=.12;key.shadow.camera.far=65;
  key.shadow.camera.updateProjectionMatrix();
  fill.color.set(P.shade);fill.position.set(9,12,10);fill.intensity=night?.54:.94;
  rim.position.set(12,15,-13);rim.color.set(P.sun);rim.intensity=night?.66:1.28;
  ambient.intensity=night?.18:.41;
}
function art(k){
  const {T}=k,mats=new Map(),batch=new Map();
  let index=71;
  const random=()=>k.random(index++);
  const pick=arr=>arr[Math.floor(random()*arr.length)];
  function mat(col){
    if(!mats.has(col))mats.set(col,new T.MeshStandardMaterial({color:col,roughness:.87,flatShading:true}));
    return mats.get(col);
  }
  const geos={
    pebble:new T.DodecahedronGeometry(1,0),bush:new T.IcosahedronGeometry(1,1),
    tip:new T.ConeGeometry(1,1,5),log:new T.CylinderGeometry(.72,1,1,7),
    block:new T.BoxGeometry(1,1,1),pad:new T.CylinderGeometry(1,1,1,15,1,false,.21,5.88)
  };
  function piece(key,color,pos,size,rotation=[0,0,0]){
    const o=new T.Object3D();
    o.position.set(...pos);o.scale.set(...size);
    if(rotation.isQuaternion)o.quaternion.copy(rotation);else o.rotation.set(...rotation);
    o.updateMatrix();
    if(!batch.has(key))batch.set(key,[]);
    batch.get(key).push([o.matrix,new T.Color(color)]);
  }
  function branch(from,to,r,color){
    const A=new T.Vector3(...from),B=new T.Vector3(...to);
    const delta=B.clone().sub(A),l=delta.length();
    piece('log',color,A.lerp(B,.5).toArray(),[r,l,r],
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));
  }
  function finish(){
    for(const [kind,list] of batch){
      const m=new T.InstancedMesh(geos[kind],mat('#ffffff'),list.length);
      list.forEach(([matrix,color],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color)});
      m.castShadow=!['pad','tip'].includes(kind);m.receiveShadow=true;k.scene.add(m);
    }
  }
  return {random,pick,mat,piece,branch,finish};
}
const archRadius=2.23,archCenter=.137,bridgeHalf=.84;
function bridge(k,a,c){
  const {T}=k,{random:r,pick,mat,piece,branch}=a;
  const stone=['#949d91','#838f85','#777f74','#838779','#aaa28e','#b8ac97'];
  const caps=['#bab5a1','#c1b49f','#a6a993'];
  const dark=['#515c58','#56605c','#5e7168','#737b70'];
  const n=17,R=archRadius+.377;
  const wedge=(inner,outer,a0,a1,d,x,color,bevel)=>{
    const points=[];
    for(let j=0;j<=4;j++){const q=mix(a0,a1,j/4);points.push(new T.Vector2(cos(q)*outer,sin(q)*outer))}
    for(let j=4;j>=0;j--){const q=mix(a0,a1,j/4);points.push(new T.Vector2(cos(q)*inner,sin(q)*inner))}
    const g=new T.ExtrudeGeometry(new T.Shape(points),{depth:d,bevelEnabled:!!bevel,
      bevelSegments:2,bevelSize:bevel,bevelThickness:bevel,steps:1});
    g.translate(0,0,-d/2);g.rotateY(-PI/2);
    k.mesh(g,mat(color),[x,archCenter,0]);
  };
  wedge(archRadius+.046,R-.024,0,PI,1.55,0,'#535955',0);
  for(let j=0;j<n;j++){
    const q=j*PI/n;
    wedge(archRadius,R,q+.009,q+PI/n-.009,2*bridgeHalf,0,pick(stone),.009);
    if(j===8)for(const side of [-1,1]){
      wedge(archRadius+.048,R+.086,q+.011,q+PI/n-.011,.115,side*.876,'#ccb58d',.012);
      const ornament=k.cylinder(.083,.037,mat('#8a6644'),[side*.947,2.613,0]);ornament.rotation.z=PI/2;
    }
  }
  const D=2.876;
  for(const sign of [-1,1]){
    for(let j=0;j<9;j++){
      const bottom=-.36+j*.36,top=bottom+.35;
      const inner=bottom<=archCenter?R:sqrt(max(0,R*R-pow(bottom-archCenter,2)));
      const span=4.97-inner,count=Math.ceil(span/.81);
      for(let i=0;i<count;i++){
        const dist=inner+(i+.5)*span/count;
        k.box([1.55+r()*.04,.342,span/count-.006],mat(pick(j<3?dark:stone)),
          [0,(top+bottom)/2,sign*dist],undefined,.022);
      }
    }
    k.box([1.794,.87,.545],mat('#657067'),[0,-.231,sign*(archRadius+.24)],undefined,.026);
    // Fill the small triangular spaces between the arch and the masonry courses.
    const pts=[new T.Vector2(sign*5,-.38),new T.Vector2(sign*(archRadius+.19),-.38)];
    for(let j=0;j<=32;j++)pts.push(new T.Vector2(sign*(archRadius+.19)*cos(j*PI/64),archCenter+(archRadius+.19)*sin(j*PI/64)));
    pts.push(new T.Vector2(0,D),new T.Vector2(sign*5,D));
    const g=new T.ExtrudeGeometry(new T.Shape(pts),{depth:1.439,bevelEnabled:false});
    g.translate(0,0,-.7195);g.rotateY(-PI/2);k.mesh(g,mat('#56615c'));
  }
  for(let j=-9;j<=9;j++){
    const z=j*.525;
    k.box([1.874,.156,.519],mat(pick(caps)),[0,D+.048,z],undefined,.022);
    if(j%2===0)for(const side of [-1,1]){
      const x=.769*side;
      k.box([.188,.633,.186],mat(pick(stone)),[x,D+.405,z],undefined,.012);
      k.box([.252,.08,.246],mat(pick(caps)),[x,D+.735,z],undefined,.019);
      piece('pebble','#a39d87',[x,D+.828,z],[.087,.083,.087]);
    }
  }
  for(const side of [-1,1]){
    for(const [h,t] of [[.56,.111],[.241,.075]])k.box([.11,t,9.28],mat('#837969'),[side*.769,D+h,0],undefined,.015);
    for(let i=0;i<68;i++){
      const z=(r()-.5)*9,sz=.09+r()*.197;
      piece('bush',pick(['#485d30','#718342','#b1ad5e','#475932']),[side*.807,D+.911*sz-.18,z],[.105,sz*.5,sz*1.5]);
      if(r()<.33){
        const l=.28+.74*r();
        for(let j=0;j<8;j++)piece('pebble',pick(['#334e21','#628336','#80933b']),
          [side*(.898+.052*sin(j)),D-.043-j*l/8,z+.044*cos(j*1.3)],[.056,.119,.076],[.1*j,.17*j,-.29]);
      }
    }
  }
  // Stone approaches continue down to each bank behind the parapet.
  for(const sz of [-1,1]){
    const height=sz>0?.242:.649,steps=10;
    const top=D+.11;
    for(let j=0;j<steps;j++){
      const z=sz*(5.106+.382*j),h=mix(top,height,(j+1)/steps);
      piece('block',caps[j%3],[0,h/2,z],[1.775,h,.381]);
      piece('block',stone[(j+2)%stone.length],[0,h+.011,z],[1.819,.048,.378]);
      for(const sx of [-1,1]){
        piece('block',stone[j%4],[sx*.849,h/2+.093,z],[.16,h+.21,.376]);
        if(j%3===0)piece('block','#999987',[sx*.856,h+.366,z],[.149,.59,.139]);
      }
    }
    for(const sx of [-1,1]){
      const y1=top+.68,y2=height+.68;
      branch([sx*.85,y1,sz*4.765],[sx*.85,y2,sz*8.642],.088,'#8a806d');
    }
  }
  // Warm sources at the actual portals, with housings and hanging rods.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const q=[sx*1.031,2.18,sz*1.932];
    const glow=new T.MeshStandardMaterial({color:'#ff8738',emissive:'#ff5010',emissiveIntensity:c.hour==='moon'?2.5:.61});
    const lamp=k.ball(.124,glow,q);lamp.scale.y=1.63;
    for(const sign of [-1,1])k.cylinder(.101,.052,mat('#4a3931'),[q[0],q[1]+sign*.17,q[2]]);
    piece('block','#453323',[q[0],q[1]+.335,q[2]],[.022,.316,.023]);
    piece('block','#453323',[sx*.913,q[1]+.493,q[2]],[.291,.046,.04]);
    if(c.hour==='moon'){
      const l=new T.PointLight('#ff843e',1.35,2.8);l.position.set(...q);k.scene.add(l);
    }
  }
}
function garden(k,a,c,P){
  const {random:r,pick,piece,branch}=a;
  const leaves=c.season==='autumn'?['#924726','#c15321','#e0952a','#d56922','#e9b844']:
    c.season==='spring'?['#fbafae','#ffc4bf','#f69a9f','#f4c4c4','#e47883']:
    ['#375527','#6a842a','#8aa939','#abc144','#539349'];
  const grasses=['#355839','#788f34','#9ba945','#516329','#476431'];
  const pebbles=['#576553','#636753','#999075','#a79e89','#737e70'];
  for(const sign of [-1,1]){
    piece('block',P.bank,[0,sign>0?-.389:.037,7.03*sign],[54,1.18,7.5]);
    for(let q=0;q<376;q++){
      const x=-17+34*r(),z=(3.69+2.48*r())*sign;
      if(abs(x)<1.16)continue;
      const h=(sign>0?.22:.55)+r()*.23;
      const size=.27+r()*.42;
      piece('bush',pick(grasses),[x,h,z],[size,.44*size,size*.89],[.18,r(),.06]);
      if(q%4===0)for(let j=0;j<3;j++)piece('pebble',pick(['#e2a72c','#ffd07d','#e9d9ba']),
          [x+.12*j,h+.18,z+.06*j],[.044,.065,.047],[r(),0,r()]);
    }
    for(let i=0;i<64;i++){
      const x=(i-32)*.55,z=sign*(3.39+r()*.29);
      if(abs(x)<1.14)continue;
      const top=sign>0?.196+.15*r():.52+.19*r();
      piece('block',pick(pebbles),[x,top-.451,z],[.572,.9,1.04],[.045*r(),.12*r(),.014]);
      for(let j=0;j<6;j++){
        const bx=x+.48*(r()-.5),bz=z-.45*sign;
        const radius=.098+r()*.29,y=.032+r()*.25;
        piece('pebble',pick(pebbles),[bx,y-.09,bz],[radius,.81*radius,radius*.89],[.18,r(),.045]);
        if(j%2===0)piece('bush',pick(grasses),[bx,y+.08,bz],[.247,.122,.155]);
      }
      for(let j=0;j<13;j++){
        const h=.1+r()*.46;
        piece('tip',pick(grasses),[x+.5*(r()-.5),top+h*.32,z-.39*sign+r()*.43],[.035,h,.055],
          [sign*(-.59+r()*.89),.3,.83*(r()-.5)]);
      }
      if(r()>.69){
        const z0=z-sign*.25,h=.236+r()*.32;
        piece('tip','#73934c',[x,top+h/2,z0],[.017,h,.015]);
        piece('pebble',pick(['#ffd85b','#ee824a','#f4e0b5']),[x,top+h,z0],[.089,.068,.082]);
      }
    }
  }
  for(let j=0;j<15;j++){
    const x=-20+2.81*j,z=-4.96-2.12*r();
    if(abs(x)<1.84)continue;
    const h=2+r()*2.41,tilt=r()*1.28-.62;
    branch([x,.4,z],[x+tilt,h,z],.142,'#5d4831');
    for(let i=0;i<8;i++){
      const dx=1.78*(r()-.5),dz=1.84*(r()-.5),y=h+.61+r()*1.29;
      branch([x+tilt*.67,h*.72,z],[x+dx,y,z+dz],.055,'#5d4831');
      const size=.53+r()*.71;
      piece('bush',pick(leaves),[x+dx,y,z+dz],[size,size*.73,size]);
      for(let q=0;q<16;q++){
        const theta=TAU*r(),s=.17+r()*.21;
        piece('pebble',pick(leaves),[x+dx+size*cos(theta),y+(r()-.43)*size,z+dz+size*sin(theta)],
          [s,s*.71,s],[r(),r(),r()]);
      }
    }
  }
  for(let i=0;i<12;i++){
    const xx=(i-6)*2.42,zz=-9.2-r()*4.4,h=2+r()*1.72;
    piece('block','#dfd8bc',[xx,h/2,zz],[2.16,h,2]);
    for(const s of [-1,1]){
      const tilt=s*.446;
      piece('block','#2b4242',[xx,h+.349,zz+.615*s],[2.68,.146,1.53],[tilt,0,0]);
      for(let j=0;j<5;j++){
        const x=xx-.819+j*.37;
        piece('block','#473831',[x,1.36,zz+1.01],[.294,.927,.046]);
        piece('block',c.hour==='moon'?'#efa456':'#476268',[x,1.36,zz+1.033],[.215,.758,.021]);
      }
    }
  }
  for(let i=0;i<28;i++){
    const x=(r()-.5)*42;
    piece('bush',pick(['#436050','#416a60','#7d9582']),[x,-.3,-14-r()*8],[2+r()*4,3.2+r()*5.2,5.5]);
  }
  for(let i=0;i<73;i++){
    const x=r()*21-10.5,z=(r()>.5?1:-1)*(1.53+r()*.99);
    const rad=.061+r()*.185;
    piece('pad',pick(['#5e853a','#8da341','#487745']),[x,.029,z],[rad,.024,rad],[.04,r()*TAU,.04]);
    if(i%7===0)for(let j=0;j<7;j++){
      const a=TAU*j/7;
      piece('pebble',j===0?'#f7c342':'#ffc8b4',[x+.048*cos(a),.107,z+.048*sin(a)],[.048,.084,.037],[sin(a)*.89,0,-cos(a)*.89]);
    }
  }
}

const splash=.515,source=-7.02;
export function path(u,seconds=9,dir=1){
  const water=clamp((u-splash)/(1-splash)),clock=(u-splash)*seconds;
  const drift=water*water*(2-water);
  const x=source+14.46*drift;
  const start=1-ease(.01,.133,u);
  const fall=clamp((u-.432)/(splash-.432));
  const y=clock<0?mix(1.26-.62*start+.13*sin(u*PI*2.2),-.06,fall*fall):
    -.06-.128*Math.exp(-5.4*clock)*sin(15*clock)+.021*sin(5.8*clock);
  const z=.16*sin(4*water)+.07*sin(clock*1.56);
  const tilt=.049*sin(4.93*clock)*min(1,ease(.437,.586,u))+.048*sin(TAU*u)*start;
  return {x:dir*x,y,z,yaw:dir*(.113*sin(2.24*clock)+.023),roll:tilt,pitch:.048*cos(3.5*clock),clock,water};
}
function water(k,P,c){
  const {T,camera,renderer,scene}=k;
  const rt=new T.WebGLRenderTarget(Math.round(k.width*.55),Math.round(k.height*.55),{
    minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,type:T.HalfFloatType});
  const mirror=new T.PerspectiveCamera(),direction=new T.Vector3();
  const uniforms={clock:{value:0},elapsed:{value:0},origin:{value:new T.Vector2(source*c.direction,0)},
    boat:{value:new T.Vector2()},side:{value:c.direction},night:{value:c.hour==='moon'?1:0},
    deep:{value:new T.Color(P.water)},rim:{value:new T.Color(P.rim)},sun:{value:new T.Color(P.spark)},
    surface:{value:rt.texture},resolution:{value:new T.Vector2(k.width,k.height)}};
  const vertexShader=`
    varying vec3 pos; uniform float clock,elapsed;uniform vec2 origin;
    void main(){
      vec3 p=(modelMatrix*vec4(position,1.)).xyz;
      float r=length(p.xz-origin),q=r-max(0.,elapsed)*1.73;
      float ripple=sin(20.*q)*exp(-6.*q*q)*.037*exp(-max(0.,elapsed)*.47)*step(0.,elapsed);
      p.y+=.008*sin(4.1*p.x+3.7*p.z-clock*2.)+.009*sin(2.41*p.z-3.12*p.x+clock*1.17)+ripple;
      pos=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`;
  const fragmentShader=`
    varying vec3 pos;
    uniform float clock,elapsed,side,night;
    uniform vec3 deep,rim,sun;
    uniform vec2 boat,origin,resolution;
    uniform sampler2D surface;
    float hash(vec2 x){
      vec3 q=fract(x.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p){
      vec2 q=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(q),hash(q+vec2(1.,0.)),f.x),mix(hash(q+vec2(0.,1.)),hash(q+1.),f.x),f.y);
    }
    void main(){
      vec2 p=pos.xz;vec3 v=normalize(cameraPosition-pos);
      float t=clock,wet=step(0.,elapsed),life=max(0.,elapsed);
      vec2 shift=vec2(-side*t*.45,.17*sin(.7*t));
      float n=noise(p*vec2(2.3,9.1)+shift*1.1)*.65+noise(p*vec2(4.5,11.7)+shift*2.3)*.35;
      float n2=noise(p*vec2(3.3,6.2)-shift*.6+4.);
      vec2 delta=p-origin;
      float r=length(delta),dist=r-life*1.73;
      float ripple=(sin(22.*dist)*exp(-4.5*dist*dist)+.66*sin(24.*dist+3.)*exp(-8.*pow(abs(dist+.47),2.)))*exp(-.56*life)*wet;
      vec2 q=(p-boat)*vec2(side,1.);
      float wakeD=abs(q.y)-.17-.29*(.87-q.x);
      float wake=(1.-smoothstep(.05,1.,q.x))*smoothstep(-4.3,-1.5,q.x)*wet;
      float trail=exp(-48.*wakeD*wakeD)*(.58+.42*sin(37.*wakeD+3.*t))*wake*smoothstep(0.,.4,life);
      vec2 slope=vec2(n-.5,n2-.5)*vec2(.12,.22);
      slope+=delta/(r+.001)*ripple*.125+vec2(.32,sign(q.y))*trail*.085;
      vec2 uv=gl_FragCoord.xy/resolution;uv.y=1.-uv.y;
      uv+=vec2(slope.x,-slope.y)*vec2(.31,.20);
      vec3 reflected=textureLod(surface,clamp(uv,vec2(.001),vec2(.999)),.38).rgb;
      vec3 normal=normalize(vec3(slope.x,1.,slope.y));
      float fresnel=.181+.719*pow(1.-clamp(dot(v,normal),0.,1.),2.);
      float jade=.39*noise(p*.68)+.24*n+.15*(1.-abs(p.y)*.26);
      vec3 color=mix(deep,rim,jade);
      float under=1.-smoothstep(.70,1.26,abs(p.x+.09));
      float bank=smoothstep(1.73,3.3,abs(p.y));
      color*=1.-.69*under-.21*bank;
      float ray=pow(1.-abs(noise(p*vec2(2.3,3.8)+shift*.28+n*.22)-.5),19.);
      color+=rim*ray*.096*(1.-under);
      color=mix(color,reflected,fresnel);
      float lamp=pow(max(0.,dot(reflect(-v,normal),normalize(vec3(-.19,.72,-.81)))),58.);
      float glint=smoothstep(.837,.97,n+.054*n2);
      color+=sun*(.147*lamp+.62*glint)*(1.-.86*under);
      float foam=trail*(.18+.61*n)+abs(ripple)*.42;
      color=mix(color,vec3(.68,.925,.89),clamp(foam*.68,0.,.61));
      color*=1.-.66*exp(-pow(abs(q.x)/1.15,2.)-pow(abs(q.y)/.46,2.))*wet;
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms});
  const stream=k.mesh(new T.PlaneGeometry(44,10,286,97).rotateX(-PI/2),mat);
  stream.castShadow=stream.receiveShadow=false;
  return (t,p)=>{
    uniforms.clock.value=t;uniforms.elapsed.value=p.clock;
    uniforms.boat.value.set(p.x,p.z);
    mirror.copy(camera);
    camera.getWorldDirection(direction);direction.y=-direction.y;
    mirror.position.y=-camera.position.y;
    mirror.lookAt(direction.add(mirror.position));
    stream.visible=false;
    const target=renderer.getRenderTarget();
    renderer.setRenderTarget(rt);renderer.render(scene,mirror);renderer.setRenderTarget(target);
    stream.visible=true;
  };
}
function details(k,c,P){
  const {T}=k;
  const drops=[],petals=[];
  const bead=new T.IcosahedronGeometry(.022,1);
  const mat=new T.MeshPhysicalMaterial({color:'#c6f4f6',metalness:.31,roughness:.163,clearcoat:.79});
  for(let j=0;j<46;j++){
    const m=k.mesh(bead,mat),angle=j*2.4;
    m.castShadow=false;
    drops.push({m,angle,speed:.4+k.random(j+55)*1.11,duration:.24+.33*k.random(j+87),size:.54+.99*k.random(144+j)});
  }
  const petalGeo=new T.SphereGeometry(1,7,4);
  const shades=c.season==='autumn'?['#f9a13b','#dd6638','#fde186']:c.season==='spring'?['#fff4d7','#ffadbd','#f8a69d']:['#fae898','#c1db5a','#e3c95b'];
  for(let j=0;j<51;j++){
    const m=k.mesh(petalGeo,new T.MeshStandardMaterial({color:shades[j%3],roughness:.7}));
    const scale=.52+.74*k.random(j+216);
    m.scale.set(.078*scale,.009,.036*scale);m.castShadow=false;
    petals.push({m,x:-14+24*k.random(j+128),z:(j%2===0?1:-1)*(.93+1.67*k.random(j+193)),a:k.random(j+252)*TAU});
  }
  return (p,t)=>{
    for(const {m,angle,speed,duration,size} of drops){
      const s=p.clock/duration;
      m.visible=s>=0&&s<=1;
      if(m.visible){
        const r=.28+speed*p.clock;
        m.position.set(c.direction*source+cos(angle)*(r+1.14),.54*speed*4*s*(1-s),sin(angle)*r);
        m.scale.set(size,1.3*size*(1.25-s),size);m.rotation.z=s*PI;
      }
    }
    for(const {m,x,z,a} of petals){
      m.position.set(x+c.direction*t*(.42+.11*sin(a)),.047+.012*sin(a+2*t),z+.129*sin(a+t));
      m.rotation.set(.031*sin(t+a),a+t*.57,.14*cos(t*2.3+a));
    }
  };
}
function lens(k,c,p,u){
  const ratio=k.width/k.height,fov=ratio<1?42:31;
  const reveal=ease(.028,.28,u),near=ease(.18,.47,u);
  const crossing=ease(.681,.782,u)*(1-ease(.836,.952,u));
  const pan=ease(.653,.93,u);
  const az=c.direction*(mix(0,21,reveal)-81*ease(.40,.684,u)+111*pan-37*ease(.877,1,u));
  const elev=67-34*reveal-16*near-8*ease(.53,.68,u)+36*crossing+9*ease(.855,1,u);
  const h=mix(6.34,3.18,reveal)+.57*ease(.42,.597,u)+1.94*crossing;
  const w=mix(4.27,3.82,reveal)+.98*ease(.422,.59,u)+1.94*crossing-.63*ease(.846,1,u);
  const dist=max(h,w/ratio)/(2*Math.tan(fov*D/2));
  const centerY=mix(p.y+1.42,p.y+.428,ease(.04,.18,u))+ease(.23,.422,u)*.279+.53*crossing+.3*ease(.56,.667,u)*(1-ease(.703,.791,u));
  return {az,elev,dist,fov,target:[p.x+c.direction*.72*ease(.48,.659,u)*(1-ease(.68,.789,u)),centerY,p.z],near:.034,far:145};
}
export default function build(k){
  const c=describe(k.prompt,k.seconds),P=palettes[c.hour],a=art(k);
  setLight(k,c,P);garden(k,a,c,P);bridge(k,a,c);a.finish();
  const root=k.group(),act=paper(k,root,c),reflect=water(k,P,c),spray=details(k,c,P);
  return ({f,t})=>{
    const u=f/(k.fps*k.seconds-1),p=path(u,k.seconds,c.direction);
    act(u);
    root.position.set(p.x,p.y,p.z);root.rotation.set(p.pitch,p.yaw,p.roll);
    k.view(lens(k,c,p,u));spray(p,t);reflect(t,p);
  };
}
