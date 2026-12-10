import type {
  PropDecalSpec,
  WorldGodRaysSpec,
  WorldSignboardSpec,
} from "@mehan-studio/schema";
import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";

let cachedPainterlyLeafTex: THREE.CanvasTexture | null = null;

/**
 * Generates a tileable soft gouache brushstroke foliage texture so canopy clouds read
 * as warm hand-painted storybook foliage rather than smooth plastic or sharp low-poly facets.
 */
export function getPainterlyFoliageTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (cachedPainterlyLeafTex) return cachedPainterlyLeafTex;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#d8ded0";
  ctx.fillRect(0, 0, size, size);

  let state = 0x51a7f319;
  const rng = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let i = 0; i < 420; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 5 + rng() * 11;
    const ry = 3.5 + rng() * 7;
    const rot = rng() * Math.PI;
    const shade = Math.round(182 + rng() * 72);
    ctx.fillStyle = `rgba(${shade}, ${Math.min(255, shade + 6)}, ${Math.max(150, shade - 10)}, 0.42)`;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  cachedPainterlyLeafTex = tex;
  return tex;
}

/**
 * Creates a smooth painterly foliage canopy puff with **spherical radial vertex normals**.
 * Replacing faceted icosahedron normals with radial puff-center normals eliminates 100% of
 * jagged low-poly shading triangles while keeping organic storybook cloud silhouettes!
 */
export function createPainterlyFoliageGeometry(
  pool: DisposablePool,
  radius = 1.0,
): THREE.BufferGeometry {
  const geo = pool.track(new THREE.SphereGeometry(radius, 18, 14));
  const pos = geo.attributes.position!;
  const norm = geo.attributes.normal!;
  const tmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Gentle organic painterly lobe undulation
    const wobble =
      1 +
      0.095 * Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.8) +
      0.055 * Math.cos(y * 4.3 - z * 3.2);
    const nx = x * wobble * 1.07;
    const ny = y * wobble * 0.91;
    const nz = z * wobble * 1.04;
    pos.setXYZ(i, nx, ny, nz);

    // Spherical radial normal biased softly upward so crowns catch sunlit sky cleanly!
    tmp.set(nx, ny + radius * 0.24, nz).normalize();
    norm.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;
  return geo;
}

function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, "0")}`;
}

function createTextPlaqueTexture(
  options: {
    text: string;
    subtext?: string;
    bgHex?: number;
    textHex: number;
    borderHex?: number;
    widthPx?: number;
    heightPx?: number;
  },
  pool: DisposablePool,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const w = options.widthPx ?? 640;
  const h = options.heightPx ?? 200;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  if (options.bgHex !== undefined) {
    ctx.fillStyle = hexToCss(options.bgHex);
    ctx.fillRect(0, 0, w, h);

    // Subtle hand-painted horizontal timber/enamel grain lines
    ctx.fillStyle = "rgba(0,0,0,0.09)";
    for (let y = 8; y < h; y += 16) {
      ctx.fillRect(0, y, w, 2);
    }
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (let y = 12; y < h; y += 24) {
      ctx.fillRect(0, y, w, 2);
    }
  }

  if (options.borderHex !== undefined) {
    ctx.strokeStyle = hexToCss(options.borderHex);
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, w - 44, h - 44);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = hexToCss(options.textHex);

  const mainText = options.text.trim();
  const hasSub = Boolean(options.subtext && options.subtext.trim().length > 0);
  const baseFontSize = hasSub ? Math.round(h * 0.34) : Math.round(h * 0.44);
  ctx.font = `900 ${baseFontSize}px "Georgia", "Times New Roman", serif`;
  // Shrink to fit cleanly inside padding
  let fontSize = baseFontSize;
  while (fontSize > 22 && ctx.measureText(mainText).width > w - 68) {
    fontSize -= 4;
    ctx.font = `900 ${fontSize}px "Georgia", "Times New Roman", serif`;
  }

  // Crisp subtle drop shadow for outdoor readability
  ctx.shadowColor = "rgba(12, 16, 24, 0.55)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 3;
  ctx.fillText(mainText, w * 0.5, hasSub ? h * 0.4 : h * 0.52);

  if (hasSub && options.subtext) {
    const subSize = Math.max(18, Math.round(h * 0.19));
    ctx.font = `700 ${subSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.shadowBlur = 2;
    ctx.fillText(options.subtext.trim(), w * 0.5, h * 0.74);
  }

  const tex = pool.track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a diegetic SegmentZero-style 3D Signboard (`"SAND CREEK"`, `"GRADE 6%"`) with crisp
 * mipmapped canvas lettering and optional hanging timber frame or wrought-iron posts.
 */
