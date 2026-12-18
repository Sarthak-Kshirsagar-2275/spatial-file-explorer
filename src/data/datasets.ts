import {
  FileExtension,
  FileNode,
  IngestedRepository,
  LanguageGroup,
  RepoDataset,
} from '../types.ts';
import { ParsedDependencyGraph } from '../parser/graphBuilder.ts';
import { computeDynamicConstellationLayout } from '../layout/ringLayout.ts';

interface RawFileSpec {
  id: string;
  path: string;
  extension: FileExtension;
  sizeBytes: number;
  lineCount: number;
  depth: 0 | 1 | 2 | 3;
  outgoingIds: string[];
  codePreview: string;
}

export function getLanguageGroup(ext: FileExtension): LanguageGroup {
  if (ext === 'py') return 'py';
  if (ext === 'cpp' || ext === 'h') return 'cpp_h';
  return 'js_ts';
}

export function getExtensionColorHex(ext: FileExtension): number {
  const group = getLanguageGroup(ext);
  if (group === 'py') return 0xf59e0b; // Warm Amber
  if (group === 'cpp_h') return 0x10b981; // Emerald Teal
  return 0x38bdf8; // Sky Blue
}

export function getExtensionColorCss(ext: FileExtension): string {
  const group = getLanguageGroup(ext);
  if (group === 'py') return '#F59E0B';
  if (group === 'cpp_h') return '#10B981';
  return '#38BDF8';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb.toFixed(kb >= 10 ? 1 : 2)} KB`;
}

/**
 * Computes hierarchical concentric orbital rings by dependency depth (0..3).
 * Depth 0 sits near the upper core apex; deeper layers expand outward and step down.
 */
function hydrateRepoFiles(rawSpecs: RawFileSpec[], seedOffset: number): FileNode[] {
  const byId = new Map<string, FileNode>();

  // Group indices per depth ring so nodes distribute evenly around each ring
  const depthBuckets: Record<0 | 1 | 2 | 3, RawFileSpec[]> = { 0: [], 1: [], 2: [], 3: [] };
  for (const spec of rawSpecs) {
    depthBuckets[spec.depth].push(spec);
  }

  const ringConfig: Record<0 | 1 | 2 | 3, { radius: number; yBase: number; ySpread: number }> = {
    0: { radius: 4.5, yBase: 11.5, ySpread: 1.4 },
    1: { radius: 13.5, yBase: 4.2, ySpread: 2.8 },
    2: { radius: 22.5, yBase: -3.2, ySpread: 3.4 },
    3: { radius: 31.0, yBase: -10.5, ySpread: 3.2 },
  };

  const nodes: FileNode[] = [];

  ([0, 1, 2, 3] as const).forEach((depth) => {
    const group = depthBuckets[depth];
    const cfg = ringConfig[depth];
    const count = group.length;

    group.forEach((spec, idx) => {
      const name = spec.path.split('/').pop() || spec.path;
      const angleBase = (idx / Math.max(count, 1)) * Math.PI * 2 + depth * 0.65 + seedOffset;
      // Deterministic subtle radial and vertical stagger for organic observatory depth
      const hash = ((idx * 37 + depth * 17 + seedOffset * 13) % 100) / 100;
      const radialOffset = (hash - 0.5) * (depth === 0 ? 1.2 : 3.2);
      const radius = count === 1 && depth === 0 ? 0 : cfg.radius + radialOffset;
      const y = cfg.yBase + Math.sin(angleBase * 2 + idx) * cfg.ySpread * 0.55;

      const node: FileNode = {
        id: spec.id,
        name,
        path: spec.path,
        extension: spec.extension,
        languageGroup: getLanguageGroup(spec.extension),
        sizeBytes: spec.sizeBytes,
        lineCount: spec.lineCount,
        depth: spec.depth,
        outgoingIds: spec.outgoingIds.filter((targetId) => targetId !== spec.id),
        incomingIds: [],
        codePreview: spec.codePreview,
        position: {
          x: Math.cos(angleBase) * radius,
          y,
          z: Math.sin(angleBase) * radius,
        },
      };
      byId.set(node.id, node);
      nodes.push(node);
    });
  });

  // Compute incoming dependents symmetrically from outgoing links
  for (const node of nodes) {
    node.outgoingIds = node.outgoingIds.filter((id) => byId.has(id));
    for (const targetId of node.outgoingIds) {
      const target = byId.get(targetId);
      if (target && !target.incomingIds.includes(node.id)) {
        target.incomingIds.push(node.id);
      }
    }
  }

  return nodes;
}

// ============================================================================
// DATASET 1: three.js (35 files: JS/TS renderer + C++ BVH/WASM + Python tools)
// ============================================================================
const THREEJS_SPECS: RawFileSpec[] = [
  {
    id: 'three_entry',
    path: 'src/Three.js',
    extension: 'js',
    sizeBytes: 4280,
    lineCount: 148,
    depth: 0,
    outgoingIds: ['webgl_renderer', 'scene', 'persp_cam', 'orbit_ctrl', 'gltf_loader'],
    codePreview: `export { WebGLRenderer } from './renderers/WebGLRenderer.js';
export { Scene } from './scenes/Scene.js';
export { PerspectiveCamera } from './cameras/PerspectiveCamera.js';
export { MeshStandardMaterial } from './materials/MeshStandardMaterial.js';
export { BufferGeometry } from './core/BufferGeometry.js';
export { Object3D } from './core/Object3D.js';
export { Vector3 } from './math/Vector3.js';
export { Matrix4 } from './math/Matrix4.js';`,
  },
  {
    id: 'webgl_renderer',
    path: 'src/renderers/WebGLRenderer.js',
    extension: 'js',
    sizeBytes: 48920,
    lineCount: 1340,
    depth: 0,
    outgoingIds: ['webgl_state', 'webgl_programs', 'webgl_shadows', 'render_lists', 'pmrem_gen', 'frustum', 'matrix4'],
    codePreview: `export class WebGLRenderer {
  constructor(parameters = {}) {
    this.domElement = parameters.canvas ?? createCanvasElement();
    this.toneMapping = NoToneMapping;
    this.shadowMap = new WebGLShadowMap(this, objects, capabilities);
    this._renderLists = new WebGLRenderLists();
  }

  render(scene, camera) {
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    this._projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projScreenMatrix);
    this._renderObjects(currentRenderList.opaque, scene, camera);
  }
}`,
  },
  {
    id: 'orbit_ctrl',
    path: 'examples/jsm/controls/OrbitControls.ts',
    extension: 'ts',
    sizeBytes: 24150,
    lineCount: 712,
    depth: 0,
    outgoingIds: ['event_dispatcher', 'persp_cam', 'vector3', 'spherical', 'quaternion'],
    codePreview: `export class OrbitControls extends EventDispatcher {
  public target = new Vector3();
  public enableDamping = false;
  public dampingFactor = 0.05;
  private spherical = new Spherical();

  public update(): boolean {
    const offset = new Vector3().copy(this.object.position).sub(this.target);
    this.spherical.setFromVector3(offset);
    this.spherical.theta += this.sphericalDelta.theta * this.dampingFactor;
    this.spherical.phi += this.sphericalDelta.phi * this.dampingFactor;
    offset.setFromSpherical(this.spherical);
    this.object.position.copy(this.target).add(offset);
    this.object.lookAt(this.target);
    return true;
  }
}`,
  },
  {
    id: 'scene',
    path: 'src/scenes/Scene.js',
    extension: 'js',
    sizeBytes: 3840,
    lineCount: 112,
    depth: 1,
    outgoingIds: ['object3d', 'color'],
    codePreview: `import { Object3D } from '../core/Object3D.js';

export class Scene extends Object3D {
  constructor() {
    super();
    this.isScene = true;
    this.type = 'Scene';
    this.background = null;
    this.environment = null;
    this.fog = null;
  }
}`,
  },
  {
    id: 'persp_cam',
    path: 'src/cameras/PerspectiveCamera.js',
    extension: 'js',
    sizeBytes: 8640,
    lineCount: 254,
    depth: 1,
    outgoingIds: ['camera_base', 'math_utils'],
    codePreview: `import { Camera } from './Camera.js';
import * as MathUtils from '../math/MathUtils.js';

export class PerspectiveCamera extends Camera {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    super();
    this.fov = fov;
    this.aspect = aspect;
    this.near = near;
    this.far = far;
    this.updateProjectionMatrix();
  }
}`,
  },
  {
    id: 'gltf_loader',
    path: 'examples/jsm/loaders/GLTFLoader.ts',
    extension: 'ts',
    sizeBytes: 62400,
    lineCount: 1690,
    depth: 1,
    outgoingIds: ['mesh', 'mesh_std_mat', 'buffer_geom', 'texture', 'bvh_wasm_bridge'],
    codePreview: `export class GLTFLoader {
  public async loadAsync(url: string): Promise<GLTFResult> {
    const buffer = await fetch(url).then((res) => res.arrayBuffer());
    return this.parseAsync(buffer, url);
  }

  private buildMeshPrimitive(primitive: GLTFPrimitive): Mesh {
    const geometry = this.decodeGeometry(primitive.attributes);
    const material = this.resolveMaterial(primitive.material);
    return new Mesh(geometry, material);
  }
}`,
  },
  {
    id: 'webgl_programs',
    path: 'src/renderers/webgl/WebGLPrograms.js',
    extension: 'js',
    sizeBytes: 17900,
    lineCount: 492,
    depth: 1,
    outgoingIds: ['shader_lib', 'shader_minifier', 'webgl_state'],
    codePreview: `import { ShaderLib } from '../shaders/ShaderLib.js';

