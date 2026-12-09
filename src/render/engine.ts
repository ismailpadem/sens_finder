/**
 * The stage: one WebGL canvas with the scene and the crosshair (spec section 8).
 *
 * The stage element is what goes fullscreen. It holds the canvas, laid out according to
 * the aspect mode, and an HTML layer for text on top of it. Outside fullscreen the stage
 * shows a scaled-down copy of the fullscreen picture: same drawing buffer, smaller box.
 */
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  WebGLRenderer,
} from 'three';
import { SCENE } from '../config';
import { computeLayout, type AspectMode, type ViewLayout } from '../core/aspect';
import type { AimState } from '../core/input';
import { verticalFovDeg } from '../core/math';
import type { SceneModel, TargetKind } from '../tasks/scene';
import { crosshairRects, type CrosshairShape } from './crosshair';
import { pickTargetColor } from './targetColor';

const RAD_PER_DEG = Math.PI / 180;

export interface ViewSettings {
  aspectMode: AspectMode;
  /** Rendering resolution of the 4:3 modes; null renders at the display's own resolution. */
  internalResolution: readonly [number, number] | null;
  crosshair: CrosshairShape & { color: string };
}

export interface GpuInfo {
  vendor: string;
  renderer: string;
}

export type FrameListener = (now: number, deltaMs: number) => void;

function buildScene(): { scene: Scene; marker: Group } {
  const scene = new Scene();
  scene.background = new Color(SCENE.COLORS.sky);

  // Ground. It is drawn first and does not write depth, so the grid on it never flickers.
  const ground = new Mesh(
    new CircleGeometry(SCENE.HORIZON_RADIUS, 128),
    new MeshBasicMaterial({ color: SCENE.COLORS.ground, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = -2;
  scene.add(ground);

  // Grid on the ground, clipped to a circle: gives a sense of depth and of turning.
  const points: number[] = [];
  const r = SCENE.GRID_RADIUS;
  for (let a = -r; a <= r; a += SCENE.GRID_STEP) {
    const half = Math.sqrt(Math.max(0, r * r - a * a));
    if (half === 0) continue;
    points.push(a, 0, -half, a, 0, half);
    points.push(-half, 0, a, half, 0, a);
  }
  const gridGeometry = new BufferGeometry();
  gridGeometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  const grid = new LineSegments(gridGeometry, new LineBasicMaterial({ color: SCENE.COLORS.grid }));
  grid.renderOrder = -1;
  scene.add(grid);

  // A low wall at the edge of the ground whose top edge is at eye height: the horizon line.
  const wall = new Mesh(
    new CylinderGeometry(SCENE.HORIZON_RADIUS, SCENE.HORIZON_RADIUS, SCENE.EYE_HEIGHT, 128, 1, true),
    new MeshBasicMaterial({ color: SCENE.COLORS.horizon, side: BackSide }),
  );
  wall.position.y = SCENE.EYE_HEIGHT / 2;
  scene.add(wall);

  // Posts around the viewer as landmarks while turning.
  const postGeometry = new BoxGeometry(SCENE.POST_WIDTH, SCENE.POST_HEIGHT, SCENE.POST_WIDTH);
  const postMaterial = new MeshBasicMaterial({ color: SCENE.COLORS.post });
  for (let deg = 0; deg < 360; deg += SCENE.POST_STEP_DEG) {
    const post = new Mesh(postGeometry, postMaterial);
    const rad = deg * RAD_PER_DEG;
    post.position.set(Math.sin(rad) * SCENE.POST_RADIUS, SCENE.POST_HEIGHT / 2, -Math.cos(rad) * SCENE.POST_RADIUS);
    post.rotation.y = -rad;
    scene.add(post);
  }

  // Calibration marker straight ahead at yaw 0, at eye height: a sphere with a thin vertical line.
  const marker = new Group();
  const markerMaterial = new MeshBasicMaterial({ color: SCENE.COLORS.marker });
  const radius = SCENE.TARGET_DISTANCE * Math.sin((SCENE.MARKER_DIAMETER_DEG / 2) * RAD_PER_DEG);
  const ball = new Mesh(new SphereGeometry(radius, 32, 16), markerMaterial);
  ball.position.set(0, SCENE.EYE_HEIGHT, -SCENE.TARGET_DISTANCE);
  const pole = new Mesh(
    new BoxGeometry(SCENE.MARKER_POLE_WIDTH, SCENE.EYE_HEIGHT * 2, SCENE.MARKER_POLE_WIDTH),
    markerMaterial,
  );
  pole.position.set(0, SCENE.EYE_HEIGHT, -SCENE.TARGET_DISTANCE);
  marker.add(ball, pole);
  marker.visible = false;
  scene.add(marker);

  return { scene, marker };
}

/** An arrow pointing right, one unit long and centred on the origin. */
function arrowGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  const points = [
    // shaft
    -0.5, -0.09, 0,   0.08, -0.09, 0,   0.08, 0.09, 0,
    -0.5, -0.09, 0,   0.08, 0.09, 0,   -0.5, 0.09, 0,
    // head
    0.08, -0.26, 0,   0.5, 0, 0,   0.08, 0.26, 0,
  ];
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}

/** Targets are drawn last and on top of everything: nothing in the scene stands in front of them. */
function targetMaterial(color: number): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, depthTest: false, depthWrite: false });
}

