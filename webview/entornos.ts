import * as THREE from "three";
import { alturaMarea, alturaTierra, FLORACION_MINUTOS, PASARELA, PUENTE_ANCHO, PUENTE_Y, type Entorno } from "../src/entornos";
import { rngSemilla } from "./navegacion";
import { batch, type Item } from "./entornoMesh";
import { atacama, aucar, serena } from "./hitosChile";

type SceneKind = Exclude<Entorno, "pradera">;
export interface Paisaje {
  group: THREE.Group;
  blocks: Array<{ c: THREE.Vector3; r: number }>;
  move: (time: number, milliseconds: number, hours: number, reduced: boolean, night: boolean, bloomMinutes?: number) => void;
  setHorizon: (color: string) => void;
}
function terrain(group: THREE.Group, kind: SceneKind) {
  const geo = new THREE.PlaneGeometry(100, 100, 180, 180);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position"), colors = new Float32Array(pos.count * 3);
  const shades = {
    playa: ["#b8a786", "#f4d5a5", "#e9ba80"],
    desierto: ["#ba7245", "#e4ad79", "#ce8755"],
    chiloe: ["#998872", "#5c7850", "#87975a"],
  }[kind].map(c => new THREE.Color(c));
  const color = new THREE.Color(), rng = rngSemilla(220);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = alturaTierra(kind, x, z);
    pos.setY(i, y);
    const edge = kind === "desierto" ? 0.68 : THREE.MathUtils.smoothstep(y, kind === "playa" ? -0.15 : 0.28, kind === "playa" ? 0.63 : 0.95);
    const stripe = 0.24 + 0.16 * Math.sin(x * 0.73 + z * 1.92 + Math.sin(x * 0.52));
    color.copy(shades[0]).lerp(shades[1], edge).lerp(shades[2], stripe * edge).multiplyScalar(0.93 + rng() * 0.14);
    color.toArray(colors, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3)); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true; group.add(mesh);
  return mesh;
}

