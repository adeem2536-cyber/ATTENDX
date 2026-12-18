import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function detectSoftwareGl(): boolean {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

const _pointer = new THREE.Vector2(0, 0);

export function PrismHeroCanvas({ className = '' }: { className?: string }) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = container.clientWidth || 420;
    const height = container.clientHeight || 360;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.6, 6.2);

    // 3-point balanced studio lighting (warm key, cool hemisphere fill, violet rim)
    const hemi = new THREE.HemisphereLight(0x88b4ff, 0x0b1224, 0.75);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.4);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 2.0);
    rimLight.position.set(-4.5, 2, -4);
    scene.add(rimLight);
    const blueFill = new THREE.PointLight(0x3b82f6, 3.2, 16);
    blueFill.position.set(2.8, -1.2, 2.5);
    scene.add(blueFill);

    // Composite multi-part institutional prism emblem (8 distinct parts)
    const assembly = new THREE.Group();
    scene.add(assembly);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // 1. Inner optical crystal core (octahedron)
    const coreGeo = new THREE.OctahedronGeometry(0.95, 0);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b82f6,
      metalness: 0.1,
      roughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.85,
      transparent: true,
      opacity: isSoftwareGl ? 0.72 : 1,
      ior: 1.75,
      thickness: 1.1,
      clearcoat: 1.0,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.45,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    assembly.add(coreMesh);
    geometries.push(coreGeo);
    materials.push(coreMat);

    // 2. Faceted titanium inner cage (wireframe shell)
    const cageGeo = new THREE.OctahedronGeometry(1.12, 0);
    const cageMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5ff,
      metalness: 0.92,
      roughness: 0.22,
      wireframe: true,
    });
    const cageMesh = new THREE.Mesh(cageGeo, cageMat);
    assembly.add(cageMesh);
    geometries.push(cageGeo);
    materials.push(cageMat);

    // 3. Primary cobalt meridian ring
    const ring1Geo = new THREE.TorusGeometry(1.55, 0.045, 20, 80);
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      metalness: 0.88,
      roughness: 0.2,
      emissive: 0x1e40af,
      emissiveIntensity: 0.35,
    });
    const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1.rotation.x = Math.PI * 0.36;
    ring1.rotation.y = Math.PI * 0.18;
    assembly.add(ring1);
    geometries.push(ring1Geo);
    materials.push(ring1Mat);

    // 4. Secondary violet gyroscope ring
    const ring2Geo = new THREE.TorusGeometry(1.88, 0.028, 16, 96);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: 0xa78bfa,
      metalness: 0.85,
      roughness: 0.26,
      emissive: 0x5b21b6,
      emissiveIntensity: 0.4,
    });
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.x = -Math.PI * 0.28;
    ring2.rotation.z = Math.PI * 0.22;
    assembly.add(ring2);
    geometries.push(ring2Geo);
    materials.push(ring2Mat);

    // 5. Outer brushed slate precision bezel
    const outerGeo = new THREE.TorusGeometry(2.15, 0.014, 12, 96);
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.9,
      roughness: 0.42,
    });
    const outerRing = new THREE.Mesh(outerGeo, outerMat);
    outerRing.rotation.x = Math.PI * 0.5;
    outerRing.position.y = -0.15;
    assembly.add(outerRing);
    geometries.push(outerGeo);
    materials.push(outerMat);

    // 6. Instanced orbiting campus nodes
    const nodeGeo = new THREE.BoxGeometry(0.085, 0.085, 0.085);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.78,
      roughness: 0.25,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.55,
    });
    const nodeCount = 6;
    const nodes: THREE.Mesh[] = [];
    for (let i = 0; i < nodeCount; i++) {
      const m = new THREE.Mesh(nodeGeo, nodeMat);
      const angle = (i / nodeCount) * Math.PI * 2;
      m.position.set(Math.cos(angle) * 1.55, Math.sin(angle * 2) * 0.35, Math.sin(angle) * 1.55);
      m.rotation.set(angle, angle * 0.5, 0);
      assembly.add(m);
      nodes.push(m);
    }
    geometries.push(nodeGeo);
    materials.push(nodeMat);

    // 7. Ground contact shadow pedestal disc
    const baseGeo = new THREE.CylinderGeometry(1.05, 1.35, 0.08, 48);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.75,
      roughness: 0.38,
      transparent: true,
      opacity: 0.7,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -1.65;
    scene.add(base);
    geometries.push(baseGeo);
    materials.push(baseMat);

    // 8. Top accent capstone ring on pedestal
    const capGeo = new THREE.TorusGeometry(1.06, 0.018, 12, 64);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      metalness: 0.9,
      roughness: 0.18,
      emissive: 0x2563eb,
      emissiveIntensity: 0.5,
    });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.rotation.x = Math.PI * 0.5;
    cap.position.y = -1.61;
    scene.add(cap);
    geometries.push(capGeo);
    materials.push(capMat);

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _pointer.y = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    };
    window.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      const w = container.clientWidth || 420;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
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
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      const targetRotY = t * 0.25 + _pointer.x * 0.35;
      const targetRotX = _pointer.y * 0.18;
      assembly.rotation.y = THREE.MathUtils.damp(assembly.rotation.y, targetRotY, 3.2, dt);
      assembly.rotation.x = THREE.MathUtils.damp(assembly.rotation.x, targetRotX, 3.2, dt);
      assembly.position.y = Math.sin(t * 1.1) * 0.09;

      ring1.rotation.z = t * 0.32;
      ring2.rotation.y = -t * 0.26;
      outerRing.rotation.z = t * 0.08;
      coreMesh.rotation.y = -t * 0.4;
      cageMesh.rotation.y = t * 0.18;

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className={`w-full h-full ${className}`} aria-hidden="true" />;
}
