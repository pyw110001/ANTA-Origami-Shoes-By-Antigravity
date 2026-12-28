import { BufferAttribute, Color, Vector4, type BufferGeometry, type MeshPhysicalMaterial } from "three";
import { foldRegion, type FoldZone } from "./foldColors.ts";
import type { CmfVariant } from "./cmfProject.ts";

export function zoneColor(recipe: CmfVariant, zone: FoldZone) {
  return recipe.foldColors?.[zone.id] ?? recipe.assignments[foldRegion].color;
}

// The validated outer wall is a contiguous non-indexed mesh. Pass the face
// band from the vertex stage without splitting that mesh or sampling a mask.
export function bindFoldMaterial(
  material: MeshPhysicalMaterial,
  zones: readonly FoldZone[],
  geo: BufferGeometry,
) {
  if (!zones.length) return;
  if (geo.index || geo.getAttribute("position").count !== zones.reduce((n, z) => n + z.count * 3, 0))
    throw Error("折壁面序与几何记录不一致");
  const stops = zones.map((z) => (z.first + z.count) * 3);
  const tint = zones.map(() => new Vector4(0, 0, 0, 0));
  const code =
    stops
      .slice(0, -1)
      .map((v, i) => "gl_VertexID < " + v + " ? studioColor[" + i + "] : ")
      .join("") +
    "studioColor[" +
    (zones.length - 1) +
    "]";
  // Linked colors can reuse the existing midsole program. Compile the
  // local shader only when the user needs a separate color or a diff mask.
  let active = false;
  function enableBands() {
    const compile = material.onBeforeCompile;
    material.customProgramCacheKey = () => "super-a-wall-" + stops.join("-");
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.studioColor = { value: tint };
      shader.vertexShader =
        "uniform vec4 studioColor[" +
        zones.length +
        "]; flat out vec4 vStudioFold;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvStudioFold=" + code + ";",
        );
      shader.fragmentShader =
        "flat in vec4 vStudioFold;\n" +
        shader.fragmentShader
          .replace(
            "#include <map_fragment>",
            "if(vStudioFold.a < -0.5) discard; if(uCmfEnabled > 0.5 && vStudioFold.a > 0.5) diffuseColor.rgb=vStudioFold.rgb;\n#include <map_fragment>",
          )
          .replace("uCmfMidsoleRole < 1.5 &&", "vStudioFold.a < 0.5 && uCmfMidsoleRole < 1.5 &&");
    };
    material.needsUpdate = true;
    active = true;
  }
  const col = new Color();
  return (recipe: CmfVariant, others?: readonly CmfVariant[]) => {
    if (!active) {
      if (!recipe.foldColors && !others?.some((other) => other.foldColors)) return;
      enableBands();
    }
    zones.forEach((z, i) => {
      const value = zoneColor(recipe, z);
      col.set(value);
      const hide = others?.every((r) => zoneColor(r, z) === value);
      tint[i].set(col.r, col.g, col.b, hide ? -1 : recipe.foldColors?.[z.id] ? 1 : 0);
    });
  };
}

// Exporters cannot serialize shader callbacks. Bake the evaluated bands into
// the standard glTF COLOR_0 attribute on an export-only copy instead.
export function bakeFoldColors(geo: BufferGeometry, zones: readonly FoldZone[], recipe: CmfVariant) {
  const result = geo.clone();
  const colors = new Float32Array(geo.getAttribute("position").count * 3);
  const occlusion=geo.getAttribute("color");
  for (const zone of zones) {
    const color = new Color(zoneColor(recipe, zone));
    for (let v = zone.first * 3; v < (zone.first + zone.count) * 3; v++){
      color.toArray(colors,v*3);
      if(occlusion) for(let j=0;j<3;j++)colors[v*3+j]*=occlusion.getComponent(v,j);
    }
  }
  result.setAttribute("color", new BufferAttribute(colors, 3));
  return result;
}