export class Engine {
  /** The element that goes fullscreen. */
  readonly stage: HTMLDivElement;
  readonly canvas: HTMLCanvasElement;
  /** HTML layer above the canvas, for text. */
  readonly hud: HTMLDivElement;
  layout: ViewLayout | null = null;

  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly marker: Group;
  private readonly hudScene = new Scene();
  private readonly hudCamera = new OrthographicCamera(-1, 1, 1, -1, -1, 1);
  private readonly crosshair = new Group();
  private readonly crosshairGeometry = new PlaneGeometry(1, 1);
  private readonly crosshairMaterial = new MeshBasicMaterial({ depthTest: false, depthWrite: false });
  /** Unit sphere shared by all targets; each mesh is scaled to its target's radius. */
  private readonly targetGeometry = new SphereGeometry(1, 48, 24);
  private readonly targetMaterials: Record<TargetKind, MeshBasicMaterial> = {
    target: targetMaterial(SCENE.COLORS.target),
    start: targetMaterial(SCENE.COLORS.start),
    'start-armed': targetMaterial(SCENE.COLORS.startArmed),
    hit: targetMaterial(SCENE.COLORS.hit),
    miss: targetMaterial(SCENE.COLORS.miss),
  };
  private readonly targetPool: Mesh[] = [];
  private readonly arrow = new Mesh(
    arrowGeometry(),
    new MeshBasicMaterial({ color: SCENE.COLORS.arrow, depthTest: false, depthWrite: false, side: DoubleSide }),
  );
  private arrowDirection: -1 | 0 | 1 = 0;
  private readonly frameListeners = new Set<FrameListener>();
  private readonly resizeObserver: ResizeObserver;
  private view: ViewSettings;
  private rafId = 0;
  private lastFrame = 0;
  private bufferWidth = 0;
  private bufferHeight = 0;

  /**
   * @param aim the view direction; the engine only reads it
   * @throws when WebGL is not available
   */
  constructor(
    private readonly aim: AimState,
    view: ViewSettings,
  ) {
    this.view = view;

    this.stage = document.createElement('div');
    this.stage.className = 'stage';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    this.hud = document.createElement('div');
    this.hud.className = 'stage-hud';
    this.stage.append(this.canvas, this.hud);
    this.stage.addEventListener('contextmenu', (event) => event.preventDefault());

    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.autoClear = false;

    const built = buildScene();
    this.scene = built.scene;
    this.marker = built.marker;

    this.camera = new PerspectiveCamera(verticalFovDeg(), 4 / 3, SCENE.NEAR_PLANE, SCENE.FAR_PLANE);
    this.camera.position.set(0, SCENE.EYE_HEIGHT, 0);
    // Yaw about the vertical axis first, then pitch: the order a first-person view needs.
    this.camera.rotation.order = 'YXZ';

    this.arrow.visible = false;
    this.hudScene.add(this.crosshair, this.arrow);

    this.resizeObserver = new ResizeObserver(() => this.relayout());
    this.resizeObserver.observe(this.stage);
    document.addEventListener('fullscreenchange', this.relayout);
    window.addEventListener('resize', this.relayout);
  }

  setView(view: ViewSettings): void {
    this.view = view;
    this.bufferWidth = 0; // forces the crosshair and buffer to be rebuilt
    this.relayout();
  }

  setMarkerVisible(visible: boolean): void {
    this.marker.visible = visible;
  }

