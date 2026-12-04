import * as THREE from "three";
import { use, useEffect, useRef, useState } from "react";
import { useFrame, ReactThreeFiber } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  BallCollider,
  CuboidCollider,
  RigidBody,
  useRopeJoint,
  useSphericalJoint,
  RapierRigidBody,
} from "@react-three/rapier";

const segmentProps = {
  type: "dynamic",
  canSleep: true,
  colliders: false,
  angularDamping: 2,
  linearDamping: 2,
} as const;

/** Artwork the card and lanyard are drawn from at runtime. Any of it can be left out. */
export type BadgeArt = {
  /** Card background on both sides, cropped to fill. Without it the card is plain white. */
  cardBackground?: string;
  /** Logo (light, transparent background): ribbons on the card front, card back, lanyard. */
  logo?: string;
  /** Portrait with a transparent background, standing on the bottom edge of the card front. */
  photo?: string;
  /** Lanyard fabric, cropped to its middle so a vignette doesn't show. */
  lanyardFabric?: string;
  /** Name plate on the card front. */
  name?: string;
  /** Name plate on the card front. */
  role?: string;
  /** Big headline at the top of the card front, one word per line. Defaults to `role`. */
  title?: string;
  /** Under the logo on the back of the card. Defaults to `role`. */
  backText?: string;
};

// `use()` needs the same promise on every render, so each load and drawing is made once per input.
const cache = new Map<string, Promise<unknown>>();
const once = <T,>(key: string, make: () => Promise<T>) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as Promise<T>;
};

type Img = HTMLImageElement | null;
// A missing or broken image just leaves its layer out.
const loadImage = (src?: string): Promise<Img> =>
  src
    ? once(src, () => {
        const img = new Image();
        img.src = src;
        return img.decode().then(
          () => img,
          () => (console.warn(`Badge: could not load ${src}`), null),
        );
      })
    : Promise.resolve(null);

function canvas2d(width: number, height: number) {
  const canvas = Object.assign(document.createElement("canvas"), {
    width,
    height,
  });
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high"; // big source images (the logo) are shrunk a lot
  return ctx;
}

/** Scales img to fill the box, cropping the overflow evenly; zoom > 1 crops further in. */
function cover(
  ctx: CanvasRenderingContext2D,
  img: Img,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
) {
  if (!img) return;
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const [sw, sh] = [w / s, h / s];
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Scales img to fit inside the box, centred across; alignY 0 = top, 0.5 = middle, 1 = bottom. */
function contain(
  ctx: CanvasRenderingContext2D,
  img: Img,
  x: number,
  y: number,
  w: number,
  h: number,
  alignY = 0.5,
) {
  if (!img) return;
  const s = Math.min(w / img.width, h / img.height);
  const [dw, dh] = [img.width * s, img.height * s];
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * alignY, dw, dh);
}

/** One line of white text, vertically centred on y and shrunk if it's wider than maxWidth. */
function text(
  ctx: CanvasRenderingContext2D,
  str: string | undefined,
  x: number,
  y: number,
  { font, weight, size, maxWidth, align = "left" }: {
    font: string;
    weight: number;
    size: number;
    maxWidth: number;
    align?: CanvasTextAlign;
  },
) {
  if (!str) return;
  ctx.font = `${weight} ${size}px ${font}`;
  const width = ctx.measureText(str).width;
  if (width > maxWidth) ctx.font = `${weight} ${(size * maxWidth) / width}px ${font}`;
  Object.assign(ctx, { textAlign: align, textBaseline: "middle", fillStyle: "#fff" });
  ctx.fillText(str, x, y);
}

// card.glb's UVs: front = u 0–0.5, back = u 0.5–1, both upright from v 0 (top) to v ≈ 0.757
// (bottom). The canvas holds just that strip (repeat.y stretches it over v 0–0.757), and each side
// is 1024 × 1430 px, the card's own 0.716 ratio, so artwork keeps its proportions.
// The hook covers the top 12 % of the middle of the card: keep artwork below it.
const CARD_V = 0.757;
const SIDE_W = 1024;
const SIDE_H = 1430;

