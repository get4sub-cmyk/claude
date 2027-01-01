// 움직이지 않는 조각들을 하나로 합친다. 화면에 그리는 횟수(드로우 콜)가 줄어 렉이 덜하다.
import * as THREE from 'three';

const partColor = new THREE.Color(1, 1, 1);

// parts: [{ geometry, matrix, color?, start?, count?, uvScale? }] — 색은 꼭짓점에 담는다.
export function mergeParts(parts) {
  const position = [], normal = [], uv = [], color = [];
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  for (const p of parts) {
    const g = p.geometry;
    const index = g.index;
    const from = p.start || 0;
    const count = p.count ?? (index ? index.count : g.attributes.position.count);
    const c = p.color || partColor;
    const [su, sv] = p.uvScale || [1, 1];
    normalMatrix.getNormalMatrix(p.matrix);
    for (let i = from; i < from + count; i++) {
      const k = index ? index.getX(i) : i;
      v.fromBufferAttribute(g.attributes.position, k).applyMatrix4(p.matrix);
      position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.attributes.normal, k).applyMatrix3(normalMatrix).normalize();
      normal.push(v.x, v.y, v.z);
      uv.push(g.attributes.uv.getX(k) * su, g.attributes.uv.getY(k) * sv);
      color.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) {
    out.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  return out;
}