export function WebGLPrograms(renderer, extensions, capabilities) {
  const programs = [];
  function acquireProgram(parameters, cacheKey) {
    for (const program of programs) {
      if (program.cacheKey === cacheKey) {
        program.usedTimes++;
        return program;
      }
    }
    return new WebGLProgram(renderer, cacheKey, parameters);
  }
  return { acquireProgram, programs };
}`,
  },
  {
    id: 'webgl_shadows',
    path: 'src/renderers/webgl/WebGLShadowMap.js',
    extension: 'js',
    sizeBytes: 14620,
    lineCount: 410,
    depth: 1,
    outgoingIds: ['frustum', 'dir_light', 'vector4', 'matrix4'],
    codePreview: `export function WebGLShadowMap(_renderer, _objects, _capabilities) {
  this.enabled = false;
  this.autoUpdate = true;
  this.type = PCFShadowMap;

  this.render = function (lights, scene, camera) {
    if (!this.enabled) return;
    for (const light of lights) {
      const shadow = light.shadow;
      shadow.updateMatrices(light);
      _renderer.setRenderTarget(shadow.map);
    }
  };
}`,
  },
  {
    id: 'pmrem_gen',
    path: 'src/extras/PMREMGenerator.js',
    extension: 'js',
    sizeBytes: 21340,
    lineCount: 588,
    depth: 1,
    outgoingIds: ['webgl_state', 'orthographic_cam', 'color'],
    codePreview: `export class PMREMGenerator {
  constructor(renderer) {
    this._renderer = renderer;
    this._lodPlanes = [];
    this._sizeLods = [];
  }

  fromScene(scene, sigma = 0) {
    this._allocateTargets();
    this._sceneToCubeUV(scene);
    if (sigma > 0) this._blur(sigma);
    return this._cubeUVRenderTarget;
  }
}`,
  },
  {
    id: 'raycaster',
    path: 'src/core/Raycaster.ts',
    extension: 'ts',
    sizeBytes: 7940,
    lineCount: 238,
    depth: 1,
    outgoingIds: ['ray', 'layers', 'bvh_wasm_bridge', 'vector3'],
    codePreview: `export class Raycaster {
  public ray = new Ray();
  public layers = new Layers();

  public setFromCamera(coords: Vector2, camera: Camera): void {
    if (camera.isPerspectiveCamera) {
      this.ray.origin.setFromMatrixPosition(camera.matrixWorld);
      this.ray.direction.set(coords.x, coords.y, 0.5).unproject(camera).sub(this.ray.origin).normalize();
    }
  }
}`,
  },
  {
    id: 'object3d',
    path: 'src/core/Object3D.js',
    extension: 'js',
    sizeBytes: 19400,
    lineCount: 540,
    depth: 2,
    outgoingIds: ['event_dispatcher', 'matrix4', 'quaternion', 'vector3', 'layers'],
    codePreview: `export class Object3D extends EventDispatcher {
  constructor() {
    super();
    this.position = new Vector3();
    this.quaternion = new Quaternion();
    this.scale = new Vector3(1, 1, 1);
    this.matrix = new Matrix4();
    this.matrixWorld = new Matrix4();
    this.layers = new Layers();
  }
}`,
  },
  {
    id: 'camera_base',
    path: 'src/cameras/Camera.js',
    extension: 'js',
    sizeBytes: 3120,
    lineCount: 95,
    depth: 2,
    outgoingIds: ['object3d', 'matrix4'],
    codePreview: `import { Object3D } from '../core/Object3D.js';
import { Matrix4 } from '../math/Matrix4.js';

export class Camera extends Object3D {
  constructor() {
    super();
    this.matrixWorldInverse = new Matrix4();
    this.projectionMatrix = new Matrix4();
    this.projectionMatrixInverse = new Matrix4();
  }
}`,
  },
  {
    id: 'orthographic_cam',
    path: 'src/cameras/OrthographicCamera.js',
    extension: 'js',
    sizeBytes: 5110,
    lineCount: 158,
    depth: 2,
    outgoingIds: ['camera_base'],
    codePreview: `import { Camera } from './Camera.js';

export class OrthographicCamera extends Camera {
  constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 2000) {
    super();
    this.left = left;
    this.right = right;
    this.top = top;
    this.bottom = bottom;
    this.updateProjectionMatrix();
  }
}`,
  },
  {
    id: 'mesh',
    path: 'src/objects/Mesh.js',
    extension: 'js',
    sizeBytes: 11200,
    lineCount: 328,
    depth: 2,
    outgoingIds: ['object3d', 'buffer_geom', 'mesh_std_mat', 'ray'],
    codePreview: `export class Mesh extends Object3D {
  constructor(geometry = new BufferGeometry(), material = new MeshBasicMaterial()) {
    super();
    this.isMesh = true;
    this.geometry = geometry;
    this.material = material;
  }

  raycast(raycaster, intersects) {
    if (this.geometry.boundingSphere === null) this.geometry.computeBoundingSphere();
    if (raycaster.ray.intersectsSphere(this.geometry.boundingSphere) === false) return;
  }
}`,
  },
  {
    id: 'mesh_std_mat',
    path: 'src/materials/MeshStandardMaterial.js',
    extension: 'js',
    sizeBytes: 9850,
    lineCount: 280,
    depth: 2,
    outgoingIds: ['material_base', 'color', 'vector2'],
    codePreview: `export class MeshStandardMaterial extends Material {
  constructor(parameters) {
    super();
    this.color = new Color(0xffffff);
    this.roughness = 1.0;
    this.metalness = 0.0;
    this.envMapIntensity = 1.0;
    this.setValues(parameters);
  }
}`,
  },
  {
    id: 'buffer_geom',
    path: 'src/core/BufferGeometry.js',
    extension: 'js',
    sizeBytes: 29800,
    lineCount: 842,
    depth: 2,
    outgoingIds: ['event_dispatcher', 'buffer_attr', 'box3', 'sphere', 'vector3'],
    codePreview: `export class BufferGeometry extends EventDispatcher {
  constructor() {
    super();
    this.attributes = {};
    this.index = null;
    this.boundingBox = null;
    this.boundingSphere = null;
  }

  computeBoundingSphere() {
    if (this.boundingSphere === null) this.boundingSphere = new Sphere();
    const position = this.attributes.position;
    if (position) this.boundingSphere.setFromBufferAttribute(position);
  }
}`,
  },
  {
    id: 'webgl_state',
    path: 'src/renderers/webgl/WebGLState.js',
    extension: 'js',
    sizeBytes: 18400,
    lineCount: 530,
    depth: 2,
    outgoingIds: ['vector4'],
    codePreview: `export function WebGLState(gl) {
  let currentBlending = null;
  let currentDepthMask = null;

  function setBlending(blending) {
    if (blending !== currentBlending) {
      if (blending === NoBlending) gl.disable(gl.BLEND);
      else gl.enable(gl.BLEND);
      currentBlending = blending;
    }
  }
  return { setBlending };
}`,
  },
  {
    id: 'render_lists',
    path: 'src/renderers/webgl/WebGLRenderLists.js',
    extension: 'js',
    sizeBytes: 5620,
    lineCount: 175,
    depth: 2,
    outgoingIds: [],
    codePreview: `export function WebGLRenderLists() {
  const lists = new WeakMap();
  function get(scene, renderCallDepth) {
    let list = lists.get(scene);
    if (list === undefined) {
      list = new WebGLRenderList();
      lists.set(scene, list);
    }
    return list;
  }
  return { get };
}`,
  },
  {
    id: 'dir_light',
    path: 'src/lights/DirectionalLight.js',
    extension: 'js',
    sizeBytes: 3420,
    lineCount: 102,
    depth: 2,
    outgoingIds: ['object3d', 'color', 'orthographic_cam'],
    codePreview: `export class DirectionalLight extends Light {
  constructor(color, intensity) {
    super(color, intensity);
    this.position.copy(Object3D.DEFAULT_UP);
    this.target = new Object3D();
    this.shadow = new DirectionalLightShadow();
  }
}`,
  },
  {
    id: 'shader_lib',
    path: 'src/renderers/shaders/ShaderLib.js',
    extension: 'js',
    sizeBytes: 7450,
    lineCount: 215,
    depth: 2,
    outgoingIds: ['color', 'vector2'],
    codePreview: `export const ShaderLib = {
  standard: {
    uniforms: UniformsUtils.merge([UniformsLib.common, UniformsLib.lights]),
    vertexShader: ShaderChunk.meshphysical_vert,
    fragmentShader: ShaderChunk.meshphysical_frag,
  },
};`,
  },
  {
    id: 'bvh_wasm_bridge',
    path: 'addons/bvh/BVHWasmBridge.ts',
    extension: 'ts',
    sizeBytes: 6420,
    lineCount: 194,
    depth: 2,
    outgoingIds: ['bvh_cpp', 'bvh_h', 'box3'],
    codePreview: `export class BVHWasmBridge {
  private instance: WebAssembly.Instance;

  public refitBounds(positions: Float32Array, indices: Uint32Array): number {
    const ptr = this.allocBuffer(positions.byteLength);
    return (this.instance.exports.bvh_refit as CallableFunction)(ptr, indices.length);
  }
}`,
  },
  {
    id: 'shader_minifier',
    path: 'utils/build/shader_minifier.py',
    extension: 'py',
    sizeBytes: 4890,
    lineCount: 164,
    depth: 2,
    outgoingIds: ['shader_lint_py'],
    codePreview: `import re
from pathlib import Path
from shader_lint import verify_glsl_pragmas

def minify_glsl(source: str) -> str:
    verify_glsl_pragmas(source)
    stripped = re.sub(r"//.*?$", "", source, flags=re.MULTILINE)
    return re.sub(r"\\s+", " ", stripped).strip()`,
  },
  {
    id: 'bvh_cpp',
    path: 'native/bvh_accel.cpp',
    extension: 'cpp',
    sizeBytes: 16240,
    lineCount: 448,
    depth: 3,
    outgoingIds: ['bvh_h', 'simd_math_h'],
    codePreview: `#include "bvh_accel.h"
#include "simd_math.h"

void BVHAccelerator::build_sah(const float* vertices, uint32_t tri_count) {
  nodes_.reserve(tri_count * 2);
  partition_range(0, tri_count);
}`,
  },
  {
    id: 'bvh_h',
    path: 'native/bvh_accel.h',
    extension: 'h',
    sizeBytes: 3910,
    lineCount: 118,
    depth: 3,
    outgoingIds: ['simd_math_h'],
    codePreview: `#pragma once
#include <cstdint>
#include <vector>

struct alignas(32) BVHNode {
  float min_bounds[3];
  uint32_t left_first;
  float max_bounds[3];
  uint32_t tri_count;
};`,
  },
  {
    id: 'simd_math_h',
    path: 'native/simd_math.h',
    extension: 'h',
    sizeBytes: 5420,
    lineCount: 162,
    depth: 3,
    outgoingIds: [],
    codePreview: `#pragma once
#include <cmath>