/** Halftone dots over the card front, fading in toward the bottom. */
function dots(ctx: CanvasRenderingContext2D) {
  const gap = 22;
  ctx.fillStyle = "#fff";
  for (let row = 0, y = 0; y < SIDE_H; row++, y += gap) {
    const alpha = 0.14 * ((y / SIDE_H - 0.35) / 0.65);
    if (alpha <= 0) continue;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (let x = row % 2 ? gap / 2 : 0; x < SIDE_W; x += gap) {
      ctx.moveTo(x + 2.5, y);
      ctx.arc(x, y, 2.5, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Big tilted headline, one word per line, in grey gradient letters. */
function headline(ctx: CanvasRenderingContext2D, str: string | undefined, font: string) {
  const lines = str?.toUpperCase().split(/\s+/).filter(Boolean) ?? [];
  if (!lines.length) return;
  ctx.font = `100px ${font}`;
  const cap = ctx.measureText("H").actualBoundingBoxAscent / 100; // cap height per px of size
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width / 100));
  // as wide as 86 % of the card, but all lines together no taller than 30 % of it
  const size = Math.min((0.86 * SIDE_W) / widest, (0.3 * SIDE_H) / (lines.length * cap * 1.06));
  const [capH, step] = [cap * size, cap * size * 1.06];

  ctx.save();
  ctx.translate(SIDE_W / 2, 0.15 * SIDE_H + (lines.length * step) / 2);
  ctx.rotate(-0.07);
  Object.assign(ctx, {
    font: `${size}px ${font}`,
    textAlign: "center",
    textBaseline: "alphabetic",
    shadowColor: "rgba(0, 0, 0, 0.5)",
    shadowBlur: 30,
    shadowOffsetY: 12,
  });
  lines.forEach((line, i) => {
    const baseline = (-lines.length * step) / 2 + capH + i * step;
    const fill = ctx.createLinearGradient(0, baseline - capH, 0, baseline);
    fill.addColorStop(0, "#ededed");
    fill.addColorStop(1, "#777");
    ctx.fillStyle = fill;
    ctx.fillText(line, 0, baseline);
  });
  ctx.restore();
}

/** A tape across the card front, centred at height y, with the logo repeated along it. */
function ribbon(
  ctx: CanvasRenderingContext2D,
  logo: Img,
  y: number,
  angle: number,
  [from, to]: [string, string],
  shift: number, // 0–1: where the row of logos starts, so the two ribbons don't line up
) {
  const [length, thick] = [1.6 * SIDE_W, 0.1 * SIDE_W];
  ctx.save();
  ctx.translate(SIDE_W / 2, y);
  ctx.rotate(angle);
  const fill = ctx.createLinearGradient(-SIDE_W / 2, 0, SIDE_W / 2, 0);
  fill.addColorStop(0, from);
  fill.addColorStop(1, to);
  Object.assign(ctx, {
    fillStyle: fill,
    shadowColor: "rgba(0, 0, 0, 0.45)",
    shadowBlur: 30,
    shadowOffsetY: 10,
  });
  ctx.fillRect(-length / 2, -thick / 2, length, thick);
  ctx.shadowColor = "transparent";
  // thin light edges, so the tape's outline still shows where it is as dark as the card
  const edge = 4;
  ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
  ctx.fillRect(-length / 2, -thick / 2, length, edge);
  ctx.fillRect(-length / 2, thick / 2 - edge, length, edge);
  if (logo) {
    const h = 0.5 * thick;
    const w = (h * logo.width) / logo.height;
    const stepX = w + 0.8 * thick;
    for (let x = -length / 2 - shift * stepX; x < length / 2; x += stepX)
      ctx.drawImage(logo, x, -h / 2, w, h);
  }
  ctx.restore();
}

/** Dark glass plate at the bottom of the card front: name, then role in a lighter bar. */
function namePlate(
  ctx: CanvasRenderingContext2D,
  name: string | undefined,
  role: string | undefined,
  font: string,
) {
  if (!name && !role) return;
  const [w, h] = [0.82 * SIDE_W, 0.235 * SIDE_W];
  const [x, y] = [(SIDE_W - w) / 2, 0.965 * SIDE_H - h];
  const pad = 0.07 * w;

  ctx.save();
  const glass = ctx.createLinearGradient(0, y, 0, y + h);
  glass.addColorStop(0, "rgba(34, 34, 34, 0.94)");
  glass.addColorStop(1, "rgba(6, 6, 6, 0.96)");
  Object.assign(ctx, {
    fillStyle: glass,
    strokeStyle: "rgba(235, 235, 235, 0.85)",
    lineWidth: 3,
    shadowColor: "rgba(0, 0, 0, 0.5)",
    shadowBlur: 40,
    shadowOffsetY: 12,
  });
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 22);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.stroke();

  const bar = { x: x + 0.025 * w, y: y + 0.54 * h, w: 0.95 * w, h: 0.34 * h };
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.beginPath();
  ctx.roundRect(bar.x, bar.y, bar.w, bar.h, 10);
  ctx.fill();
  ctx.restore();

  const maxWidth = w - 2 * pad;
  text(ctx, name?.toUpperCase(), x + pad, y + 0.29 * h, { font, weight: 700, size: 0.058 * SIDE_W, maxWidth });
  text(ctx, role?.toUpperCase(), x + pad, bar.y + bar.h / 2, { font, weight: 400, size: 0.036 * SIDE_W, maxWidth });
}

/** Font family behind one of the CSS variables app/layout.tsx sets, loaded and ready to draw. */
async function cssFont(variable: string, weights: number[]) {
  const family = getComputedStyle(document.body).getPropertyValue(variable).trim() || "sans-serif";
  await Promise.all(weights.map((w) => document.fonts.load(`${w} 16px ${family}`))).catch(() => {});
  return family;
}

const cardSkin = ({
  cardBackground,
  logo,
  photo,
  name,
  role,
  title = role,
  backText = role,
}: BadgeArt) =>
  once(`card:${JSON.stringify([cardBackground, logo, photo, name, role, title, backText])}`, async () => {
    const [[bg, logoImg, photoImg], anton, poppins] = await Promise.all([
      Promise.all([cardBackground, logo, photo].map(loadImage)),
      cssFont("--font-anton", [400]),
      cssFont("--font-poppins", [400, 700]),
    ]);

    const ctx = canvas2d(SIDE_W * 2, SIDE_H);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, SIDE_W * 2, SIDE_H);
    cover(ctx, bg, 0, 0, SIDE_W, SIDE_H);
    cover(ctx, bg, SIDE_W, 0, SIDE_W, SIDE_H);

    // Front, back to front. Clipped, or the ribbons would run onto the back.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, SIDE_W, SIDE_H);
    ctx.clip();
    dots(ctx);
    headline(ctx, title, anton);
    ribbon(ctx, logoImg, 0.585 * SIDE_H, -0.085, ["#050505", "#3d3d3d"], 0.3); // behind the photo
    contain(ctx, photoImg, 0.18 * SIDE_W, 0.16 * SIDE_H, 0.84 * SIDE_W, 0.84 * SIDE_H, 1);
    ribbon(ctx, logoImg, 0.76 * SIDE_H, 0.21, ["#3d3d3d", "#050505"], 0.75); // in front of it
    namePlate(ctx, name, role, poppins);
    ctx.restore();

    // Back
    contain(ctx, logoImg, 1.12 * SIDE_W, 0.4 * SIDE_H, 0.76 * SIDE_W, 0.2 * SIDE_H);
    text(ctx, backText, 1.5 * SIDE_W, 0.86 * SIDE_H, {
      font: poppins,
      weight: 700,
      size: 0.045 * SIDE_H,
      maxWidth: 0.9 * SIDE_W,
      align: "center",
    });

    const t = new THREE.CanvasTexture(ctx.canvas);
    t.flipY = false; // glTF UV convention
    t.repeat.y = 1 / CARD_V;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  });

