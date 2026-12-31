import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Design, Kinematics, KinematicsMotion, PartInfo } from '@/types';
import { motionDuration, motionValuesAt, normalizeHex, posedDeltas } from '@/lib/kinematics';
import { analyzePartVisibility } from '@/lib/partVisibility';

interface GLBModelProps {
  url: string;
  design: Design | null;
  appearance: Record<string, string>;
  selectedPart: string | null;
  onSelectPart: (name: string | null) => void;
  poseValues: Record<string, number[]>;
  activeMotion: string | null;
  motionPlaying: boolean;
  updating: boolean;
  /** Ghost outer shell parts so internal parts are visible and clickable. */
  showInside?: boolean;
  onBoundsReady?: (sphere: THREE.Sphere, boxSize: THREE.Vector3) => void;
}

interface MeshEntry {
  mesh: THREE.Mesh;
  part: string;
}

interface BaseTransform {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

function findPartName(obj: THREE.Object3D | null, partNames: Set<string>): string | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name && partNames.has(cur.name)) return cur.name;
    cur = cur.parent;
  }
  return null;
}

/**
 * Renders a CadQuery assembly GLB with named parts: per-part colours,
 * click-to-select, and forward-kinematics posing/animation driven by the
 * kinematics JSON from the runner.
 */
