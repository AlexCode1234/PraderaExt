import * as THREE from "three";
import { alturaTierra, avistamiento, intensidadFloracion, PASARELA, PUENTE_Y } from "../src/entornos";
import { rngSemilla } from "./navegacion";
import { batch, type Item } from "./entornoMesh";

export type LandscapeBlock = { c: THREE.Vector3; r: number };

function lighthouse(parent: THREE.Group, blocks: LandscapeBlock[]) {
  const root = new THREE.Group(); root.name = "Faro Monumental de La Serena";
  const x = -5.35, z = -.8, y = alturaTierra("playa",x,z);
  root.position.set(x,y,z); parent.add(root);
  blocks.push({ c: new THREE.Vector3(x,y,z), r: 2.12 });
  const red="#ad493b", cream="#eee8d9", wine="#77404a";
  const boxes: Item[] = [
    [0,.06,0,4.25,.21,2.64,red], [0,.19,0,4.08,.18,2.48,cream],
    [0,.64,0,3.68,.88,2.04,cream], [0,1.12,0,3.88,.15,2.2,red],
    [0,.31,1.13,1.7,.2,.32,cream], [0,.2,1.37,1.7,.16,.3,cream], [0,.11,1.58,1.7,.15,.25,cream],
    [0,4.91,0,1.03,.15,1.01,red], [0,5.1,0,1.12,.12,1.1,red],
    [0,5.5,0,.76,.08,.76,red], [0,5.9,0,.77,.09,.77,wine],
  ];
  for (const side of [-1,1]) {
    for (let i=0;i<6;i++) {
      const px=side*(.22+i*.3); boxes.push([px,1.23,1.04,.144,.18,.16,red], [px,1.23,-1.04,.144,.18,.16,red]);
    }
    for (let i=0;i<3;i++) boxes.push([side*1.84,1.23,(i-1)*.56,.17,.18,.18,red]);
    for (const px of [.39,.86,1.36]) {
      boxes.push([px*side,.58,1.034,.24,.43,.039,wine],[px*side,.56,1.06,.16,.33,.039,"#45343b"]);
    }
    for (let i=0;i<3;i++) boxes.push([side*.45,5.21,(i-1)*.30,.13,.2,.13,red],[(i-1)*.30,5.21,side*.45,.13,.2,.13,red]);
  }
  boxes.push([0,.58,1.03,.32,.56,.06,wine]);
  for (const v of [1.98,2.83,3.69,4.5]) boxes.push([0,v,.48-(v-1.98)*.032,.09,.26,.032,wine]);
  batch(root,new THREE.BoxGeometry(),boxes);
  const portal = new THREE.Mesh(new THREE.CircleGeometry(.16,16,0,Math.PI),new THREE.MeshStandardMaterial({color:wine}));
  portal.position.set(0,.856,1.071); root.add(portal);
  batch(root,new THREE.CylinderGeometry(.615,.82,1,4,1),[[0,3.01,0,.82,3.78,.82,cream,Math.PI/4]]);
  batch(root,new THREE.CylinderGeometry(1,1,1,16),[[1.71,.88,.87,.275,1.26,.275,cream],[-1.71,.88,.87,.275,1.26,.275,cream]]);
  batch(root,new THREE.ConeGeometry(1,1,12),[[1.71,1.62,.87,.34,.34,.34,red],[-1.71,1.62,.87,.34,.34,.34,red],[0,6.07,0,.5,.29,.50,wine]]);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(.28,.28,.39,10),new THREE.MeshBasicMaterial({ color:"#83939b" }));
  lantern.name = "Luz del faro"; lantern.position.y = 5.7; root.add(lantern);
  const frames: Item[] = [];
  for (let i=0;i<8;i++) {
    const a=i/8*Math.PI*2; frames.push([Math.sin(a)*.28,5.7,Math.cos(a)*.28,.027,.39,.027,wine]);
  }
  batch(root,new THREE.BoxGeometry(),frames,{shadows:false});
  const sweep = new THREE.Group(); sweep.name="Haz del faro"; sweep.position.y=5.7; root.add(sweep);
  const beamLength=13;
  const beamMaterial = new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
    vertexShader: "varying float h; void main(){h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying float h; void main(){float f=clamp((h+6.5)/13.,0.,1.);gl_FragColor=vec4(1.,.78,.45,.22*f*f);}" });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.1,beamLength,32,1,true),beamMaterial);
  beam.rotation.x=Math.PI/2; beam.position.z=-beamLength/2; sweep.add(beam);
  const light = new THREE.PointLight("#ffca85",24,12,2);
  light.position.y=5.65; root.add(light);
  return (t: number, night: boolean, reduced: boolean) => {
    sweep.visible=night; light.visible=night; lantern.material.color.set(night?"#ffe4ac":"#83939b");
    sweep.rotation.y=reduced?-.12:t*.47+.18;
  };
}