export function buildDiegeticSignboard3D(
  spec: WorldSignboardSpec,
  pool: DisposablePool,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `signboard-${spec.id ?? "sign"}`;
  group.position.set(...spec.position);
  group.rotation.set(
    THREE.MathUtils.degToRad(spec.rotationDeg[0]),
    THREE.MathUtils.degToRad(spec.rotationDeg[1]),
    THREE.MathUtils.degToRad(spec.rotationDeg[2]),
  );

  const w = spec.widthM;
  const h = spec.heightM;
  const tex = createTextPlaqueTexture(
    {
      text: spec.text,
      subtext: spec.subtext,
      bgHex: spec.bgHex,
      textHex: spec.textHex,
      borderHex: spec.borderHex,
    },
    pool,
  );

  const woodMat = pool.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.bgHex).multiplyScalar(0.84),
      roughness: 0.78,
      metalness: 0.04,
    }),
  );
  const ironMat = pool.track(
    new THREE.MeshStandardMaterial({
      color: 0x262c36,
      roughness: 0.45,
      metalness: 0.68,
    }),
  );
  const faceMat = pool.track(
    new THREE.MeshStandardMaterial({
      map: tex,
      color: tex ? 0xffffff : spec.bgHex,
      roughness: 0.58,
      metalness: 0.04,
    }),
  );

  const boardGeo = pool.track(new THREE.BoxGeometry(w, h, 0.09));
  const board = new THREE.Mesh(boardGeo, [
    woodMat,
    woodMat,
    woodMat,
    woodMat,
    faceMat,
    faceMat,
  ]);
  board.castShadow = true;
  board.receiveShadow = true;

  if (spec.postStyle === "hanging_wood") {
    const postH = 2.75;
    const post = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(0.14, postH, 0.14)),
      woodMat,
    );
    post.position.set(-w * 0.5 - 0.18, postH * 0.5, 0);
    post.castShadow = true;

    const beam = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(w + 0.58, 0.13, 0.13)),
      woodMat,
    );
    beam.position.set(0.02, postH - 0.16, 0);
    beam.castShadow = true;

    const brace = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(0.62, 0.08, 0.08)),
      woodMat,
    );
    brace.position.set(-w * 0.5 + 0.05, postH - 0.42, 0);
    brace.rotation.z = Math.PI * 0.25;

    const chainGeo = pool.track(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6));
    const cL = new THREE.Mesh(chainGeo, ironMat);
    cL.position.set(-w * 0.34, postH - 0.34, 0);
    const cR = new THREE.Mesh(chainGeo, ironMat);
    cR.position.set(w * 0.34, postH - 0.34, 0);

    board.position.set(0, postH - 0.48 - h * 0.5, 0);
    group.add(post, beam, brace, cL, cR, board);
  } else if (spec.postStyle === "twin_post" || spec.postStyle === "metal_sign") {
    const legH = 2.05;
    const mat = spec.postStyle === "metal_sign" ? ironMat : woodMat;
    const legGeo = pool.track(new THREE.CylinderGeometry(0.055, 0.068, legH, 10));
    const lL = new THREE.Mesh(legGeo, mat);
    lL.position.set(-w * 0.38, legH * 0.5, 0);
    lL.castShadow = true;
    const lR = new THREE.Mesh(legGeo, mat);
    lR.position.set(w * 0.38, legH * 0.5, 0);
    lR.castShadow = true;
    board.position.set(0, legH - h * 0.25, 0.03);
    group.add(lL, lR, board);
  } else {
    // Wall plaque mounted flush at origin
    group.add(board);
  }

  return group;
}

