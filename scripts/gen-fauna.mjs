// Modelos originales de la pradera. Ejecutar desde la raíz con node scripts/gen-fauna.mjs.
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { writeFile } from "node:fs/promises";

globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const ball = new T.SphereGeometry(1, 24, 16);
const material = (name, color, vertexColors = false) => new T.MeshStandardMaterial({ name, color, roughness: .94, vertexColors });
const vector = p => new T.Vector3(...p);
function add(parent, geo, mat, pos, scale, rotation = [0,0,0]) {
  const m = new T.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rotation); parent.add(m);
  return m;
}
function group(parent, name, x, y, z) {
  const g = new T.Group(); g.name = name; g.position.set(x,y,z); parent.add(g); return g;
}
function earGeo() {
  const ring = [-.116,.008,.035, .118,.008,.027, .096,.115,.008, .021,.302,-.028, -.075,.169,.006, -.124,.058,.028];
  const vertices = [...ring, 0,.089,.069, .003,.09,-.048], triangles = [];
  for (let i=0;i<6;i++) { const j=(i+1)%6; triangles.push(i,j,6,j,i,7); }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(vertices,3)); geo.setIndex(triangles); geo.computeVertexNormals();
  return geo;
}
function tailGeometry(fox) {
  const path=new T.CatmullRomCurve3((fox
    ? [[0,0,0],[.035,-.028,-.22],[.12,.005,-.47],[.21,.10,-.71],[.25,.18,-.91]]
    : [[0,0,0],[.008,-.04,-.20],[.045,-.073,-.40],[.12,-.04,-.60],[.14,.031,-.79]]).map(vector));
  const segments=44, sides=14, pos=[], colors=[], indices=[];
  const palette=(fox?["#d98035","#fff0d8"]:["#776d64","#383636"]).map(c=>new T.Color(c));
  for (let i=0;i<=segments;i++) {
    const t=i/segments, p=path.getPoint(t), tangent=path.getTangent(t);
    const bin=new T.Vector3(0,1,0).cross(tangent).normalize(), other=tangent.clone().cross(bin);
    const r=Math.max(.008,Math.pow(Math.sin(Math.PI*(.085+.915*t)),.67)*(fox?.168:.123));
    const tone=fox?(t>.72?1:0):Math.floor((t+.018)*9)%2;
    for(let j=0;j<sides;j++) {
      const a=j/sides*Math.PI*2;
      const q=p.clone().addScaledVector(bin,Math.cos(a)*r).addScaledVector(other,Math.sin(a)*r);
      pos.push(q.x,q.y,q.z);
      const c=palette[tone].clone().multiplyScalar(.86+.14*Math.sin(a)*.5+.12*Math.sin(Math.PI*t));
      colors.push(c.r,c.g,c.b);
      if(i>0) {
        const u=(i-1)*sides+j,v=(i-1)*sides+((j+1)%sides);
        indices.push(u,v,u+sides,v,v+sides,u+sides);
      }
    }
  }
  const geo=new T.BufferGeometry(); geo.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3)); geo.setIndex(indices); geo.computeVertexNormals();
  return geo;
}

