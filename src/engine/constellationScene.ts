import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FileNode, RepoDataset, RingTierSpec, ViewMode } from '../types.ts';
import { getExtensionColorHex } from '../data/datasets.ts';
import { computeLogNodeRadius } from '../layout/nodeScaling.ts';

export interface ProjectedLabel {
  id: string;
  name: string;
  path: string;
  x: number;
  y: number;
  role: 'selected' | 'outgoing' | 'incoming' | 'guide';
  zOrder: number;
}

export interface ConstellationCallbacks {
  onHoverNode: (nodeId: string | null, clientX: number, clientY: number) => void;
  onSelectNode: (nodeId: string | null) => void;
  onProjectedLabels: (labels: ProjectedLabel[]) => void;
  onContextStatusChange?: (lost: boolean) => void;
}

interface NodeVisual {
  node: FileNode;
  instanceId: number;
  collarMesh: THREE.Mesh | null;
  collarMaterial: THREE.MeshStandardMaterial | null;
  baseScale: number;
  baseColor: THREE.Color;
  currentDimFactor: number;
  currentScaleMult: number;
}

interface EdgeVisual {
  sourceId: string;
  targetId: string;
  curve: THREE.QuadraticBezierCurve3;
  vertexStart: number;
  vertexCount: number;
  currentOpacity: number;
  currentColor: THREE.Color;
}

const EDGE_CURVE_SEGMENTS = 24;