// Lanyard print: its width runs along the band (left edge toward the neck) and it repeats 3x.
// The fabric is mirrored in the right half so the repeats join without a seam, and the logo stays
// clear of PRINT_GAP, the spot under the rivet.
const PRINT_W = 1024;
const PRINT_H = 256;

const lanyardPrint = ({ lanyardFabric, logo }: BadgeArt) =>
  once(`lanyard:${JSON.stringify([lanyardFabric, logo])}`, async () => {
    const [fabric, logoImg] = await Promise.all([lanyardFabric, logo].map(loadImage));

    const ctx = canvas2d(PRINT_W, PRINT_H);
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, PRINT_W, PRINT_H);
    cover(ctx, fabric, 0, 0, PRINT_W / 2, PRINT_H, 1.4);
    ctx.save();
    ctx.translate(PRINT_W, 0);
    ctx.scale(-1, 1);
    cover(ctx, fabric, 0, 0, PRINT_W / 2, PRINT_H, 1.4);
    ctx.restore();
    contain(ctx, logoImg, 0.03 * PRINT_W, 0.2 * PRINT_H, 0.57 * PRINT_W, 0.6 * PRINT_H);

    const t = new THREE.CanvasTexture(ctx.canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  });

// The band is a solid 3D strip rebuilt every frame, so it can twist with the card and loop through
// the ring. Samples run from the stitched end of the loop, around the ring, then up the rope.
const LOOP_SAMPLES = 24; // wrapped around the ring, rigid with the card
const FREE_SAMPLES = 64; // hanging from the physics rope
const ATTACH = LOOP_SAMPLES - 1; // sample where the band leaves the loop
const SAMPLES = ATTACH + FREE_SAMPLES;
const HALF_WIDTH = 0.11; // same width the old meshline band had
const HALF_THICKNESS = 0.006;
const TORSION = 7.5; // rad/s² per radian of twist (old "face the screen" pull had this stiffness)
const GRIP = 25; // 1/s: how fast the grabbed point catches up with the pointer (lower = looser hold)
const TOWARD_CAMERA = new THREE.Vector3(0, 0, 1);

