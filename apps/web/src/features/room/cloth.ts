import * as THREE from 'three';

// Học sinh MPFB mặc áo quần là lưới riêng phủ ngoài da. Khi tay dang ra, da ở nách lòi qua khe vải.
// Da nằm hẳn dưới vải không bao giờ nhìn thấy, nên bỏ các tam giác đó một lần lúc nạp.

const REACH = .035; // da cách vải xa hơn mức này (m) thì coi như không được che
const HEM = .03; // giữ da gần mép áo, cổ và ống tay vì nhìn chéo vào vẫn thấy

const worldPoints = (mesh: THREE.Mesh) => {
  const p = mesh.geometry.attributes.position, out = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3);
  return out;
};

/** Các đỉnh nằm trên mép hở của vải: cạnh chỉ thuộc một tam giác, sau khi gộp đỉnh trùng vị trí */
const hemOf = (mesh: THREE.Mesh, pts: Float32Array) => {
  const index = mesh.geometry.index!, ids = new Map<string, number>(), edges = new Map<string, number>();
  const weld = Array.from({ length: pts.length / 3 }, (_, i) => {
    const k = [0, 1, 2].map((c) => Math.round(pts[i * 3 + c] * 1e5)).join();
    if (!ids.has(k)) ids.set(k, i);
    return ids.get(k)!;
  });
  for (let t = 0; t < index.count; t += 3) for (let e = 0; e < 3; e++) {
    const a = weld[index.getX(t + e)], b = weld[index.getX(t + ((e + 1) % 3))], k = a < b ? `${a},${b}` : `${b},${a}`;
    edges.set(k, (edges.get(k) ?? 0) + 1);
  }
  return [...new Set([...edges].filter(([, n]) => n === 1).flatMap(([k]) => k.split(',').map(Number)))];
};

export const hideCoveredSkin = (root: THREE.Object3D) => {
  root.updateMatrixWorld(true);
  const skins: THREE.Mesh[] = [], cloths: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.geometry.index) return;
    if (mesh.material.name === 'Human.body') skins.push(mesh);
    if (mesh.material.name === 'uniform_top') cloths.push(mesh);
  });
  for (const skin of skins) {
    if (skin.userData.covered) continue;
    skin.userData.covered = true;
    const P = worldPoints(skin), N = skin.geometry.attributes.normal, n = new THREE.Vector3(), covered = new Uint8Array(P.length / 3);
    for (const cloth of cloths) {
      const C = worldPoints(cloth), hem = hemOf(cloth, C), box = new THREE.Box3().setFromArray(C).expandByScalar(REACH);
      for (let i = 0; i < covered.length; i++) {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        if (x < box.min.x || x > box.max.x || y < box.min.y || y > box.max.y || z < box.min.z || z > box.max.z) continue;
        let best = REACH * REACH, at = -1;
        for (let j = 0; j < C.length; j += 3) {
          const d = (C[j] - x) ** 2 + (C[j + 1] - y) ** 2 + (C[j + 2] - z) ** 2;
          if (d < best) { best = d; at = j; }
        }
        if (at < 0) continue;
        n.fromBufferAttribute(N, i).transformDirection(skin.matrixWorld);
        // Vải phải ở phía ngoài da; cho phép sai số nhỏ ở nách, nơi da và vải gần như trùng nhau
        if ((C[at] - x) * n.x + (C[at + 1] - y) * n.y + (C[at + 2] - z) * n.z < -.006) continue;
        if (hem.some((h) => (C[h * 3] - x) ** 2 + (C[h * 3 + 1] - y) ** 2 + (C[h * 3 + 2] - z) ** 2 < HEM * HEM)) continue;
        covered[i] = 1;
      }
    }
    const index = skin.geometry.index!, keep: number[] = [];
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      if (!(covered[a] && covered[b] && covered[c])) keep.push(a, b, c);
    }
    skin.geometry.setIndex(keep);
  }
};
