'use client';

import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Emotion } from '@lab-fourt/shared';
import { loadCast, nextFrame, Variant } from './assets';
import { Activity, Rig } from './rig';
import { Motion } from './motion';
import type { RoomPlace } from './places';

// Nhân vật: VALID (MIT) cho Hà Linh, Microsoft Rocketbox (MIT) cho hai thân chủ còn lại. Xem tools/ để dựng lại.

// Tường ấm trong phòng hắt lên làm da ngả cam, nên bù một chút màu lạnh
const SKIN_TINT = new THREE.Color(.95, .97, 1.08);

// Tán xạ dưới da giả lập ("wrap lighting"): ánh sáng thấm qua da nên vùng chuyển từ sáng sang tối mềm và ửng đỏ,
// thay vì cắt gắt như nhựa. Chèn vào hàm chiếu sáng trực tiếp của three.js, chỉ cộng thêm phần khuếch tán ở vùng bán tối.
const SCATTER_LINE = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
const scatterChunk = (() => {
  const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
  const at = chunk.indexOf(SCATTER_LINE, chunk.indexOf('void RE_Direct_Physical'));
  if (at < 0) return null;
  const end = at + SCATTER_LINE.length;
  return chunk.slice(0, end) + `
	float skinWrap = saturate( ( dot( geometryNormal, directLight.direction ) + 0.5 ) / 1.5 );
	reflectedLight.directDiffuse += max( skinWrap - dotNL, 0.0 ) * directLight.color * vec3( 0.95, 0.4, 0.28 ) * SKIN_SCATTER * BRDF_Lambert( material.diffuseColor );` + chunk.slice(end);
})();
const addScatter = (m: THREE.MeshStandardMaterial, strength: number) => {
  if (!scatterChunk) return m;
  m.defines = { ...m.defines, SKIN_SCATTER: strength.toFixed(2) };
  m.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', scatterChunk); };
  m.customProgramCacheKey = () => `skin-scatter-${strength}`;
  return m;
};

// Da người hơi mờ: lớp sheen ấm giả tán xạ dưới da, giảm phản xạ trắng để da không giống nhựa
const dressSkin = (mesh: THREE.Mesh) => {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const dressed = mats.map(m => {
    const s = m as THREE.MeshStandardMaterial;
    if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return m;
    if (s.name === 'hair') {
      // Tóc cắt alpha cứng. Alpha-to-coverage để lộ ảnh nền sáng qua khe các mảng tóc thành những vệt trắng.
      s.alphaTest = .18;
      s.roughness = .85;
      s.envMapIntensity = .45;
      return s;
    }
    if (s.name !== 'head') { s.roughness = Math.max(s.roughness, .82); s.envMapIntensity = .8; s.color.copy(SKIN_TINT); return s; }
    return addScatter(new THREE.MeshPhysicalMaterial({
      name: 'head', color: SKIN_TINT, map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(.7, .7), roughnessMap: s.roughnessMap, roughness: 1, metalness: 0,
      sheen: .3, sheenColor: new THREE.Color('#FFC4B0'), sheenColorMap: s.map, sheenRoughness: .62, specularIntensity: .5, envMapIntensity: 1,
    }), .5);
  });
  mesh.material = Array.isArray(mesh.material) ? dressed : dressed[0];
};

// VALID gộp da và quần áo trong một vật liệu, nên chỉ hạ độ bóng chung để da không giống nhựa và tóc không lóa
const dressValid = (mesh: THREE.Mesh) => {
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => {
    const s = m as THREE.MeshStandardMaterial;
    s.roughness = s.name === 'Hair' ? .75 : .72;
    s.envMapIntensity = s.name === 'Hair' ? .5 : .85;
    // Bù nhẹ màu lạnh vì tường và đèn ấm làm da ngả cam
    if (s.name !== 'Hair') s.color.setRGB(.96, .96, 1.03);
    // Mặt sau của da ở viền hàm bắt đèn thành vệt chấm sáng. Tóc là lớp vỏ mỏng nên vẫn cần vẽ cả mặt trong.
    s.side = s.name === 'Hair' ? THREE.DoubleSide : THREE.FrontSide;
    // Da và quần áo chung một vật liệu nên tán xạ để nhẹ: đủ làm mềm khuôn mặt, quần áo tối màu gần như không đổi
    if (s.name !== 'Hair') addScatter(s, .35);
  });
};