  /**
   * The targets and the arrow of the running task; null clears them. Each target is a sphere on
   * the sphere of radius SCENE.TARGET_DISTANCE around the camera, sized by its angular diameter:
   * exactly the sphere the hit test intersects (spec section 8).
   */
  setTaskScene(model: SceneModel | null): void {
    const targets = model?.targets ?? [];
    const distance = SCENE.TARGET_DISTANCE;
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i]!;
      let mesh = this.targetPool[i];
      if (!mesh) {
        mesh = new Mesh(this.targetGeometry, this.targetMaterials.target);
        mesh.renderOrder = 10;
        this.scene.add(mesh);
        this.targetPool[i] = mesh;
      }
      const yaw = target.yawDeg * RAD_PER_DEG;
      const pitch = target.pitchDeg * RAD_PER_DEG;
      const flat = Math.cos(pitch) * distance;
      mesh.position.set(Math.sin(yaw) * flat, SCENE.EYE_HEIGHT + Math.sin(pitch) * distance, -Math.cos(yaw) * flat);
      mesh.scale.setScalar(distance * Math.sin((target.diameterDeg / 2) * RAD_PER_DEG));
      mesh.material = this.targetMaterials[target.kind];
      mesh.visible = true;
    }
    for (let i = targets.length; i < this.targetPool.length; i++) this.targetPool[i]!.visible = false;

    const direction = model?.arrow ?? 0;
    if (direction !== this.arrowDirection) {
      this.arrowDirection = direction;
      this.layoutArrow();
    }
  }

  /** Called every frame before drawing, with the frame time and the time since the previous frame. */
  onFrame(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  start(): void {
    if (this.rafId !== 0) return;
    this.lastFrame = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    if (this.rafId === 0) return;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  /** The graphics card the browser gave this canvas. */
  gpuInfo(): GpuInfo {
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      vendor: String(gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
      renderer: String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    };
  }

  /** Recompute where the picture sits and how large its buffer is. */
  readonly relayout = (): void => {
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (width === 0 || height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const { aspectMode, internalResolution } = this.view;
    const onScreen = computeLayout(aspectMode, width, height, dpr, internalResolution);
    const fullscreen = document.fullscreenElement === this.stage;
    // The buffer is always the one the picture has fullscreen, so the preview shows the same pixels.
    const buffer = fullscreen
      ? onScreen
      : computeLayout(aspectMode, window.screen.width, window.screen.height, dpr, internalResolution);

    this.canvas.style.width = `${onScreen.cssWidth}px`;
    this.canvas.style.height = `${onScreen.cssHeight}px`;
    this.layout = { ...onScreen, bufferWidth: buffer.bufferWidth, bufferHeight: buffer.bufferHeight };

    if (buffer.bufferWidth === this.bufferWidth && buffer.bufferHeight === this.bufferHeight) return;
    this.bufferWidth = buffer.bufferWidth;
    this.bufferHeight = buffer.bufferHeight;
    this.renderer.setSize(buffer.bufferWidth, buffer.bufferHeight, false);
    this.camera.aspect = buffer.cameraAspect;
    this.camera.updateProjectionMatrix();
    this.hudCamera.left = -buffer.bufferWidth / 2;
    this.hudCamera.right = buffer.bufferWidth / 2;
    this.hudCamera.top = buffer.bufferHeight / 2;
    this.hudCamera.bottom = -buffer.bufferHeight / 2;
    this.hudCamera.updateProjectionMatrix();
    this.rebuildCrosshair();
    if (this.rafId === 0) this.draw();
  };

  /** The arrow sits above the crosshair, in the same canvas, so it appears on the very frame it is asked for. */
  private layoutArrow(): void {
    const direction = this.arrowDirection;
    this.arrow.visible = direction !== 0;
    if (direction === 0) return;
    const length = this.bufferHeight * SCENE.ARROW_LENGTH_FRACTION;
    this.arrow.scale.set(direction * length, length, 1);
    this.arrow.position.set(0, this.bufferHeight * SCENE.ARROW_OFFSET_FRACTION, 0);
  }

  private rebuildCrosshair(): void {
    this.layoutArrow();
    this.crosshair.clear();
    this.crosshairMaterial.color.set(this.view.crosshair.color);
    // The crosshair must stand out on the target it is aimed at.
    this.targetMaterials.target.color.setHex(pickTargetColor(this.view.crosshair.color));
    for (const rect of crosshairRects(this.view.crosshair, this.bufferHeight)) {
      const mesh = new Mesh(this.crosshairGeometry, this.crosshairMaterial);
      mesh.scale.set(rect.width, rect.height, 1);
      mesh.position.set(rect.x + rect.width / 2, rect.y + rect.height / 2, 0);
      this.crosshair.add(mesh);
    }
  }

  private readonly tick = (now: number): void => {
    this.rafId = requestAnimationFrame(this.tick);
    const delta = this.lastFrame === 0 ? 0 : now - this.lastFrame;
    this.lastFrame = now;
    for (const listener of this.frameListeners) listener(now, delta);
    this.draw();
  };

  private draw(): void {
    if (this.bufferWidth === 0) return;
    // Yaw grows turning right; a positive rotation about +Y turns left, hence the minus.
    this.camera.rotation.x = this.aim.pitchDeg * RAD_PER_DEG;
    this.camera.rotation.y = -this.aim.yawDeg * RAD_PER_DEG;
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth();
    this.renderer.render(this.hudScene, this.hudCamera);
  }
}