/**
 * Builds a lightweight painted surface decal plane attached directly to a vehicle tender,
 * boxcar wall, or architecture facade (e.g. `"HILLTOP LINE · COAL RATION 1 DAY"`).
 */
export function buildSurfaceDecal3D(
  spec: PropDecalSpec,
  pool: DisposablePool,
): THREE.Mesh {
  const tex = createTextPlaqueTexture(
    {
      text: spec.text,
      subtext: spec.subtext,
      bgHex: spec.bgHex,
      textHex: spec.textHex,
      borderHex: spec.borderHex,
      widthPx: 640,
      heightPx: 192,
    },
    pool,
  );

  const mat = pool.track(
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
    }),
  );
  const plane = new THREE.Mesh(
    pool.track(new THREE.PlaneGeometry(spec.widthM, spec.heightM)),
    mat,
  );
  plane.name = `decal-${spec.text.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}`;
  plane.position.set(...spec.position);
  plane.rotation.set(
    THREE.MathUtils.degToRad(spec.rotationDeg[0]),
    THREE.MathUtils.degToRad(spec.rotationDeg[1]),
    THREE.MathUtils.degToRad(spec.rotationDeg[2]),
  );
  plane.renderOrder = 2;
  return plane;
}

/**
 * Builds soft volumetric slanted sunbeam shafts (`God-Rays`) for golden mountain passes,
 * forests, and sunlit interior windows (`segzero-nobel-hd-1/2.jpg` parity).
 */
export function buildVolumetricGodRays(
  spec: WorldGodRaysSpec,
  pool: DisposablePool,
  /**
   * Beam radii in metres. Omitted: wide, flaring outdoor shafts. A window shaft passes a nearly
   * parallel sunbeam, about as wide as the window.
   */
  beamRadiiM?: { top: number; bottom: number },
): THREE.Group {
  const group = new THREE.Group();
  group.name = "volumetric-god-rays";
  if (!spec.enabled) return group;

  const origin = new THREE.Vector3(...spec.origin);
  const target = new THREE.Vector3(...spec.target);
  const dir = target.clone().sub(origin);
  const len = Math.max(4, dir.length());
  const dirNorm = dir.clone().normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const beamQuat = new THREE.Quaternion().setFromUnitVectors(up, dirNorm.clone().negate());

  const beamMat = pool.track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(spec.colorHex) },
        uIntensity: { value: spec.intensity * 0.22 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.6);
          float along = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
          float alpha = edge * along * uIntensity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    }),
  );

  const count = Math.max(1, Math.min(8, spec.beamCount));
  for (let i = 0; i < count; i += 1) {
    const spread = (i - (count - 1) * 0.5) * (beamRadiiM ? beamRadiiM.bottom * 2.4 : 3.6);
    const radiusTop = beamRadiiM ? beamRadiiM.top * (1 + (i % 2) * 0.2) : 0.75 + (i % 2) * 0.32;
    const radiusBot = beamRadiiM ? beamRadiiM.bottom * (1 + (i % 3) * 0.15) : 2.6 + (i % 3) * 0.85;
    const coneGeo = pool.track(
      new THREE.CylinderGeometry(radiusTop, radiusBot, len, 14, 1, true),
    );
    const mesh = new THREE.Mesh(coneGeo, beamMat);
    const mid = origin.clone().add(target).multiplyScalar(0.5);
    mesh.position.set(mid.x + spread * 0.45, mid.y, mid.z + spread * 0.85);
    mesh.quaternion.copy(beamQuat);
    mesh.renderOrder = 3;
    group.add(mesh);
  }

  return group;
}