function palmeras(parent: THREE.Group, blocks: LandscapeBlock[]) {
  const trunks: Item[] = [], leaves: Item[] = [];
  const path = new THREE.Mesh(new THREE.PlaneGeometry(1.85,13),new THREE.MeshStandardMaterial({color:"#d5ab84",roughness:1}));
  path.rotation.x=-Math.PI/2; path.position.set(-5.4,1.087,7.6); path.receiveShadow=true; parent.add(path);
  const rng = rngSemilla(219);
  for (const side of [-1,1]) for (let i=0;i<5;i++) {
    const x=-5.4+side*(1.72+rng()*.25), z=2.9+i*2.28, y=alturaTierra("playa",x,z), h=2.1+rng()*.84;
    trunks.push([x,y+h*.5,z,.11,h,.11,"#9b7756",rng()*6]);
    blocks.push({c:new THREE.Vector3(x,y,z),r:.21});
    for (let j=0;j<8;j++) {
      const a=j/8*Math.PI*2+i*.27, px=Math.sin(a), pz=Math.cos(a);
      leaves.push([x+px*.45,y+h+.025,z+pz*.45,.19,.135, .69,j%2?"#547642":"#66894b",a]);
      leaves.push([x+px*.94,y+h-.19,z+pz*.94,.13,.18,.37,j%2?"#53733a":"#628547",a]);
    }
  }
  batch(parent,new THREE.CylinderGeometry(.65,1,1,7),trunks);
  batch(parent,new THREE.IcosahedronGeometry(1,1),leaves,{flat:true});
}