// Học sinh MPFB: da, quần áo hạ độ bóng; tóc, lông mày, lông mi đã cắt theo ngưỡng từ lúc xuất nên vẽ cả hai mặt
const dressMpfb = (mesh: THREE.Mesh) => {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const dressed = mats.map(m => {
    const s = m as THREE.MeshStandardMaterial;
    if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return m;
    if (s.name === 'Human.body') {
      // Da có lớp sheen ấm giả tán xạ dưới da như Hà Linh, bớt vẻ nhựa và bớt ngả cam
      // Da trẻ mịn: bóng mờ rất nhẹ, không lì như đất sét cũng không bóng như nhựa
      return addScatter(new THREE.MeshPhysicalMaterial({
        name: s.name, color: new THREE.Color(.95, .96, 1.04), map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(.6, .6), roughness: .7, metalness: 0,
        sheen: .22, sheenColor: new THREE.Color('#FFD2C4'), sheenColorMap: s.map, sheenRoughness: .55, specularIntensity: .4, envMapIntensity: .95,
        // Tán xạ mạnh làm sống mũi, cánh mũi đỏ ửng như bị cảm; giữ mức vừa đủ để da không lì
      }), .2);
    }
    if (s.name === 'Human.high-poly') {
      // Mắt có lớp giác mạc bóng ướt: đốm sáng phản chiếu nhỏ làm ánh mắt có hồn, không còn nhìn trân trân
      return new THREE.MeshPhysicalMaterial({
        name: s.name, map: s.map, alphaMap: null, alphaTest: s.alphaTest, transparent: false, roughness: .5, metalness: 0,
        clearcoat: .6, clearcoatRoughness: .06, envMapIntensity: .55, side: THREE.FrontSide,
      });
    }
    if (s.name === 'uniform_top') {
      // Áo trắng đồng phục: trắng tuyệt đối dưới đèn lớp học bị cháy sáng, mất hết nếp vải, trông như nhựa.
      // Hạ độ trắng xuống màu vải cotton, làm sâu nếp vải và thêm lớp sheen mờ của sợi vải.
      return new THREE.MeshPhysicalMaterial({
        name: s.name, color: new THREE.Color(.84, .845, .83), map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(1.8, 1.8),
        roughness: .92, metalness: 0, sheen: .5, sheenColor: new THREE.Color('#EDEFF2'), sheenRoughness: .8, specularIntensity: .25, envMapIntensity: .7,
        // Vẽ cả mặt trong: qua khe nách hay ống tay thấy vải, không thấy xuyên ra phía sau
        side: THREE.DoubleSide,
      });
    }
    if (/eyebrow/.test(s.name)) {
      // Cắt theo ngưỡng biến sợi lông mày mảnh thành nét đen đặc như kẻ chì, mặt trông cau có. Pha trộn theo độ mờ
      // của ảnh và cho ngả nâu thì mềm lại. Lông mày nằm sát da nên đẩy nhẹ về phía máy quay.
      s.alphaTest = .02; s.transparent = true; s.opacity = .92; s.depthWrite = false;
      s.polygonOffset = true; s.polygonOffsetFactor = -2; s.polygonOffsetUnits = -2;
      s.emissive.set('#2A1B14'); s.emissiveIntensity = .35; s.roughness = 1; s.envMapIntensity = .4; s.side = THREE.FrontSide;
      return s;
    }
    const thin = s.alphaTest > 0;
    s.roughness = thin ? .7 : Math.max(s.roughness, .62);
    s.envMapIntensity = thin ? .5 : .85;
    s.side = thin ? THREE.DoubleSide : THREE.FrontSide;
    return s;
  });
  mesh.material = Array.isArray(mesh.material) ? dressed : dressed[0];
};