function animal(fox) {
  const scene=new T.Scene();
  const root=group(scene,"Rig",0,0,0), head=group(root,"Cabeza",0,.75,.27), tail=group(root,"Cola",0,.48,-.43);
  const fur=material("tint_fur",fox?"#dc813a":"#827a71"), dark=material("patas",fox?"#573629":"#494549");
  const cream=material("mejillas",fox?"#fff0d9":"#d9cec2"), brown=material("hocico",fox?"#b35b30":"#706258");
  const nose=material("nariz","#423537"), eye=material("ojos",fox?"#332327":"#252731");
  const iris=material("iris",fox?"#8a5835":"#656b7d"), glint=material("brillo","#ffffff");
  const mask=material("antifaz","#3c363c"), inside=material("oreja",fox?"#bd7369":"#96817b");
  const tint2=material("lomo",fox?"#c3682f":"#6f655f");
  const o=(parent,mat,pos,scale,rotation)=>add(parent,ball,mat,pos,scale,rotation);
  o(root,fur,[0,.48,-.12],[fox?.285:.326,.273,.52]);
  o(root,tint2,[0,.54,-.21],[fox?.28:.323,.237,.34]);
  o(root,cream,[0,.49,.217],[.239,.222,.237],[.17,0,0]);
  o(head,fur,[0,.055,.02],[fox?.319:.338,.268,.272]);
  for(const sign of [-1,1]) {
    o(head,cream,[sign*.141,.004,.182],[.175,.129,.143],[0,sign*.34,sign*.18]);
    if(fox) o(head,fur,[sign*.229,.104,.117],[.105,.123,.141],[0,sign*.36,sign*.32]);
    else o(head,mask,[sign*.164,.09,.219],[.143,.092,.076],[0,sign*.52,sign*-.24]);
    const e=group(head,sign<0?"OrejaI":"OrejaD",sign*.212,.235,-.025);
    e.rotation.z=sign*-.24;
    if(fox) {
      add(e,earGeo(),dark,[0,0,-.012],[1.13,1.02,1.12]);
      add(e,earGeo(),fur,[0,.014,.016],[.91,.91,.71]);
      add(e,earGeo(),inside,[0,.033,.047],[.59,.68,.43]);
    } else {
      o(e,dark,[0,.039,0],[.112,.105,.071]);
      o(e,cream,[0,.047,.022],[.096,.09,.063]);
      o(e,inside,[0,.041,.068],[.058,.062,.03]);
    }
    o(head,eye,[sign*.139,.112,fox?.226:.277],[.067,.077,.044],[0,sign*.29,sign*.18]);
    o(head,iris,[sign*.136,.102,fox?.255:.302],[.038,.049,.022],[0,sign*.29,0]);
    o(head,eye,[sign*.134,.111,fox?.275:.319],[.025,.038,.016]);
    o(head,glint,[sign*.127,.137,fox?.28:.331],[.016,.017,.009]);
    o(head,cream,[sign*.133,.201,.211],[.063,.024,.022],[0,sign*.21,sign*.10]);
  }
  if(!fox) o(head,cream,[0,.205,.193],[.053,.067,.043]);
  o(head,brown,[0,.008,.232],[.118,.095,fox?.179:.12],[.16,0,0]);
  o(head,cream,[0,-.048,.257],[.117,.055,fox?.141:.108]);
  o(head,nose,[0,.029,fox?.393:.359],[fox?.068:.061,.045,.038]);
  o(head,tint2,[0,-.06,fox?.354:.323],[.055,.012,.026]);
  if (!fox) group(root, "Carga", 0, .055, .38);
  add(tail,tailGeometry(fox),material("cola","#ffffff",true),[0,0,0],[1,1,1]);

  const legs=[];
  for(const [idx,[x,z]] of [[-.19,.27],[.19,.27],[-.212,-.388],[.212,-.388]].entries()){
    const front=idx<2, leg=group(root,"Pata"+idx,x,.355,z); legs.push(leg);
    o(leg,front?dark:fur,[0,-.098,0],[front?.088:.113,.175,.116],[front?-.065:.15,0,0]);
    o(leg,dark,[0,-.226,.022],[.082,.095,.1]);
    o(leg,dark,[0,-.283,.057],[.093,.066,.123]);
  }
  const track = (name, times, values) => {
    const [, node, property, axis] = /^(\w+)\.(\w+)\[([xyz])\]$/.exec(name);
    const target = root.getObjectByName(node);
    if (property === "position") {
      return new T.VectorKeyframeTrack(node + ".position", times, values.flatMap(v => {
        const point = target.position.clone(); point[axis] = v; return point.toArray();
      }));
    }
    return new T.QuaternionKeyframeTrack(node + ".quaternion", times, values.flatMap(v => {
      const euler = target.rotation.clone(); euler[axis] = v;
      return new T.Quaternion().setFromEuler(euler).toArray();
    }));
  };
  const cycle=(name,seconds,angle,bob)=>{
    const t=[0,seconds/4,seconds/2,seconds*3/4,seconds];
    return new T.AnimationClip(name,seconds,[
      track("Rig.position[y]",t,[0,bob,0,bob,0]),
      ...legs.map((l,i)=>{ const a=(i===0||i===3?1:-1)*angle;return track(l.name+".rotation[x]",t,[0,a,0,-a,0]); }),
      track("Cola.rotation[y]",t,[0,.17,0,-.17,0]),
      track("Cabeza.rotation[x]",t,[0,-.06,0,.06,0]),
    ]);
  };
  const clips=[
    cycle("walk",.79,.43,.022), cycle("run",.48,.71,.065),
    new T.AnimationClip("idle",2.7,[track("Cola.rotation[y]",[0,.8,1.7,2.7],[0,.19,-.14,0]),track("Cabeza.rotation[z]",[0,1.15,2.7],[0,.055,0])]),
    new T.AnimationClip("work",1.55,[track("Cabeza.rotation[x]",[0,.39,.77,1.16,1.55],[.12,.25,.17,.24,.12]),track("Cola.rotation[y]",[0,.78,1.55],[-.1,.12,-.1])]),
    new T.AnimationClip("sleep",2.8,[track("Rig.position[y]",[0,1.4,2.8],[-.13,-.11,-.13]),track("Cabeza.rotation[x]",[0,1.4,2.8],[.38,.4,.38]),...legs.map(l=>track(l.name+".rotation[x]",[0,2.8],[.42,.42]))]),
    new T.AnimationClip("celebrate",.9,[track("Rig.position[y]",[0,.25,.5,.7,.9],[0,.22,0,.16,0]),track("Cola.rotation[y]",[0,.25,.5,.7,.9],[0,.3,-.31,.3,0])]),
    new T.AnimationClip("wave",1.1,[track("Pata1.rotation[x]",[0,.25,.43,.63,.81,1.1],[0,-.85,-.53,-.89,-.58,0]),track("Cabeza.rotation[z]",[0,.55,1.1],[0,-.095,0])]),
  ];
  if (fox) {
    clips.push(new T.AnimationClip("hide", 1.6, [
      track("Rig.position[y]", [0,.35,1.6], [-.10,-.152,-.152]),
      track("Cabeza.rotation[x]", [0,.45,1.6], [.19,.06,.19]),
      ...legs.map((l,i) => track(l.name+".rotation[x]", [0,1.6], [i<2?-.4:.61,i<2?-.4:.61])),
    ]));
  } else {
    const stride = (name, carrying) => {
      const seconds = carrying ? .76 : .68, t=[0,seconds/4,seconds/2,3*seconds/4,seconds];
      const values = (name, axis, samples) => track(name+".rotation["+axis+"]", t, samples);
      const constant = v => t.map(() => v);
      return new T.AnimationClip(name, seconds, [
        new T.VectorKeyframeTrack("Rig.position",t,t.flatMap((_,i)=>[0,.49+(i%2)*.025,.115])),
        values("Rig","x",constant(-1.02)),
        values("Cabeza","x",constant(.95)),
        values("Cola","x",constant(.22)),
        ...legs.map((l,i)=>{
          const side=i%2?1:-1, amp=i<2?(carrying?.055:.30):.33;
          const rest=i<2?(carrying?-.37:.23):1.02;
          return values(l.name,"x",[rest,rest+side*amp,rest,rest-side*amp,rest]);
        }),
      ]);
    };
    const liftTimes=[0,.25,.48,.79,1.08], liftPose=[
      new T.VectorKeyframeTrack("Rig.position",liftTimes,[0,0,0,0,-.052,0,0,.08,0,0,.37,.075,0,.49,.115]),
      track("Rig.rotation[x]",liftTimes,[0,.09,-.20,-.76,-1.02]),
      track("Cabeza.rotation[x]",liftTimes,[.19,.35,.2,.68,.95]),
      ...legs.map((l,i)=>track(l.name+".rotation[x]",liftTimes,i<2?[.08,-.31,-.61,-.49,-.37]:[0,.18,.31,.79,1.02])),
    ];
    const reverse = track => {
      const size=track.getValueSize(), samples=Array.from(track.times,(_,i)=>Array.from(track.values.slice(i*size,(i+1)*size)));
      return new track.constructor(track.name,Array.from(track.times,t=>1.08-t).reverse(),samples.reverse().flat());
    };
    const petTimes=[0,.27,.55,.82,1.08,1.35,1.62,1.95];
    clips.push(stride("upright",false),stride("carry",true),
      new T.AnimationClip("scan",1.68,[
        track("Cabeza.rotation[y]",[0,.32,.61,.95,1.24,1.68],[0,.68,.53,-.65,-.57,0]),
        track("Cola.rotation[y]",[0,.4,1.1,1.68],[0,.12,-.12,0]),
      ]),
      new T.AnimationClip("lift",1.08,liftPose),
      new T.AnimationClip("place",1.08,liftPose.map(reverse)),
      new T.AnimationClip("pet",1.95,[
        new T.VectorKeyframeTrack("Rig.position",petTimes,petTimes.flatMap((_,i)=>[0,i===0||i===7?0:.44,.10])),
        track("Rig.rotation[x]",petTimes,[0,-.95,-.96,-.98,-.96,-.98,-.92,0]),
        track("Cabeza.rotation[x]",petTimes,[.12,.82,.76,.82,.76,.82,.88,.12]),
        track("Pata1.rotation[x]",petTimes,[0,-.29,-1.27,-.81,-1.24,-.81,-.24,0]),
        track("Pata0.rotation[x]",petTimes,[0,.13,.23,.14,.23,.14,.13,0]),
        ...legs.slice(2).map(l=>track(l.name+".rotation[x]",petTimes,[0,.95,.95,.95,.95,.95,.95,0])),
      ]));
  }
  return {scene,clips};
}
for(const [model,fox] of [["zorro",true],["mapache",false]]){
  const {scene,clips}=animal(fox);
  const bytes=await new GLTFExporter().parseAsync(scene,{binary:true,animations:clips});
  await writeFile(new URL("../media/models/"+model+".glb",import.meta.url),Buffer.from(bytes));
}
