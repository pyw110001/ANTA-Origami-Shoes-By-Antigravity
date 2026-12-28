// Run from the repository root with Node 24. No DCC or network required.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { deflateSync, crc32 } from "node:zlib";
import { Assembly } from "./mesh.mjs";
import { buildSole } from "./sole.mjs";
import { measure } from "./measure.mjs";
import { bake } from "./bake.mjs";
import { buildUpper } from "./upper.mjs";
import { foldSpec, waterbombBays, bridge } from "../../src/study/folds.ts";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const dir = "src/study/assets",
  out = "output/study/parts";
mkdirSync(dir, { recursive: true });
mkdirSync(out, { recursive: true });
const version = "07",
  upperRevision = "super-a-knitted-last-07";
const designSource = "scripts/study/sole.mjs";
const descriptorPath = "src/study/folds.ts";
const paperSha = digest(readFileSync(descriptorPath, "utf8").replaceAll("\r\n", "\n"));
const sourceFiles = [
  descriptorPath,
  "src/origami/families.ts",
  "scripts/study/mesh.mjs",
  "scripts/study/last.mjs",
  designSource,
  "scripts/study/upper.mjs",
  "scripts/study/bake.mjs",
  "scripts/study/tread.mjs",
  "scripts/study/measure.mjs",
  "scripts/study/build.mjs",
];
const sourceHashes = Object.fromEntries(
  sourceFiles.map((url) => [url, digest(readFileSync(url, "utf8").replaceAll("\r\n", "\n"))]),
);
const sourceHash = digest(JSON.stringify(sourceHashes));
// Reference proportions are visual estimates from the supplied presentation.
// The full private deck is not needed to rebuild or verify the mesh.
const reference = {
  file: "cn折纸交流汇报-安踏&同济大学.pdf",
  sha256: "ddab867728b53f175be9d6b8c5bc02aa519feca0f3ff28d5f0715e5cf9f9d2ca",
  // Pixel coordinates in p25.jpg, not the PDF media box.
  side: {
    length: 280,
    toe: 21,
    heel: 1261,
    landmarks: [
      { id: "F1", u: 541, v: 530 },
      { id: "A", u: 793, v: 495 },
      { id: "H1", u: 1045, v: 505 },
    ],
  },
};
const labels = {
  "midsole.shell": "分段承托层",
  "midsole.folds": "折面",
  "midsole.window": "孔道内壁及足弓嵌片",
  "midsole.bridge": "中足 A 字桥",
  "midsole.forefoot": "折间连接体",
  "outsole.rubber": "趾跟包胶与触地条",
  "upper.vamp": "前掌透气区",
  "upper.lateral": "外侧中足织片",
  "upper.medial": "内侧中足织片",
  "upper.heel": "后跟加密区",
  "upper.tongue": "鞋舌",
  "upper.collar": "鞋口包边与内衬",
  "upper.laces": "鞋带",
};
const colors = [
  "e8eff3",
  "f6f9fa",
  "98b1bb",
  "e8eff3",
  "e8eef2",
  "17191a",
  "8dd1d9",
  "87cdda",
  "87cdda",
  "7fbbc6",
  "afdee2",
  "162127",
  "171c20",
];
function rgba(hex) {
  const s = hex.match(/../g).map((v) => parseInt(v, 16) / 255);
  return [...s.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)), 1];
}
function png(ink) {
  const n = 32,
    buf = Buffer.alloc(n * (n * 4 + 1));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const offset = y * (4 * n + 1) + 1 + 4 * x;
      const r = ink ? 251 + 3 * ((x + y) % 2) : 255;
      buf.set([r, r, r, ink ? 255 : Math.round(168 + 80 * Math.sin((Math.PI * y) / (n - 1)))], offset);
    }
  function be(x) {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(x);
    return b;
  }
  function chunk(tag, data) {
    const b = Buffer.concat([Buffer.from(tag), data]);
    return Buffer.concat([be(data.length), b, be(crc32(b))]);
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", Buffer.concat([be(n), be(n), Buffer.from([8, 6, 0, 0, 0])])),
    chunk("IDAT", deflateSync(buf)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function bounds(data) {
  const min = [Infinity, Infinity, Infinity],
    max = min.map(() => -Infinity);
  for (let i = 0; i < data.length; i++) {
    const a = data[i],
      k = i % 3;
    min[k] = Math.min(a, min[k]);
    max[k] = Math.max(a, max[k]);
  }
  return { min, max };
}
function serialize(parts, revision, soleRevision, meta, soleOnly = false) {
  const doc = {
    asset: {
      version: "2.0",
      generator: "SUPER A / molded study 07",
      extras: {
        geometryRevision: revision,
        ...(!soleOnly ? { upperGeometryRevision: upperRevision, soleGeometryRevision: soleRevision } : {}),
        ...meta,
      },
    },
    scene: 0,
    scenes: [{ name: revision, nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [],
    buffers: [{}],
    bufferViews: [],
    accessors: [],
  };
  let offset = 0;
  const chunks = [];
  const view = (input, target) => {
    const buf = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    const i =
      doc.bufferViews.push({
        buffer: 0,
        byteOffset: offset,
        byteLength: buf.length,
        ...(target ? { target } : {}),
      }) - 1;
    const pad = (4 - (buf.length % 4)) % 4;
    chunks.push(buf, Buffer.alloc(pad));
    offset += buf.length + pad;
    return i;
  };
  const acc = (input, type, attrs = {}) => {
    const componentType =
      input instanceof Float32Array
        ? 5126
        : input instanceof Uint32Array
          ? 5125
          : input instanceof Uint16Array
            ? 5123
            : 5121;
    const a = {
      bufferView: view(input, type === "SCALAR" ? 34963 : 34962),
      componentType,
      count: input.length / (type === "SCALAR" ? 1 : +type.slice(-1)),
      type,
      ...attrs,
    };
    return doc.accessors.push(a) - 1;
  };
  if (!soleOnly) {
    doc.images = [false, true].map((ink) => ({ bufferView: view(png(ink)), mimeType: "image/png" }));
    doc.textures = [{ source: 0 }, { source: 1 }];
  }
  const extents = [];
  for (const part of parts) {
    const { name, layer, region } = part;
    const { pos, norm, uv, uv1, color, idx } = part.packed;
    const box = bounds(pos);
    extents.push(...box.min, ...box.max);
    const attrs = { POSITION: acc(pos, "VEC3", box), NORMAL: acc(norm, "VEC3"), TEXCOORD_0: acc(uv, "VEC2") };
    if (region.startsWith("upper.") && layer === "base") attrs.TEXCOORD_1 = acc(uv1, "VEC2");
    if (layer === "base") attrs.COLOR_0 = acc(color, "VEC4", { normalized: true });
    const ink = layer === "print",
      film = layer === "film";
    const factor = rgba(ink ? "0f191c" : film ? "a5d6db" : colors[Object.keys(labels).indexOf(region)]);
    if (film) factor[3] = 0.34;
    const material =
      doc.materials.push({
        name: name.replace("cmf_", ""),
        doubleSided: true,
        ...(film ? { alphaMode: "BLEND" } : {}),
        pbrMetallicRoughness: {
          baseColorFactor: factor,
          metallicFactor: 0,
          roughnessFactor: layer === "base" ? 0.7 : 0.43,
          ...(ink || film ? { baseColorTexture: { index: ink ? 1 : 0 } } : {}),
        },
      }) - 1;
    const mesh =
      doc.meshes.push({
        name,
        primitives: [{ attributes: attrs, material, ...(idx ? { indices: acc(idx, "SCALAR") } : {}) }],
      }) - 1;
    const node =
      doc.nodes.push({
        mesh,
        name,
        extras: {
          cmfRegion: region,
          cmfLayer: layer,
          ...(part.sections.length ? { sections: part.sections } : {}),
        },
      }) - 1;
    doc.scenes[0].nodes.push(node);
  }
  doc.buffers[0].byteLength = offset;
  const raw = Buffer.from(JSON.stringify(doc)),
    json = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 32)]);
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8);
  [0x46546c67, 2, 28 + json.length + offset, json.length, 0x4e4f534a].forEach((n, i) =>
    header.writeUInt32LE(n, 4 * i),
  );
  bin.writeUInt32LE(offset);
  bin.writeUInt32LE(0x004e4942, 4);
  const { min, max } = bounds(extents),
    [length, height, width] = max.map((x, i) => +(1000 * (x - min[i])).toFixed(3));
  return { bytes: Buffer.concat([header, json, bin, ...chunks]), dimensionsMm: { length, width, height } };
}
const variants = [
  ["waterbomb", "Waterbomb", "全掌水雷折心", false],
  ["waterbomb", "Waterbomb", "全掌水雷折心", true],
  ["miura", "Miura", "双排三浦折带", false],
  ["yoshimura", "Yoshimura", "错排吉村菱面", false],
];
const records = [];
for (const [key, en, label, wide] of variants) {
  const base = key + "-" + version + (wide ? "-h112" : ""),
    revision = "super-a-" + base,
    soleRevision = "study-" + base;
  const assembly = new Assembly();
  const zones = buildSole(assembly, key, wide);
  const sole = [...assembly.parts];
  buildUpper(assembly);
  bake(assembly.parts);
  for (const m of assembly.parts) m.packed = m.pack();
  const designPages = key === "miura" ? "16, 24–30, 32, 39, 48" : "16, 24–30, 32, 39, 47–48";
  const trace = {
    family: key,
    study: version,
    sourceHash,
    paperSha,
    referencePages: designPages,
    lineage:
      key === "waterbomb"
        ? "Interpretation of SUPER A side views"
        : "Independent variant on the SUPER A last",
    paper: foldSpec[key],
    bridge,
    ...(key === "waterbomb"
      ? {
          bays: waterbombBays.map((b) => ({
            ...b,
            clear: +(b.clear * (b.from === 0 && wide ? 1.12 : 1)).toFixed(3),
          })),
        }
      : {}),
  };
  const soleBytes = serialize(sole, soleRevision, null, trace, true).bytes;
  const soleSha256 = digest(soleBytes);
  writeFileSync(out + "/" + soleRevision + ".glb", soleBytes);
  const { bytes, dimensionsMm } = serialize(assembly.parts, revision, soleRevision, { ...trace, soleSha256 });
  const sha256 = digest(bytes);
  const regions = Object.entries(labels).map(([id, name]) => {
    const upper = id.startsWith("upper."),
      meshes = assembly.parts.filter((m) => m.region === id),
      layer = (t) => meshes.filter((p) => p.layer === t).map((p) => p.name);
    const kind = upper ? (id === "upper.laces" || id === "upper.collar" ? "trim" : "knit") : "sole";
    const item = {
      id,
      label: id === "midsole.folds" ? label : name,
      kind,
      nodes: layer("base"),
      faceCount: meshes.reduce((n, m) => n + m.count, 0),
    };
    if (layer("print").length) item.printNodes = layer("print");
    if (layer("film").length) item.filmNodes = layer("film");
    if (id === "midsole.folds") item.sourceParts = Object.fromEntries(zones.map((z) => [z.id, z.count]));
    return item;
  });
  const manifest = {
    format: "water-bomb-cmf-asset",
    version: 2,
    id: "super-a-whole",
    file: revision + ".glb",
    revision,
    sha256,
    dimensionsMm,
    orientation: { unit: "m", up: "+Y", toe: "+X", lateral: "-Z" },
    source: {
      file: designSource,
      sha256: sourceHashes[designSource],
      variant:
        "SUPER A / " +
        en +
        " · " +
        (key === "waterbomb" ? "p.25 interpretation" : "design extension") +
        (wide ? " / 1.12×" : ""),
      displacementMm: 0,
    },
    assembly: {
      upperRevision,
      soleRevision,
      soleSha256,
      referenceFile: reference.file,
      referencePages: designPages,
    },
    regions,
  };
  const foldGeometry = assembly.parts.find((m) => m.name === "cmf_midsole_folds").packed.pos;
  const probes = measure(bytes, key);
  const entry = {
    ...trace,
    probes,
    revision,
    sha256,
    soleRevision,
    soleSha256,
    upperRevision,
    wide,
    sourceSha256: manifest.source.sha256,
    zones: zones.map((z) => {
      const { min, max } = bounds(foldGeometry.subarray(z.first * 9, (z.first + z.count) * 9));
      return { ...z, x: [min[0], max[0]].map((x) => +(x * 1000).toFixed(2)) };
    }),
  };
  records.push(entry);
  writeFileSync(dir + "/" + revision + ".glb", bytes);
  writeFileSync(dir + "/" + revision + ".json", JSON.stringify(manifest, null, 2) + "\n");
  console.log(
    revision,
    dimensionsMm,
    regions.reduce((n, r) => n + r.faceCount, 0) + " faces",
    bytes.length,
    sha256.slice(0, 12),
  );
}
writeFileSync(
  dir + "/construction.json",
  JSON.stringify({ reference, sourceHashes, sourceHash, records }, null, 2) + "\n",
);
