import * as THREE from "three";
import { GRID_AXES } from "../data/demoProjects";
import type { BimElementRecord, LayerKey } from "../types/viewer";

export interface BuiltSceneHandles {
  rootGroup: THREE.Group;
  elementMeshes: Map<string, THREE.Mesh[]>;
  edgeLines: THREE.LineSegments[];
  gridGroup: THREE.Group;
  dispose: () => void;
}

function makeAxisLabelSprite(text: string, color = "#E2A84B"): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 96, 96);
    ctx.beginPath();
    ctx.arc(48, 48, 34, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 9, 12, 0.88)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = "600 38px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 48, 50);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.85, 0.85, 0.85);
  return sprite;
}

function createArchitecturalMaterial(
  el: BimElementRecord,
  clippingPlanes: THREE.Plane[]
): THREE.MeshStandardMaterial {
  if (el.layer === "site") {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color("#1E222B"),
      roughness: 0.92,
      metalness: 0.08,
      clippingPlanes,
      clipShadows: true,
    });
  }

  if (el.layer === "openings") {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2A4459"),
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      clippingPlanes,
      clipShadows: true,
    });
  }

  if (el.layer === "interior") {
    const isStair = el.shape2d === "stair";
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(isStair ? "#9AA4B2" : "#5B606A"),
      roughness: isStair ? 0.34 : 0.65,
      metalness: isStair ? 0.78 : 0.18,
      clippingPlanes,
      clipShadows: true,
    });
  }

  if (el.layer === "envelope") {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color("#8B919A"),
      roughness: 0.88,
      metalness: 0.04,
      clippingPlanes,
      clipShadows: true,
    });
  }

  // Structure: matte architectural exposed concrete
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color("#737A84"),
    roughness: 0.9,
    metalness: 0.05,
    clippingPlanes,
    clipShadows: true,
  });
}