// Loop around the ring's top bar, in card.glb model space (clip mesh: bar centre y≈1.224 z=0,
// ±0.024 deep, lowest y≈1.211 under the band edges), leaving room for the band's thickness.
// Starts at the stitched end behind the band, goes down, under the bar and back up the front.
// Above y=1.3 both layers run flat together for RIVET_RUN, where the rivet holds them (straight
// samples: a spline through there bulges the back layer into the front one).
const RIVET_RUN = 0.05;
const LOOP = [
  new THREE.Vector3(0, 1.3 + RIVET_RUN, 0.0223),
  ...new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 1.3, 0.0223),
      new THREE.Vector3(0, 1.25, -0.0226),
      new THREE.Vector3(0, 1.2237, -0.0282),
      new THREE.Vector3(0, 1.2067, 0),
      new THREE.Vector3(0, 1.2237, 0.0282),
      new THREE.Vector3(0, 1.26, 0.0282),
      new THREE.Vector3(0, 1.3, 0.0282),
    ],
    false,
    "centripetal",
  ).getPoints(ATTACH - 2),
  new THREE.Vector3(0, 1.3 + RIVET_RUN, 0.0282),
];
const LOOP_EXIT = new THREE.Vector3(0, 1.36 + RIVET_RUN, 0.0282); // band leaves the loop straight up
// Rivet through both layers, centred between them so its dome shows on the front and back.
const RIVET_POSITION = new THREE.Vector3(
  0,
  1.3 + RIVET_RUN / 2,
  (0.0223 + 0.0282) / 2,
);
// Spot across the lanyard print's width (0 = left edge, 1 = right edge) that sits under the rivet:
// in the blank gap after the logo, so the rivet isn't punched through it.
const PRINT_GAP = 0.75;

// Vertices per sample: [corner, normal from face (0) or side (1), normal sign, v]. Corners are
// front-left, front-right, back-left, back-right; back face v is flipped so its print reads right.
const LAYOUT = [
  [0, 0, 1, 0],
  [1, 0, 1, 1], // front face
  [2, 0, -1, 1],
  [3, 0, -1, 0], // back face
  [0, 1, -1, 0],
  [2, 1, -1, 0], // left edge
  [1, 1, 1, 1],
  [3, 1, 1, 1], // right edge
] as const;
const points = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
const tangents = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
const sides = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
const lengths = new Float32Array(SAMPLES);
const corners = Array.from({ length: 4 }, () => new THREE.Vector3());
const cardX = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();