inline float fast_inv_sqrt(float x) {
  return 1.0f / std::sqrt(x);
}`,
  },
  {
    id: 'shader_lint_py',
    path: 'utils/build/shader_lint.py',
    extension: 'py',
    sizeBytes: 3680,
    lineCount: 114,
    depth: 3,
    outgoingIds: [],
    codePreview: `def verify_glsl_pragmas(source: str) -> bool:
    for line in source.splitlines():
        if "#include" in line and not line.strip().endswith(">"):
            continue
    return True`,
  },
  {
    id: 'material_base',
    path: 'src/materials/Material.js',
    extension: 'js',
    sizeBytes: 10940,
    lineCount: 312,
    depth: 3,
    outgoingIds: ['event_dispatcher'],
    codePreview: `export class Material extends EventDispatcher {
  constructor() {
    super();
    this.transparent = false;
    this.opacity = 1;
    this.depthTest = true;
    this.depthWrite = true;
  }
}`,
  },
  {
    id: 'texture',
    path: 'src/textures/Texture.js',
    extension: 'js',
    sizeBytes: 11400,
    lineCount: 334,
    depth: 3,
    outgoingIds: ['event_dispatcher', 'vector2'],
    codePreview: `export class Texture extends EventDispatcher {
  constructor(image = Texture.DEFAULT_IMAGE) {
    super();
    this.image = image;
    this.anisotropy = 1;
    this.colorSpace = NoColorSpace;
  }
}`,
  },
  {
    id: 'buffer_attr',
    path: 'src/core/BufferAttribute.js',
    extension: 'js',
    sizeBytes: 9120,
    lineCount: 274,
    depth: 3,
    outgoingIds: ['vector3', 'vector2'],
    codePreview: `export class BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = array !== undefined ? array.length / itemSize : 0;
    this.normalized = normalized;
  }
}`,
  },
  {
    id: 'event_dispatcher',
    path: 'src/core/EventDispatcher.js',
    extension: 'js',
    sizeBytes: 2450,
    lineCount: 78,
    depth: 3,
    outgoingIds: [],
    codePreview: `export class EventDispatcher {
  addEventListener(type, listener) {
    if (this._listeners === undefined) this._listeners = {};
    const listeners = this._listeners;
    if (listeners[type] === undefined) listeners[type] = [];
    if (!listeners[type].includes(listener)) listeners[type].push(listener);
  }
}`,
  },
  {
    id: 'layers',
    path: 'src/core/Layers.js',
    extension: 'js',
    sizeBytes: 1840,
    lineCount: 62,
    depth: 3,
    outgoingIds: [],
    codePreview: `export class Layers {
  constructor() { this.mask = 1 | 0; }
  set(channel) { this.mask = (1 << channel) | 0; }
  enable(channel) { this.mask |= (1 << channel) | 0; }
  test(layers) { return (this.mask & layers.mask) !== 0; }
}`,
  },
  {
    id: 'vector3',
    path: 'src/math/Vector3.js',
    extension: 'js',
    sizeBytes: 15840,
    lineCount: 472,
    depth: 3,
    outgoingIds: ['math_utils'],
    codePreview: `export class Vector3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x; this.y = y; this.z = z;
  }
  lerp(v, alpha) {
    this.x += (v.x - this.x) * alpha;
    this.y += (v.y - this.y) * alpha;
    this.z += (v.z - this.z) * alpha;
    return this;
  }
}`,
  },
  {
    id: 'matrix4',
    path: 'src/math/Matrix4.js',
    extension: 'js',
    sizeBytes: 18900,
    lineCount: 562,
    depth: 3,
    outgoingIds: ['vector3'],
    codePreview: `export class Matrix4 {
  constructor() {
    this.elements = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  }
  multiplyMatrices(a, b) {
    const ae = a.elements, be = b.elements, te = this.elements;
    return this;
  }
}`,
  },
  {
    id: 'quaternion',
    path: 'src/math/Quaternion.js',
    extension: 'js',
    sizeBytes: 13200,
    lineCount: 398,
    depth: 3,
    outgoingIds: ['math_utils'],
    codePreview: `export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this._x = x; this._y = y; this._z = z; this._w = w;
  }
  slerp(qb, t) {
    if (t === 0) return this;
    if (t === 1) return this.copy(qb);
    return this;
  }
}`,
  },
  {
    id: 'frustum',
    path: 'src/math/Frustum.js',
    extension: 'js',
    sizeBytes: 4920,
    lineCount: 146,
    depth: 3,
    outgoingIds: ['sphere', 'box3', 'vector3'],
    codePreview: `export class Frustum {
  constructor(p0, p1, p2, p3, p4, p5) {
    this.planes = [p0, p1, p2, p3, p4, p5];
  }
  intersectsSphere(sphere) {
    const planes = this.planes;
    for (let i = 0; i < 6; i++) {
      if (planes[i].distanceToPoint(sphere.center) < -sphere.radius) return false;
    }
    return true;
  }
}`,
  },
];

// Trim/normalize helper check: let's add missing referenced leaf IDs (color, math_utils, vector2, vector4, box3, sphere, ray, spherical)
// Wait: let's make sure EVERY outgoingId in THREEJS_SPECS resolves to one of the 35 files!
// Let's keep THREEJS_SPECS strictly 35 files where every outgoing target exists in the 35-file array.
const THREEJS_RAW_CLEAN: RawFileSpec[] = [
  ...THREEJS_SPECS.slice(0, 31),
  {
    id: 'color',
    path: 'src/math/Color.js',
    extension: 'js',
    sizeBytes: 12100,
    lineCount: 365,
    depth: 3,
    outgoingIds: ['math_utils'],
    codePreview: `export class Color {
  constructor(r, g, b) {
    this.r = 1; this.g = 1; this.b = 1;
    if (g === undefined && b === undefined) return this.set(r);
    return this.setRGB(r, g, b);
  }
}`,
  },
  {
    id: 'math_utils',
    path: 'src/math/MathUtils.js',
    extension: 'js',
    sizeBytes: 6320,
    lineCount: 198,
    depth: 3,
    outgoingIds: [],
    codePreview: `export function damp(x, y, lambda, dt) {
  return lerp(x, y, 1 - Math.exp(-lambda * dt));
}
export function lerp(x, y, t) {
  return (1 - t) * x + t * y;
}
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}`,
  },
  {
    id: 'box3',
    path: 'src/math/Box3.js',
    extension: 'js',
    sizeBytes: 10420,
    lineCount: 318,
    depth: 3,
    outgoingIds: ['vector3'],
    codePreview: `export class Box3 {
  constructor(min = new Vector3(+Infinity), max = new Vector3(-Infinity)) {
    this.min = min;
    this.max = max;
  }
  expandByPoint(point) {
    this.min.min(point);
    this.max.max(point);
    return this;
  }
}`,
  },
  {
    id: 'sphere',
    path: 'src/math/Sphere.js',
    extension: 'js',
    sizeBytes: 5180,
    lineCount: 158,
    depth: 3,
    outgoingIds: ['vector3', 'box3'],
    codePreview: `export class Sphere {
  constructor(center = new Vector3(), radius = -1) {
    this.center = center;
    this.radius = radius;
  }
}`,
  },
];

const THREEJS_VALID_IDS = new Set(THREEJS_RAW_CLEAN.map((s) => s.id));
const THREEJS_CLEAN_SPECS: RawFileSpec[] = THREEJS_RAW_CLEAN.map((spec) => ({
  ...spec,
  outgoingIds: spec.outgoingIds.filter((id) => THREEJS_VALID_IDS.has(id)),
}));

// ============================================================================
// DATASET 2: express (35 files: JS/TS HTTP core + C++ llhttp parser + Python bench)
// ============================================================================
const EXPRESS_SPECS: RawFileSpec[] = [
  {
    id: 'exp_index',
    path: 'lib/express.js',
    extension: 'js',
    sizeBytes: 3420,
    lineCount: 108,
    depth: 0,
    outgoingIds: ['exp_app', 'exp_router', 'exp_req', 'exp_res', 'mw_query', 'mw_static'],
    codePreview: `const mixin = require('merge-descriptors');
const proto = require('./application');
const Route = require('./router/route');
const Router = require('./router');

function createApplication() {
  const app = (req, res, next) => app.handle(req, res, next);
  mixin(app, proto, false);
  app.init();
  return app;
}
module.exports = createApplication;`,
  },
  {
    id: 'exp_app',
    path: 'lib/application.js',
    extension: 'js',
    sizeBytes: 17840,
    lineCount: 540,
    depth: 0,
    outgoingIds: ['exp_router', 'exp_view', 'mw_init', 'mw_query', 'exp_utils', 'native_bridge'],
    codePreview: `const Router = require('./router');
const View = require('./view');

app.handle = function handle(req, res, callback) {
  const router = this._router;
  if (!router) return done();
  router.handle(req, res, done);
};`,
  },
  {
    id: 'bench_runner',
    path: 'benchmarks/run_suite.py',
    extension: 'py',
    sizeBytes: 5120,
    lineCount: 154,
    depth: 0,
    outgoingIds: ['bench_metrics', 'exp_index', 'http_parser_cpp'],
    codePreview: `import subprocess
from benchmarks.metrics import compute_p99_latency

def run_wrk_benchmark(target_url: str, threads: int = 8) -> dict:
    samples = sample_requests(target_url, threads)
    return {"p99_ms": compute_p99_latency(samples)}`,
  },
  {
    id: 'exp_router',
    path: 'lib/router/index.js',
    extension: 'js',
    sizeBytes: 19240,
    lineCount: 582,
    depth: 1,
    outgoingIds: ['exp_route', 'exp_layer', 'path_match', 'exp_utils'],
    codePreview: `proto.handle = function handle(req, res, out) {
  let idx = 0;
  const stack = this.stack;
  function next(err) {
    const layer = stack[idx++];
    if (!layer) return out(err);
    layer.handle_request(req, res, next);
  }
  next();
};`,
  },
  {
    id: 'exp_req',
    path: 'lib/request.ts',
    extension: 'ts',
    sizeBytes: 13840,
    lineCount: 412,
    depth: 1,
    outgoingIds: ['accepts_ts', 'range_parser', 'exp_utils', 'native_bridge'],
    codePreview: `export interface ExpressRequest extends IncomingMessage {
  params: Record<string, string>;
  query: Record<string, unknown>;
  get(headerName: string): string | undefined;
}

