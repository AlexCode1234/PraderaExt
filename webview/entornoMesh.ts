import * as THREE from "three";

export type Item = [x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, yaw?: number];
export function batch(group: THREE.Group, geo: THREE.BufferGeometry, items: Item[], opt: { shadows?: boolean; flat?: boolean } = {}) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, flatShading: opt.flat ?? false, vertexColors: geo.hasAttribute("color") });
  const mesh = new THREE.InstancedMesh(geo, material, items.length);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach(([x,y,z,sx,sy,sz,c,yaw = 0], i) => {
    transform.position.set(x,y,z); transform.scale.set(sx,sy,sz); transform.rotation.y = yaw; transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix); mesh.setColorAt(i, color.set(c));
  });
  mesh.castShadow = opt.shadows ?? true; mesh.receiveShadow = true; group.add(mesh);
  return mesh;
}