function createRibbon() {
  const geometry = new THREE.BufferGeometry();
  const count = SAMPLES * LAYOUT.length;
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(count * 3), 3),
  );
  geometry.setAttribute(
    "normal",
    new THREE.BufferAttribute(new Float32Array(count * 3), 3),
  );
  geometry.setAttribute(
    "uv",
    new THREE.BufferAttribute(new Float32Array(count * 2), 2),
  );
  const index: number[] = [];
  for (let a = 0; a < (SAMPLES - 1) * 8; a += 8) {
    const b = a + 8; // same vertex on the next sample
    index.push(
      a,
      a + 1,
      b,
      a + 1,
      b + 1,
      b, // front
      a + 2,
      b + 2,
      a + 3,
      a + 3,
      b + 2,
      b + 3, // back
      a + 5,
      a + 4,
      b + 5,
      a + 4,
      b + 4,
      b + 5, // left edge
      a + 6,
      a + 7,
      b + 6,
      a + 7,
      b + 7,
      b + 6, // right edge
    );
  }
  geometry.setIndex(index);
  return geometry;
}

/**
 * Rebuilds the strip. `model` is the card's rendered glb group; `curve` goes from the loop exit up
 * the rope (points 0-1 are set here from the ring, 2+ by the caller from the physics bodies).
 * The free band faces the camera at the top, is parallel-transported down, then twisted gradually
 * so it meets the loop along the card's X axis. Returns that twist, unwrapped against the previous
 * frame so a full spin keeps winding the band instead of snapping back.
 */
function updateRibbon(
  geometry: THREE.BufferGeometry,
  curve: THREE.CatmullRomCurve3,
  model: THREE.Object3D,
  prevTwist: number,
) {
  const last = SAMPLES - 1;
  cardX.set(1, 0, 0).applyQuaternion(model.getWorldQuaternion(_q)); // also updates matrixWorld
  curve.points[0].copy(LOOP[ATTACH]).applyMatrix4(model.matrixWorld);
  curve.points[1].copy(LOOP_EXIT).applyMatrix4(model.matrixWorld);
  for (let i = 0; i < ATTACH; i++)
    points[i].copy(LOOP[i]).applyMatrix4(model.matrixWorld);
  for (let i = ATTACH; i <= last; i++)
    curve.getPoint((i - ATTACH) / (last - ATTACH), points[i]);
  for (let i = 0; i <= last; i++) {
    tangents[i]
      .subVectors(points[Math.min(i + 1, last)], points[Math.max(i - 1, 0)])
      .normalize();
    lengths[i] =
      i === 0 ? 0 : lengths[i - 1] + points[i].distanceTo(points[i - 1]);
  }

  sides[last].crossVectors(tangents[last], TOWARD_CAMERA).normalize();
  for (let i = last - 1; i >= ATTACH; i--)
    sides[i]
      .copy(sides[i + 1])
      .applyQuaternion(_q.setFromUnitVectors(tangents[i + 1], tangents[i]));

  let twist = prevTwist;
  _v.copy(cardX).projectOnPlane(tangents[ATTACH]);
  if (_v.lengthSq() > 1e-6) {
    // (skipped for the instant the band runs exactly along the card's X axis)
    const s = sides[ATTACH],
      t = tangents[ATTACH];
    const raw = Math.atan2(_n.crossVectors(s, _v).dot(t), s.dot(_v));
    twist = raw + 2 * Math.PI * Math.round((prevTwist - raw) / (2 * Math.PI));
  }
  for (let i = ATTACH; i <= last; i++)
    sides[i].applyAxisAngle(
      tangents[i],
      twist * (1 - (i - ATTACH) / (last - ATTACH)),
    );
  for (let i = 0; i < ATTACH; i++) sides[i].copy(cardX); // the loop is rigid with the card

  const rivetAt = (lengths[ATTACH - 1] + lengths[ATTACH]) / 2; // rivet is midway up the flat run
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i <= last; i++) {
    const p = points[i],
      side = sides[i];
    _n.crossVectors(side, tangents[i]).normalize();
    for (let c = 0; c < 4; c++)
      corners[c]
        .copy(p)
        .addScaledVector(side, c % 2 ? HALF_WIDTH : -HALF_WIDTH)
        .addScaledVector(_n, c < 2 ? HALF_THICKNESS : -HALF_THICKNESS);
    // texture repeats 3x along the band, as before, pinned so PRINT_GAP stays under the rivet
    const u = (-3 * (lengths[i] - rivetAt)) / (lengths[last] || 1) + PRINT_GAP;
    for (let k = 0; k < LAYOUT.length; k++) {
      const [c, fromSide, sign, v] = LAYOUT[k];
      const nrm = fromSide ? side : _n;
      position.setXYZ(i * 8 + k, corners[c].x, corners[c].y, corners[c].z);
      normal.setXYZ(i * 8 + k, nrm.x * sign, nrm.y * sign, nrm.z * sign);
      uv.setXY(i * 8 + k, u, v);
    }
  }
  position.needsUpdate = normal.needsUpdate = uv.needsUpdate = true;
  return twist;
}