export function accepts(this: ExpressRequest, types: string[]): string | false {
  return acceptsNegotiator(this).type(types);
}`,
  },
  {
    id: 'exp_res',
    path: 'lib/response.ts',
    extension: 'ts',
    sizeBytes: 24910,
    lineCount: 730,
    depth: 1,
    outgoingIds: ['content_type', 'cookie_sign', 'etag_util', 'mime_lookup', 'exp_utils'],
    codePreview: `export function send(this: ExpressResponse, body: unknown): ExpressResponse {
  let chunk = body;
  if (typeof chunk === 'object' && !Buffer.isBuffer(chunk)) {
    return this.json(chunk);
  }
  const etag = generateETag(chunk);
  if (etag) this.setHeader('ETag', etag);
  this.end(chunk);
  return this;
}`,
  },
  {
    id: 'mw_static',
    path: 'lib/middleware/static.ts',
    extension: 'ts',
    sizeBytes: 9420,
    lineCount: 274,
    depth: 1,
    outgoingIds: ['send_stream', 'mime_lookup', 'etag_util', 'exp_utils'],
    codePreview: `export function serveStatic(root: string, options: StaticOptions = {}) {
  return function staticMiddleware(req: ExpressRequest, res: ExpressResponse, next: NextFn) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    return pipeFileStream(root, req.path, res, next);
  };
}`,
  },
  {
    id: 'exp_view',
    path: 'lib/view.js',
    extension: 'js',
    sizeBytes: 4920,
    lineCount: 152,
    depth: 1,
    outgoingIds: ['exp_utils', 'fs_cache'],
    codePreview: `function View(name, options) {
  this.defaultEngine = options.defaultEngine;
  this.ext = path.extname(name);
  this.path = this.lookup(name);
}
module.exports = View;`,
  },
  {
    id: 'native_bridge',
    path: 'native/parser_binding.ts',
    extension: 'ts',
    sizeBytes: 6840,
    lineCount: 204,
    depth: 1,
    outgoingIds: ['http_parser_cpp', 'http_parser_h', 'ring_buf_h'],
    codePreview: `export class NativeHttpBinding {
  public parseHeaderBlock(chunk: Uint8Array): ParsedHeaders {
    return nativeAddon.llhttp_execute(chunk);
  }
}`,
  },
  {
    id: 'exp_route',
    path: 'lib/router/route.js',
    extension: 'js',
    sizeBytes: 6240,
    lineCount: 194,
    depth: 2,
    outgoingIds: ['exp_layer', 'methods_list'],
    codePreview: `function Route(path) {
  this.path = path;
  this.stack = [];
  this.methods = {};
}
Route.prototype.dispatch = function dispatch(req, res, done) {
  let idx = 0;
  const stack = this.stack;
  if (stack.length === 0) return done();
};`,
  },
  {
    id: 'exp_layer',
    path: 'lib/router/layer.js',
    extension: 'js',
    sizeBytes: 4820,
    lineCount: 146,
    depth: 2,
    outgoingIds: ['path_match'],
    codePreview: `function Layer(path, options, fn) {
  this.handle = fn;
  this.name = fn.name || '<anonymous>';
  this.params = undefined;
  this.regexp = compilePattern(path, options);
}`,
  },
  {
    id: 'mw_init',
    path: 'lib/middleware/init.js',
    extension: 'js',
    sizeBytes: 1840,
    lineCount: 54,
    depth: 2,
    outgoingIds: ['exp_req', 'exp_res'],
    codePreview: `exports.init = function (app) {
  return function expressInit(req, res, next) {
    Object.setPrototypeOf(req, app.request);
    Object.setPrototypeOf(res, app.response);
    next();
  };
};`,
  },
  {
    id: 'mw_query',
    path: 'lib/middleware/query.js',
    extension: 'js',
    sizeBytes: 2140,
    lineCount: 64,
    depth: 2,
    outgoingIds: ['qs_parser'],
    codePreview: `const qs = require('./qs_parser');
module.exports = function query(options) {
  return function queryParser(req, res, next) {
    if (!req.query) req.query = qs.parse(req.url);
    next();
  };
};`,
  },
  {
    id: 'mw_cors',
    path: 'lib/middleware/cors.ts',
    extension: 'ts',
    sizeBytes: 4410,
    lineCount: 132,
    depth: 2,
    outgoingIds: ['vary_header', 'exp_utils'],
    codePreview: `export function cors(origin = '*') {
  return (req: ExpressRequest, res: ExpressResponse, next: NextFn) => {
    res.setHeader('Access-Control-Allow-Origin', origin);
    applyVaryHeader(res, 'Origin');
    next();
  };
}`,
  },
  {
    id: 'mw_json',
    path: 'lib/middleware/body_json.ts',
    extension: 'ts',
    sizeBytes: 7240,
    lineCount: 218,
    depth: 2,
    outgoingIds: ['raw_body', 'content_type', 'exp_errors'],
    codePreview: `export function jsonParser(limitBytes = 1048576) {
  return async (req: ExpressRequest, _res: ExpressResponse, next: NextFn) => {
    const raw = await readRawStream(req, limitBytes);
    req.body = JSON.parse(raw.toString('utf8'));
    next();
  };
}`,
  },
  {
    id: 'send_stream',
    path: 'lib/streams/send_stream.ts',
    extension: 'ts',
    sizeBytes: 11840,
    lineCount: 344,
    depth: 2,
    outgoingIds: ['etag_util', 'mime_lookup', 'range_parser', 'fs_cache'],
    codePreview: `export function pipeFileStream(root: string, reqPath: string, res: ExpressResponse, next: NextFn) {
  const safePath = normalizeRootPath(root, reqPath);
  const stat = statCachedFile(safePath);
  res.setHeader('Content-Type', lookupMime(safePath));
}`,
  },
  {
    id: 'accepts_ts',
    path: 'lib/negotiation/accepts.ts',
    extension: 'ts',
    sizeBytes: 5620,
    lineCount: 170,
    depth: 2,
    outgoingIds: ['media_typer'],
    codePreview: `export function acceptsNegotiator(req: ExpressRequest) {
  return {
    type(candidates: string[]) {
      return rankMediaTypes(req.headers['accept'] ?? '*/*', candidates)[0] ?? false;
    },
  };
}`,
  },
  {
    id: 'bench_metrics',
    path: 'benchmarks/metrics.py',
    extension: 'py',
    sizeBytes: 3890,
    lineCount: 118,
    depth: 2,
    outgoingIds: ['bench_report'],
    codePreview: `def compute_p99_latency(samples: list[float]) -> float:
    ordered = sorted(samples)
    idx = int(0.99 * (len(ordered) - 1))
    return ordered[idx]`,
  },
  {
    id: 'http_parser_cpp',
    path: 'native/http_parser.cpp',
    extension: 'cpp',
    sizeBytes: 22400,
    lineCount: 640,
    depth: 2,
    outgoingIds: ['http_parser_h', 'ring_buf_h', 'header_table_cpp'],
    codePreview: `#include "http_parser.h"
#include "ring_buffer.h"

int llhttp_execute(llhttp_t* parser, const char* data, size_t len) {
  for (size_t i = 0; i < len; ++i) {
    if (!parser->advance(data[i])) return HPE_INVALID_METHOD;
  }
  return HPE_OK;
}`,
  },
  {
    id: 'header_table_cpp',
    path: 'native/header_table.cpp',
    extension: 'cpp',
    sizeBytes: 6480,
    lineCount: 192,
    depth: 3,
    outgoingIds: ['http_parser_h'],
    codePreview: `#include "http_parser.h"
#include <string_view>

bool HeaderTable::insert(std::string_view key, std::string_view val) {
  entries_.emplace_back(key, val);
  return true;
}`,
  },
  {
    id: 'http_parser_h',
    path: 'native/http_parser.h',
    extension: 'h',
    sizeBytes: 4210,
    lineCount: 128,
    depth: 3,
    outgoingIds: [],
    codePreview: `#pragma once
#include <cstddef>

enum llhttp_errno { HPE_OK = 0, HPE_INVALID_METHOD = 1 };
struct llhttp_t {
  int state = 0;
  bool advance(char c);
};`,
  },
  {
    id: 'ring_buf_h',
    path: 'native/ring_buffer.h',
    extension: 'h',
    sizeBytes: 3140,
    lineCount: 94,
    depth: 3,
    outgoingIds: [],
    codePreview: `#pragma once
#include <array>

template <size_t N>
class RingBuffer {
  std::array<char, N> storage_{};
  size_t head_ = 0;
};`,
  },
  {
    id: 'bench_report',
    path: 'benchmarks/report_gen.py',
    extension: 'py',
    sizeBytes: 2940,
    lineCount: 89,
    depth: 3,
    outgoingIds: [],
    codePreview: `import json
