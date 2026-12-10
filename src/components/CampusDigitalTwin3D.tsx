import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Maximize2,
  Moon,
  Radio,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CAMPUS_ZONES, type CampusZone, type ItemReport } from '../types/detective';
import { soundFx } from '../lib/soundFx';

interface CampusDigitalTwin3DProps {
  items: ItemReport[];
  selectedZone: string | null;
  onSelectZone: (zoneName: string | null) => void;
  onSelectItem: (item: ItemReport) => void;
}

type LightingPreset = 'day' | 'dusk' | 'night' | 'cyber';

interface CameraViewpoint {
  name: string;
  pos: [number, number, number];
  target: [number, number, number];
}

const VIEWPOINTS: CameraViewpoint[] = [
  { name: 'Campus Quad', pos: [0, 80, 110], target: [0, 0, 0] },
  { name: 'Library Quad', pos: [-55, 35, -10], target: [-36, 0, -34] },
  { name: 'Student Union', pos: [20, 32, 45], target: [6, 0, 4] },
  { name: 'STEM Complex', pos: [75, 45, 0], target: [42, 0, -28] },
  { name: 'Eye Level', pos: [0, 8, 35], target: [0, 5, 0] },
];

export function CampusDigitalTwin3D({
  items,
  selectedZone,
  onSelectZone,
  onSelectItem,
}: CampusDigitalTwin3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [lighting, setLighting] = useState<LightingPreset>('day');
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [radarActive, setRadarActive] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  // References for animation and scene control
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const targetCamPos = useRef(new THREE.Vector3(0, 80, 110));
  const targetCamLook = useRef(new THREE.Vector3(0, 0, 0));
  const isTransitioningCamera = useRef(false);

  // Lighting rigs ref to dynamically switch themes
  const lightsRef = useRef<{
    dirLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    ambientLight: THREE.AmbientLight;
  } | null>(null);

  // Interactive meshes
  const zoneMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const itemPinsRef = useRef<Array<{ mesh: THREE.Group; item: ItemReport; baseHeight: number }>>([]);
  const radarRingsRef = useRef<THREE.Mesh[]>([]);

  // 1. Initialize Three.js Scene, Renderer & PBR Environment
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL as mandated by Three.js skill
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color('#0f172a');
    scene.fog = new THREE.FogExp2('#0f172a', 0.0055);

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 500);
    camera.position.set(0, 80, 110);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    container.appendChild(renderer.domElement);

    // Procedural RoomEnvironment map for metallic and architectural glass reflection
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Orbit Controls with damping
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.05; // Prevent camera sinking under floor
    controls.minDistance = 15;
    controls.maxDistance = 220;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    controls.addEventListener('start', () => {
      isTransitioningCamera.current = false;
    });

    // Studio Lighting Rig
    const dirLight = new THREE.DirectionalLight('#fff1e0', 2.2);
    dirLight.position.set(65, 95, 50);
    dirLight.castShadow = !isSoftwareGl;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 280;
    const d = 80;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    scene.add(dirLight);

    const hemiLight = new THREE.HemisphereLight('#93c5fd', '#1e293b', 1.0);
    scene.add(hemiLight);

    const ambientLight = new THREE.AmbientLight('#ffffff', 0.4);
    scene.add(ambientLight);

    lightsRef.current = { dirLight, hemiLight, ambientLight };

    // ========================================================================
    // Procedural Campus Ground, Pathways & Green Terraces
    // ========================================================================
    const groundGroup = new THREE.Group();
    scene.add(groundGroup);

    // Base campus perimeter floor
    const baseGeo = new THREE.PlaneGeometry(260, 260);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#090d16',
      roughness: 0.9,
      metalness: 0.1,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.rotation.x = -Math.PI / 2;
    baseMesh.receiveShadow = !isSoftwareGl;
    groundGroup.add(baseMesh);

    // Main Quad manicured lawn
    const lawnGeo = new THREE.PlaneGeometry(160, 160);
    const lawnMat = new THREE.MeshStandardMaterial({
      color: '#1b382b',
      roughness: 0.85,
      metalness: 0.05,
    });
    const lawnMesh = new THREE.Mesh(lawnGeo, lawnMat);
    lawnMesh.rotation.x = -Math.PI / 2;
    lawnMesh.position.y = 0.04;
    lawnMesh.receiveShadow = !isSoftwareGl;
    groundGroup.add(lawnMesh);

    // Cobblestone Plaza & Walkways
    const walkwayMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.65,
      metalness: 0.2,
    });

    const walkwayCoords = [
      { w: 140, d: 8, x: 0, z: 0 },
      { w: 8, d: 140, x: 0, z: 0 },
      { w: 90, d: 6, x: -25, z: 25, rot: Math.PI / 4 },
      { w: 90, d: 6, x: 25, z: -25, rot: Math.PI / 4 },
    ];
    walkwayCoords.forEach((p) => {
      const wGeo = new THREE.PlaneGeometry(p.w, p.d);
      const wMesh = new THREE.Mesh(wGeo, walkwayMat);
      wMesh.rotation.x = -Math.PI / 2;
      if (p.rot) wMesh.rotation.z = p.rot;
      wMesh.position.set(p.x, 0.08, p.z);
      wMesh.receiveShadow = !isSoftwareGl;
      groundGroup.add(wMesh);
    });

    // Central Memorial Obelisk & Fountain in Founders Courtyard
    const obeliskGroup = new THREE.Group();
    obeliskGroup.position.set(-12, 0, 28);
    const basinGeo = new THREE.CylinderGeometry(8, 8.5, 0.8, 24);
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.7 });
    const basin = new THREE.Mesh(basinGeo, stoneMat);
    basin.position.y = 0.4;
    basin.castShadow = !isSoftwareGl;
    obeliskGroup.add(basin);

    const waterGeo = new THREE.CylinderGeometry(7.2, 7.2, 0.1, 24);
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      roughness: 0.1,
      metalness: 0.9,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = 0.82;
    obeliskGroup.add(water);

    const pillarGeo = new THREE.CylinderGeometry(0.8, 1.4, 7, 4);
    const obeliskPillar = new THREE.Mesh(pillarGeo, stoneMat);
    obeliskPillar.position.y = 4.2;
    obeliskPillar.castShadow = !isSoftwareGl;
    obeliskGroup.add(obeliskPillar);
    scene.add(obeliskGroup);

    // Instanced Trees around quad perimeter
    const treeCount = 42;
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.45, 2.8, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.9 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);

    const crownGeo = new THREE.ConeGeometry(2.1, 4.2, 7);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.8 });
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

    const dummy = new THREE.Object3D();
    const treePositions: Array<[number, number]> = [];

    for (let i = 0; i < treeCount; i++) {
      const radius = 28 + Math.random() * 55;
      const angle = (i / treeCount) * Math.PI * 2 + (Math.random() * 0.2 - 0.1);
      const tx = Math.cos(angle) * radius;
      const tz = Math.sin(angle) * radius;
      treePositions.push([tx, tz]);

      const scale = 0.85 + Math.random() * 0.35;
      dummy.position.set(tx, 1.4 * scale, tz);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, (2.8 + 2.0) * scale, tz);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
    }

    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    scene.add(trunkInst);
    scene.add(crownInst);

    // ========================================================================
    // Composite 3–12 Part Architectural Campus Buildings (THREE.Group)
    // ========================================================================
    const zonesMap = new Map<string, THREE.Group>();

    CAMPUS_ZONES.forEach((zone) => {
      const bGroup = new THREE.Group();
      bGroup.position.set(zone.worldX, 0, zone.worldZ);

      // Part 1: Ground Plinth / Foundation
      const plinthGeo = new THREE.BoxGeometry(zone.footprintWidth + 2, 0.8, zone.footprintDepth + 2);
      const plinthMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 });
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = 0.4;
      plinth.receiveShadow = !isSoftwareGl;
      bGroup.add(plinth);

      // Part 2: Main Architectural Body
      const bodyGeo = new THREE.BoxGeometry(zone.footprintWidth, zone.buildingHeight, zone.footprintDepth);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: zone.colorHex,
        roughness: 0.45,
        metalness: 0.25,
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = zone.buildingHeight / 2 + 0.8;
      body.castShadow = !isSoftwareGl;
      body.receiveShadow = !isSoftwareGl;
      bGroup.add(body);

      // Part 3: Glass Curtain Windows
      const glassGeo = new THREE.BoxGeometry(zone.footprintWidth * 0.85, zone.buildingHeight * 0.7, zone.footprintDepth + 0.2);
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        roughness: 0.15,
        metalness: 0.8,
        transparent: true,
        opacity: 0.75,
      });
      const glass = new THREE.Mesh(glassGeo, glassMat);
      glass.position.y = zone.buildingHeight / 2 + 0.8;
      bGroup.add(glass);

      // Part 4: Stepped Cornice / Roof Trim
      const roofGeo = new THREE.BoxGeometry(zone.footprintWidth + 1.2, 1.2, zone.footprintDepth + 1.2);
      const roofMat = new THREE.MeshStandardMaterial({
        color: zone.accentColorHex,
        roughness: 0.35,
        metalness: 0.6,
      });
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = zone.buildingHeight + 1.4;
      roof.castShadow = !isSoftwareGl;
      bGroup.add(roof);

      // Part 5: Entrance Canopy / Portal
      const portalGeo = new THREE.BoxGeometry(7, 4, 3);
      const portalMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5 });
      const portal = new THREE.Mesh(portalGeo, portalMat);
      portal.position.set(0, 2.4, zone.footprintDepth / 2 + 1);
      portal.castShadow = !isSoftwareGl;
      bGroup.add(portal);

      // Part 6: Glowing Building ID Insignia Beacon
      const beaconGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.4, 16);
      const beaconMat = new THREE.MeshBasicMaterial({ color: zone.accentColorHex });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(0, zone.buildingHeight + 2.4, 0);
      bGroup.add(beacon);

      // Part 7: Contact Shadow Disk beneath building
      const shadowGeo = new THREE.PlaneGeometry(zone.footprintWidth + 10, zone.footprintDepth + 10);
      const shadowMat = new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.45,
      });
      const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.y = 0.05;
      bGroup.add(shadowMesh);

      // Tag for raycasting
      bGroup.userData = { isBuilding: true, zoneName: zone.name, zoneId: zone.id };

      scene.add(bGroup);
      zonesMap.set(zone.name, bGroup);
    });

    zoneMeshesRef.current = zonesMap;

    // Animated Sonar Radar Pulse Ring
    const radarGeo = new THREE.RingGeometry(0.5, 2.5, 32);
    const radarMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
    });
    const radarMesh = new THREE.Mesh(radarGeo, radarMat);
    radarMesh.rotation.x = -Math.PI / 2;
    radarMesh.position.y = 0.15;
    scene.add(radarMesh);
    radarRingsRef.current = [radarMesh];

    // ========================================================================
    // Raycasting & Pointer Interaction
    // ========================================================================
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handlePointerMove = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(scene.children, true);

      let hitItem: ItemReport | null = null;
      let hitZone: string | null = null;

      for (const hit of intersects) {
        let curr: THREE.Object3D | null = hit.object;
        while (curr && curr !== scene) {
          if (curr.userData?.isItemPin) {
            hitItem = curr.userData.item;
            break;
          }
          if (curr.userData?.isBuilding) {
            hitZone = curr.userData.zoneName;
            break;
          }
          curr = curr.parent;
        }
        if (hitItem || hitZone) break;
      }

      if (hitItem) {
        setHoveredLabel(`${hitItem.type === 'lost' ? 'LOST' : 'FOUND'}: ${hitItem.title}`);
        renderer.domElement.style.cursor = 'pointer';
      } else if (hitZone) {
        setHoveredLabel(hitZone);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredLabel(null);
        renderer.domElement.style.cursor = 'default';
      }
    };

    const handleClick = () => {
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(scene.children, true);

      for (const hit of intersects) {
        let curr: THREE.Object3D | null = hit.object;
        while (curr && curr !== scene) {
          if (curr.userData?.isItemPin) {
            soundFx.playSelectClick();
            onSelectItem(curr.userData.item);
            return;
          }
          if (curr.userData?.isBuilding) {
            soundFx.playSelectClick();
            const zName = curr.userData.zoneName;
            onSelectZone(zName);
            const zObj = CAMPUS_ZONES.find((z) => z.name === zName);
            if (zObj) {
              targetCamPos.current.set(zObj.worldX + 25, 28, zObj.worldZ + 35);
              targetCamLook.current.set(zObj.worldX, 6, zObj.worldZ);
              isTransitioningCamera.current = true;
            }
            return;
          }
          curr = curr.parent;
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('click', handleClick);

    // ========================================================================
    // Continuous Render & Kinetic Damping Loop
    // ========================================================================
    let frameId = 0;
    const timer = new THREE.Timer();
    let radarPulseRadius = 0;

    const tick = () => {
      timer.update();
      const delta = timer.getDelta();
      const elapsed = timer.getElapsed();

      // Camera smooth damping transition
      if (isTransitioningCamera.current) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.current.x, 3.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.current.y, 3.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.current.z, 3.5, delta);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, targetCamLook.current.x, 3.5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, targetCamLook.current.y, 3.5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, targetCamLook.current.z, 3.5, delta);

        if (camera.position.distanceTo(targetCamPos.current) < 0.8) {
          isTransitioningCamera.current = false;
        }
      }

      controls.update();

      // Animate Item Pins (floating sine-wave bob + rotation)
      itemPinsRef.current.forEach(({ mesh, baseHeight }, idx) => {
        mesh.position.y = baseHeight + Math.sin(elapsed * 2.5 + idx * 0.8) * 1.2;
        mesh.rotation.y += delta * 1.2;
      });

      // Animate Radar Sonar Ring
      if (radarRingsRef.current.length > 0) {
        const ring = radarRingsRef.current[0];
        radarPulseRadius += delta * 45;
        if (radarPulseRadius > 140) {
          radarPulseRadius = 0;
          if (soundEnabled) soundFx.playRadarPulse();
        }
        const s = Math.max(0.1, radarPulseRadius);
        ring.scale.set(s, s, 1);
        const op = Math.max(0, 0.65 * (1 - radarPulseRadius / 140));
        (ring.material as THREE.MeshBasicMaterial).opacity = op;
      }

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    };

    tick();

    // Resize Handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleClick);
      timer.dispose();
      controls.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onSelectItem, onSelectZone, soundEnabled]);

  // 2. Dynamic Update of 3D Item Pins when reports change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    // Clean up previous item pins
    itemPinsRef.current.forEach(({ mesh }) => {
      scene.remove(mesh);
    });
    itemPinsRef.current = [];

    const pinGeo = new THREE.ConeGeometry(1.4, 3.8, 16);
    pinGeo.rotateX(Math.PI); // Point downward

    const sphereGeo = new THREE.SphereGeometry(1.2, 16, 16);

    const lostMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      roughness: 0.25,
      metalness: 0.8,
      emissive: '#991b1b',
      emissiveIntensity: 0.4,
    });

    const foundMat = new THREE.MeshStandardMaterial({
      color: '#2563eb',
      roughness: 0.25,
      metalness: 0.8,
      emissive: '#1d4ed8',
      emissiveIntensity: 0.4,
    });

    const recoveredMat = new THREE.MeshStandardMaterial({
      color: '#16a34a',
      roughness: 0.25,
      metalness: 0.8,
      emissive: '#15803d',
      emissiveIntensity: 0.4,
    });

    items.forEach((item, idx) => {
      const zone = CAMPUS_ZONES.find((z) => z.name === item.locationZone) || CAMPUS_ZONES[1];
      const pinGroup = new THREE.Group();

      const mat =
        item.status === 'recovered'
          ? recoveredMat
          : item.type === 'lost'
            ? lostMat
            : foundMat;

      // Part A: Downward Pin Cone
      const cone = new THREE.Mesh(pinGeo, mat);
      cone.position.y = 1.9;
      pinGroup.add(cone);

      // Part B: Head Sphere
      const sphere = new THREE.Mesh(sphereGeo, mat);
      sphere.position.y = 4.2;
      pinGroup.add(sphere);

      // Part C: Ground target ring
      const groundRingGeo = new THREE.RingGeometry(0.8, 1.3, 16);
      const groundRingMat = new THREE.MeshBasicMaterial({
        color: item.type === 'lost' ? '#ef4444' : '#60a5fa',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.6,
      });
      const gRing = new THREE.Mesh(groundRingGeo, groundRingMat);
      gRing.rotation.x = -Math.PI / 2;
      gRing.position.y = -zone.buildingHeight - 2;
      pinGroup.add(gRing);

      // Calculate position above building roof
      const baseHeight = zone.buildingHeight + 4.5;
      const spreadX = (idx % 3 - 1) * 4.5;
      const spreadZ = (Math.floor(idx / 3) % 3 - 1) * 4.5;
      pinGroup.position.set(zone.worldX + spreadX, baseHeight, zone.worldZ + spreadZ);

      pinGroup.userData = { isItemPin: true, item };

      scene.add(pinGroup);
      itemPinsRef.current.push({ mesh: pinGroup, item, baseHeight });
    });
  }, [items]);

  // 3. Dynamic Lighting Preset Changes
  useEffect(() => {
    if (!lightsRef.current || !sceneRef.current) return;
    const { dirLight, hemiLight, ambientLight } = lightsRef.current;
    const scene = sceneRef.current;

    switch (lighting) {
      case 'day':
        scene.background = new THREE.Color('#0f172a');
        scene.fog = new THREE.FogExp2('#0f172a', 0.0055);
        dirLight.color.set('#fff1e0');
        dirLight.intensity = 2.2;
        dirLight.position.set(65, 95, 50);
        hemiLight.color.set('#93c5fd');
        hemiLight.groundColor.set('#1e293b');
        hemiLight.intensity = 1.0;
        ambientLight.intensity = 0.4;
        break;
      case 'dusk':
        scene.background = new THREE.Color('#1e1b4b');
        scene.fog = new THREE.FogExp2('#1e1b4b', 0.0065);
        dirLight.color.set('#f97316');
        dirLight.intensity = 2.6;
        dirLight.position.set(90, 30, 20);
        hemiLight.color.set('#c084fc');
        hemiLight.groundColor.set('#311042');
        hemiLight.intensity = 0.9;
        ambientLight.intensity = 0.3;
        break;
      case 'night':
        scene.background = new THREE.Color('#030712');
        scene.fog = new THREE.FogExp2('#030712', 0.008);
        dirLight.color.set('#38bdf8');
        dirLight.intensity = 0.6;
        dirLight.position.set(30, 70, 40);
        hemiLight.color.set('#1e3a8a');
        hemiLight.groundColor.set('#020617');
        hemiLight.intensity = 0.5;
        ambientLight.intensity = 0.15;
        break;
      case 'cyber':
        scene.background = new THREE.Color('#050510');
        scene.fog = new THREE.FogExp2('#050510', 0.009);
        dirLight.color.set('#06b6d4');
        dirLight.intensity = 1.8;
        hemiLight.color.set('#ec4899');
        hemiLight.groundColor.set('#1e1b4b');
        hemiLight.intensity = 1.2;
        ambientLight.intensity = 0.25;
        break;
    }
  }, [lighting]);

  // Viewpoint Navigation
  function handleGoToViewpoint(vp: CameraViewpoint) {
    targetCamPos.current.set(...vp.pos);
    targetCamLook.current.set(...vp.target);
    isTransitioningCamera.current = true;
    soundFx.playSelectClick();
  }

  function handleResetCamera() {
    handleGoToViewpoint(VIEWPOINTS[0]);
    onSelectZone(null);
  }

  return (
    <div className="relative w-full h-[580px] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-2xl select-none">
      {/* 3D WebGL Canvas Mount Container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top Left: Status & Hover Reticle */}
      <div className="absolute top-4 left-4 z-10 flex items-center gap-3 pointer-events-none">
        <div className="bg-slate-900/85 text-white px-3.5 py-1.5 rounded-lg border border-slate-700/60 shadow-lg flex items-center gap-2.5 text-xs font-mono">
          <Compass className="w-4 h-4 text-blue-400 shrink-0" />
          <span className="font-semibold tracking-wider text-slate-200">CAMPUS 3D TWIN</span>
          {hoveredLabel ? (
            <>
              <span className="text-slate-500">|</span>
              <span className="text-cyan-300 font-sans font-medium">{hoveredLabel}</span>
            </>
          ) : selectedZone ? (
            <>
              <span className="text-slate-500">|</span>
              <span className="text-blue-300 font-sans font-medium">{selectedZone}</span>
            </>
          ) : (
            <span className="text-slate-400 font-sans text-[11px] hidden sm:inline">
              Drag to Orbit · Scroll to Zoom · Click Building to Filter
            </span>
          )}
        </div>
      </div>

      {/* Top Right: Quick Actions */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={handleResetCamera}
          className="p-2 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg border border-slate-700/60 shadow transition-colors"
          title="Reset Camera View"
          aria-label="Reset Camera View"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          className="p-2 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg border border-slate-700/60 shadow transition-colors"
          title={soundEnabled ? 'Mute Sonar Audio' : 'Enable Sonar Audio'}
          aria-label={soundEnabled ? 'Mute Sonar Audio' : 'Enable Sonar Audio'}
        >
          {soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </div>

      {/* ======================================================================
          Ergonomic Collapsible Bottom Control Dock (Zero Viewport Occlusion)
          ====================================================================== */}
      <div
        className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[95%] max-w-4xl transition-transform duration-300 ease-out ${
          hudCollapsed ? 'translate-y-[calc(100%-36px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse / Expand Toggle Button */}
        <div className="flex justify-center mb-1">
          <button
            type="button"
            onClick={() => setHudCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-t-lg text-[11px] font-medium shadow-md transition-colors"
          >
            {hudCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{hudCollapsed ? 'Show 3D Controls' : 'Zen Viewport'}</span>
          </button>
        </div>

        {/* Unified Bottom Control Panel */}
        <div className="bg-slate-900/95 border border-slate-800 rounded-xl p-3 shadow-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Camera Viewpoints */}
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            <span className="text-slate-500 font-mono text-[10px] uppercase tracking-wider mr-1 hidden sm:inline">
              Cameras
            </span>
            {VIEWPOINTS.map((vp) => (
              <button
                key={vp.name}
                type="button"
                onClick={() => handleGoToViewpoint(vp)}
                className="px-2.5 py-1 text-slate-300 hover:text-white hover:bg-slate-800 rounded-md font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {vp.name}
              </button>
            ))}
          </div>

          {/* Lighting Mode & Sonar Toggle */}
          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-mono text-[10px] uppercase tracking-wider hidden md:inline">
              Environment
            </span>

            <div className="flex items-center bg-slate-800/80 rounded-lg p-0.5 border border-slate-700">
              <button
                type="button"
                onClick={() => setLighting('day')}
                className={`p-1.5 rounded-md transition-colors ${
                  lighting === 'day' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
                title="Sunlit Day"
                aria-label="Sunlit Day"
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLighting('dusk')}
                className={`p-1.5 rounded-md transition-colors ${
                  lighting === 'dusk' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
                title="Golden Dusk"
                aria-label="Golden Dusk"
              >
                <Sun className="w-3.5 h-3.5 text-amber-200" />
              </button>
              <button
                type="button"
                onClick={() => setLighting('night')}
                className={`p-1.5 rounded-md transition-colors ${
                  lighting === 'night' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
                title="Night Patrol"
                aria-label="Night Patrol"
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLighting('cyber')}
                className={`p-1.5 rounded-md transition-colors ${
                  lighting === 'cyber' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
                title="Cyber-Forensic"
                aria-label="Cyber-Forensic"
              >
                <Radio className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setRadarActive((prev) => !prev);
                if (radarRingsRef.current[0]) {
                  radarRingsRef.current[0].visible = !radarActive;
                }
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                radarActive ? 'bg-cyan-950/80 text-cyan-300 border border-cyan-800' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sonar Radar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