function whale(parent: THREE.Group) {
  const group = new THREE.Group();group.name="Ballena";parent.add(group);
  const model = new THREE.Group();model.name="Cuerpo de ballena";group.add(model);
  const sphere=new THREE.SphereGeometry(1,24,14);
  const build = (color: string, p: number[], s: number[], tilt=0) => {
    const mesh = new THREE.Mesh(sphere,new THREE.MeshStandardMaterial({color,roughness:.63}));
    mesh.position.set(p[0],p[1],p[2]); mesh.scale.set(s[0],s[1],s[2]); mesh.rotation.y=tilt; model.add(mesh);
  };
  build("#425d73",[0,0,0],[1.42,.49,.47]); build("#8e9eab",[.40,-.20,0],[.92,.30,.37]);
  build("#4e6577",[-1.02,-.11,0],[.74,.24,.24]); build("#456074",[1.03,.071,0],[.72,.35,.40]);
  build("#354a60",[-.40,.36,0],[.31,.27,.078]);
  for(const side of [-1,1]) {
    build("#496477",[-1.66,-.12,side*.29],[.34,.07,.48],side*.30);
    build("#93a3ae",[.39,-.17,side*.46],[.40,.072,.20],side*.45);
    build("#253346",[1.35,.15,side*.33],[.043,.043,.021]);
  }
  const spray = new THREE.InstancedMesh(new THREE.SphereGeometry(1,6,4),new THREE.MeshBasicMaterial({ color:"#d3f1f6",transparent:true,opacity:.77,depthWrite:false }),32);
  spray.name="Soplo y salpicaduras"; spray.frustumCulled=false; group.add(spray);
  const halo = new THREE.Mesh(new THREE.RingGeometry(.73,1,34),new THREE.MeshBasicMaterial({color:"#c9e7eb",side:THREE.DoubleSide,transparent:true,opacity:.58,depthWrite:false}));
  halo.rotation.x=-Math.PI/2; group.add(halo);
  const tmp = new THREE.Object3D();
  return (seconds: number, seaY: number, reduced: boolean) => {
    const cue=avistamiento(seconds);
    group.visible=!!cue && !reduced;
    if(!cue || reduced)return;
    const {t,jump,side}=cue, u=t/7.8;
    group.position.set(side*(-10+11*u),seaY,-10.2-.9*Math.sin(u*Math.PI));
    group.rotation.y=side===1?-.12:Math.PI+.12;
    const rise=jump ? Math.sin(THREE.MathUtils.clamp((t-1.7)/3.8,0,1)*Math.PI) : Math.sin(Math.PI*u)*.44;
    model.position.y=rise*(jump?2.32:1)-.56;
    model.rotation.z=jump ? 1.63*Math.cos(THREE.MathUtils.clamp((t-1.7)/3.8,0,1)*Math.PI)*rise : .08*Math.cos(u*Math.PI*2);
    const burst=jump?t-5.05:t-2.06;
    spray.visible = burst>=0 && burst<1.62;
    if(spray.visible)for(let i=0;i<spray.count;i++){
      const a=i*2.39996, speed=1+(i%9)*.15, life=(burst-(i%5)*.037);
      const h=life>0?life*(jump?1.45+speed*.58:2.45+speed*.74)-life*life*(jump?3.2:2.7):-.3;
      const r=life*speed*(jump?.94:.24);
      tmp.position.set((jump?-.38:1)+Math.cos(a)*r,h,Math.sin(a)*r);
      tmp.scale.setScalar(h>0?.028+(i%4)*.012:0); tmp.updateMatrix(); spray.setMatrixAt(i,tmp.matrix);
    }
    spray.instanceMatrix.needsUpdate=spray.visible;
    halo.visible=jump && burst>=0 && burst<2.2;
    if(halo.visible){halo.position.set(-.3,.032,0);halo.scale.setScalar(.38+burst*1.32);halo.material.opacity=.63*(1-burst/2.2);}
  };
}

export function serena(group: THREE.Group, blocks: LandscapeBlock[]) {
  const faro=lighthouse(group,blocks), sight=whale(group);
  palmeras(group,blocks);
  return (t: number, level: number, night: boolean, reduced: boolean) => { faro(t,night,reduced); sight(t,level,reduced); };
}

function flores(parent: THREE.Group) {
  const field = new THREE.Group();field.name="Desierto florido";parent.add(field);
  const rng=rngSemilla(518), petals: Item[]=[], stems: Item[]=[];
  const colors=["#d63db0","#ed5cbb","#a8308e","#ff92c3","#754ac8","#fff0db","#f3c26d"];
  for(let i=0;i<9400;i++){
    const w=i<6800?58:23, d=i<6800?49:21;
    const x=(rng()-.5)*w,z=(rng()-.5)*d;
    if(Math.hypot(x,z)<1.45)continue;
    const patch=.50+.26*Math.sin(x*.56+Math.sin(z*.27)*1.7)+.21*Math.cos(z*.98-x*.24);
    if(rng()>patch)continue;
    const type = Math.sin(x*.25-z*.18)>-.4 ? Math.floor(rng()*4) : 4+Math.floor(rng()*3);
    const y=alturaTierra("desierto",x,z), h=.06+rng()*.14, size=.075+rng()*.088, yaw=rng()*6.28;
    petals.push([x,y+h,z,size,size*.61,size,colors[type],yaw]);
    if(i%2===0)stems.push([x,y+h*.47,z,.022,h,.021,"#788552",yaw]);
  }
  // Una geometría de seis pétalos para un solo lote de todas las corolas.
  const pos: number[]=[];
  for(let j=0;j<6;j++){
    const a=j*Math.PI/3;
    const shape=[[0,0,0],[-.38,.022,.36],[-.42,.21,.70],[0,.27,1],[.42,.21,.70],[.38,.022,.36]];
    const tri=[0,1,2,0,2,3,0,3,4,0,4,5];
    for(const i of tri){const [x,y,z]=shape[i];pos.push(x*Math.cos(a)+z*Math.sin(a),y,z*Math.cos(a)-x*Math.sin(a));}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));geo.computeVertexNormals();
  const bloom=batch(field,geo,petals,{shadows:false});bloom.material.side=THREE.DoubleSide;
  const sprouts=batch(field,new THREE.ConeGeometry(1,1,5),stems,{shadows:false});
  const growth={value:0};
  for(const mat of [bloom.material,sprouts.material]){
    mat.onBeforeCompile=shader=>{
      shader.uniforms.growth=growth;
      shader.vertexShader="uniform float growth;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\ntransformed*=growth;");
    };
    mat.customProgramCacheKey=()=> "desierto-florido";
  }
  return (t: number, period: number) => {
    growth.value=intensidadFloracion(t,period);field.visible=growth.value>.015;
    return growth.value;
  };
}