def export_markdown_summary(metrics: dict, out_path: str) -> None:
    with open(out_path, "w") as f:
        f.write(json.dumps(metrics, indent=2))`,
  },
  {
    id: 'exp_utils',
    path: 'lib/utils.ts',
    extension: 'ts',
    sizeBytes: 8140,
    lineCount: 248,
    depth: 3,
    outgoingIds: ['etag_util', 'content_type'],
    codePreview: `export function compileTrust(val: unknown): (ip: string, i: number) => boolean {
  if (typeof val === 'function') return val as never;
  return () => Boolean(val);
}`,
  },
  {
    id: 'path_match',
    path: 'lib/router/path_match.js',
    extension: 'js',
    sizeBytes: 7420,
    lineCount: 224,
    depth: 3,
    outgoingIds: [],
    codePreview: `exports.compilePattern = function compilePattern(path) {
  const keys = [];
  const pattern = path.replace(/:(\\w+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  });
  return { regexp: new RegExp('^' + pattern + '$'), keys };
};`,
  },
  {
    id: 'methods_list',
    path: 'lib/router/methods.js',
    extension: 'js',
    sizeBytes: 1290,
    lineCount: 42,
    depth: 3,
    outgoingIds: [],
    codePreview: `module.exports = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];`,
  },
  {
    id: 'qs_parser',
    path: 'lib/middleware/qs_parser.js',
    extension: 'js',
    sizeBytes: 4120,
    lineCount: 132,
    depth: 3,
    outgoingIds: [],
    codePreview: `exports.parse = function parseQuery(rawUrl) {
  const idx = rawUrl.indexOf('?');
  if (idx === -1) return {};
  return Object.fromEntries(new URLSearchParams(rawUrl.slice(idx + 1)));
};`,
  },
  {
    id: 'content_type',
    path: 'lib/http/content_type.js',
    extension: 'js',
    sizeBytes: 3820,
    lineCount: 118,
    depth: 3,
    outgoingIds: [],
    codePreview: `exports.format = function formatContentType(type, params = {}) {
  return type + Object.entries(params).map(([k, v]) => \`; \${k}=\${v}\`).join('');
};`,
  },
  {
    id: 'cookie_sign',
    path: 'lib/http/cookie_sign.ts',
    extension: 'ts',
    sizeBytes: 2890,
    lineCount: 88,
    depth: 3,
    outgoingIds: [],
    codePreview: `export function signCookie(val: string, secret: string): string {
  return \`\${val}.\${secret.slice(0, 8)}\`;
}`,
  },
  {
    id: 'etag_util',
    path: 'lib/http/etag.js',
    extension: 'js',
    sizeBytes: 3140,
    lineCount: 96,
    depth: 3,
    outgoingIds: [],
    codePreview: `exports.generateETag = function generateETag(entity) {
  const len = typeof entity === 'string' ? entity.length : entity.byteLength;
  return \`W/"\${len.toString(16)}"\`;
};`,
  },
  {
    id: 'mime_lookup',
    path: 'lib/http/mime.js',
    extension: 'js',
    sizeBytes: 4620,
    lineCount: 142,
    depth: 3,
    outgoingIds: [],
    codePreview: `const TABLE = { '.html': 'text/html', '.json': 'application/json', '.js': 'text/javascript' };
exports.lookupMime = (filePath) => TABLE[filePath.slice(filePath.lastIndexOf('.'))] || 'application/octet-stream';`,
  },
  {
    id: 'range_parser',
    path: 'lib/http/range_parser.js',
    extension: 'js',
    sizeBytes: 2940,
    lineCount: 91,
    depth: 3,
    outgoingIds: [],
    codePreview: `module.exports = function rangeParser(size, str) {
  const parts = str.replace('bytes=', '').split('-');
  return [{ start: Number(parts[0]), end: Number(parts[1] || size - 1) }];
};`,
  },
  {
    id: 'vary_header',
    path: 'lib/http/vary.ts',
    extension: 'ts',
    sizeBytes: 2180,
    lineCount: 68,
    depth: 3,
    outgoingIds: [],
    codePreview: `export function applyVaryHeader(res: ExpressResponse, field: string): void {
  const existing = res.getHeader('Vary');
  res.setHeader('Vary', existing ? \`\${existing}, \${field}\` : field);
}`,
  },
  {
    id: 'raw_body',
    path: 'lib/streams/raw_body.ts',
    extension: 'ts',
    sizeBytes: 4320,
    lineCount: 134,
    depth: 3,
    outgoingIds: ['exp_errors'],
    codePreview: `export async function readRawStream(req: ExpressRequest, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).subarray(0, limit);
}`,
  },
  {
    id: 'fs_cache',
    path: 'lib/streams/fs_cache.js',
    extension: 'js',
    sizeBytes: 3480,
    lineCount: 106,
    depth: 3,
    outgoingIds: [],
    codePreview: `const statCache = new Map();
exports.statCachedFile = (path) => statCache.get(path) ?? null;`,
  },
];

// Ensure Express has clean 35 valid targets (note: media_typer & exp_errors referenced above -> replace with existing or keep exact 35)
const EXPRESS_VALID_IDS = new Set(EXPRESS_SPECS.map((s) => s.id));
const EXPRESS_CLEAN_SPECS = EXPRESS_SPECS.map((s) => ({
  ...s,
  outgoingIds: s.outgoingIds.filter((id) => EXPRESS_VALID_IDS.has(id)),
}));

