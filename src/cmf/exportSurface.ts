import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  GLSL3,
  Matrix4,
  Points,
  RawShaderMaterial,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { UPPER_FRAGMENT_HEADER, UPPER_FRAGMENT_COLOR, type UpperShaderUniforms } from "./upperPatterns.ts";

// Work only on export copies. Keep triangles, indices and face identifiers
// intact, including the unindexed part that carries local fold colours.
export function tangentFrame(mesh: BufferGeometry) {
  const position = mesh.getAttribute("position"),
    uv = mesh.getAttribute("uv"),
    normal = mesh.getAttribute("normal");
  if (!position || !uv || !normal || mesh.hasAttribute("tangent")) return;
  const flat = mesh.index === null;
  if (flat) mesh.setIndex(Array.from({ length: position.count }, (_, i) => i));
  try {
    mesh.computeTangents();
  } finally {
    if (flat) mesh.setIndex(null);
  }
  const tangents = mesh.getAttribute("tangent"),
    n = new Vector3(),
    t = new Vector3();
  // At caps or collapsed UV seams an entire incident fan can have zero UV
  // area. Pick a unit tangent in the normal plane for those vertices.
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i).normalize();
    t.fromBufferAttribute(tangents, i);
    t.addScaledVector(n, -t.dot(n));
    if (!(t.lengthSq() > 1e-12) || !Number.isFinite(t.lengthSq())) {
      if (Math.abs(n.x) > 0.8) t.set(-n.y, n.x, 0);
      else t.set(0, -n.z, n.y);
    }
    t.normalize();
    tangents.setXYZW(i, t.x, t.y, t.z, tangents.getW(i) < 0 ? -1 : 1);
  }
}

// glTF cannot serialize Three.js shader callbacks. Re-evaluate exactly the
// same panel colour program on one pixel per vertex. Leave yarn-frequency
// changes to the tiled material maps, since the sampling rate is much lower
// than the interactive renderer's pixel rate. Nothing runs on ordinary frames.
export function bakeKnit(
  renderer: WebGLRenderer,
  mesh: BufferGeometry,
  matrix: Matrix4,
  tint: Color,
  uniforms: UpperShaderUniforms,
) {
  const positions = mesh.getAttribute("position"),
    multiplier = mesh.getAttribute("color");
  if (!positions || !multiplier || !uniforms.uCmfEnabled.value) return;
  const width = 256,
    height = Math.ceil(positions.count / width);
  const target = new WebGLRenderTarget(width, height, { depthBuffer: false, stencilBuffer: false });
  const points = new BufferGeometry();
  points.setAttribute("position", positions);
  points.setAttribute("visibility", multiplier);
  const mat = new RawShaderMaterial({
    glslVersion: GLSL3,
    toneMapped: false,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...uniforms,
      uLocation: { value: matrix },
      uRows: { value: height },
      diffuse: { value: tint },
    },
    vertexShader: `
    precision highp float;
    precision highp int;
    in vec3 position;
    in vec3 visibility;
    uniform mat4 uLocation;
    uniform float uRows;
    out vec3 vCmfShoePos;
    out vec3 vCmfWorldNormal;
    out vec3 vColor;
    void main(){
      vColor=visibility;
      vCmfShoePos=(uLocation*vec4(position,1.)).xyz;
      vCmfWorldNormal=vec3(0,1,0);
      vec2 p=vec2(float(gl_VertexID%256),float(gl_VertexID/256))+.5;
      gl_Position=vec4(2.*p/vec2(256.,uRows)-1.,0.,1.);
      gl_PointSize=1.;
    }
  `,
    fragmentShader: `
    precision highp float;
    precision highp int;
    #define SUPER_A_JACQUARD
    #define SUPER_A_BAKE
    #define USE_COLOR
    #define varying in
    ${UPPER_FRAGMENT_HEADER}
    in vec3 vColor;
    uniform vec3 diffuse;
    out vec4 painted;
    void main(){
      vec4 diffuseColor=vec4(diffuse*vColor,1.);
      ${UPPER_FRAGMENT_COLOR}
      painted=vec4(sqrt(clamp(diffuseColor.rgb,0.,1.)),1.);
    }
  `,
  });
  const previous = renderer.getRenderTarget();
  const dots = new Points(points, mat);
  dots.frustumCulled = false;
  const data = new Uint8Array(width * height * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.render(dots, new Camera());
    renderer.readRenderTargetPixels(target, 0, 0, width, height, data);
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      if (data[4 * i + 3] !== 255) throw Error("Panel colour readback failed at vertex " + i);
      for (let j = 0; j < 3; j++) colors[3 * i + j] = (data[4 * i + j] / 255) ** 2;
    }
    mesh.setAttribute("color", new BufferAttribute(colors, 3));
    tint.set(0xffffff);
  } finally {
    renderer.setRenderTarget(previous);
    points.dispose();
    mat.dispose();
    target.dispose();
  }
}
