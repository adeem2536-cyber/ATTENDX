import { useEffect, useRef, useState } from 'react';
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

interface AttendanceRing3DProps {
  percentage: number;
  threshold: number;
}

export function AttendanceRing3D({ percentage, threshold }: AttendanceRing3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const clamped = Math.max(0, Math.min(100, percentage));
  const isHealthy = clamped >= threshold;
  const isWarning = clamped >= threshold - 10 && clamped < threshold;

  const accentHex = isHealthy ? 0x10b981 : isWarning ? 0xf59e0b : 0xf43f5e;
  const accentCss = isHealthy
    ? 'text-emerald-500'
    : isWarning
      ? 'text-amber-500'
      : 'text-rose-500';
  const strokeHex = isHealthy ? '#10b981' : isWarning ? '#f59e0b' : '#f43f5e';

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
      setWebglFailed(true);
      return;
    }

    const size = Math.min(container.clientWidth || 230, container.clientHeight || 230, 260);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(size, size);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0, 5.2);

    const hemi = new THREE.HemisphereLight(0xc7d2fe, 0x0f172a, 0.85);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 4, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8b5cf6, 1.5);
    rim.position.set(-4, -2, -3);
    scene.add(rim);

    const group = new THREE.Group();
    scene.add(group);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // 1. Metallic backing track torus
    const trackGeo = new THREE.TorusGeometry(1.38, 0.16, 28, 96);
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.36,
    });
    group.add(new THREE.Mesh(trackGeo, trackMat));
    geometries.push(trackGeo);
    materials.push(trackMat);

    // 2. Progress arc torus
    const arcAngle = Math.max(0.08, (clamped / 100) * Math.PI * 2);
    const arcGeo = new THREE.TorusGeometry(1.38, 0.195, 28, 96, arcAngle);
    const arcMat = new THREE.MeshPhysicalMaterial({
      color: accentHex,
      metalness: 0.45,
      roughness: 0.18,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      emissive: accentHex,
      emissiveIntensity: 0.38,
    });
    const arcMesh = new THREE.Mesh(arcGeo, arcMat);
    arcMesh.rotation.z = Math.PI * 0.5 - arcAngle;
    group.add(arcMesh);
    geometries.push(arcGeo);
    materials.push(arcMat);

    // 3. Outer thin precision bezel
    const outerGeo = new THREE.TorusGeometry(1.68, 0.02, 16, 96);
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.92,
      roughness: 0.25,
    });
    group.add(new THREE.Mesh(outerGeo, outerMat));
    geometries.push(outerGeo);
    materials.push(outerMat);

    // 4. Inner bezel ring
    const innerGeo = new THREE.TorusGeometry(1.12, 0.018, 16, 80);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      metalness: 0.88,
      roughness: 0.2,
      emissive: 0x2563eb,
      emissiveIntensity: 0.3,
    });
    group.add(new THREE.Mesh(innerGeo, innerMat));
    geometries.push(innerGeo);
    materials.push(innerMat);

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
      const t = clock.getElapsedTime();
      group.rotation.y = Math.sin(t * 0.65) * 0.28;
      group.rotation.x = Math.cos(t * 0.45) * 0.14;
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [clamped, accentHex]);

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="relative flex items-center justify-center w-[230px] h-[230px] mx-auto select-none">
      {!webglFailed ? (
        <div ref={mountRef} className="w-[230px] h-[230px] flex items-center justify-center" />
      ) : (
        <svg className="w-[220px] h-[220px] -rotate-90" viewBox="0 0 220 220" aria-hidden="true">
          <circle cx="110" cy="110" r={radius} stroke="currentColor" strokeOpacity="0.18" strokeWidth="18" fill="none" />
          <circle
            cx="110"
            cy="110"
            r={radius}
            stroke={strokeHex}
            strokeWidth="18"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
      )}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`font-display text-4xl font-bold tabular-nums tracking-tight ${accentCss}`}>
          {clamped.toFixed(1)}%
        </span>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
          {isHealthy ? 'Meeting target' : isWarning ? 'Near threshold' : 'Below target'}
        </span>
      </div>
    </div>
  );
}