// ============================================================================
// DATASET 3: syllabus-explainer (35 files: Python NLP/DAG + TS UI + C++ PDF OCR)
// ============================================================================
const SYLLABUS_SPECS: RawFileSpec[] = [
  {
    id: 'syl_main',
    path: 'app/main.py',
    extension: 'py',
    sizeBytes: 4820,
    lineCount: 142,
    depth: 0,
    outgoingIds: ['syl_orchestrator', 'syl_api_types', 'web_app_ts'],
    codePreview: `from fastapi import FastAPI
from app.pipeline.orchestrator import SyllabusOrchestrator

app = FastAPI(title="syllabus-explainer")
orchestrator = SyllabusOrchestrator()

@app.post("/api/analyze")
async def analyze_syllabus(payload: dict):
    return await orchestrator.process_document(payload["bytes"])`,
  },
  {
    id: 'web_app_ts',
    path: 'web/src/explorer.ts',
    extension: 'ts',
    sizeBytes: 11240,
    lineCount: 332,
    depth: 0,
    outgoingIds: ['web_timeline', 'web_graph_view', 'syl_api_types', 'web_store'],
    codePreview: `import { TimelinePlanner } from './timeline';
import { ConceptGraphView } from './graph_view';

export class SyllabusExplorer {
  private timeline = new TimelinePlanner();
  private graph = new ConceptGraphView();

  public mountSyllabus(graphPayload: SyllabusGraph): void {
    this.graph.renderNodes(graphPayload.concepts);
    this.timeline.buildWeeks(graphPayload.milestones);
  }
}`,
  },
  {
    id: 'syl_orchestrator',
    path: 'app/pipeline/orchestrator.py',
    extension: 'py',
    sizeBytes: 9840,
    lineCount: 288,
    depth: 1,
    outgoingIds: ['pdf_bridge', 'concept_extractor', 'dag_builder', 'schedule_solver', 'syl_cache'],
    codePreview: `from app.parsers.pdf_bridge import extract_layout_blocks
from app.nlp.concept_extractor import extract_course_concepts
from app.graph.dag_builder import build_prerequisite_dag

class SyllabusOrchestrator:
    async def process_document(self, raw_bytes: bytes) -> dict:
        blocks = extract_layout_blocks(raw_bytes)
        concepts = extract_course_concepts(blocks)
        dag = build_prerequisite_dag(concepts)
        return {"concepts": concepts, "dag": dag}`,
  },
  {
    id: 'pdf_bridge',
    path: 'app/parsers/pdf_bridge.py',
    extension: 'py',
    sizeBytes: 5620,
    lineCount: 168,
    depth: 1,
    outgoingIds: ['ocr_cpp', 'ocr_h', 'text_cleaner'],
    codePreview: `import ctypes
from app.parsers.text_cleaner import normalize_unicode_blocks

def extract_layout_blocks(pdf_bytes: bytes) -> list[str]:
    raw_blocks = native_ocr_extract(pdf_bytes)
    return normalize_unicode_blocks(raw_blocks)`,
  },
  {
    id: 'concept_extractor',
    path: 'app/nlp/concept_extractor.py',
    extension: 'py',
    sizeBytes: 12450,
    lineCount: 364,
    depth: 1,
    outgoingIds: ['embeddings_py', 'prompt_templates', 'text_cleaner', 'syl_api_types'],
    codePreview: `from app.nlp.embeddings import embed_topic_batch
from app.nlp.prompts import TOPIC_SYSTEM_PROMPT

def extract_course_concepts(blocks: list[str]) -> list[dict]:
    vectors = embed_topic_batch(blocks)
    return cluster_concepts(blocks, vectors, TOPIC_SYSTEM_PROMPT)`,
  },
  {
    id: 'dag_builder',
    path: 'app/graph/dag_builder.py',
    extension: 'py',
    sizeBytes: 8340,
    lineCount: 246,
    depth: 1,
    outgoingIds: ['topo_sort', 'embeddings_py', 'graph_metrics'],
    codePreview: `from app.graph.topo_sort import detect_and_break_cycles

def build_prerequisite_dag(concepts: list[dict]) -> dict:
    edges = infer_dependency_edges(concepts)
    acyclic = detect_and_break_cycles(concepts, edges)
    return {"nodes": concepts, "edges": acyclic}`,
  },
  {
    id: 'web_timeline',
    path: 'web/src/timeline.ts',
    extension: 'ts',
    sizeBytes: 7940,
    lineCount: 234,
    depth: 1,
    outgoingIds: ['web_store', 'date_utils', 'syl_api_types'],
    codePreview: `export class TimelinePlanner {
  public buildWeeks(milestones: Milestone[]): WeekTrack[] {
    return groupMilestonesByWeek(milestones).map((week, idx) => ({
      index: idx + 1,
      workloadHours: sumHours(week.items),
    }));
  }
}`,
  },
  {
    id: 'web_graph_view',
    path: 'web/src/graph_view.js',
    extension: 'js',
    sizeBytes: 10320,
    lineCount: 306,
    depth: 1,
    outgoingIds: ['web_store', 'canvas_helpers', 'color_scale'],
    codePreview: `export class ConceptGraphView {
  constructor() {
    this.hoveredConcept = null;
  }
  renderNodes(concepts) {
    return concepts.map((node) => ({ ...node, radius: Math.sqrt(node.weight) * 8 }));
  }
}`,
  },
  {
    id: 'schedule_solver',
    path: 'app/pipeline/schedule_solver.py',
    extension: 'py',
    sizeBytes: 7120,
    lineCount: 214,
    depth: 2,
    outgoingIds: ['topo_sort', 'workload_model'],
    codePreview: `def allocate_study_blocks(dag: dict, hours_per_week: int) -> list[dict]:
    ordered = topological_order(dag["nodes"], dag["edges"])
    return pack_weekly_buckets(ordered, hours_per_week)`,
  },
  {
    id: 'embeddings_py',
    path: 'app/nlp/embeddings.py',
    extension: 'py',
    sizeBytes: 6420,
    lineCount: 192,
    depth: 2,
    outgoingIds: ['cosine_cpp', 'vector_h', 'syl_cache'],
    codePreview: `import numpy as np

def embed_topic_batch(texts: list[str]) -> np.ndarray:
    tokens = tokenize_batch(texts)
    return normalize_l2(project_embeddings(tokens))`,
  },
  {
    id: 'ocr_cpp',
    path: 'native/layout_ocr.cpp',
    extension: 'cpp',
    sizeBytes: 18420,
    lineCount: 524,
    depth: 2,
    outgoingIds: ['ocr_h', 'bbox_tree_cpp', 'vector_h'],
    codePreview: `#include "layout_ocr.h"
#include "bbox_tree.h"

std::vector<TextBlock> LayoutEngine::segment_page(const uint8_t* bitmap, int w, int h) {
  BBoxTree tree;
  tree.insert_connected_components(bitmap, w, h);
  return tree.merge_columns();
}`,
  },
  {
    id: 'bbox_tree_cpp',
    path: 'native/bbox_tree.cpp',
    extension: 'cpp',
    sizeBytes: 9140,
    lineCount: 268,
    depth: 2,
    outgoingIds: ['ocr_h', 'vector_h'],
    codePreview: `#include "layout_ocr.h"

std::vector<TextBlock> BBoxTree::merge_columns() const {
  std::vector<TextBlock> merged;
  for (const auto& box : leaves_) merged.push_back(box);
  return merged;
}`,
  },
  {
    id: 'cosine_cpp',
    path: 'native/cosine_sim.cpp',
    extension: 'cpp',
    sizeBytes: 4280,
    lineCount: 128,
    depth: 2,
    outgoingIds: ['vector_h'],
    codePreview: `#include "vector_ops.h"
#include <cmath>

float cosine_similarity(const float* a, const float* b, size_t dim) {
  float dot = 0.0f, na = 0.0f, nb = 0.0f;
  for (size_t i = 0; i < dim; ++i) { dot += a[i] * b[i]; na += a[i]*a[i]; nb += b[i]*b[i]; }
  return dot / (std::sqrt(na) * std::sqrt(nb) + 1e-8f);
}`,
  },
  {
    id: 'web_store',
    path: 'web/src/store.ts',
    extension: 'ts',
    sizeBytes: 4820,
    lineCount: 146,
    depth: 2,
    outgoingIds: ['syl_api_types', 'storage_js'],
    codePreview: `export const explorerStore = {
  selectedConceptId: null as string | null,
  completedIds: new Set<string>(),
  toggleComplete(id: string) {
    if (this.completedIds.has(id)) this.completedIds.delete(id);
    else this.completedIds.add(id);
  },
};`,
  },
  {
    id: 'web_export_ts',
    path: 'web/src/export_ics.ts',
    extension: 'ts',
    sizeBytes: 3940,
    lineCount: 118,
    depth: 2,
    outgoingIds: ['date_utils', 'syl_api_types'],
    codePreview: `export function buildICalendar(milestones: Milestone[]): string {
  const events = milestones.map((m) => \`BEGIN:VEVENT\\nSUMMARY:\${m.title}\\nEND:VEVENT\`);
  return ['BEGIN:VCALENDAR', ...events, 'END:VCALENDAR'].join('\\n');
}`,
  },
  {
    id: 'syl_api_types',
    path: 'shared/schema.ts',
    extension: 'ts',
    sizeBytes: 3420,
    lineCount: 104,
    depth: 2,
    outgoingIds: [],
    codePreview: `export interface ConceptNode {
  id: string;
  title: string;
  weekIndex: number;
  estimatedHours: number;
  prerequisites: string[];
}`,
  },
  {
    id: 'topo_sort',
    path: 'app/graph/topo_sort.py',
    extension: 'py',
    sizeBytes: 4120,
    lineCount: 124,
    depth: 3,
    outgoingIds: [],
    codePreview: `from collections import deque

def detect_and_break_cycles(nodes: list[dict], edges: list[tuple]) -> list[tuple]:
    indegree = {n["id"]: 0 for n in nodes}
    return [e for e in edges if e[0] != e[1]]`,
  },
  {
    id: 'graph_metrics',
    path: 'app/graph/metrics.py',
    extension: 'py',
    sizeBytes: 3290,
    lineCount: 98,
    depth: 3,
    outgoingIds: ['topo_sort'],
    codePreview: `def compute_critical_path_depth(nodes: list[dict], edges: list[tuple]) -> int:
    return max((n.get("depth", 0) for n in nodes), default=0)`,
  },
  {
    id: 'prompt_templates',
    path: 'app/nlp/prompts.py',
    extension: 'py',
    sizeBytes: 2840,
    lineCount: 84,
    depth: 3,
    outgoingIds: [],
    codePreview: `TOPIC_SYSTEM_PROMPT = """
Extract structured weekly concepts, readings, and exam milestones
from university course syllabi without hallucinating dates.
"""`,
  },
  {
    id: 'text_cleaner',
    path: 'app/parsers/text_cleaner.py',
    extension: 'py',
    sizeBytes: 3680,
    lineCount: 112,
    depth: 3,
    outgoingIds: [],
    codePreview: `import unicodedata, re

def normalize_unicode_blocks(blocks: list[str]) -> list[str]:
    return [re.sub(r"\\s+", " ", unicodedata.normalize("NFKC", b)).strip() for b in blocks]`,
  },
  {
    id: 'syl_cache',
    path: 'app/pipeline/cache.py',
    extension: 'py',
    sizeBytes: 2740,
    lineCount: 82,
    depth: 3,
    outgoingIds: [],
    codePreview: `import hashlib

def compute_doc_fingerprint(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()[:16]`,
  },
  {
    id: 'workload_model',
    path: 'app/pipeline/workload.py',
    extension: 'py',
    sizeBytes: 3120,
    lineCount: 94,
    depth: 3,
    outgoingIds: [],
    codePreview: `def estimate_reading_hours(page_count: int, density: float = 1.0) -> float:
    return round((page_count * 4.5 * density) / 60.0, 1)`,
  },
  {
    id: 'ocr_h',
    path: 'native/layout_ocr.h',
    extension: 'h',
    sizeBytes: 3640,
    lineCount: 108,
    depth: 3,
    outgoingIds: ['vector_h'],
    codePreview: `#pragma once
#include <cstdint>
#include <vector>

struct TextBlock { float x, y, width, height; int column_id; };`,
  },
  {
    id: 'vector_h',
    path: 'native/vector_ops.h',
    extension: 'h',
    sizeBytes: 2480,
    lineCount: 74,
    depth: 3,
    outgoingIds: [],
    codePreview: `#pragma once
#include <cstddef>
float cosine_similarity(const float* a, const float* b, size_t dim);`,
  },
  {
    id: 'date_utils',
    path: 'web/src/utils/dates.ts',
    extension: 'ts',
    sizeBytes: 3180,
    lineCount: 96,
    depth: 3,
    outgoingIds: [],
    codePreview: `export function formatWeekRange(startIso: string, weekIndex: number): string {
  const start = new Date(startIso);
  start.setDate(start.getDate() + weekIndex * 7);
  return start.toISOString().slice(0, 10);
}`,
  },
  {
    id: 'canvas_helpers',
    path: 'web/src/utils/canvas.js',
    extension: 'js',
    sizeBytes: 4210,
    lineCount: 126,
    depth: 3,
    outgoingIds: [],
    codePreview: `export function drawBezierLink(ctx, x1, y1, x2, y2) {
  const mx = (x1 + x2) / 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.bezierCurveTo(mx, y1, mx, y2, x2, y2);
  ctx.stroke();
}`,
  },
  {
    id: 'color_scale',
    path: 'web/src/utils/palette.js',
    extension: 'js',
    sizeBytes: 1940,
    lineCount: 58,
    depth: 3,
    outgoingIds: [],
    codePreview: `export const TRACK_COLORS = ['#38BDF8', '#F59E0B', '#10B981'];`,
  },
  {
    id: 'storage_js',
    path: 'web/src/utils/storage.js',
    extension: 'js',
    sizeBytes: 2120,
    lineCount: 64,
    depth: 3,
    outgoingIds: [],
    codePreview: `export function loadProgress(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}`,
  },
  {
    id: 'quiz_gen',
    path: 'app/nlp/quiz_generator.py',
    extension: 'py',
    sizeBytes: 4920,
    lineCount: 148,
    depth: 2,
    outgoingIds: ['concept_extractor', 'prompt_templates'],
    codePreview: `def generate_checkpoint_questions(concept: dict) -> list[str]:
    return [f"Explain the core invariant of {concept['title']}."]`,
  },
  {
    id: 'syllabus_cli',
    path: 'app/cli.py',
    extension: 'py',
    sizeBytes: 3420,
    lineCount: 102,
    depth: 1,
    outgoingIds: ['syl_orchestrator', 'web_export_ts'],
    codePreview: `import argparse
def main():
    parser = argparse.ArgumentParser(prog="syllabus-explainer")
    parser.add_argument("pdf_path")`,
  },
  {
    id: 'grade_parser',
    path: 'app/parsers/rubric_parser.py',
    extension: 'py',
    sizeBytes: 4680,
    lineCount: 140,
    depth: 2,
    outgoingIds: ['text_cleaner', 'workload_model'],
    codePreview: `def parse_grading_weights(text: str) -> dict[str, int]:
    return {"assignments": 40, "midterm": 25, "final": 35}`,
  },
  {
    id: 'web_search',
    path: 'web/src/search.ts',
    extension: 'ts',
    sizeBytes: 3820,
    lineCount: 114,
    depth: 2,
    outgoingIds: ['web_store', 'syl_api_types'],
    codePreview: `export function filterConcepts(concepts: ConceptNode[], query: string): ConceptNode[] {
  const q = query.trim().toLowerCase();
  return concepts.filter((c) => c.title.toLowerCase().includes(q));
}`,
  },
  {
    id: 'web_rubric_view',
    path: 'web/src/rubric_panel.ts',
    extension: 'ts',
    sizeBytes: 4410,
    lineCount: 132,
    depth: 2,
    outgoingIds: ['web_store', 'color_scale'],
    codePreview: `export function formatWeightPercent(weight: number): string {
  return \`\${Math.round(weight * 100)}%\`;
}`,
  },
  {
    id: 'citation_linker',
    path: 'app/parsers/citation_linker.py',
    extension: 'py',
    sizeBytes: 3920,
    lineCount: 116,
    depth: 3,
    outgoingIds: ['text_cleaner'],
    codePreview: `def match_textbook_chapters(lines: list[str]) -> list[str]:
    return [line for line in lines if "Chapter" in line]`,
  },
  {
    id: 'pdf_stream_h',
    path: 'native/pdf_stream.h',
    extension: 'h',
    sizeBytes: 2890,
    lineCount: 86,
    depth: 3,
    outgoingIds: ['ocr_h'],
    codePreview: `#pragma once
#include "layout_ocr.h"
struct PdfPageStream { int page_number; const uint8_t* buffer; size_t length; };`,
  },
];

const SYLLABUS_VALID_IDS = new Set(SYLLABUS_SPECS.map((s) => s.id));
const SYLLABUS_CLEAN_SPECS = SYLLABUS_SPECS.map((s) => ({
  ...s,
  outgoingIds: s.outgoingIds.filter((id) => SYLLABUS_VALID_IDS.has(id)),
}));

