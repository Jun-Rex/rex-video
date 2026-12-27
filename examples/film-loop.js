let renderFilm
function render(ctx) {
 const {width:w,height:h,THREE:T,canvas,pulse,progress:u,time:t,spring}=ctx
 if(!renderFilm){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(w,h,false); renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.5
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(42,w/h,.1,120)
  scene.background=new T.Color('#090817');scene.fog=new T.FogExp2(0x160931,.054)
  const group=new T.Group();scene.add(group)
  const cards=[],gold=new T.Color('#ff5932'),blue=new T.Color('#5b5aff')
  function light(x,y,z,color,intensity){const a=new T.PointLight(color,intensity,18);a.position.set(x,y,z);scene.add(a);return a}
  scene.add(new T.HemisphereLight(0xffede0,0x523dab,1.1))
  const fill=light(-3,3,3,0xff6022,120), glow=light(3,2,-2,0x6045ff,160)
  light(0,-2.5,5,0xffedc5,35)
  const n=46,geo=new T.BoxGeometry(.28,1.38,.105)
  const rail=new T.BoxGeometry(.2,.16,.115)
  const holes=new T.MeshBasicMaterial({color:0x140c2c})
  const shiny=new T.MeshStandardMaterial({color:0xfdf2dc,metalness:.23,roughness:.36})
  for(let i=0;i<n;i++){
    const card=new T.Group();group.add(card)
    const mat=new T.MeshStandardMaterial({color:i%10===0?0xffeee8:i%10>=6?0x655cff:0xff5425,metalness:.33,roughness:.25,emissive:i%10>=6?0x271670:0x791500})
    let panel=new T.Mesh(geo,mat);card.add(panel)
    for(const sign of [1,-1]){
       let square=new T.Mesh(rail,holes);square.position.y=sign*.536;card.add(square)
    }
    cards.push({card,mat})
  }
  const tri=new T.Shape();tri.moveTo(-.44,.7);tri.quadraticCurveTo(-.65,.82,-.65,.59);tri.lineTo(-.65,-.59);tri.quadraticCurveTo(-.65,-.82,-.44,-.7);tri.lineTo(.63,-.11);tri.quadraticCurveTo(.8,0,.63,.11);tri.lineTo(-.44,.7)
  const arrow=new T.Mesh(new T.ExtrudeGeometry(tri,{depth:.14,bevelSize:.05,bevelThickness:.05,bevelSegments:5}),shiny);scene.add(arrow)
  const dots=new Float32Array(1800)
  for(let i=0;i<dots.length;i++)dots[i]=Math.sin(i*4916.3+Math.sin(i*563.7))*10
  const points=new T.BufferGeometry();points.setAttribute('position',new T.BufferAttribute(dots,3))
  const stars=new T.Points(points,new T.PointsMaterial({color:0xede3ff,size:.018}));scene.add(stars)
  renderFilm=({time:t,progress:u,pulse,spring})=>{
   let lock=spring(t-.78,'glide'),intro=spring(t,'flow')
   group.rotation.set(.94-.7*lock,-.66+.53*lock,.36+.94*u)
   for(let i=0;i<n;i++){
    const {card,mat}=cards[i]
    const a=i/n*2*Math.PI+t*1.32
    const r=2.48+.25*Math.cos(a*3+u*5)*(1-lock)+pulse*.14
    card.position.set(r*Math.sin(a),r*Math.cos(a), (1-lock)*1.78*Math.sin(a*1.5+u*4))
    card.rotation.set(0, (1.34-.89*lock)+.36*Math.cos(a*3+t*1.7),-a,'ZXY')
    mat.emissiveIntensity=.8+1.55*Math.pow(Math.max(0,Math.cos(a*2-t*5)),12)+pulse
   }
   const entrance=spring(t-.65,'pop'); arrow.scale.setScalar(.01+1.43*entrance+(.15*pulse));arrow.rotation.y=(1-entrance)*Math.PI
   cam.position.set(1.05-1.05*intro,0,8.6+5.4*intro-.20*lock-.27*pulse);cam.lookAt(0,0,0)
   stars.rotation.z=u*.14;fill.intensity=75+45*pulse
   renderer.render(scene,cam)
  }
 }
 renderFilm(ctx)
}