// Pre-allocated scratch math helpers (Zero GC inside render loop)
const _projVec = new THREE.Vector3();
const _targetColor = new THREE.Color();
const _instanceMatrix = new THREE.Matrix4();
const _instancePos = new THREE.Vector3();
const _instanceQuat = new THREE.Quaternion();
const _instanceScale = new THREE.Vector3();
const _instanceColor = new THREE.Color();
const _colorNeutralEdge = new THREE.Color(0x475569);
const _colorOutgoing = new THREE.Color(0x38bdf8);
const _colorIncoming = new THREE.Color(0xfbbf24);
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecMid = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 26, 62);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, -1, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ConstellationScene {
  private container: HTMLElement;
  private callbacks: ConstellationCallbacks;
  private isSoftwareGl: boolean;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private graphGroup: THREE.Group;
  private nodesGroup: THREE.Group;
  private edgesGroup: THREE.Group;
  private ringsGroup: THREE.Group;
  private pulseGroup: THREE.Group;

  private nodeVisuals = new Map<string, NodeVisual>();
  private nodeIdByInstance: string[] = [];
  private nodeInstancedMesh: THREE.InstancedMesh | null = null;
  private collarGeom: THREE.TorusGeometry | null = null;
  private edgeSegments: THREE.LineSegments | null = null;
  private edgeColorAttr: THREE.BufferAttribute | null = null;
  private edgeVisuals: EdgeVisual[] = [];
  private pulseParticles: { mesh: THREE.Mesh; edge: EdgeVisual; t: number; speed: number }[] = [];
  private pulseGeometry: THREE.SphereGeometry;
  private pulseOutgoingMat: THREE.MeshBasicMaterial;
  private pulseIncomingMat: THREE.MeshBasicMaterial;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2(-99, -99);
  private lastRaycastAt = 0;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerClient = { x: 0, y: 0 };

  private viewMode: ViewMode = 'landing';
  private selectedNodeId: string | null = null;
  private hoveredNodeId: string | null = null;
  private topmostNodeId: string | null = null;
  private nodeScaleMultiplier = 1.0;
  private needsMatrixRefresh = false;
  private baseEdgeOpacity = 0.24;
  private maxRingRadius = 31.0;

  // Camera smooth fly-to target state
  private isFlying = false;
  private flyTargetPos = new THREE.Vector3().copy(DEFAULT_CAMERA_POS);
  private flyTargetLook = new THREE.Vector3().copy(DEFAULT_CAMERA_TARGET);

  private frameId = 0;
  private isDisposed = false;
  private lastTimestamp = performance.now();
  private contextLost = false;

  // Bound event listeners for clean teardown
  private boundOnResize: () => void;
  private boundOnPointerMove: (e: PointerEvent) => void;
  private boundOnPointerLeave: () => void;
  private boundOnPointerDown: (e: PointerEvent) => void;
  private boundOnPointerUp: (e: PointerEvent) => void;
  private boundOnContextLost: (e: Event) => void;
  private boundOnContextRestored: () => void;

  constructor(container: HTMLElement, callbacks: ConstellationCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0d12);
    this.scene.fog = new THREE.FogExp2(0x0b0d12, 0.0068);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 400);
    this.camera.position.copy(DEFAULT_CAMERA_POS);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // Mandatory Studio Environment Reflection
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Three-Point Observatory Lighting
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.65);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    keyLight.position.set(28, 42, 34);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-34, -18, -28);
    this.scene.add(rimLight);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = true;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 125;
    this.controls.target.copy(DEFAULT_CAMERA_TARGET);

    this.controls.addEventListener('start', () => {
      // Immediately cancel scripted fly-to if user grabs the camera
      this.isFlying = false;
    });

    // Raycast directly against InstancedMesh on default layer 0
    this.raycaster.layers.set(0);

    // Groups
    this.graphGroup = new THREE.Group();
    this.ringsGroup = new THREE.Group();
    this.edgesGroup = new THREE.Group();
    this.nodesGroup = new THREE.Group();
    this.pulseGroup = new THREE.Group();

    this.graphGroup.add(this.ringsGroup);
    this.graphGroup.add(this.edgesGroup);
    this.graphGroup.add(this.nodesGroup);
    this.graphGroup.add(this.pulseGroup);
    this.scene.add(this.graphGroup);

    // Subtle deep-field astronomical background dust
    this.createObservatoryStarfield();
    this.createHierarchicalRingGuides();

    // Shared directional pulse resources
    this.pulseGeometry = new THREE.SphereGeometry(0.18, 10, 10);
    this.pulseOutgoingMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.9 });
    this.pulseIncomingMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.9 });

    // Bind events
    this.boundOnResize = this.handleResize.bind(this);
    this.boundOnPointerMove = this.handlePointerMove.bind(this);
    this.boundOnPointerLeave = this.handlePointerLeave.bind(this);
    this.boundOnPointerDown = this.handlePointerDown.bind(this);
    this.boundOnPointerUp = this.handlePointerUp.bind(this);
    this.boundOnContextLost = this.handleContextLost.bind(this);
    this.boundOnContextRestored = this.handleContextRestored.bind(this);

    window.addEventListener('resize', this.boundOnResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.boundOnPointerMove);
    dom.addEventListener('pointerleave', this.boundOnPointerLeave);
    dom.addEventListener('pointerdown', this.boundOnPointerDown);
    dom.addEventListener('pointerup', this.boundOnPointerUp);
    dom.addEventListener('webglcontextlost', this.boundOnContextLost);
    dom.addEventListener('webglcontextrestored', this.boundOnContextRestored);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.scheduleNextFrame();
  }

  private createObservatoryStarfield(): void {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 68 + Math.random() * 95;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x94a3b8,
      size: 0.35,
      transparent: true,
      opacity: 0.28,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
  }

  private clearRings(): void {
    while (this.ringsGroup.children.length > 0) {
      const child = this.ringsGroup.children[0] as THREE.Line;
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
      this.ringsGroup.remove(child);
    }
  }

  private createHierarchicalRingGuides(customRings?: RingTierSpec[]): void {
    this.clearRings();

    const rings =
      customRings && customRings.length > 0
        ? customRings.map((ring, idx) => ({
            radius: ring.radius,
            y: ring.y,
            opacity: Math.max(0.05, 0.14 - idx * 0.02),
          }))
        : [
            { radius: 4.5, y: 11.5, opacity: 0.14 },
            { radius: 13.5, y: 4.2, opacity: 0.11 },
            { radius: 22.5, y: -3.2, opacity: 0.09 },
            { radius: 31.0, y: -10.5, opacity: 0.07 },
          ];

    let minY = -11;
    let maxY = 12;
    let maxR = 31;

    rings.forEach((ring) => {
      if (ring.y < minY) minY = ring.y;
      if (ring.y > maxY) maxY = ring.y;
      if (ring.radius > maxR) maxR = ring.radius;
      if (ring.radius <= 0.1) return;

      const segs = 96;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * ring.radius, ring.y, Math.sin(a) * ring.radius));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: ring.opacity,
        depthWrite: false,
      });
      const loop = new THREE.LineLoop(geo, mat);
      this.ringsGroup.add(loop);
    });

    this.maxRingRadius = maxR;

    // Subtle central vertical observatory axis line
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, minY - 3, 0),
      new THREE.Vector3(0, maxY + 3, 0),
    ]);
    const axisMat = new THREE.LineBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
    });
    this.ringsGroup.add(new THREE.Line(axisGeo, axisMat));
  }

  public loadDataset(dataset: RepoDataset): void {
    this.clearGraph();
    this.createHierarchicalRingGuides(dataset.rings);

    const coreGeom = new THREE.IcosahedronGeometry(1, 2);
    const collarGeom = new THREE.TorusGeometry(1.38, 0.055, 8, 36);
    this.collarGeom = collarGeom;

    const nodeMap = new Map<string, FileNode>();
    for (const file of dataset.files) {
      nodeMap.set(file.id, file);
    }

    // Build Nodes via single THREE.InstancedMesh (1 draw call for all nodes)
    const count = dataset.files.length;
    if (count > 0) {
      const instancedMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.26,
        metalness: 0.42,
      });
      const instanced = new THREE.InstancedMesh(coreGeom, instancedMat, count);
      instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

      dataset.files.forEach((file, instanceId) => {
        const colorHex = getExtensionColorHex(file.extension);
        const baseColor = new THREE.Color(colorHex);
        const baseScale = (file.radius ?? computeLogNodeRadius(file.sizeBytes)) * 2.0;

        _instancePos.set(file.position.x, file.position.y, file.position.z);
        _instanceScale.setScalar(baseScale * this.nodeScaleMultiplier);
        _instanceMatrix.compose(_instancePos, _instanceQuat, _instanceScale);
        instanced.setMatrixAt(instanceId, _instanceMatrix);
        instanced.setColorAt(instanceId, baseColor);

        this.nodeIdByInstance.push(file.id);

        // Architectural hubs (depth 0 or high degree) receive a sleek equatorial ring
        let collarMesh: THREE.Mesh | null = null;
        let collarMaterial: THREE.MeshStandardMaterial | null = null;
        const degree = file.incomingIds.length + file.outgoingIds.length;
        if (file.depth === 0 || degree >= 5) {
          collarMaterial = new THREE.MeshStandardMaterial({
            color: 0xe2e8f0,
            emissive: baseColor,
            emissiveIntensity: 0.12,
            roughness: 0.22,
            metalness: 0.85,
            transparent: true,
            opacity: 0.72,
          });
          collarMesh = new THREE.Mesh(collarGeom, collarMaterial);
          collarMesh.position.copy(_instancePos);
          collarMesh.rotation.x = Math.PI / 2 - 0.28;
          collarMesh.scale.setScalar(baseScale * this.nodeScaleMultiplier);
          this.nodesGroup.add(collarMesh);
        }

        this.nodeVisuals.set(file.id, {
          node: file,
          instanceId,
          collarMesh,
          collarMaterial,
          baseScale,
          baseColor,
          currentDimFactor: 1,
          currentScaleMult: 1,
        });
      });

      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      this.nodeInstancedMesh = instanced;
      this.nodesGroup.add(instanced);
    } else {
      coreGeom.dispose();
    }

    // Build Batched Directed Curved Edges via single THREE.LineSegments
    const rawEdges: Array<{
      sourceId: string;
      targetId: string;
      curve: THREE.QuadraticBezierCurve3;
      points: THREE.Vector3[];
    }> = [];

    for (const source of dataset.files) {
      for (const targetId of source.outgoingIds) {
        const target = nodeMap.get(targetId);
        if (!target) continue;

        _vecA.set(source.position.x, source.position.y, source.position.z);
        _vecB.set(target.position.x, target.position.y, target.position.z);
        _vecMid.addVectors(_vecA, _vecB).multiplyScalar(0.5);

        // Gentle orbital arc outward and slightly upward for clean separation
        const dist = _vecA.distanceTo(_vecB);
        const radialDir = new THREE.Vector3(_vecMid.x, 0, _vecMid.z);
        if (radialDir.lengthSq() > 0.001) {
          radialDir.normalize();
        } else {
          radialDir.set(1, 0, 0);
        }
        const controlPt = _vecMid
          .clone()
          .addScaledVector(radialDir, dist * 0.14)
          .addScaledVector(_upAxis, dist * 0.12);

        const curve = new THREE.QuadraticBezierCurve3(_vecA.clone(), controlPt, _vecB.clone());
        rawEdges.push({
          sourceId: source.id,
          targetId: target.id,
          curve,
          points: curve.getPoints(EDGE_CURVE_SEGMENTS),
        });
      }
    }

    if (rawEdges.length > 0) {
      const verticesPerEdge = EDGE_CURVE_SEGMENTS * 2;
      const totalVertices = rawEdges.length * verticesPerEdge;
      const positions = new Float32Array(totalVertices * 3);
      const colors = new Float32Array(totalVertices * 4);

      let vertexCursor = 0;
      for (const item of rawEdges) {
        const vertexStart = vertexCursor;
        for (let seg = 0; seg < EDGE_CURVE_SEGMENTS; seg++) {
          const p0 = item.points[seg];
          const p1 = item.points[seg + 1];

          const posBase = vertexCursor * 3;
          positions[posBase] = p0.x;
          positions[posBase + 1] = p0.y;
          positions[posBase + 2] = p0.z;
          positions[posBase + 3] = p1.x;
          positions[posBase + 4] = p1.y;
          positions[posBase + 5] = p1.z;

          const colBase = vertexCursor * 4;
          colors[colBase] = _colorNeutralEdge.r;
          colors[colBase + 1] = _colorNeutralEdge.g;
          colors[colBase + 2] = _colorNeutralEdge.b;
          colors[colBase + 3] = this.baseEdgeOpacity;
          colors[colBase + 4] = _colorNeutralEdge.r;
          colors[colBase + 5] = _colorNeutralEdge.g;
          colors[colBase + 6] = _colorNeutralEdge.b;
          colors[colBase + 7] = this.baseEdgeOpacity;

          vertexCursor += 2;
        }

        this.edgeVisuals.push({
          sourceId: item.sourceId,
          targetId: item.targetId,
          curve: item.curve,
          vertexStart,
          vertexCount: verticesPerEdge,
          currentOpacity: this.baseEdgeOpacity,
          currentColor: _colorNeutralEdge.clone(),
        });
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const colorAttr = new THREE.BufferAttribute(colors, 4);
      colorAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('color', colorAttr);

      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });

      this.edgeColorAttr = colorAttr;
      this.edgeSegments = new THREE.LineSegments(geometry, material);
      this.edgesGroup.add(this.edgeSegments);
    }

    this.selectedNodeId = null;
    this.hoveredNodeId = null;
    this.topmostNodeId = this.findTopmostNodeId(dataset.files);
    this.isFlying = false;
    this.needsMatrixRefresh = false;
    this.renderer.domElement.style.cursor = 'grab';
    this.callbacks.onHoverNode(null, 0, 0);
    this.callbacks.onProjectedLabels([]);
    this.rebuildPulseParticles();
  }

  private findTopmostNodeId(files: FileNode[]): string | null {
    if (files.length === 0) return null;
    let best = files[0];
    for (const file of files) {
      if (file.position.y > best.position.y) {
        best = file;
      }
    }
    return best.id;
  }

  private clearGraph(): void {
    if (this.nodeInstancedMesh) {
      this.nodeInstancedMesh.geometry.dispose();
      (this.nodeInstancedMesh.material as THREE.Material).dispose();
      this.nodeInstancedMesh.dispose();
      this.nodeInstancedMesh = null;
    }
    if (this.collarGeom) {
      this.collarGeom.dispose();
      this.collarGeom = null;
    }
    this.nodeVisuals.forEach((nv) => {
      if (nv.collarMaterial) nv.collarMaterial.dispose();
    });
    this.nodeVisuals.clear();
    this.nodeIdByInstance = [];

    if (this.edgeSegments) {
      this.edgeSegments.geometry.dispose();
      (this.edgeSegments.material as THREE.Material).dispose();
      this.edgeSegments = null;
      this.edgeColorAttr = null;
    }
    this.edgeVisuals = [];

    while (this.nodesGroup.children.length > 0) {
      this.nodesGroup.remove(this.nodesGroup.children[0]);
    }
    while (this.edgesGroup.children.length > 0) {
      this.edgesGroup.remove(this.edgesGroup.children[0]);
    }
    this.clearPulseParticles();
  }

  private clearPulseParticles(): void {
    for (const p of this.pulseParticles) {
      this.pulseGroup.remove(p.mesh);
    }
    this.pulseParticles = [];
  }

  private rebuildPulseParticles(): void {
    this.clearPulseParticles();
    const activeFocusId = this.selectedNodeId ?? this.hoveredNodeId;
    if (!activeFocusId) return;

    for (const edge of this.edgeVisuals) {
      if (edge.sourceId === activeFocusId) {
        const mesh = new THREE.Mesh(this.pulseGeometry, this.pulseOutgoingMat);
        this.pulseGroup.add(mesh);
        this.pulseParticles.push({ mesh, edge, t: Math.random(), speed: 0.48 });
      } else if (edge.targetId === activeFocusId) {
        const mesh = new THREE.Mesh(this.pulseGeometry, this.pulseIncomingMat);
        this.pulseGroup.add(mesh);
        this.pulseParticles.push({ mesh, edge, t: Math.random(), speed: 0.48 });
      }
    }
  }

  public setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
    if (mode === 'landing') {
      this.selectedNodeId = null;
      this.hoveredNodeId = null;
      this.rebuildPulseParticles();
      this.resetView();
    } else {
      // Smoothly square the constellation rotation back to zero when entering explorer
      this.resetView();
    }
  }

  public setSelectedNode(nodeId: string | null, shouldFly = true): void {
    if (this.selectedNodeId === nodeId && !shouldFly) return;
    this.selectedNodeId = nodeId;
    if (!nodeId) {
      this.hoveredNodeId = null;
      this.callbacks.onHoverNode(null, 0, 0);
      if (this.viewMode === 'landing') {
        this.callbacks.onProjectedLabels([]);
      }
    }
    this.rebuildPulseParticles();

    if (nodeId && shouldFly) {
      this.flyToNode(nodeId);
    }
  }

  public setNodeScale(scale: number): void {
    this.nodeScaleMultiplier = scale;
    this.needsMatrixRefresh = true;
  }

  public setEdgeOpacity(opacity: number): void {
    this.baseEdgeOpacity = opacity;
  }

  public flyToNode(nodeId: string): void {
    const nv = this.nodeVisuals.get(nodeId);
    if (!nv) return;

    const worldPos = new THREE.Vector3(nv.node.position.x, nv.node.position.y, nv.node.position.z);
    worldPos.applyMatrix4(this.graphGroup.matrixWorld);

    // Offset target slightly to the right in screen space so node sits cleanly left of the Inspector Drawer
    const radial = new THREE.Vector3(worldPos.x, 0, worldPos.z);
    if (radial.lengthSq() < 0.01) {
      radial.set(0, 0, 1);
    } else {
      radial.normalize();
    }

    const viewOffset = radial.clone().multiplyScalar(17.5).add(new THREE.Vector3(5.5, 6.5, 11.5));
    this.flyTargetLook.copy(worldPos);
    this.flyTargetPos.copy(worldPos).add(viewOffset);
    this.isFlying = true;
  }

  public resetView(): void {
    const scaleFactor = Math.max(1, this.maxRingRadius / 34);
    this.flyTargetPos.copy(DEFAULT_CAMERA_POS).multiplyScalar(scaleFactor);
    this.flyTargetLook.copy(DEFAULT_CAMERA_TARGET);
    this.isFlying = true;
  }

  private handleResize(): void {
    if (this.isDisposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.viewMode !== 'explorer') return;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  }

  private raycastNodeId(): string | null {
    if (!this.nodeInstancedMesh) return null;
    const hits = this.raycaster.intersectObject(this.nodeInstancedMesh, false);
    const instanceId = hits[0]?.instanceId;
    if (typeof instanceId !== 'number') return null;
    return this.nodeIdByInstance[instanceId] ?? null;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.viewMode !== 'explorer') return;
    this.lastPointerClient.x = e.clientX;
    this.lastPointerClient.y = e.clientY;

    const now = performance.now();
    if (now - this.lastRaycastAt < 32) {
      // Update tooltip position smoothly even between throttled raycasts
      if (this.hoveredNodeId) {
        this.callbacks.onHoverNode(this.hoveredNodeId, e.clientX, e.clientY);
      }
      return;
    }
    this.lastRaycastAt = now;

    this.updatePointerNdc(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const nextHoverId = this.raycastNodeId();
    if (nextHoverId !== this.hoveredNodeId) {
      this.hoveredNodeId = nextHoverId;
      this.renderer.domElement.style.cursor = nextHoverId ? 'pointer' : 'grab';
      if (!this.selectedNodeId) {
        this.rebuildPulseParticles();
      }
    }
    this.callbacks.onHoverNode(this.hoveredNodeId, e.clientX, e.clientY);
  }

  private handlePointerLeave(): void {
    if (this.hoveredNodeId !== null) {
      this.hoveredNodeId = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.callbacks.onHoverNode(null, 0, 0);
      if (!this.selectedNodeId) {
        this.rebuildPulseParticles();
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (this.viewMode !== 'explorer') return;
    // Ignore drag gestures
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    this.updatePointerNdc(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const clickedId = this.raycastNodeId();
    this.callbacks.onSelectNode(clickedId);
  }

  private handleContextLost(e: Event): void {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextStatusChange?.(true);
  }

  private handleContextRestored(): void {
    this.contextLost = false;
    this.callbacks.onContextStatusChange?.(false);
    this.scheduleNextFrame();
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed || this.contextLost) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.isDisposed || this.contextLost) return;

    const now = performance.now();
    const dt = Math.min((now - this.lastTimestamp) / 1000, 0.1);
    this.lastTimestamp = now;

    // Gentle orbital drift in Landing State; smoothly settle back to 0 rotation in Explorer
    if (this.viewMode === 'landing') {
      this.graphGroup.rotation.y += dt * 0.085;
    } else {
      this.graphGroup.rotation.y = THREE.MathUtils.damp(this.graphGroup.rotation.y, 0, 5.5, dt);
    }

    // Smooth exponential camera fly-to
    if (this.isFlying) {
      const lambda = 5.2;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.flyTargetPos.x, lambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.flyTargetPos.y, lambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.flyTargetPos.z, lambda, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.flyTargetLook.x, lambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.flyTargetLook.y, lambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.flyTargetLook.z, lambda, dt);

      if (
        this.camera.position.distanceToSquared(this.flyTargetPos) < 0.02 &&
        this.controls.target.distanceToSquared(this.flyTargetLook) < 0.01
      ) {
        this.isFlying = false;
      }
    }

    this.controls.update();

    // Determine active blast-radius focus
    const focusId = this.selectedNodeId ?? this.hoveredNodeId;
    const focusVisual = focusId ? this.nodeVisuals.get(focusId) : undefined;
    const neighborSet = new Set<string>();
    if (focusVisual) {
      neighborSet.add(focusVisual.node.id);
      for (const id of focusVisual.node.outgoingIds) neighborSet.add(id);
      for (const id of focusVisual.node.incomingIds) neighborSet.add(id);
    }

    const dampSpeed = 9.0;
    const isDimmedMode = this.viewMode === 'landing';

    // Update InstancedMesh node transforms & colors
    let matrixDirty = false;
    let colorDirty = false;

    this.nodeVisuals.forEach((nv, id) => {
      let targetDim = isDimmedMode ? 0.65 : 1.0;
      let targetScaleMult = 1.0;

      if (focusId) {
        if (id === focusId) {
          targetDim = 1.25;
          targetScaleMult = 1.24;
        } else if (neighborSet.has(id)) {
          targetDim = 1.05;
          targetScaleMult = 1.08;
        } else {
          targetDim = 0.2;
          targetScaleMult = 0.92;
        }
      } else if (id === this.hoveredNodeId) {
        targetDim = 1.2;
        targetScaleMult = 1.15;
      }

      const prevDim = nv.currentDimFactor;
      const prevScale = nv.currentScaleMult;

      nv.currentDimFactor = THREE.MathUtils.damp(nv.currentDimFactor, targetDim, dampSpeed, dt);
      nv.currentScaleMult = THREE.MathUtils.damp(nv.currentScaleMult, targetScaleMult, dampSpeed, dt);

      const s = nv.baseScale * this.nodeScaleMultiplier * nv.currentScaleMult;

      if (this.nodeInstancedMesh) {
        if (Math.abs(nv.currentScaleMult - prevScale) > 0.0005 || this.needsMatrixRefresh) {
          _instancePos.set(nv.node.position.x, nv.node.position.y, nv.node.position.z);
          _instanceScale.setScalar(s);
          _instanceMatrix.compose(_instancePos, _instanceQuat, _instanceScale);
          this.nodeInstancedMesh.setMatrixAt(nv.instanceId, _instanceMatrix);
          matrixDirty = true;
        }

        if (Math.abs(nv.currentDimFactor - prevDim) > 0.0005) {
          _instanceColor.copy(nv.baseColor).multiplyScalar(nv.currentDimFactor);
          this.nodeInstancedMesh.setColorAt(nv.instanceId, _instanceColor);
          colorDirty = true;
        }
      }

      if (nv.collarMesh && nv.collarMaterial) {
        nv.collarMaterial.opacity = Math.min(1, nv.currentDimFactor) * 0.72;
        nv.collarMesh.scale.setScalar(s);
        nv.collarMesh.rotation.z += dt * (id === focusId ? 0.9 : 0.22);
      }
    });

    this.needsMatrixRefresh = false;

    if (this.nodeInstancedMesh) {
      if (matrixDirty) this.nodeInstancedMesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && this.nodeInstancedMesh.instanceColor) {
        this.nodeInstancedMesh.instanceColor.needsUpdate = true;
      }
    }

    // Update Batched Edge vertex colors & alphas in-place
    if (this.edgeColorAttr) {
      const colorArray = this.edgeColorAttr.array as Float32Array;
      let edgeColorDirty = false;
      const lerpAlpha = 1 - Math.exp(-dampSpeed * dt);

      for (const ev of this.edgeVisuals) {
        let targetOpacity = isDimmedMode ? this.baseEdgeOpacity * 0.55 : this.baseEdgeOpacity;
        _targetColor.copy(_colorNeutralEdge);

        if (focusId) {
          if (ev.sourceId === focusId) {
            targetOpacity = Math.max(0.88, this.baseEdgeOpacity);
            _targetColor.copy(_colorOutgoing);
          } else if (ev.targetId === focusId) {
            targetOpacity = Math.max(0.88, this.baseEdgeOpacity);
            _targetColor.copy(_colorIncoming);
          } else {
            targetOpacity = 0.045;
          }
        }

        const prevOpacity = ev.currentOpacity;
        const prevR = ev.currentColor.r;
        const prevG = ev.currentColor.g;
        const prevB = ev.currentColor.b;

        ev.currentOpacity = THREE.MathUtils.damp(ev.currentOpacity, targetOpacity, dampSpeed, dt);
        ev.currentColor.lerp(_targetColor, lerpAlpha);

        if (
          Math.abs(ev.currentOpacity - prevOpacity) > 0.0008 ||
          Math.abs(ev.currentColor.r - prevR) > 0.001 ||
          Math.abs(ev.currentColor.g - prevG) > 0.001 ||
          Math.abs(ev.currentColor.b - prevB) > 0.001
        ) {
          const r = ev.currentColor.r;
          const g = ev.currentColor.g;
          const b = ev.currentColor.b;
          const a = ev.currentOpacity;
          const start = ev.vertexStart * 4;
          const end = start + ev.vertexCount * 4;
          for (let idx = start; idx < end; idx += 4) {
            colorArray[idx] = r;
            colorArray[idx + 1] = g;
            colorArray[idx + 2] = b;
            colorArray[idx + 3] = a;
          }
          edgeColorDirty = true;
        }
      }

      if (edgeColorDirty) {
        this.edgeColorAttr.needsUpdate = true;
      }
    }

    // Advance directional flow beads along active focused arcs
    for (const p of this.pulseParticles) {
      p.t = (p.t + dt * p.speed) % 1;
      p.edge.curve.getPoint(p.t, p.mesh.position);
    }

    this.renderer.render(this.scene, this.camera);

    // Project 3D coordinates for focused + direct neighbor labels ONLY
    this.emitProjectedLabels();

    this.scheduleNextFrame();
  }

  private emitProjectedLabels(): void {
    if (this.viewMode !== 'explorer') {
      return;
    }

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const labels: ProjectedLabel[] = [];

    const projectNode = (nv: NodeVisual, role: ProjectedLabel['role'], zOrder: number) => {
      _projVec.set(nv.node.position.x, nv.node.position.y, nv.node.position.z);
      _projVec.applyMatrix4(this.graphGroup.matrixWorld);
      _projVec.y += nv.baseScale * this.nodeScaleMultiplier * 1.35 + 0.55;
      _projVec.project(this.camera);

      // Behind camera check
      if (_projVec.z > 1) return;

      const x = (_projVec.x * 0.5 + 0.5) * width;
      const y = (-_projVec.y * 0.5 + 0.5) * height;

      if (x < -80 || x > width + 80 || y < -40 || y > height + 40) return;

      labels.push({
        id: nv.node.id,
        name: nv.node.name,
        path: nv.node.path,
        x,
        y,
        role,
        zOrder,
      });
    };

    if (!this.selectedNodeId) {
      const topmostVisual = this.topmostNodeId ? this.nodeVisuals.get(this.topmostNodeId) : undefined;
      if (topmostVisual) {
        projectNode(topmostVisual, 'guide', 25);
      }
      this.callbacks.onProjectedLabels(labels);
      return;
    }

    const selectedVisual = this.nodeVisuals.get(this.selectedNodeId);
    if (!selectedVisual) {
      this.callbacks.onProjectedLabels([]);
      return;
    }

    // Selected node gets z-index boost (30 vs 20 for neighbors)
    projectNode(selectedVisual, 'selected', 30);

    for (const outId of selectedVisual.node.outgoingIds) {
      const nv = this.nodeVisuals.get(outId);
      if (nv) projectNode(nv, 'outgoing', 20);
    }

    for (const inId of selectedVisual.node.incomingIds) {
      if (selectedVisual.node.outgoingIds.includes(inId)) continue;
      const nv = this.nodeVisuals.get(inId);
      if (nv) projectNode(nv, 'incoming', 20);
    }

    this.callbacks.onProjectedLabels(labels);
  }

  public dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.boundOnResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.boundOnPointerMove);
    dom.removeEventListener('pointerleave', this.boundOnPointerLeave);
    dom.removeEventListener('pointerdown', this.boundOnPointerDown);
    dom.removeEventListener('pointerup', this.boundOnPointerUp);
    dom.removeEventListener('webglcontextlost', this.boundOnContextLost);
    dom.removeEventListener('webglcontextrestored', this.boundOnContextRestored);

    this.clearGraph();
    this.clearRings();
    this.pulseGeometry.dispose();
    this.pulseOutgoingMat.dispose();
    this.pulseIncomingMat.dispose();
    this.envRenderTarget.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
