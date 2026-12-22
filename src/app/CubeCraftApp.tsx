import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { playGameBounce, playGameEat } from '../os/sound';

type BlockId = 'grass' | 'dirt' | 'stone' | 'wood' | 'planks' | 'leaves' | 'brick' | 'sand' | 'glass';

const BLOCKS: Array<{ id: BlockId; label: string; color: string }> = [
  { id: 'grass', label: 'Herbe', color: '#5fa835' },
  { id: 'dirt', label: 'Terre', color: '#8a5a32' },
  { id: 'stone', label: 'Pierre', color: '#8b8f94' },
  { id: 'planks', label: 'Planches', color: '#c49a5c' },
  { id: 'wood', label: 'Tronc', color: '#6b472a' },
  { id: 'leaves', label: 'Feuilles', color: '#3b8026' },
  { id: 'brick', label: 'Brique', color: '#a84432' },
  { id: 'sand', label: 'Sable', color: '#dfd094' },
  { id: 'glass', label: 'Verre', color: '#a8e0f5' },
];

const WORLD_SAVE_KEY = 'xp_cubecraft_world_v1';
const _raycaster = new THREE.Raycaster();
const _center = new THREE.Vector2(0, 0);
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function makePixelTexture(
  baseHex: string,
  accentHex: string,
  variant: 'noise' | 'grassSide' | 'planks' | 'brick' | 'wood' | 'glass'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 16, 16);

  if (variant === 'grassSide') {
    ctx.fillStyle = '#5fa835';
    ctx.fillRect(0, 0, 16, 5);
    ctx.fillStyle = '#4a8a26';
    for (let x = 0; x < 16; x += 2) {
      const h = 4 + ((x * 3) % 4);
      ctx.fillRect(x, 0, 2, h);
    }
    ctx.fillStyle = accentHex;
    for (let i = 0; i < 24; i++) {
      ctx.fillRect((i * 7) % 16, 6 + ((i * 5) % 10), 1, 1);
    }
  } else if (variant === 'planks') {
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 4, 16, 1);
    ctx.fillRect(0, 9, 16, 1);
    ctx.fillRect(0, 14, 16, 1);
    ctx.fillRect(8, 0, 1, 4);
    ctx.fillRect(3, 5, 1, 4);
    ctx.fillRect(12, 10, 1, 4);
  } else if (variant === 'brick') {
    ctx.fillStyle = '#d4c9ba';
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 5, 16, 1);
    ctx.fillRect(0, 10, 16, 1);
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(0, 0, 1, 5);
    ctx.fillRect(8, 0, 1, 5);
    ctx.fillRect(4, 5, 1, 5);
    ctx.fillRect(12, 5, 1, 5);
    ctx.fillRect(0, 10, 1, 5);
    ctx.fillRect(8, 10, 1, 5);
  } else if (variant === 'wood') {
    ctx.fillStyle = accentHex;
    for (let x = 0; x < 16; x += 3) {
      ctx.fillRect(x, 0, 1, 16);
    }
  } else if (variant === 'glass') {
    ctx.fillStyle = '#d9f4ff';
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillRect(15, 0, 1, 16);
    ctx.fillRect(3, 3, 3, 1);
    ctx.fillRect(2, 4, 2, 1);
    ctx.fillRect(10, 11, 3, 1);
  } else {
    ctx.fillStyle = accentHex;
    for (let i = 0; i < 42; i++) {
      ctx.fillRect((i * 11 + 3) % 16, (i * 7 + 5) % 16, (i % 2) + 1, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

function keyOf(x: number, y: number, z: number) {
  return `${x},${y},${z}`;
}

function buildDefaultWorld(): Record<string, BlockId> {
  const map: Record<string, BlockId> = {};
  const radius = 10;
  for (let x = -radius; x <= radius; x++) {
    for (let z = -radius; z <= radius; z++) {
      const h = Math.round(
        Math.sin(x * 0.35) * Math.cos(z * 0.35) * 1.6 +
          Math.sin((x + z) * 0.2) * 0.8
      );
      const topY = Math.max(0, h + 1);
      map[keyOf(x, 0, z)] = 'stone';
      for (let y = 1; y < topY; y++) {
        map[keyOf(x, y, z)] = 'dirt';
      }
      map[keyOf(x, topY, z)] = x > 5 && z > 4 ? 'sand' : 'grass';
    }
  }

  // Starter little oak cabin frame
  const treeSpots: Array<[number, number]> = [
    [-6, -5],
    [4, -6],
    [-7, 6],
  ];
  for (const [tx, tz] of treeSpots) {
    let groundY = 1;
    for (let y = 5; y >= 0; y--) {
      if (map[keyOf(tx, y, tz)]) {
        groundY = y;
        break;
      }
    }
    for (let y = 1; y <= 3; y++) {
      map[keyOf(tx, groundY + y, tz)] = 'wood';
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        map[keyOf(tx + dx, groundY + 4, tz + dz)] = 'leaves';
        if (Math.abs(dx) + Math.abs(dz) <= 1) {
          map[keyOf(tx + dx, groundY + 5, tz + dz)] = 'leaves';
        }
      }
    }
  }

  return map;
}

export function CubeCraftApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<BlockId>('grass');
  const modeRef = useRef<'break' | 'place'>('place');
  const [selected, setSelected] = useState<BlockId>('grass');
  const [actionMode, setActionMode] = useState<'break' | 'place'>('place');
  const [blockCount, setBlockCount] = useState(0);
  const [savedNotice, setSavedNotice] = useState('');
  const apiRef = useRef<{ resetWorld: () => void; saveWorld: () => void; act: (mode: 'break' | 'place') => void } | null>(null);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    modeRef.current = actionMode;
  }, [actionMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#86c8ff');
    scene.fog = new THREE.Fog('#9fd5ff', 18, 48);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm sun + cool sky/ground fill
    const hemi = new THREE.HemisphereLight('#d4ecff', '#5d7a3c', 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff4d6', 1.35);
    sun.position.set(16, 26, 14);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 100);
    camera.position.set(0, 6.2, 9.5);
    camera.rotation.order = 'YXZ';
    let yaw = 0;
    let pitch = -0.32;
    camera.rotation.set(pitch, yaw, 0);

    // Block textures & materials
    const textures: THREE.Texture[] = [];
    const registerTex = (t: THREE.CanvasTexture) => {
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      textures.push(t);
      return t;
    };

    const grassTop = registerTex(makePixelTexture('#5fa835', '#76c449', 'noise'));
    const grassSide = registerTex(makePixelTexture('#8a5a32', '#6e4524', 'grassSide'));
    const dirtTex = registerTex(makePixelTexture('#8a5a32', '#6e4524', 'noise'));
    const stoneTex = registerTex(makePixelTexture('#8b8f94', '#70747a', 'noise'));
    const plankTex = registerTex(makePixelTexture('#c49a5c', '#8f6b36', 'planks'));
    const woodTex = registerTex(makePixelTexture('#6b472a', '#4a2f1a', 'wood'));
    const leafTex = registerTex(makePixelTexture('#3b8026', '#2a5f1a', 'noise'));
    const brickTex = registerTex(makePixelTexture('#a84432', '#823123', 'brick'));
    const sandTex = registerTex(makePixelTexture('#dfd094', '#c9b775', 'noise'));
    const glassTex = registerTex(makePixelTexture('#a8e0f5', '#ffffff', 'glass'));

    const materials: Record<BlockId, THREE.Material | THREE.Material[]> = {
      grass: [
        new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.9 }),
        new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.9 }),
        new THREE.MeshStandardMaterial({ map: grassTop, roughness: 0.9 }),
        new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.95 }),
        new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.9 }),
        new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.9 }),
      ],
      dirt: new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.95 }),
      stone: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.85 }),
      planks: new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.8 }),
      wood: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.9 }),
      leaves: new THREE.MeshStandardMaterial({ map: leafTex, roughness: 0.95 }),
      brick: new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88 }),
      sand: new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.96 }),
      glass: new THREE.MeshStandardMaterial({
        map: glassTex,
        transparent: true,
        opacity: 0.65,
        roughness: 0.15,
        depthWrite: false,
      }),
    };

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    // Blocky floating clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, opacity: 0.85, transparent: true });
    const cloudGroup = new THREE.Group();
    const cloudPositions = [
      [-10, 14, -12], [6, 15, -8], [14, 14, 6], [-12, 16, 10],
    ];
    for (const [cx, cy, cz] of cloudPositions) {
      const m = new THREE.Mesh(boxGeo, cloudMat);
      m.position.set(cx, cy, cz);
      m.scale.set(5 + Math.random() * 2, 0.9, 3 + Math.random() * 2);
      cloudGroup.add(m);
    }
    scene.add(cloudGroup);

    // Selection wireframe cube
    const highlightGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
    const highlightMesh = new THREE.LineSegments(
      highlightGeo,
      new THREE.LineBasicMaterial({ color: '#111111' })
    );
    highlightMesh.visible = false;
    scene.add(highlightMesh);

    const worldData: Record<string, BlockId> = (() => {
      try {
        const raw = localStorage.getItem(WORLD_SAVE_KEY);
        if (raw) return JSON.parse(raw) as Record<string, BlockId>;
      } catch {
        // ignore
      }
      return buildDefaultWorld();
    })();

    const meshMap = new Map<string, THREE.Mesh>();
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const addMesh = (x: number, y: number, z: number, type: BlockId) => {
      const k = keyOf(x, y, z);
      const existing = meshMap.get(k);
      if (existing) {
        worldGroup.remove(existing);
        meshMap.delete(k);
      }
      const m = new THREE.Mesh(boxGeo, materials[type]);
      m.position.set(x, y, z);
      m.userData = { bx: x, by: y, bz: z };
      worldGroup.add(m);
      meshMap.set(k, m);
    };

    const rebuildWorld = () => {
      worldGroup.clear();
      meshMap.clear();
      for (const [k, type] of Object.entries(worldData)) {
        const [x, y, z] = k.split(',').map(Number);
        addMesh(x, y, z, type);
      }
      setBlockCount(meshMap.size);
    };

    rebuildWorld();

    const saveWorld = () => {
      try {
        localStorage.setItem(WORLD_SAVE_KEY, JSON.stringify(worldData));
        setSavedNotice('Monde sauvegardé');
        window.setTimeout(() => setSavedNotice(''), 2000);
      } catch {
        // ignore
      }
    };

    const performAction = (kind: 'break' | 'place') => {
      _raycaster.setFromCamera(_center, camera);
      const hits = _raycaster.intersectObjects(Array.from(meshMap.values()), false);
      if (!hits.length || hits[0].distance > 11) return;
      const hit = hits[0];
      const { bx, by, bz } = hit.object.userData as { bx: number; by: number; bz: number };
      if (kind === 'break') {
        const k = keyOf(bx, by, bz);
        if (by <= 0) return; // keep bedrock floor
        delete worldData[k];
        const m = meshMap.get(k);
        if (m) {
          worldGroup.remove(m);
          meshMap.delete(k);
        }
        setBlockCount(meshMap.size);
        playGameBounce();
      } else if (hit.face) {
        const nx = bx + Math.round(hit.face.normal.x);
        const ny = by + Math.round(hit.face.normal.y);
        const nz = bz + Math.round(hit.face.normal.z);
        if (ny < 0 || ny > 18) return;
        worldData[keyOf(nx, ny, nz)] = selectedRef.current;
        addMesh(nx, ny, nz, selectedRef.current);
        setBlockCount(meshMap.size);
        playGameEat();
      }
    };

    apiRef.current = {
      resetWorld: () => {
        Object.keys(worldData).forEach((k) => delete worldData[k]);
        Object.assign(worldData, buildDefaultWorld());
        rebuildWorld();
        saveWorld();
      },
      saveWorld,
      act: performAction,
    };

    // Controls: drag to look, click to act, keyboard WASD/ZQSD + Space/Shift
    const keys: Record<string, boolean> = {};
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.key >= '1' && e.key <= '9') {
        const b = BLOCKS[Number(e.key) - 1];
        if (b) setSelected(b.id);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw -= dx * 0.0055;
      pitch = Math.max(-1.4, Math.min(1.4, pitch - dy * 0.0055));
      camera.rotation.set(pitch, yaw, 0);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragging && !moved) {
        if (e.button === 2) performAction('place');
        else performAction(modeRef.current);
      }
      dragging = false;
    };
    const onContext = (e: MouseEvent) => e.preventDefault();

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('contextmenu', onContext);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const resizeObserver = new ResizeObserver(() => {
      const nw = container.clientWidth;
      const nh = container.clientHeight;
      if (nw > 0 && nh > 0) {
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const speed = 6.5 * dt;
      camera.getWorldDirection(_forward);
      _forward.y = 0;
      if (_forward.lengthSq() > 0) _forward.normalize();
      _right.crossVectors(_forward, _up).normalize();

      if (keys['KeyW'] || keys['KeyZ'] || keys['ArrowUp']) camera.position.addScaledVector(_forward, speed);
      if (keys['KeyS'] || keys['ArrowDown']) camera.position.addScaledVector(_forward, -speed);
      if (keys['KeyA'] || keys['KeyQ'] || keys['ArrowLeft']) camera.position.addScaledVector(_right, -speed);
      if (keys['KeyD'] || keys['ArrowRight']) camera.position.addScaledVector(_right, speed);
      if (keys['Space']) camera.position.y = Math.min(20, camera.position.y + speed);
      if (keys['ShiftLeft'] || keys['ShiftRight']) camera.position.y = Math.max(2, camera.position.y - speed);

      cloudGroup.position.x = ((now * 0.0005) % 40) - 20;

      // Update crosshair target highlight
      _raycaster.setFromCamera(_center, camera);
      const hits = _raycaster.intersectObjects(Array.from(meshMap.values()), false);
      if (hits.length && hits[0].distance <= 11) {
        const { bx, by, bz } = hits[0].object.userData as { bx: number; by: number; bz: number };
        highlightMesh.position.set(bx, by, bz);
        highlightMesh.visible = true;
      } else {
        highlightMesh.visible = false;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    if (!isSoftwareGl) renderer.compile(scene, camera);
    tick();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('contextmenu', onContext);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      boxGeo.dispose();
      highlightGeo.dispose();
      textures.forEach((t) => t.dispose());
      cloudMat.dispose();
      renderer.dispose();
      if (container.contains(dom)) container.removeChild(dom);
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#86c8ff] select-none">
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="h-full w-full cursor-crosshair touch-none" />

      {/* Center Crosshair */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2"
      >
        <div className="absolute top-1/2 left-0 h-[2px] w-full -translate-y-1/2 bg-white/90 shadow" />
        <div className="absolute top-0 left-1/2 h-full w-[2px] -translate-x-1/2 bg-white/90 shadow" />
      </div>

      {/* Minimal Top-Left Info */}
      <div className="pointer-events-none absolute top-2 left-2 rounded bg-[#0f172a]/75 px-2.5 py-1 text-[11px] text-white">
        <span className="font-bold">CubeCraft XP</span>
        <span className="mx-1.5 opacity-60">·</span>
        <span className="tabular-nums">{blockCount} blocs</span>
        {savedNotice && <span className="ml-2 text-[#86efac]">{savedNotice}</span>}
      </div>

      {/* Compact Top-Right Actions */}
      <div className="absolute top-2 right-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => apiRef.current?.saveWorld()}
          className="rounded bg-[#0f172a]/80 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0f172a]"
        >
          Sauvegarder
        </button>
        <button
          type="button"
          onClick={() => apiRef.current?.resetWorld()}
          className="rounded bg-[#0f172a]/80 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0f172a]"
        >
          Nouveau monde
        </button>
      </div>

      {/* Unified Bottom Hotbar Dock (solid/rgba surface, no backdrop-blur over WebGL) */}
      <div className="absolute bottom-2.5 left-1/2 flex max-w-[96%] -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="flex items-center gap-1.5 rounded bg-[#0f172a]/80 px-2 py-1 text-[11px] text-white">
          <button
            type="button"
            onClick={() => setActionMode('place')}
            className={`rounded px-2 py-0.5 font-medium ${actionMode === 'place' ? 'bg-[#22c55e] text-[#052e16]' : 'hover:bg-white/15'}`}
          >
            Poser
          </button>
          <button
            type="button"
            onClick={() => setActionMode('break')}
            className={`rounded px-2 py-0.5 font-medium ${actionMode === 'break' ? 'bg-[#ef4444] text-white' : 'hover:bg-white/15'}`}
          >
            Casser
          </button>
          <span className="hidden opacity-75 sm:inline">· Glisser : tourner · ZQSD/WASD + Espace</span>
        </div>

        <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded border border-white/25 bg-[#0f172a]/85 p-1">
          {BLOCKS.map((b, idx) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelected(b.id)}
              title={`${idx + 1}. ${b.label}`}
              className={`flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded border text-[9px] text-white transition-transform ${
                selected === b.id
                  ? 'scale-105 border-white bg-white/20 font-bold'
                  : 'border-white/20 hover:bg-white/10'
              }`}
            >
              <span
                className="h-5 w-5 rounded-[2px] border border-black/40"
                style={{ backgroundColor: b.color }}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