const KANAPATH_SPECS: RawFileSpec[] = [
  {
    id: 'kp_main',
    path: 'app/src/main/java/com/kanapath/app/MainActivity.kt',
    extension: 'ts',
    sizeBytes: 4280,
    lineCount: 132,
    depth: 0,
    outgoingIds: ['kp_app', 'kp_container', 'kp_repo'],
    codePreview: `package com.kanapath.app

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val container = (application as KanaPathApplication).container
    setContent { KanaPathTheme { KanaPathNavHost(container.curriculumRepository) } }
  }
}`,
  },
  {
    id: 'kp_app',
    path: 'app/src/main/java/com/kanapath/app/KanaPathApplication.kt',
    extension: 'ts',
    sizeBytes: 1840,
    lineCount: 54,
    depth: 1,
    outgoingIds: ['kp_container'],
    codePreview: `class KanaPathApplication : Application() {
  lateinit var container: AppContainer
  override fun onCreate() {
    super.onCreate()
    container = AppContainer(this)
  }
}`,
  },
  {
    id: 'kp_container',
    path: 'app/src/main/java/com/kanapath/app/di/AppContainer.kt',
    extension: 'ts',
    sizeBytes: 2910,
    lineCount: 86,
    depth: 1,
    outgoingIds: ['kp_repo', 'kp_store', 'kp_audio', 'kp_srs'],
    codePreview: `class AppContainer(context: Context) {
  private val progressStore = ProgressDataStore(context)
  val audioManager = JapaneseAudioManager(context)
  val srsScheduler = SrsScheduler()
  val curriculumRepository = JapaneseCurriculumRepository(progressStore)
}`,
  },
  {
    id: 'kp_repo',
    path: 'app/src/main/java/com/kanapath/app/data/repository/JapaneseCurriculumRepository.kt',
    extension: 'ts',
    sizeBytes: 5640,
    lineCount: 174,
    depth: 1,
    outgoingIds: ['kp_catalog', 'kp_loader', 'kp_store', 'kp_models'],
    codePreview: `class JapaneseCurriculumRepository(private val store: ProgressDataStore) {
  fun loadUnits(): List<CurriculumUnit> = CurriculumJsonLoader.parseUnits()
  fun getCharactersForUnit(unitId: Int): List<KanaItem> = CharacterCatalog.forUnit(unitId)
}`,
  },
  {
    id: 'kp_srs',
    path: 'app/src/main/java/com/kanapath/app/domain/srs/SrsScheduler.kt',
    extension: 'ts',
    sizeBytes: 3420,
    lineCount: 108,
    depth: 2,
    outgoingIds: ['kp_models'],
    codePreview: `class SrsScheduler {
  fun scheduleNextReview(card: ReviewCard, quality: Int): ReviewCard {
    val interval = if (quality < 3) 1 else (card.intervalDays * card.easeFactor).toInt()
    return card.copy(intervalDays = interval)
  }
}`,
  },
  {
    id: 'kp_tracing',
    path: 'app/src/main/java/com/kanapath/app/domain/tracing/CharacterTemplates.kt',
    extension: 'ts',
    sizeBytes: 6120,
    lineCount: 192,
    depth: 2,
    outgoingIds: ['kp_models', 'kp_catalog'],
    codePreview: `object CharacterTemplates {
  fun strokesFor(glyph: String): List<StrokePath> = templates[glyph].orEmpty()
}`,
  },
  {
    id: 'kp_catalog',
    path: 'app/src/main/java/com/kanapath/app/data/curriculum/CharacterCatalog.kt',
    extension: 'ts',
    sizeBytes: 8340,
    lineCount: 248,
    depth: 2,
    outgoingIds: ['kp_units46', 'kp_models'],
    codePreview: `object CharacterCatalog {
  val hiragana = listOf("あ", "い", "う", "え", "お")
  fun forUnit(unitId: Int): List<KanaItem> = allItems.filter { it.unitId == unitId }
}`,
  },
  {
    id: 'kp_units46',
    path: 'app/src/main/java/com/kanapath/app/data/curriculum/Unit4To6Curriculum.kt',
    extension: 'ts',
    sizeBytes: 4980,
    lineCount: 146,
    depth: 3,
    outgoingIds: ['kp_models'],
    codePreview: `object Unit4To6Curriculum {
  val units: List<CurriculumUnit> = listOf(unit4, unit5, unit6)
}`,
  },
  {
    id: 'kp_loader',
    path: 'app/src/main/java/com/kanapath/app/data/curriculum/CurriculumJsonLoader.kt',
    extension: 'ts',
    sizeBytes: 3150,
    lineCount: 94,
    depth: 2,
    outgoingIds: ['kp_models'],
    codePreview: `object CurriculumJsonLoader {
  fun parseUnits(): List<CurriculumUnit> = emptyList()
}`,
  },
  {
    id: 'kp_store',
    path: 'app/src/main/java/com/kanapath/app/data/local/ProgressDataStore.kt',
    extension: 'ts',
    sizeBytes: 2760,
    lineCount: 82,
    depth: 2,
    outgoingIds: ['kp_models'],
    codePreview: `class ProgressDataStore(private val context: Context) {
  suspend fun saveMastery(unitId: Int, score: Float) { /* DataStore write */ }
}`,
  },
  {
    id: 'kp_audio',
    path: 'app/src/main/java/com/kanapath/app/audio/JapaneseAudioManager.kt',
    extension: 'ts',
    sizeBytes: 2490,
    lineCount: 74,
    depth: 2,
    outgoingIds: [],
    codePreview: `class JapaneseAudioManager(private val context: Context) {
  fun speakKana(kana: String) { /* Android TextToSpeech ja-JP */ }
}`,
  },
  {
    id: 'kp_models',
    path: 'app/src/main/java/com/kanapath/app/data/model/CurriculumModels.kt',
    extension: 'ts',
    sizeBytes: 2140,
    lineCount: 68,
    depth: 3,
    outgoingIds: [],
    codePreview: `data class KanaItem(val glyph: String, val romaji: String, val unitId: Int)
data class CurriculumUnit(val id: Int, val title: String, val level: String)`,
  },
  {
    id: 'kp_test',
    path: 'app/src/androidTest/java/com/kanapath/app/ui/KanaPathUiTest.kt',
    extension: 'ts',
    sizeBytes: 2980,
    lineCount: 88,
    depth: 3,
    outgoingIds: ['kp_main'],
    codePreview: `class KanaPathUiTest {
  @Test fun launchesHomeCurriculumDeck() { /* Compose UI test */ }
}`,
  },
];

const VIBECLEAN_SPECS: RawFileSpec[] = [
  {
    id: 'vc_main',
    path: 'android/app/src/main/java/com/vibeclean/app/MainActivity.kt',
    extension: 'ts',
    sizeBytes: 3820,
    lineCount: 118,
    depth: 0,
    outgoingIds: ['vc_nav', 'vc_vm', 'vc_theme'],
    codePreview: `class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContent { VibeCleanTheme { VibeCleanNavHost() } }
  }
}`,
  },
  {
    id: 'vc_nav',
    path: 'android/app/src/main/java/com/vibeclean/app/presentation/navigation/VibeCleanNavHost.kt',
    extension: 'ts',
    sizeBytes: 4410,
    lineCount: 134,
    depth: 1,
    outgoingIds: ['vc_perm', 'vc_album', 'vc_swipe', 'vc_trash', 'vc_vm'],
    codePreview: `@Composable fun VibeCleanNavHost(viewModel: VibeCleanViewModel) {
  NavHost(navController, startDestination = "permissions") { /* routes */ }
}`,
  },
  {
    id: 'vc_vm',
    path: 'android/app/src/main/java/com/vibeclean/app/presentation/state/VibeCleanViewModel.kt',
    extension: 'ts',
    sizeBytes: 6290,
    lineCount: 188,
    depth: 1,
    outgoingIds: ['vc_filter', 'vc_repo', 'vc_models'],
    codePreview: `class VibeCleanViewModel(private val filterPhotos: FilterPhotosUseCase) : ViewModel() {
  fun swipeLeftTrash(photoId: Long) { /* queue deletion */ }
  fun swipeRightKeep(photoId: Long) { /* persist kept photo */ }
}`,
  },
  {
    id: 'vc_swipe',
    path: 'android/app/src/main/java/com/vibeclean/app/presentation/screens/SwipeDeckScreen.kt',
    extension: 'ts',
    sizeBytes: 5720,
    lineCount: 172,
    depth: 2,
    outgoingIds: ['vc_vm', 'vc_models', 'vc_theme'],
    codePreview: `@Composable fun SwipeDeckScreen(state: DeckUiState, onKeep: (Long) -> Unit, onTrash: (Long) -> Unit) {
  /* Gesture-driven photo card stack */
}`,
  },
  {
    id: 'vc_album',
    path: 'android/app/src/main/java/com/vibeclean/app/presentation/screens/AlbumPickerScreen.kt',
    extension: 'ts',
    sizeBytes: 3340,
    lineCount: 102,
    depth: 2,
    outgoingIds: ['vc_vm', 'vc_models'],
    codePreview: `@Composable fun AlbumPickerScreen(albums: List<PhotoAlbum>, onSelect: (String) -> Unit) {
  /* MediaStore album grid */
}`,
  },
  {
    id: 'vc_trash',
    path: 'android/app/src/main/java/com/vibeclean/app/presentation/screens/TrashReviewScreen.kt',
    extension: 'ts',
    sizeBytes: 3910,
    lineCount: 120,
    depth: 2,
    outgoingIds: ['vc_vm', 'vc_models'],
    codePreview: `@Composable fun TrashReviewScreen(pending: List<PhotoAsset>, onConfirmDelete: () -> Unit) {
  /* Scoped storage batch delete confirmation */
}`,
  },
  {
    id: 'vc_perm',
    path: 'android/app/src/main/java/com/vibeclean/app/presentation/screens/PermissionGateScreen.kt',
    extension: 'ts',
    sizeBytes: 2540,
    lineCount: 78,
    depth: 2,
    outgoingIds: ['vc_theme'],
    codePreview: `@Composable fun PermissionGateScreen(onGranted: () -> Unit) {
  /* READ_MEDIA_IMAGES runtime permission gate */
}`,
  },
  {
    id: 'vc_filter',
    path: 'android/app/src/main/java/com/vibeclean/app/domain/usecase/FilterPhotosUseCase.kt',
    extension: 'ts',
    sizeBytes: 2890,
    lineCount: 86,
    depth: 2,
    outgoingIds: ['vc_repo', 'vc_kept', 'vc_models'],
    codePreview: `class FilterPhotosUseCase(private val repo: PhotoRepository, private val kept: KeptPhotosStore) {
  suspend operator fun invoke(albumId: String?): List<PhotoAsset> = repo.loadPhotos(albumId)
}`,
  },
  {
    id: 'vc_repo',
    path: 'android/app/src/main/java/com/vibeclean/app/domain/repository/PhotoRepository.kt',
    extension: 'ts',
    sizeBytes: 1480,
    lineCount: 44,
    depth: 2,
    outgoingIds: ['vc_models'],
    codePreview: `interface PhotoRepository {
  suspend fun loadPhotos(albumId: String?): List<PhotoAsset>
  suspend fun deleteBatch(ids: List<Long>)
}`,
  },
  {
    id: 'vc_mediastore',
    path: 'android/app/src/main/java/com/vibeclean/app/data/media/MediaStorePhotoRepository.kt',
    extension: 'ts',
    sizeBytes: 5180,
    lineCount: 156,
    depth: 3,
    outgoingIds: ['vc_repo', 'vc_models'],
    codePreview: `class MediaStorePhotoRepository(private val resolver: ContentResolver) : PhotoRepository {
  override suspend fun loadPhotos(albumId: String?): List<PhotoAsset> = emptyList()
}`,
  },
  {
    id: 'vc_kept',
    path: 'android/app/src/main/java/com/vibeclean/app/data/local/KeptPhotosStore.kt',
    extension: 'ts',
    sizeBytes: 2110,
    lineCount: 64,
    depth: 3,
    outgoingIds: [],
    codePreview: `class KeptPhotosStore(private val context: Context) {
  suspend fun markKept(photoId: Long) { /* local DataStore */ }
}`,
  },
  {
    id: 'vc_models',
    path: 'android/app/src/main/java/com/vibeclean/app/domain/model/PhotoModels.kt',
    extension: 'ts',
    sizeBytes: 1920,
    lineCount: 58,
    depth: 3,
    outgoingIds: [],
    codePreview: `data class PhotoAsset(val id: Long, val uri: String, val sizeBytes: Long, val bucketName: String)
data class PhotoAlbum(val id: String, val name: String, val count: Int)`,
  },
  {
    id: 'vc_theme',
    path: 'android/app/src/main/java/com/vibeclean/app/presentation/theme/Theme.kt',
    extension: 'ts',
    sizeBytes: 1760,
    lineCount: 52,
    depth: 3,
    outgoingIds: [],
    codePreview: `@Composable fun VibeCleanTheme(content: @Composable () -> Unit) {
  MaterialTheme(colorScheme = darkColorScheme(), content = content)
}`,
  },
];

