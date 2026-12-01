import * as THREE from "three";

export interface PlayProp { mesh: THREE.Group; home: THREE.Vector3 }
export function playProps(scene: THREE.Scene): PlayProp[] {
  const create = (name: string) => {
    const mesh = new THREE.Group(); mesh.name = name; mesh.visible = false; scene.add(mesh);
    return { mesh, home: new THREE.Vector3() };
  };
  const rock = create("Piedrita"), sprig = create("Ramita"), sand = create("Montoncito de arena");
  const part = (prop: PlayProp, geo: THREE.BufferGeometry, color: string, scale: number[], pos: number[], tilt = 0) => {
    const ob = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }));
    ob.position.set(pos[0],pos[1],pos[2]); ob.scale.set(scale[0],scale[1],scale[2]); ob.rotation.z = tilt;
    ob.castShadow = true; ob.receiveShadow = true; prop.mesh.add(ob);
  };
  part(rock,new THREE.IcosahedronGeometry(1,0),"#a69c91",[.17,.105,.13],[0,.072,0],.19);
  part(sprig,new THREE.CylinderGeometry(.018,.023,.27,5),"#76533e",[1,1,1],[0,.11,0],-.46);
  for (const s of [-1,1]) part(sprig,new THREE.SphereGeometry(1,7,5),s===1?"#659247":"#487436",[.078,.028,.055],[s*.052,.145+s*.037,0],s*.56);
  part(sand,new THREE.ConeGeometry(.16,.115,9),"#d8af76",[1,1,.85],[0,.053,0]);
  part(sand,new THREE.IcosahedronGeometry(.035,0),"#e5c79e",[1,.65,1],[.105,.033,.035]);
  return [rock,sprig,sand];
}
