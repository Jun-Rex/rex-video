// Minimal interface exercise. Everything is constructed locally.
export const style = {lighting:'studio-3pt',background:'#082238',envIntensity:.62};
export default function build({group, box, ball, ring, cylinder, tube, pbr, view, smooth, TAU}){
  const porcelain=pbr('ceramic-glaze'), brass=pbr('brass'), blue=pbr('glossy-plastic',{color:0x0b3960});
  box([300,.2,300],0x091622,[0,-1.41,0]);
  cylinder(1.48,.18,brass,[0,-1.22,0]);
  cylinder(1.39,.13,blue,[0,-1.08,0]);
  cylinder(.32,.17,brass,[0,-.93,0], undefined,.18);
  const frame=group([0,.48,0]);
  ring(1.34,.052,brass,[0,0,0],frame);
  ball(.24,brass,[0,1.34,0],frame);
  const arm=group([0,1.34,0],frame);
  tube([[0,0,0],[0,-.56,0],[0,-1.6,0]],.025,brass,[0,0,0],arm);
  ball(.39,porcelain,[0,-1.65,0],arm);
  ring(.388,.013,brass,[0,-1.65,0],arm).rotation.x=Math.PI/2;
  return ({t,u})=>{
    arm.rotation.z=.48*Math.cos(TAU*t/2.55)*Math.exp(-t*.095);
    view({target:[0,.12,0],elev:11,az:24-40*smooth(0,1,u),dist:9.8});
  };
}