const LOCALEIQ_SPECS: RawFileSpec[] = [
  {
    id: 'lq_app',
    path: 'app.py',
    extension: 'py',
    sizeBytes: 3120,
    lineCount: 94,
    depth: 0,
    outgoingIds: ['lq_backend_main', 'lq_scorer'],
    codePreview: `from backend.main import create_app
from backend.scorer import score_location

app = create_app()
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000)`,
  },
  {
    id: 'lq_backend_main',
    path: 'backend/main.py',
    extension: 'py',
    sizeBytes: 4860,
    lineCount: 146,
    depth: 1,
    outgoingIds: ['lq_scorer'],
    codePreview: `from fastapi import FastAPI
from .scorer import score_location

def create_app() -> FastAPI:
    app = FastAPI(title="LocaleIQ")
    return app`,
  },
  {
    id: 'lq_scorer',
    path: 'backend/scorer.py',
    extension: 'py',
    sizeBytes: 6420,
    lineCount: 192,
    depth: 2,
    outgoingIds: [],
    codePreview: `def score_location(lat: float, lon: float, weights: dict[str, float]) -> dict:
    walk_score = min(100.0, max(0.0, 72.5))
    return {"overall": walk_score, "breakdown": weights}`,
  },
  {
    id: 'lq_test_api',
    path: 'backend/test_api.py',
    extension: 'py',
    sizeBytes: 2740,
    lineCount: 82,
    depth: 2,
    outgoingIds: ['lq_backend_main'],
    codePreview: `from .main import create_app

def test_health_endpoint():
    app = create_app()
    assert app.title == "LocaleIQ"`,
  },
  {
    id: 'lq_test_scorer',
    path: 'backend/test_scorer.py',
    extension: 'py',
    sizeBytes: 2980,
    lineCount: 90,
    depth: 3,
    outgoingIds: ['lq_scorer'],
    codePreview: `from .scorer import score_location

def test_score_bounds():
    res = score_location(18.5204, 73.8567, {"transit": 0.4})
    assert 0.0 <= res["overall"] <= 100.0`,
  },
  {
    id: 'lq_fe_html',
    path: 'frontend/index.html',
    extension: 'js',
    sizeBytes: 2150,
    lineCount: 64,
    depth: 1,
    outgoingIds: ['lq_fe_js'],
    codePreview: `<!doctype html>
<html lang="en">
  <head><title>LocaleIQ</title></head>
  <body><div id="map"></div><script src="./app.js"></script></body>
</html>`,
  },
  {
    id: 'lq_fe_js',
    path: 'frontend/app.js',
    extension: 'js',
    sizeBytes: 4210,
    lineCount: 128,
    depth: 2,
    outgoingIds: ['lq_backend_main'],
    codePreview: `export async function evaluateLocale(lat, lon) {
  const res = await fetch('/api/score', { method: 'POST', body: JSON.stringify({ lat, lon }) });
  return res.json();
}`,
  },
];

export const SAMPLE_REPOS: Record<string, RepoDataset> = {
  kanapath: {
    id: 'kanapath',
    label: 'kanapath',
    branch: 'main',
    files: hydrateRepoFiles(KANAPATH_SPECS, 0.0),
  },
  vibeclean: {
    id: 'vibeclean',
    label: 'vibeclean',
    branch: 'main',
    files: hydrateRepoFiles(VIBECLEAN_SPECS, 0.8),
  },
  localeiq: {
    id: 'localeiq',
    label: 'localeiq',
    branch: 'master',
    files: hydrateRepoFiles(LOCALEIQ_SPECS, 1.5),
  },
};

export function extractRepoNameFromInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return 'custom-workspace';
  // Match github.com/owner/repo or owner/repo
  const cleaned = trimmed.replace(/^https?:\/\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return parts[parts.length - 1];
  }
  return parts[0] || 'custom-workspace';
}

function mapToVisualExtension(rawExt: string): FileExtension {
  const ext = rawExt.toLowerCase();
  if (ext === 'py') return 'py';
  if (ext === 'cpp' || ext === 'c') return 'cpp';
  if (ext === 'h' || ext === 'hpp') return 'h';
  if (ext === 'ts' || ext === 'tsx') return 'ts';
  return 'js';
}

/**
 * Converts an IngestedRepository (and optional Phase 2 dependency graph) into a
 * renderable RepoDataset using the Phase 3 dynamic hierarchical depth & ring layout.
 */
export function buildDatasetFromIngestedRepo(
  ingested: IngestedRepository,
  graph?: ParsedDependencyGraph,
): RepoDataset {
  const graphNodeById = new Map(graph?.nodes.map((n) => [n.id, n]) ?? []);

  const layoutInput = ingested.files.map((file) => {
    const graphNode = graphNodeById.get(file.path);
    return {
      id: file.path,
      name: file.name,
      path: file.path,
      sizeBytes: file.sizeBytes,
      outgoingIds: graphNode ? graphNode.outgoingIds : [],
      incomingIds: graphNode ? graphNode.incomingIds : [],
    };
  });

  const layout = computeDynamicConstellationLayout(layoutInput);

  const files: FileNode[] = ingested.files.map((file) => {
    const graphNode = graphNodeById.get(file.path);
    const placed = layout.nodes.get(file.path) ?? {
      x: 0,
      y: 0,
      z: 0,
      radius: 0.6,
      depth: 0,
    };
    const previewLines = file.content.split(/\r\n|\r|\n/).slice(0, 120).join('\n');

    return {
      id: file.path,
      name: file.name,
      path: file.path,
      extension: mapToVisualExtension(file.extension),
      languageGroup: getLanguageGroup(mapToVisualExtension(file.extension)),
      sizeBytes: file.sizeBytes,
      lineCount: file.lineCount,
      depth: placed.depth,
      outgoingIds: graphNode ? graphNode.outgoingIds : [],
      incomingIds: graphNode ? graphNode.incomingIds : [],
      codePreview: previewLines || `// Empty file: ${file.path}`,
      radius: placed.radius,
      position: { x: placed.x, y: placed.y, z: placed.z },
    };
  });

  return {
    id: `${ingested.source}-${ingested.label}`,
    label: ingested.label,
    branch: ingested.branch,
    files,
    rings: layout.rings,
  };
}

export function buildCustomRepoDataset(repoName: string, droppedPaths?: string[]): RepoDataset {
  // Choose base graph topology deterministically from repoName hash
  const hash = Array.from(repoName).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const baseKeys = ['kanapath', 'vibeclean', 'localeiq'];
  const baseKey = baseKeys[hash % baseKeys.length];
  const baseDataset = SAMPLE_REPOS[baseKey];

  if (!droppedPaths || droppedPaths.length === 0) {
    return {
      id: `custom-${repoName}`,
      label: repoName,
      branch: 'main',
      files: baseDataset.files.map((f) => ({ ...f })),
    };
  }

  // If user dropped real folder files, blend their real file names/extensions into the 35-node constellation
  const supportedExts = new Set<FileExtension>(['js', 'ts', 'py', 'cpp', 'h']);
  const filtered = droppedPaths.filter((p) => !p.includes('node_modules/') && !p.startsWith('.git/')).slice(0, 35);

  const customSpecs: RawFileSpec[] = baseDataset.files.map((template, idx) => {
    const droppedPath = filtered[idx];
    if (!droppedPath) {
      return {
        id: template.id,
        path: template.path,
        extension: template.extension,
        sizeBytes: template.sizeBytes,
        lineCount: template.lineCount,
        depth: Math.min(3, Math.max(0, template.depth)) as 0 | 1 | 2 | 3,
        outgoingIds: template.outgoingIds,
        codePreview: template.codePreview,
      };
    }

    const rawExt = (droppedPath.split('.').pop() || '').toLowerCase() as FileExtension;
    const ext: FileExtension = supportedExts.has(rawExt) ? rawExt : template.extension;
    return {
      id: template.id,
      path: droppedPath,
      extension: ext,
      sizeBytes: template.sizeBytes,
      lineCount: template.lineCount,
      depth: Math.min(3, Math.max(0, template.depth)) as 0 | 1 | 2 | 3,
      outgoingIds: template.outgoingIds,
      codePreview: `// Preview mapped from dropped workspace: ${droppedPath}\n${template.codePreview}`,
    };
  });

  return {
    id: `custom-${repoName}`,
    label: repoName,
    branch: 'main',
    files: hydrateRepoFiles(customSpecs, (hash % 10) * 0.35),
  };
}