/**
 * Đưa ảnh lên GPU và biên dịch shader trước khi nhân vật vào cảnh, mỗi khung hình một phần.
 * Để three.js tự làm ở lần vẽ đầu thì mọi việc dồn vào một khung hình, cả trang đứng hình một đến ba giây.
 */
const warmUp = async (gl: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, alive: () => boolean) => {
  // Shader phụ thuộc ánh sáng môi trường, nên đợi đầu dò của phòng nạp xong (tối đa 5 giây nếu tải lỗi)
  for (const until = performance.now() + 5000; !scene.environment && performance.now() < until && alive();) await nextFrame();
  const meshes: THREE.Mesh[] = [], maps = new Set<THREE.Texture>();
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const compiling: Promise<unknown>[] = [];
  for (const mesh of meshes) {
    if (!alive()) return;
    compiling.push(gl.compileAsync(mesh, camera, scene));
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => Object.values(m).forEach(v => { if ((v as THREE.Texture | null)?.isTexture) maps.add(v as THREE.Texture); }));
    await nextFrame();
  }
  for (const map of maps) {
    if (!alive()) return;
    gl.initTexture(map);
    await nextFrame();
  }
  await Promise.all(compiling);
};

export const Avatar = ({
  variant,
  place,
  emotion,
  activity,
  speechLevelRef,
  onReady,
  onFail,
}: {
  variant: Variant;
  place: RoomPlace;
  emotion: Emotion;
  activity: Activity;
  speechLevelRef?: React.RefObject<number | null>;
  onReady: () => void;
  onFail: () => void;
}) => {
  const [cast, setCast] = useState<{ scene: THREE.Group; rig: Rig } | null>(null);
  const seat = useRef<THREE.Group>(null);
  const get = useThree(s => s.get);
  const state = useRef({ emotion, activity });
  state.current = { emotion, activity };

  useEffect(() => {
    let alive = true;
    let rig: Rig | null = null;
    loadCast(variant).then(async loaded => {
      if (!alive) return;
      // Mô hình tải về được dùng chung trong bộ nhớ đệm. Mỗi lần dựng lấy một bản sao có khung xương riêng,
      // để tư thế và chỗ ngồi của lần trước (phòng khác, bối cảnh khác) không dính sang lần này.
      const c = { ...loaded, scene: cloneSkinned(loaded.scene) as THREE.Group };
      c.scene.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
        // Không cắt theo khung nhìn, còn thứ tự vẽ lấy theo gốc nhân vật là đủ. Đặt sẵn để three.js khỏi uốn từng đỉnh để đo.
        if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) (mesh as THREE.SkinnedMesh).boundingSphere = new THREE.Sphere();
        if (c.kit === 'valid') dressValid(mesh);
        else if (c.kit === 'mpfb') dressMpfb(mesh);
        else dressSkin(mesh);
      });
      const motion = c.motion ? new Motion(c.motion.skeleton, c.motion.clips) : undefined;
      rig = new Rig(c.scene, c.clips, c.height, place.hip(c.height), c.kit, place.legs(c.height), motion, place.recline);
      const { gl, camera, scene } = get();
      await warmUp(gl, c.scene, camera, scene, () => alive);
      if (!alive) return;
      setCast({ scene: c.scene, rig });
      onReady();
    }).catch(onFail);
    return () => { alive = false; rig?.dispose(); };
    // Chỉ tải lại mô hình khi đổi thân chủ hoặc phòng. Callback của cha đổi mỗi lần render, đưa vào đây sẽ tải lại liên tục.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, place]);

  useFrame(({ camera, clock }, dt) => {
    if (cast && seat.current) {
      cast.rig.update(dt, clock.elapsedTime, state.current.emotion, state.current.activity, seat.current, camera.position, speechLevelRef?.current ?? null);
    }
  });

  return (
    <group ref={seat} position={[place.seat.x, 0, place.seat.z]} rotation={[0, place.seat.yaw, 0]}>
      {cast && <group position={cast.rig.offset} scale={cast.rig.scale}><primitive object={cast.scene} /></group>}
    </group>
  );
};
