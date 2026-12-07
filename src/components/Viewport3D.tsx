import { useEffect, useRef, useState, type DragEvent } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  applyVisualModes,
  buildDemoArchScene,
  type BuiltSceneHandles,
} from "../engine/buildDemoScene";
import type {
  BimElementRecord,
  CameraRadarState,
  ClippingState,
  LayerKey,
  QuickCameraView,
  ThemeMode,
} from "../types/viewer";

interface Viewport3DProps {
  elements: BimElementRecord[];
  layers: Record<LayerKey, boolean>;
  clipping: ClippingState;
  wireframe: boolean;
  xray: boolean;
  measureMode: boolean;
  selectedGuid: string | null;
  themeMode: ThemeMode;
  quickViewCommand: { view: QuickCameraView; seq: number } | null;
  externalRadarCommand: { radar: CameraRadarState; seq: number } | null;
  externalGlbFile: File | null;
  onSelectElement: (guid: string | null) => void;
  onCameraRadarChange: (radar: CameraRadarState) => void;
  onLoadedCustomModel: (name: string | null) => void;
}

interface MeasureResult {
  points: THREE.Vector3[];
  distance: number | null;
}

export function Viewport3D({
  elements,
  layers,
  clipping,
  wireframe,
  xray,
  measureMode,
  selectedGuid,
  themeMode,
  quickViewCommand,
  externalRadarCommand,
  externalGlbFile,
  onSelectElement,
  onCameraRadarChange,
  onLoadedCustomModel,
}: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [measureDistance, setMeasureDistance] = useState<number | null>(null);
  const [measureCount, setMeasureCount] = useState(0);
  const [customModelName, setCustomModelName] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const demoHandlesRef = useRef<BuiltSceneHandles | null>(null);
  const customGroupRef = useRef<THREE.Group | null>(null);
  const measureGroupRef = useRef<THREE.Group | null>(null);
  const measureDataRef = useRef<MeasureResult>({ points: [], distance: null });
  const planesRef = useRef<{
    x: THREE.Plane;
    y: THREE.Plane;
    z: THREE.Plane;
  }>({
    x: new THREE.Plane(new THREE.Vector3(-1, 0, 0), 100),
    y: new THREE.Plane(new THREE.Vector3(0, -1, 0), 100),
    z: new THREE.Plane(new THREE.Vector3(0, 0, -1), 100),
  });

  const flyTargetRef = useRef<{
    camPos: THREE.Vector3;
    lookAt: THREE.Vector3;
    active: boolean;
  }>({
    camPos: new THREE.Vector3(14, 11, 15),
    lookAt: new THREE.Vector3(0, 2.5, 0),
    active: false,
  });

  const measureModeRef = useRef(measureMode);
  const clippingRef = useRef(clipping);
  const onSelectRef = useRef(onSelectElement);
  const onRadarRef = useRef(onCameraRadarChange);

  useEffect(() => {
    measureModeRef.current = measureMode;
  }, [measureMode]);

  useEffect(() => {
    clippingRef.current = clipping;
  }, [clipping]);

  useEffect(() => {
    onSelectRef.current = onSelectElement;
  }, [onSelectElement]);

  useEffect(() => {
    onRadarRef.current = onCameraRadarChange;
  }, [onCameraRadarChange]);

  // Initialize Three.js scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#08090C");
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      400
    );
    camera.position.set(14.5, 10.5, 14.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.target.set(0, 2.5, 0);
    controls.maxDistance = 80;
    controls.minDistance = 2;
    controls.update();
    controlsRef.current = controls;

    // Architectural studio lighting
    const hemi = new THREE.HemisphereLight(0xdce8f8, 0x161922, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e4, 1.35);
    keyLight.position.set(16, 24, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 70;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.42);
    rimLight.position.set(-14, 10, -14);
    scene.add(rimLight);

    const planes = [planesRef.current.x, planesRef.current.y, planesRef.current.z];
    const handles = buildDemoArchScene(elements, planes);
    demoHandlesRef.current = handles;
    scene.add(handles.rootGroup);

    const measureGroup = new THREE.Group();
    measureGroup.name = "MeasureOverlay";
    measureGroupRef.current = measureGroup;
    scene.add(measureGroup);

    // Raycaster for element selection & 2-point surface measurement (respecting clipping planes)
    const raycaster = new THREE.Raycaster();
    const pointerDown = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDown.x = ev.clientX;
      pointerDown.y = ev.clientY;
      flyTargetRef.current.active = false;
    };

    const isPointClipped = (pt: THREE.Vector3): boolean => {
      const c = clippingRef.current;
      if (c.x.enabled && planesRef.current.x.distanceToPoint(pt) < -0.002) return true;
      if (c.y.enabled && planesRef.current.y.distanceToPoint(pt) < -0.002) return true;
      if (c.z.enabled && planesRef.current.z.distanceToPoint(pt) < -0.002) return true;
      return false;
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - pointerDown.x, ev.clientY - pointerDown.y);
      if (moved > 5) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);

      const targets: THREE.Object3D[] = [];
      if (customGroupRef.current) {
        targets.push(customGroupRef.current);
      } else if (demoHandlesRef.current) {
        demoHandlesRef.current.elementMeshes.forEach((meshes) => {
          meshes.forEach((m) => {
            if (m.visible) targets.push(m);
          });
        });
      }

      const hits = raycaster.intersectObjects(targets, true);
      const validHit = hits.find((h) => !isPointClipped(h.point));

      if (measureModeRef.current) {
        if (!validHit) return;
        const mGroup = measureGroupRef.current;
        if (!mGroup) return;

        let pts = [...measureDataRef.current.points];
        if (pts.length >= 2) {
          pts = [];
          while (mGroup.children.length > 0) {
            mGroup.remove(mGroup.children[0]);
          }
        }
        pts.push(validHit.point.clone());

        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 16, 16),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
        );
        dot.position.copy(validHit.point);
        mGroup.add(dot);

        if (pts.length === 2) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const lineMat = new THREE.LineBasicMaterial({ color: 0xe2a84b });
          mGroup.add(new THREE.Line(lineGeo, lineMat));
          const dist = pts[0].distanceTo(pts[1]);
          measureDataRef.current = { points: pts, distance: dist };
          setMeasureDistance(dist);
          setMeasureCount(2);
        } else {
          measureDataRef.current = { points: pts, distance: null };
          setMeasureDistance(null);
          setMeasureCount(1);
        }
        return;
      }

      if (validHit) {
        const guid = validHit.object.userData?.guid as string | undefined;
        if (guid) {
          onSelectRef.current(guid);
        }
      } else {
        onSelectRef.current(null);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    let rafId = 0;
    let lastRadarEmit = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);

      if (flyTargetRef.current.active) {
        camera.position.lerp(flyTargetRef.current.camPos, 0.1);
        controls.target.lerp(flyTargetRef.current.lookAt, 0.12);
        if (
          camera.position.distanceTo(flyTargetRef.current.camPos) < 0.08 &&
          controls.target.distanceTo(flyTargetRef.current.lookAt) < 0.08
        ) {
          flyTargetRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (now - lastRadarEmit > 60) {
        lastRadarEmit = now;
        onRadarRef.current({
          posX: camera.position.x,
          posZ: camera.position.z,
          targetX: controls.target.x,
          targetZ: controls.target.z,
        });
      }
    };
    rafId = requestAnimationFrame(animate);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      handles.dispose();
      renderer.dispose();
    };
  }, [elements]);

  // Update background on theme toggle
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(
        themeMode === "dark" ? "#08090C" : "#E9EEF5"
      );
    }
  }, [themeMode]);

  // Update layers, highlight, wireframe, xray
  useEffect(() => {
    if (!demoHandlesRef.current) return;
    applyVisualModes(demoHandlesRef.current, {
      layers,
      selectedGuid,
      wireframe,
      xray,
    });
  }, [layers, selectedGuid, wireframe, xray]);

  // Update X / Y / Z clipping planes
  useEffect(() => {
    const setAxisPlane = (
      plane: THREE.Plane,
      axis: "x" | "y" | "z",
      enabled: boolean,
      value: number,
      inverted: boolean
    ) => {
      if (!enabled) {
        plane.normal.set(axis === "x" ? -1 : 0, axis === "y" ? -1 : 0, axis === "z" ? -1 : 0);
        plane.constant = 500;
        return;
      }
      const sign = inverted ? 1 : -1;
      plane.normal.set(
        axis === "x" ? sign : 0,
        axis === "y" ? sign : 0,
        axis === "z" ? sign : 0
      );
      plane.constant = inverted ? -value : value;
    };

    setAxisPlane(
      planesRef.current.x,
      "x",
      clipping.x.enabled,
      clipping.x.value,
      clipping.x.inverted
    );
    setAxisPlane(
      planesRef.current.y,
      "y",
      clipping.y.enabled,
      clipping.y.value,
      clipping.y.inverted
    );
    setAxisPlane(
      planesRef.current.z,
      "z",
      clipping.z.enabled,
      clipping.z.value,
      clipping.z.inverted
    );
  }, [clipping]);

  // Smooth fly-to when an element is selected
  useEffect(() => {
    if (!selectedGuid) return;
    const el = elements.find((item) => item.guid === selectedGuid);
    if (!el) return;
    const [cx, cy, cz] = el.worldCenter;
    const radius = Math.max(el.size[0], el.size[1], el.size[2], 3.5);
    flyTargetRef.current = {
      lookAt: new THREE.Vector3(cx, cy, cz),
      camPos: new THREE.Vector3(cx + radius * 1.15, cy + radius * 0.85, cz + radius * 1.15),
      active: true,
    };
  }, [selectedGuid, elements]);

  // Quick camera presets
  useEffect(() => {
    if (!quickViewCommand) return;
    const look = new THREE.Vector3(0, 2.5, 0);
    let pos = new THREE.Vector3(14.5, 10.5, 14.5);
    switch (quickViewCommand.view) {
      case "top":
        pos = new THREE.Vector3(0.01, 24, 0.01);
        break;
      case "front":
        pos = new THREE.Vector3(0, 4.2, 20);
        break;
      case "right":
        pos = new THREE.Vector3(21, 4.2, 0);
        break;
      case "iso":
      case "reset":
      default:
        pos = new THREE.Vector3(14.5, 10.5, 14.5);
        break;
    }
    flyTargetRef.current = { camPos: pos, lookAt: look, active: true };
  }, [quickViewCommand]);

  // Apply camera updates dragged from 2D radar
  useEffect(() => {
    if (!externalRadarCommand || !cameraRef.current || !controlsRef.current) return;
    const { radar } = externalRadarCommand;
    flyTargetRef.current.active = false;
    cameraRef.current.position.x = radar.posX;
    cameraRef.current.position.z = radar.posZ;
    controlsRef.current.target.x = radar.targetX;
    controlsRef.current.target.z = radar.targetZ;
    controlsRef.current.update();
  }, [externalRadarCommand]);

  // Clear measure markers when measure mode is turned off
  useEffect(() => {
    if (!measureMode && measureGroupRef.current) {
      while (measureGroupRef.current.children.length > 0) {
        measureGroupRef.current.remove(measureGroupRef.current.children[0]);
      }
      measureDataRef.current = { points: [], distance: null };
      setMeasureDistance(null);
      setMeasureCount(0);
    }
  }, [measureMode]);

  // Load local .GLB / .GLTF file
  const loadGlbFile = (file: File) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const loader = new GLTFLoader();
    const url = URL.createObjectURL(file);
    loader.load(
      url,
      (gltf) => {
        URL.revokeObjectURL(url);
        if (customGroupRef.current) {
          scene.remove(customGroupRef.current);
        }
        if (demoHandlesRef.current) {
          demoHandlesRef.current.rootGroup.visible = false;
        }
        const wrapper = new THREE.Group();
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 1);
        const scale = 12 / maxDim;
        gltf.scene.scale.setScalar(scale);
        gltf.scene.position.sub(center.multiplyScalar(scale));
        gltf.scene.position.y += (size.y * scale) / 2;

        const planes = [planesRef.current.x, planesRef.current.y, planesRef.current.z];
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            mats.forEach((mat) => {
              mat.clippingPlanes = planes;
              mat.needsUpdate = true;
            });
          }
        });

        wrapper.add(gltf.scene);
        customGroupRef.current = wrapper;
        scene.add(wrapper);
        setCustomModelName(file.name);
        onLoadedCustomModel(file.name);
      },
      undefined,
      () => {
        URL.revokeObjectURL(url);
      }
    );
  };

  useEffect(() => {
    if (externalGlbFile) {
      loadGlbFile(externalGlbFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalGlbFile]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && /\.(glb|gltf)$/i.test(file.name)) {
      loadGlbFile(file);
    }
  };

  const restoreDemoModel = () => {
    if (sceneRef.current && customGroupRef.current) {
      sceneRef.current.remove(customGroupRef.current);
      customGroupRef.current = null;
    }
    if (demoHandlesRef.current) {
      demoHandlesRef.current.rootGroup.visible = true;
    }
    setCustomModelName(null);
    onLoadedCustomModel(null);
  };

  return (
    <div
      className={`viewport-pane ${dragActive ? "is-drag-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      aria-label="3D 建築模型檢視區"
    >
      <div className="pane-badge-row">
        <span className="pane-capsule">
          3D STUDIO {customModelName ? `· ${customModelName}` : "· 清水模示範案"}
        </span>
        {customModelName && (
          <button
            type="button"
            className="pane-mini-btn"
            onClick={restoreDemoModel}
          >
            還原示範
          </button>
        )}
        {measureMode && (
          <span className="pane-capsule is-accent">
            {measureDistance !== null
              ? `量距：${measureDistance.toFixed(2)} m`
              : `量距點選中 (${measureCount}/2)`}
          </span>
        )}
      </div>

      <div ref={mountRef} className="canvas-host" />
    </div>
  );
}
