/**
 * The one Sculta-Pipe reference every prompt carries (the Film Intent and Stage 3). An AI that
 * never saw this repository can write a model the studio compiles: only what the installed
 * `sculta-3d` accepts is taught here, and `f7-sculta.test.ts` compiles the example for real.
 */

/** A worked example: hollow tray, turned wheel, copies by `at=[...]`, one material per part. */
export const SCULTA_EXAMPLE = [
  `tray = box(0.6,0.9,0.22) | cut(box(0.54,0.84,0.2), at=(0,0,0.03)) | move(0,0.1,0.42) | mat("tray", color=(0.55,0.35,0.2), roughness=0.8)`,
  `wheel = torus(0.16,0.045) | rot(0,90,0) | move(0,0.66,0.21) | mat("tyre", color=(0.08,0.08,0.08), roughness=0.9)`,
  `hub = cyl(0.05,0.1,axis=x) | move(0,0.66,0.21) | mat("hub", color=(0.62,0.62,0.64), metallic=0.8, roughness=0.3)`,
  `handles = cyl(0.02,1.1,axis=y, at=[(0.24,-0.25,0.45),(-0.24,-0.25,0.45)]) | mat("handle", color=(0.45,0.3,0.18), roughness=0.7)`,
  `legs = box(0.04,0.04,0.32, at=[(0.22,-0.3,0.16),(-0.22,-0.3,0.16)]) | mat("leg", color=(0.3,0.3,0.32), metallic=0.6, roughness=0.4)`,
].join("\n");

/** A table lamp: a turned base (revolve of a closed outline that touches the axis), stem, cone shade. */
export const SCULTA_EXAMPLE_LAMP = [
  `base = revolve([(0,0),(0.09,0),(0.09,0.015),(0.05,0.035),(0,0.035)]) | mat("base", color=(0.15,0.15,0.17), metallic=0.7, roughness=0.35)`,
  `stem = cyl(0.012,0.34) | move(0,0,0.2) | mat("stem", color=(0.75,0.62,0.3), metallic=0.9, roughness=0.25)`,
  `shade = cone(0.13,0.07,0.16) | move(0,0,0.4) | mat("shade", color=(0.95,0.9,0.78), roughness=0.8)`,
].join("\n");

/** A cottage: walls with window recesses cut in, two tilted roof planes, a door and a chimney. */
export const SCULTA_EXAMPLE_HOUSE = [
  `walls = box(2.4,2,1.6) | cut(box(0.5,0.3,0.6), at=(-0.65,1,0.1)) | cut(box(0.5,0.3,0.6), at=(0.65,1,0.1)) | move(0,0,0.8) | mat("walls", color=(0.93,0.86,0.72), roughness=0.9)`,
  `door = box(0.55,0.06,0.95) | move(0,1.0,0.48) | mat("door", color=(0.42,0.24,0.12), roughness=0.7)`,
  `roof_left = box(1.45,2.3,0.08) | rot(0,-32,0) | move(-0.6,0,1.98) | mat("roof", color=(0.62,0.2,0.15), roughness=0.8)`,
  `roof_right = box(1.45,2.3,0.08) | rot(0,32,0) | move(0.6,0,1.98) | mat("roof", color=(0.62,0.2,0.15), roughness=0.8)`,
  `chimney = box(0.25,0.25,0.6) | move(0.6,-0.4,2.2) | mat("brick", color=(0.5,0.28,0.2), roughness=0.9)`,
].join("\n");

/** Every worked example; `f7-sculta.test.ts` compiles each on the installed compiler. */
export const SCULTA_EXAMPLES: ReadonlyArray<{ title: string; script: string }> = [
  { title: "a wheelbarrow", script: SCULTA_EXAMPLE },
  { title: "a table lamp", script: SCULTA_EXAMPLE_LAMP },
  { title: "a cottage", script: SCULTA_EXAMPLE_HOUSE },
];

/** The rules, as prompt lines. */
export function scultaGuideLines(): string[] {
  return [
    `Sculta-Pipe, the studio's modelling language (compiled on the user's device; anything not listed here fails):`,
    `- Metres, Z up, +Y is the front, the object rests on z=0, at its real size.`,
    `- One line per part: \`name = shape | op | op | mat(...)\`. Every part has its own name and material.`,
    `- Shapes (centred on the origin): box(x,y,z) cyl(r,h,axis=x|y|z) cone(r0,r1,h) sphere(r) torus(R,r) pipe(ro,ri,h) revolve([(r,z),...]) tube([(x,y,z),...],r=). \`at=(x,y,z)\` places a shape; \`at=[(x,y,z),...]\` places copies.`,
    `- Ops: move(x,y,z) · rot(rx,ry,rz) in degrees · scale(x,y,z) · add(shape, at=) · cut(shape, at=) · mat("name", color=(r,g,b) 0-1, metallic=0-1, roughness=0-1). Build a turned part at the origin, rot, then move. No other functions (no pivot, no vcolor, no loops).`,
    `- Quality: 6 to 25 parts; a silhouette you recognise from the front, the side and above; the parts that move (wheel, lid, lever, door) are parts of their own; colours of the real thing.`,
    `- Solid, not paper-thin: a revolve() profile is a closed outline in (r,z) that touches the axis (r=0); very thin shells fail ("self-intersecting"). Pieces may overlap; that is fine.`,
    `- Scale check before you answer: a cup is about 0.1 m tall, a chair 0.9 m, a door 2 m, a car 1.5 m, a house 5 m.`,
    ...SCULTA_EXAMPLES.flatMap((e) => [`Example (${e.title}):`, "```sculta", e.script, "```"]),
  ];
}