export function GLBModel({
  url,
  design,
  appearance,
  selectedPart,
  onSelectPart,
  poseValues,
  activeMotion,
  motionPlaying,
  updating,
  showInside = false,
  onBoundsReady,
}: GLBModelProps) {
  const gltf = useLoader(GLTFLoader, url) as unknown as GLTF;
  // Clone so per-view material/transform changes never leak into the cached gltf.
  const scene = useMemo(() => gltf.scene.clone(true), [gltf]);
  const groupRef = useRef<THREE.Group>(null);
  const meshesRef = useRef<MeshEntry[]>([]);
  const nodesRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const baseRef = useRef<Map<string, BaseTransform>>(new Map());
  const outlinesRef = useRef<THREE.LineSegments[]>([]);
  const reportedRef = useRef(false);
  const timeRef = useRef(0);
  const lastRef = useRef(0);
  /** Smoothed joint values actually drawn — damped toward the UI target. */
  const displayValuesRef = useRef<Record<string, number[]> | null>(null);

  const parts: PartInfo[] = useMemo(() => design?.parts ?? [], [design]);
  const shellParts = useMemo(() => analyzePartVisibility(parts).shellParts, [parts]);
  const kin: Kinematics | null = design?.kinematics ?? null;

  // ── Load-time setup: materials, node map, base transforms, centring ──
  useEffect(() => {
    const partNames = new Set(parts.map((p) => p.name));
    const meshEntries: MeshEntry[] = [];
    const nodes = new Map<string, THREE.Object3D>();
    const bases = new Map<string, BaseTransform>();

    scene.updateMatrixWorld(true);
    scene.traverse((obj) => {
      if (obj.name && partNames.has(obj.name) && !nodes.has(obj.name)) {
        nodes.set(obj.name, obj);
        bases.set(obj.name, {
          position: obj.position.clone(),
          quaternion: obj.quaternion.clone(),
          scale: obj.scale.clone(),
        });
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const part = findPartName(mesh, partNames);
        if (part) {
          mesh.userData.partName = part;
          // Clone material(s) so colour overrides don't mutate the cached GLB.
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => m.clone());
          } else if (mesh.material) {
            mesh.material = mesh.material.clone();
          }
          // CadQuery GLB materials only carry baseColorFactor, so glTF defaults
          // leave metalness=1 (fully metallic, dark without an environment map)
          // and ACES tone-mapping shifts the picked colours. Use a matte CAD
          // response so the displayed colour matches the hex picked in the UI.
          for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
            const std = mat as THREE.MeshStandardMaterial;
            if (!std) continue;
            if ('metalness' in std) std.metalness = 0;
            if ('roughness' in std) std.roughness = 0.65;
            if ('toneMapped' in std) std.toneMapped = false;
          }
          meshEntries.push({ mesh, part });
        }
      }
    });
    meshesRef.current = meshEntries;
    nodesRef.current = nodes;
    baseRef.current = bases;

    // Centre the whole assembly like STLModel does.
    const box = new THREE.Box3().setFromObject(scene);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    if (groupRef.current) {
      groupRef.current.position.set(-center.x, -center.y, -center.z);
    }
    if (!reportedRef.current && onBoundsReady) {
      const sphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), size.length() / 2 || 1);
      onBoundsReady(sphere, size);
      reportedRef.current = true;
    }
  }, [scene, parts, onBoundsReady]);

  // Reset motion time and smoothing when the model or selected clip changes.
  useEffect(() => {
    timeRef.current = 0;
    displayValuesRef.current = null;
  }, [url]);
  useEffect(() => {
    timeRef.current = 0;
  }, [activeMotion]);

  // ── Colours + transparency (updating / inside-view shell ghosting) ──
  useEffect(() => {
    const baseByName = new Map(parts.map((p) => [p.name, p.color]));
    for (const { mesh, part } of meshesRef.current) {
      const ghost = showInside && shellParts.has(part);
      // Ghosted shells must not intercept clicks meant for internal parts.
      const ray = mesh.userData as { __origRaycast?: THREE.Object3D['raycast'] };
      if (ghost) {
        if (!ray.__origRaycast) ray.__origRaycast = mesh.raycast;
        mesh.raycast = () => {};
      } else if (ray.__origRaycast) {
        mesh.raycast = ray.__origRaycast;
        ray.__origRaycast = undefined;
      }

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats as THREE.MeshStandardMaterial[]) {
        if (!mat) continue;
        if (mat.color) {
          const override = appearance[part];
          const hex = override || baseByName.get(part);
          if (hex) mat.color.set(normalizeHex(hex));
        }
        const transparent = updating || ghost;
        const opacity = updating ? 0.4 : ghost ? 0.12 : 1;
        let changed = false;
        if (mat.transparent !== transparent) {
          mat.transparent = transparent;
          changed = true;
        }
        if (mat.opacity !== opacity) {
          mat.opacity = opacity;
          changed = true;
        }
        if ('depthWrite' in mat && mat.depthWrite !== !transparent) {
          mat.depthWrite = !transparent;
          changed = true;
        }
        if (changed) mat.needsUpdate = true;
      }
    }
  }, [appearance, updating, parts, scene, showInside, shellParts]);

  // ── Selection indicator: blue edge outline (keeps the part's own colour) ──
  useEffect(() => {
    const removeOutlines = () => {
      for (const outline of outlinesRef.current) {
        outline.parent?.remove(outline);
        outline.geometry.dispose();
        const mat = outline.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
      outlinesRef.current = [];
    };
    removeOutlines();
    if (!selectedPart) return;
    for (const { mesh, part } of meshesRef.current) {
      if (part !== selectedPart) continue;
      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry, 28),
        new THREE.LineBasicMaterial({
          color: '#FA586A',
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        }),
      );
      outline.scale.setScalar(1.002);
      outline.renderOrder = 2;
      outline.raycast = () => {};
      mesh.add(outline);
      outlinesRef.current.push(outline);
    }
    return removeOutlines;
  }, [selectedPart, scene, parts]);

  // ── Forward kinematics each frame (damped toward the UI target) ──
  useFrame((_state, rawDelta) => {
    if (!kin || !kin.pairs?.length) return;
    const nodes = nodesRef.current;
    const bases = baseRef.current;
    if (!nodes.size) return;
    const delta = Math.min(rawDelta, 0.05);

    const motion: KinematicsMotion | undefined =
      activeMotion && kin.motions ? kin.motions[activeMotion] : undefined;
    const playingMotion = !!(motion && activeMotion && motionPlaying);
    let target: Record<string, number[]>;
    if (playingMotion && motion) {
      const duration = motionDuration(motion);
      timeRef.current = (timeRef.current + delta) % duration;
      target = motionValuesAt(kin, motion, timeRef.current);
    } else {
      target = poseValues;
    }

    // Exponential smoothing: frame-rate independent, critically responsive on
    // drags and gently eased on state/pose jumps. Motion playback is already
    // eased in time, so follow it directly.
    const prev = displayValuesRef.current;
    let values: Record<string, number[]>;
    if (!prev) {
      values = target;
      displayValuesRef.current = Object.fromEntries(
        Object.entries(target).map(([k, v]) => [k, [...v]]),
      );
    } else if (playingMotion) {
      values = target;
      for (const [k, v] of Object.entries(target)) prev[k] = [...v];
    } else {
      const lambda = 22;
      const alpha = 1 - Math.exp(-lambda * delta);
      for (const [k, v] of Object.entries(target)) {
        const cur = prev[k] ?? [...v];
        const next = v.map((t, i) => {
          const c = cur[i] ?? t;
          const diff = t - c;
          return Math.abs(diff) < 1e-4 ? t : c + diff * alpha;
        });
        prev[k] = next;
      }
      values = prev;
    }

    const deltas = posedDeltas(kin, values);
    if (!deltas.length) return;
    const deltaMatrix = new THREE.Matrix4();
    const baseMatrix = new THREE.Matrix4();
    const posed = new THREE.Matrix4();

    kin.links.forEach((link, idx) => {
      const deltaMat = deltas[idx];
      if (!deltaMat) return;
      deltaMatrix.fromArray(deltaMat);
      for (const name of link.instances || []) {
        const node = nodes.get(name);
        const base = bases.get(name);
        if (!node || !base) continue;
        baseMatrix.compose(base.position, base.quaternion, base.scale);
        posed.multiplyMatrices(deltaMatrix, baseMatrix);
        posed.decompose(node.position, node.quaternion, node.scale);
        node.updateMatrix();
      }
    });
    lastRef.current += delta;
  });

  const handleClick = (event: { stopPropagation?: () => void; object?: THREE.Object3D }) => {
    event.stopPropagation?.();
    const hit = event.object;
    if (!hit) return;
    const part = (hit.userData?.partName as string | undefined) || findPartName(hit, new Set(parts.map((p) => p.name)));
    if (part) onSelectPart(part);
  };

  return (
    <group ref={groupRef}>
      <primitive object={scene} onClick={handleClick} />
    </group>
  );
}