export default function Band({
  maxSpeed = 50,
  minSpeed = 10,
  ...art
}: {
  maxSpeed?: number;
  minSpeed?: number;
} & BadgeArt) {
  const fixed = useRef<RapierRigidBody>(null!);
  const j1 = useRef<RapierRigidBody>(null!);
  const j2 = useRef<RapierRigidBody>(null!);
  const j3 = useRef<RapierRigidBody>(null!);

  const card = useRef<RapierRigidBody>(null!);
  const model = useRef<THREE.Group>(null!);
  const twist = useRef(0);
  const [ribbon] = useState(createRibbon);
  const vec = new THREE.Vector3();
  const ang = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const [dragged, drag] = useState<THREE.Vector3 | false>(false);
  const [hovered, hover] = useState(false);

  const skin = use(cardSkin(art));
  const texture = use(lanyardPrint(art));
  const { nodes, materials } = useGLTF("/assets/3d/card.glb");

  const [curve] = useState(
    () =>
      new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(),
          new THREE.Vector3(),
          new THREE.Vector3(),
          new THREE.Vector3(),
          new THREE.Vector3(),
        ],
        false,
        "chordal",
      ),
  );

  useRopeJoint(fixed, j1, [[0, 0, 0], [0, 0, 0], 1]);
  useRopeJoint(j1, j2, [[0, 0, 0], [0, 0, 0], 1]);
  useRopeJoint(j2, j3, [[0, 0, 0], [0, 0, 0], 1]);

  useSphericalJoint(j3, card, [
    [0, 0, 0],
    [0, 1.45, 0],
  ]);

  useEffect(() => {
    if (hovered) {
      document.body.style.cursor = dragged ? "grabbing" : "grab";
      return () => void (document.body.style.cursor = "auto");
    }
    return () => void (document.body.style.cursor = "auto");
  }, [hovered, dragged]);

  // R3F doesn't pass pointercancel on to objects, so a touch the OS cancels (system gesture,
  // incoming call...) would leave the card stuck following the last finger position.
  useEffect(() => {
    if (!dragged) return;
    const release = () => drag(false);
    window.addEventListener("pointercancel", release);
    return () => window.removeEventListener("pointercancel", release);
  }, [dragged]);

  useFrame((state, delta) => {
    if (
      !fixed.current ||
      !j1.current ||
      !j2.current ||
      !model.current ||
      !card.current
    )
      return;

    if (dragged) {
      vec.set(state.pointer.x, state.pointer.y, 0.5).unproject(state.camera);
      dir.copy(vec).sub(state.camera.position).normalize();
      vec.add(dir.multiplyScalar(state.camera.position.length()));
      [card, j1, j2, j3, fixed].forEach((ref) => ref.current?.wakeUp());
      // The card stays dynamic and its grabbed point is pulled toward the pointer, so the strap
      // still stops it at full length and tilts it, instead of the card sliding around rigid.
      vec
        .sub(_v.copy(dragged).applyQuaternion(_q.copy(card.current.rotation())))
        .sub(card.current.translation());
      // capped, or a pointer far past the strap's reach yanks hard enough to stretch the strap
      card.current.setLinvel(vec.clampLength(0, 1).multiplyScalar(GRIP), true);
    }

    if (fixed.current) {
      const [j1Lerped, j2Lerped] = [j1, j2].map((ref) => {
        if (ref.current) {
          const lerped = new THREE.Vector3().copy(ref.current.translation());

          const clampedDistance = Math.max(
            0.1,
            Math.min(1, lerped.distanceTo(ref.current.translation())),
          );

          return lerped.lerp(
            ref.current.translation(),
            delta * (minSpeed + clampedDistance * (maxSpeed - minSpeed)),
          );
        }
      });

      // The band end follows the card's rendered (interpolated) model, not raw j3: with
      // `interpolate` the card is drawn up to one physics step behind j3.
      curve.points[2].copy(j2Lerped ?? j2.current.translation());
      curve.points[3].copy(j1Lerped ?? j1.current.translation());
      curve.points[4].copy(fixed.current.translation());
      twist.current = updateRibbon(ribbon, curve, model.current, twist.current);

      // Torsion: a twisted band turns the card back; at rest it keeps the card facing the screen.
      // delta is capped: the first frame after the tab was hidden spans the whole absence
      // (minutes), and one kick that size spins the card hard enough to wind the band up.
      // A sleeping card is left alone unless the twist is big enough to wake it: Rapier keeps
      // velocity set on a sleeping body, so it would pile up and fling the card when next woken.
      const wake = Math.abs(twist.current) > 0.05;
      if (wake || !card.current.isSleeping()) {
        ang
          .copy(card.current.angvel())
          .addScaledVector(
            tangents[ATTACH],
            -TORSION * twist.current * Math.min(delta, 0.1),
          );
        card.current.setAngvel(ang, wake);
      }
    }
  });

  return (
    <>
      <group position={[0, 4.6, 0]}>
        <RigidBody ref={fixed} {...segmentProps} type="fixed" />
        <RigidBody position={[0.5, 0, 0]} ref={j1} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody position={[1, 0, 0]} ref={j2} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody position={[1.5, 0, 0]} ref={j3} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>

        <RigidBody position={[2, 0, 0]} ref={card} {...segmentProps}>
          <CuboidCollider args={[0.8, 1.125, 0.01]} />
          <group
            ref={model}
            scale={2.25}
            position={[0, -1.25, -0.05]}
            onPointerOver={() => hover(true)}
            onPointerOut={() => hover(false)}
            onPointerUp={(e) => (
              (e.target as Element)?.releasePointerCapture(e.pointerId),
              drag(false)
            )}
            onPointerDown={(e) => (
              (e.target as Element)?.setPointerCapture(e.pointerId),
              card.current &&
                drag(
                  // grabbed point in card space, so it stays under the pointer as the card turns
                  new THREE.Vector3()
                    .copy(e.point)
                    .sub(card.current.translation())
                    .applyQuaternion(_q.copy(card.current.rotation()).invert()),
                )
            )}
          >
            {/* @ts-expect-error geometry/map are not declared? */}
            <mesh geometry={nodes.card.geometry}>
              <meshPhysicalMaterial
                map={skin}
                clearcoat={1}
                clearcoatRoughness={0.15}
                roughness={0.3}
                metalness={0.65} // with page.tsx lighting, shows the photo at its own brightness
              />
            </mesh>
            <mesh
              // @ts-expect-error geometry/map are not declared?
              geometry={nodes.clip.geometry}
              material={materials.metal}
              material-roughness={0.3}
            />
            {/* @ts-expect-error geometry/map are not declared? */}
            <mesh geometry={nodes.clamp.geometry} material={materials.metal} />
            <mesh position={RIVET_POSITION} scale={[1, 1, 0.75]}>
              <sphereGeometry args={[0.017, 32, 16]} />
              <meshStandardMaterial
                color="#e4e4e4"
                metalness={0.7}
                roughness={0.3}
              />
            </mesh>
          </group>
        </RigidBody>
      </group>
      <mesh geometry={ribbon} frustumCulled={false}>
        <meshStandardMaterial map={texture} />
      </mesh>
    </>
  );
}