function tinteFloracion(material: THREE.MeshStandardMaterial) {
  const growth = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.flowerTint = growth;
    shader.vertexShader = "varying vec2 grassXZ;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\ngrassXZ=position.xz;");
    shader.fragmentShader = "varying vec2 grassXZ; uniform float flowerTint;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 p=grassXZ;
      float field=.50+.26*sin(p.x*.56+sin(p.y*.27)*1.7)+.21*cos(p.y*.98-p.x*.24);
      float dots=fract(sin(dot(floor(p*18.),vec2(12.9898,78.233)))*43758.5453);
      vec3 rose=mix(vec3(.59,.063,.27),vec3(.66,.13,.39),dots);
      float flowerPatch=smoothstep(.39,.81,field+dots*.27)*smoothstep(1.1,2.1,length(p));
      flowerPatch*=1.-smoothstep(20.,27.,abs(p.x)); flowerPatch*=1.-smoothstep(18.,23.,abs(p.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,rose,flowerPatch*flowerTint*.54);
    `);
  };
  material.customProgramCacheKey = () => "tierra-atacama-florida";
  return growth;
}

function ocean(group: THREE.Group, island: boolean) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, level: { value: 0 }, night: { value: 1 },
      deep: { value: new THREE.Color(island ? "#236379" : "#07699a") },
      shallow: { value: new THREE.Color(island ? "#6c9ca0" : "#49d2d1") },
      haze: { value: new THREE.Color(island ? "#c9d8db" : "#c7e7f2") },
    },
    vertexShader: `
      varying vec3 world;
      uniform float time,level;
      void main() {
        world=(modelMatrix*vec4(position,1.)).xyz;
        ${island ? "" : `
          float shore=level*4.545-4.5+.67*sin(world.x*.15)+world.x*.085;
          float depth=shore-world.z;
          float band=smoothstep(.1,1.4,depth)*(1.-smoothstep(11.,25.,depth));
          float swell=sin(depth*1.6+time*2.3+sin(world.x*.26)*.72);
          world.y+=band*(pow(max(0.,swell),5.)*.19-.058);
        `}
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader: `
      varying vec3 world;
      uniform vec3 deep,shallow,haze;
      uniform float time,level,night;
      void main() {
        vec2 p=world.xz;
        float nearLand;
        ${island ? `
          float radius=length(vec2(p.x/6.4,(p.y+.9)/4.55));
          float sloping=(1.23-radius)*3.25;
          float coast=(p.y-9.65+sin(p.x*.19)*.32)*.7;
          nearLand=(level-max(sloping,coast))*2.4;
        ` : `nearLand=(level*4.545-4.5+.67*sin(p.x*.15)+p.x*.085-p.y);`}
        float flow=p.y*(${island ? "1.48" : "2.05"})+sin(p.x*.26+p.y*.12)*1.3+sin(p.x*.61-p.y*.08)*.45;
        float wave=sin(flow+time*1.95);
        float crossed=sin(p.y*3.8+p.x*1.15+.57*wave+time*1.52)*sin(p.y*2.6-p.x*1.5-time*.97);
        float calm=${island ? ".41" : ".84"};
        float edge=1.-smoothstep(0.,.49,abs(nearLand-.16-.19*wave));
        float crest=smoothstep(.89,.985,wave)*(.34+.2*crossed)*(1.-smoothstep(1.,14.,nearLand));
        ${island ? "" : `
          float surf=sin(nearLand*1.6+time*2.3+sin(p.x*.26)*.72);
          float flecks=.50+.32*sin(p.x*7.+p.y*9.)+.17*cos(p.x*15.+p.y*11.-time*1.9);
          crest+=smoothstep(.80,.99,surf)*smoothstep(.26,.78,flecks)*(1.-smoothstep(3.,13.,nearLand));
          edge*=.65+.35*sin(time*1.6+p.x*.53);
        `}
        float texture=wave*${island ? ".021" : ".043"}+crossed*.038;
        vec3 water=mix(shallow,deep,smoothstep(.02,17.,nearLand))+texture;
        water=mix(water,vec3(.84,.95,.97),clamp(edge*calm+crest*calm,0.,.87));
        vec3 color=mix(water*night,haze,smoothstep(25.,62.,distance(cameraPosition,world)));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const geo = new THREE.PlaneGeometry(200, 200, island ? 1 : 220, island ? 1 : 220); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material); mesh.name="Mar"; group.add(mesh);
  return mesh;
}

function rocks(group: THREE.Group, kind: SceneKind, rng: () => number, blocks: Paisaje["blocks"]) {
  const colors = kind === "playa" ? ["#7d8b8a", "#a5a29a", "#657879"] : kind === "desierto" ? ["#a46043", "#cd926e", "#8d533b"] : ["#626e6a", "#7e8073", "#516866"];
  const stones: Item[] = [];
  // Refugios junto a las rutas, fuera de las zonas donde aparecen los bots.
  for (const [x,z,yaw] of [[-3.9,1.15,.23], [3.95,2.1,1.1]]) {
    const y = alturaTierra(kind,x,z);
    stones.push([x,y+.22,z,.9,.73,.79,colors[0],yaw]);
    blocks.push({ c: new THREE.Vector3(x,y,z), r: .75 });
  }
  for (let i = 0; i < 105; i++) {
    const x = (rng() - 0.5) * 49, z = (rng() - 0.5) * 39, y = alturaTierra(kind,x,z);
    if ((kind !== "desierto" && (y < 0.21 || (kind === "chiloe" && x > -1.7 && x < 3.5 && z > 1.8))) || Math.hypot(x,z) < 3.2) continue;
    const scale = i < 16 ? 0.52 + rng() * 0.64 : 0.09 + rng() * 0.39;
    const h = scale * (0.47 + rng() * 0.41);
    stones.push([x,y+h*.39,z,scale,h,scale*.8,colors[i%colors.length],rng()*Math.PI]);
    if (scale > 0.48 && Math.hypot(x,z) < 17) blocks.push({ c: new THREE.Vector3(x,y,z), r: scale*.86 });
  }
  batch(group, new THREE.DodecahedronGeometry(1,0), stones, { flat:true });
}

function mesaGeometry() {
  const verts: number[] = [], colors: number[] = [], ix: number[] = [];
  const rings = [0, .17, .34, .52, .7, .92, 1];
  const radii = [1, .94, .8, .73, .7, .65, .57];
  const shades = ["#a16b55","#c19172","#a47057","#d2a381","#bd8a6d","#b78161","#e0b087"].map(color => new THREE.Color(color));
  const sides = 10;
  for (let j = 0; j < rings.length; j++) for (let k = 0; k < sides; k++) {
    const a = k / sides * Math.PI * 2, r = radii[j] * (1 + .14 * Math.cos(a * 3.1) + .09 * Math.sin(a * 4.3 + j * .35));
    const y = rings[j] + (j ? .023 * Math.sin(a * 2 + j * .2) + .019 * Math.cos(a * 4.8) : 0);
    verts.push(Math.sin(a)*r,y,Math.cos(a)*r);
    const col = shades[j].clone().multiplyScalar(.93 + .1 * Math.sin(1.9 * a + j * .25)); colors.push(col.r,col.g,col.b);
    if (j) {
      const prev = (j-1)*sides, cur=j*sides, next=(k+1)%sides;
      ix.push(prev+k,prev+next,cur+k,prev+next,cur+next,cur+k);
    }
  }
  const last = (rings.length - 1) * sides;
  for(let k=1;k<sides-1;k++) ix.push(last,last+k,last+k+1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(ix); geo.computeVertexNormals();
  return geo;
}

function desert(group: THREE.Group, rng: () => number, blocks: Paisaje["blocks"]) {
  const layers: Item[] = [];
  const colors = ["#f1cab0", "#fff1d9", "#d9a48b", "#e8b89a", "#dfad94"];
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI*2, r = 17 + rng()*20;
    const x = Math.sin(a)*r, z = Math.cos(a)*r;
    const g = alturaTierra("desierto",x,z), h = 2.1+rng()*5.1, w=2.2+rng()*5.4, yaw=rng()*3;
    layers.push([x,g-.72,z,w,h,w*(.55+rng()*.28),colors[i%colors.length],yaw]);
    if (r < 25) blocks.push({c:new THREE.Vector3(x,g,z),r:w*.85});
  }
  batch(group,mesaGeometry(),layers,{flat:true,shadows:false});
  const tufts: Item[] = [];
  for (let i=0;i<54;i++) {
    const x=(rng()-.5)*36,z=(rng()-.5)*30;
    if(Math.hypot(x,z)<3) continue;
    const y=alturaTierra("desierto",x,z), h=.11+rng()*.28;
    for (let j=0;j<3;j++) tufts.push([x+(j-1)*.1,y+h*.42,z+j*.03,.05,h,.04,["#806c47","#938050","#a88b54"][j],rng()*6]);
  }
  batch(group,new THREE.ConeGeometry(1,1,4),tufts,{flat:true,shadows:false});
}

function footbridge(group: THREE.Group) {
  const boards: Item[] = [], rails: Item[] = [], posts: Item[] = [];
  for (let i=1;i<PASARELA.length;i++) {
    const [ax,az]=PASARELA[i-1], [bx,bz]=PASARELA[i];
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz), n=Math.ceil(length/.2);
    const edgeX=dz/length, edgeZ=-dx/length;
    for (let j=0;j<n;j++) {
      const t=(j+.5)/n;
      boards.push([ax+dx*t,PUENTE_Y-.065,az+dz*t,PUENTE_ANCHO,.13,length/n*.98,["#9d7958","#b4956c","#8d6e54","#a5805c"][j%4],yaw]);
    }
    for (const side of [-1,1]) {
      const offset = side*(PUENTE_ANCHO/2-.06), ox=edgeX*offset, oz=edgeZ*offset;
      rails.push([(ax+bx)/2+ox,PUENTE_Y+.44,(az+bz)/2+oz,.08,.08,length+.18,"#6e513b",yaw]);
      for (let j=0;j<=4;j++) {
        const t=j/4, x=ax+dx*t+ox,z=az+dz*t+oz;
        posts.push([x,PUENTE_Y+.19,z,.095,.58,.095,"#654b38",yaw]);
        if(j%2===0) posts.push([x,(PUENTE_Y-1.9)/2,z,.16,PUENTE_Y+1.9,.16,"#5b4a3d",yaw]);
      }
    }
  }
  batch(group,new THREE.BoxGeometry(),[...boards,...posts,...rails]);
}

function island(group: THREE.Group, rng: () => number, blocks: Paisaje["blocks"]) {
  footbridge(group);
  const trunks: Item[] = [], crowns: Item[] = [];
  for (let i=0;i<34;i++) {
    const x=(rng()-.5)*12,z=-1.2+(rng()-.5)*7, y=alturaTierra("chiloe",x,z);
    if (y<.95 || (Math.abs(x)<2.9 && z>-.75) || (x<-1.7 && x>-3.8 && z>-2.8 && z<0)) continue;
    const tall = i%3!==0, h=tall ? 3.1+rng()*2.4 : 1.45+rng()*1.24;
    trunks.push([x,y+h*.36,z,tall?.12:.18,h*.73,tall?.13:.18,"#645345",rng()*3]);
    for (let j=0;j<3;j++) {
      const size=tall?.64+rng()*.2:1.05+rng()*.22;
      crowns.push([x+(rng()-.5)*.52,y+h*(.53+j*.19),z+(rng()-.5)*.55,size*(1-j*.16),h*.25,size*.84,["#406849","#537c4e","#718e50","#355743"][(i+j)%4],rng()*2]);
    }
    blocks.push({c:new THREE.Vector3(x,y,z),r:.29});
  }
  batch(group,new THREE.CylinderGeometry(.66,1,1,6),trunks);
  batch(group,new THREE.IcosahedronGeometry(1,1),crowns,{flat:true});
  const x=-2.65,z=-.9,y=alturaTierra("chiloe",x,z);
  batch(group,new THREE.BoxGeometry(),[
    [x,y+.52,z,1.65,1.02,1.34,"#9d8d67"], [x,y+.51,z+.685,.28,.46,.028,"#315c55"],
    [x-.49,y+.67,z+.69,.36,.27,.032,"#d4b784"],[x+.51,y+.67,z+.69,.32,.26,.032,"#d4b784"],
  ]);
  batch(group,new THREE.CylinderGeometry(0,1,1,4,1),[[x,y+1.26,z,1.28,.62,1.12,"#506a63",Math.PI/4]],{flat:true});
  blocks.push({ c:new THREE.Vector3(x,y,z), r:.98 });
  const shores: Item[] = [];
  for (let i=0;i<14;i++) {
    const p=(i-6.5)*5.7;
    shores.push([p,-.4,-29-Math.cos(i)*4,6,2+rng()*4,4+rng()*2,["#567277","#627f80","#718687"][i%3],rng()*6]);
  }
  batch(group,new THREE.IcosahedronGeometry(1,1),shores,{flat:true,shadows:false});
}

function gulls(group: THREE.Group) {
  const birds: Array<{ root: THREE.Group; wings: THREE.Group[] }> = [];
  const feathers = new THREE.MeshBasicMaterial({ color:"#fff9ef",side:THREE.DoubleSide });
  const tips = new THREE.MeshBasicMaterial({ color:"#434a55",side:THREE.DoubleSide });
  const bills = new THREE.MeshBasicMaterial({color:"#e9ad4c"});
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute("position",new THREE.Float32BufferAttribute([0,0,.07,.29,.065,.045,.55,0,-.12,.26,0,-.11,0,0,-.06],3)); wingGeo.setIndex([0,1,3,0,3,4,1,2,3]);
  const tipGeo = new THREE.BufferGeometry();
  tipGeo.setAttribute("position",new THREE.Float32BufferAttribute([.37,.047,-.005,.55,0,-.12,.34,0,-.113],3));
  for (let i=0;i<7;i++) {
    const root = new THREE.Group(), wings: THREE.Group[] = [];
    const body=new THREE.Mesh(new THREE.SphereGeometry(1,8,6),feathers); body.scale.set(.075,.072,.18); root.add(body);
    const bill = new THREE.Mesh(new THREE.ConeGeometry(.034,.13,5),bills);
    bill.rotation.x=Math.PI/2; bill.position.set(0,0,.18); root.add(bill);
    for (const side of [-1,1]) {
      const wing=new THREE.Group();
      const skin=new THREE.Mesh(wingGeo,feathers), tip=new THREE.Mesh(tipGeo,tips);
      tip.position.y=.003; wing.add(skin,tip); wing.scale.x=side; root.add(wing); wings.push(wing);
    }
    group.add(root); birds.push({root,wings});
  }
  return birds;
}

export function makePaisaje(kind: SceneKind): Paisaje {
  const group=new THREE.Group(), rng=rngSemilla(822);
  const blocks: Paisaje["blocks"]=[];
  group.name = kind;
  const ground = terrain(group,kind);
  const flowerTint = kind === "desierto" ? tinteFloracion(ground.material) : undefined;
  rocks(group,kind,rng,blocks);
  if(kind==="desierto") desert(group,rng,blocks);
  if(kind==="chiloe") island(group,rng,blocks);
  const sea=kind==="desierto" ? undefined : ocean(group,kind==="chiloe");
  const birds=kind==="playa" ? gulls(group) : [];
  const coast = kind === "playa" ? serena(group,blocks) : undefined;
  const flowers = kind === "desierto" ? atacama(group) : undefined;
  const lamps = kind === "chiloe" ? aucar(group,blocks) : undefined;
  return {group,blocks,setHorizon(color) { sea?.material.uniforms.haze.value.set(color); },move(t,at,hours,reduced,night,bloomMinutes=FLORACION_MINUTOS) {
    const level = sea ? alturaMarea(at,hours) : 0;
    coast?.(t,level,night,reduced); lamps?.(night);
    if (flowerTint && flowers) flowerTint.value = flowers(t,bloomMinutes,night);
    if(sea) {
      sea.position.y=level; sea.material.uniforms.level.value=level;
      sea.material.uniforms.time.value=reduced?0:t;
      sea.material.uniforms.night.value=night?.29:1;
    }
    birds.forEach(({root,wings},i)=>{
      const a=(reduced?0:t*.23)+i*.59, rx=6+i*.83, rz=3.1+i*.33;
      root.position.set(Math.cos(a)*rx,3.1+i*.23+Math.sin(a*2)*.33,-6.8+Math.sin(a)*rz);
      root.rotation.y=Math.atan2(-Math.sin(a)*rx,Math.cos(a)*rz);
      const flap=reduced?0:Math.sin(t*8+i*.49)*(.33+.15*Math.sin(t*1.2+i));
      wings[0].rotation.z=-flap; wings[1].rotation.z=flap;
    });
  }};
}