function viaLactea(parent: THREE.Group) {
  const rng=rngSemilla(713), p: number[]=[], colors: number[]=[];
  const palette=["#fff1e0","#adbcfa","#ecaabe","#f2efff"].map(c=>new THREE.Color(c));
  const plane=new THREE.Matrix4().makeRotationX(.315).multiply(new THREE.Matrix4().makeRotationZ(.20));
  const v=new THREE.Vector3();
  for(let i=0;i<4200;i++){
    const a=rng()*Math.PI*2, band=(rng()+rng()+rng()-1.5)*.15;
    v.set(Math.cos(a),band,Math.sin(a)).applyMatrix4(plane).normalize().multiplyScalar(125);
    if(v.y<.4)continue;
    p.push(v.x,v.y,v.z);
    const c=palette[i%4], w=.45+rng()*.55;
    colors.push(c.r*w,c.g*w,c.b*w);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  const band=new THREE.Points(geo,new THREE.PointsMaterial({size:1.2,sizeAttenuation:false,vertexColors:true,opacity:.57,transparent:true,fog:false,depthWrite:false}));
  band.name="Vía Láctea";parent.add(band);
  return (night: boolean)=>{band.visible=night;};
}
export function atacama(group: THREE.Group) {
  const bloom=flores(group), stars=viaLactea(group);
  return (t: number, period: number, night: boolean) => { stars(night); return bloom(t,period); };
}

export function aucar(group: THREE.Group, blocks: LandscapeBlock[]) {
  const trunks: Item[]=[], crowns: Item[]=[], ferns: Item[]=[];
  const rng=rngSemilla(243);
  const trailX=(z: number)=>2.35 + .075*(z-11.1) + .48*Math.sin((z-11.1)*.69);
  const trail = new THREE.PlaneGeometry(1.8,8.6,3,30); trail.rotateX(-Math.PI/2);
  const p=trail.getAttribute("position");
  for(let i=0;i<p.count;i++){
    const z=p.getZ(i)+15.1,x=p.getX(i)+trailX(z);p.setXYZ(i,x,alturaTierra("chiloe",x,z)+.018,z);
  }
  trail.computeVertexNormals();
  const path=new THREE.Mesh(trail,new THREE.MeshStandardMaterial({color:"#8d7a58",roughness:1}));
  path.name="Senda del bosque de Aucar";path.receiveShadow=true;group.add(path);
  for(let i=0;i<310;i++){
    const x=(rng()-.5)*29, z=10.5+rng()*16.5, y=alturaTierra("chiloe",x,z);
    if(Math.abs(x-trailX(z))<1.13)continue;
    const h=.16+rng()*.34;
    const kind=["#4e7740","#617a49","#637b3a","#427348"][i%4];
    ferns.push([x,y+.07,z,.21+h*.3,h,.19+h*.3,kind,rng()*6.28]);
    if(i%3!==0 || y<.72 || (z<12.9 && Math.abs(x-trailX(z))<3.4) || (z<17 && Math.abs(x-trailX(z))<2.15))continue;
    const size=2.1+rng()*3.4;
    const bark=["#574d3f","#6a6250","#65584d"][i%3];
    trunks.push([x,y+size*.38,z,.14+size*.021,size*.75,.15+size*.013,bark,rng()*6]);
    for(let j=0;j<3;j++){
      const tone=["#284c41","#3d6850","#53764a","#678456","#315e48"][(i+j)%5];
      const width=(size*.20+.21)*(1-j*.18), angle=rng()*6.28;
      crowns.push([x+Math.sin(angle)*.3,y+size*(.56+j*.19),z+Math.cos(angle)*.35,width,size*.30,width*.79,tone,angle]);
    }
    if(Math.hypot(x,z)<19)blocks.push({c:new THREE.Vector3(x,y,z),r:.23});
  }
  batch(group,new THREE.CylinderGeometry(.58,1,1,7),trunks);
  batch(group,new THREE.IcosahedronGeometry(1,1),crowns,{shadows:false,flat:true});
  batch(group,new THREE.IcosahedronGeometry(1,0),ferns,{shadows:false,flat:true});

  const portalX=2.52, portalZ=12.05, portalY=alturaTierra("chiloe",portalX,portalZ);
  batch(group,new THREE.BoxGeometry(),[
    [portalX-1.05,portalY+1.05,portalZ,.19,2.1,.24,"#695541"],
    [portalX+1.05,portalY+1.05,portalZ,.19,2.1,.24,"#695541"],
    [portalX,portalY+2.04,portalZ,2.46,.20,.36,"#625241"],
    [portalX,portalY+2.18,portalZ,2.66,.18,.67,"#53624a"],
  ]);
  const lampPositions: Array<[number,number,number]>=[];
  for(let i=1;i<PASARELA.length;i++){
    const [ax,az]=PASARELA[i-1],[bx,bz]=PASARELA[i];
    const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    for(const s of [.21,.66])lampPositions.push([ax+dx*s+dz/len*.76,PUENTE_Y,az+dz*s-dx/len*.76]);
  }
  lampPositions.push([-1.6,alturaTierra("chiloe",-1.6,2.25),2.25],[3.42,alturaTierra("chiloe",3.42,11.5),11.5],[.91,alturaTierra("chiloe",.91,13.4),13.4]);
  const lampFrames: Item[]=[], lampCaps: Item[]=[];
  const lamps=new THREE.Group();lamps.name="Faroles encendidos de Aucar";group.add(lamps);
  const glassMat=new THREE.MeshBasicMaterial({color:"#ffcb83"});
  const glassGeo=new THREE.BoxGeometry(.15,.22,.16);
  const glowGeo=new THREE.PlaneGeometry(2.3,2.3);
  const glowMat=new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:"varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:"varying vec2 v;void main(){float a=1.-smoothstep(.03,.5,length(v-.5));gl_FragColor=vec4(1.,.61,.22,.33*a*a);}"});
  for(const [x,y,z] of lampPositions){
    lampFrames.push([x,y+.68,z,.068,1.36,.073,"#49392f"],[x,y+1.35,z,.23,.08,.22,"#49392f"]);
    lampCaps.push([x,y+1.62,z,.18,.16,.18,"#514234",Math.PI/4]);
    const glass=new THREE.Mesh(glassGeo,glassMat);glass.position.set(x,y+1.47,z);lamps.add(glass);
    const glow=new THREE.Mesh(glowGeo,glowMat);glow.rotation.x=-Math.PI/2;glow.position.set(x,y+.021,z);lamps.add(glow);
  }
  batch(group,new THREE.BoxGeometry(),lampFrames);
  batch(group,new THREE.ConeGeometry(1,1,4),lampCaps);
  for(const [x,y,z] of [lampPositions[0],lampPositions[3]]){
    const light=new THREE.PointLight("#ffb366",8,4,2);light.position.set(x,y+1.39,z);lamps.add(light);
  }
  return (night: boolean)=>{lamps.visible=night;};
}