export function buildDemoArchScene(
  elements: BimElementRecord[],
  clippingPlanes: THREE.Plane[]
): BuiltSceneHandles {
  const rootGroup = new THREE.Group();
  rootGroup.name = "ObsidianDemoBuilding";

  const elementMeshes = new Map<string, THREE.Mesh[]>();
  const edgeLines: THREE.LineSegments[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  for (const el of elements) {
    const mat = createArchitecturalMaterial(el, clippingPlanes);
    materials.push(mat);

    const meshList: THREE.Mesh[] = [];

    if (el.shape2d === "stair") {
      // Build cantilevered brushed metal stair steps
      const stepCount = 14;
      const [sx, sy, sz] = el.size;
      const [cx, cy, cz] = el.worldCenter;
      const baseX = cx - sx / 2;
      const baseY = cy - sy / 2;
      for (let i = 0; i < stepCount; i += 1) {
        const treadGeo = new THREE.BoxGeometry(sx / stepCount + 0.05, 0.08, sz);
        geometries.push(treadGeo);
        const tread = new THREE.Mesh(treadGeo, mat);
        tread.position.set(
          baseX + ((i + 0.5) * sx) / stepCount,
          baseY + ((i + 0.5) * sy) / stepCount,
          cz
        );
        tread.castShadow = true;
        tread.receiveShadow = true;
        tread.userData = {
          guid: el.guid,
          layer: el.layer,
          storey: el.storey,
          baseColor: mat.color.getHex(),
          baseOpacity: mat.opacity,
          baseTransparent: mat.transparent,
        };
        rootGroup.add(tread);
        meshList.push(tread);

        const edges = new THREE.EdgesGeometry(treadGeo, 25);
        geometries.push(edges);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0xd0d7e2,
          transparent: true,
          opacity: 0.25,
          clippingPlanes,
        });
        materials.push(lineMat);
        const line = new THREE.LineSegments(edges, lineMat);
        line.position.copy(tread.position);
        line.userData = { layer: el.layer };
        rootGroup.add(line);
        edgeLines.push(line);
      }
    } else {
      const geo = new THREE.BoxGeometry(el.size[0], el.size[1], el.size[2]);
      geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(el.worldCenter[0], el.worldCenter[1], el.worldCenter[2]);
      mesh.castShadow = el.layer !== "openings";
      mesh.receiveShadow = true;
      mesh.userData = {
        guid: el.guid,
        layer: el.layer,
        storey: el.storey,
        baseColor: mat.color.getHex(),
        baseOpacity: mat.opacity,
        baseTransparent: mat.transparent,
      };
      rootGroup.add(mesh);
      meshList.push(mesh);

      const edges = new THREE.EdgesGeometry(geo, 22);
      geometries.push(edges);
      const lineMat = new THREE.LineBasicMaterial({
        color: el.layer === "openings" ? 0x38bdf8 : 0xcbd5e1,
        transparent: true,
        opacity: el.layer === "openings" ? 0.55 : 0.28,
        clippingPlanes,
      });
      materials.push(lineMat);
      const line = new THREE.LineSegments(edges, lineMat);
      line.position.copy(mesh.position);
      line.userData = { layer: el.layer };
      rootGroup.add(line);
      edgeLines.push(line);
    }

    elementMeshes.set(el.guid, meshList);
  }

  // Structural Axis Grid A~D / 1~4
  const gridGroup = new THREE.Group();
  gridGroup.name = "AxisGrid";
  const axisMat = new THREE.LineBasicMaterial({
    color: 0xe2a84b,
    transparent: true,
    opacity: 0.45,
  });
  materials.push(axisMat);

  GRID_AXES.xCoords.forEach((x, idx) => {
    const pts = [new THREE.Vector3(x, 0.02, -6.2), new THREE.Vector3(x, 0.02, 6.2)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    geometries.push(geo);
    gridGroup.add(new THREE.Line(geo, axisMat));

    const label = makeAxisLabelSprite(GRID_AXES.xLabels[idx], "#E2A84B");
    label.position.set(x, 0.15, -6.8);
    gridGroup.add(label);
  });

  GRID_AXES.zCoords.forEach((z, idx) => {
    const pts = [new THREE.Vector3(-8.2, 0.02, z), new THREE.Vector3(8.2, 0.02, z)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    geometries.push(geo);
    gridGroup.add(new THREE.Line(geo, axisMat));

    const label = makeAxisLabelSprite(GRID_AXES.zLabels[idx], "#38BDF8");
    label.position.set(-8.8, 0.15, z);
    gridGroup.add(label);
  });

  rootGroup.add(gridGroup);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { rootGroup, elementMeshes, edgeLines, gridGroup, dispose };
}

export function applyVisualModes(
  handles: BuiltSceneHandles,
  options: {
    layers: Record<LayerKey, boolean>;
    selectedGuid: string | null;
    wireframe: boolean;
    xray: boolean;
  }
): void {
  handles.gridGroup.visible = options.layers.site;

  handles.edgeLines.forEach((line) => {
    const layer = line.userData.layer as LayerKey;
    line.visible = options.wireframe && options.layers[layer];
  });

  handles.elementMeshes.forEach((meshes, guid) => {
    const isSelected = options.selectedGuid === guid;
    meshes.forEach((mesh) => {
      const layer = mesh.userData.layer as LayerKey;
      mesh.visible = options.layers[layer];

      const mat = mesh.material as THREE.MeshStandardMaterial;
      const baseColor = mesh.userData.baseColor as number;
      const baseOpacity = mesh.userData.baseOpacity as number;
      const baseTransparent = mesh.userData.baseTransparent as boolean;

      if (isSelected) {
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x0c4a6e);
        mat.emissiveIntensity = 0.75;
      } else {
        mat.color.setHex(baseColor);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }

      if (options.xray && !isSelected) {
        mat.transparent = true;
        mat.opacity = layer === "openings" ? 0.18 : 0.24;
        mat.depthWrite = false;
      } else {
        mat.transparent = baseTransparent;
        mat.opacity = baseOpacity;
        mat.depthWrite = !baseTransparent;
      }
      mat.needsUpdate = true;
    });
  });
}
