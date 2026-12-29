import { useEffect, useRef, useState } from "react";
import {
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { disposeAssetScene, loadCmfScene } from "../cmf/cmfAsset.ts";
import type { CmfVariant } from "../cmf/cmfProject.ts";
import type { Cuts } from "./model.ts";
import { stations } from "./geometry.ts";
import { tr, type Model } from "./work.ts";
import { RotateCcw } from "lucide-react";

type Props = {
  model: Model;
  palette: CmfVariant;
  cuts: Cuts;
  show: boolean;
  upper: boolean;
  zone: string;
  onPick: (id: string) => void;
};
export function Preview(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const refresh = useRef<() => void>(() => {});
  const reset = useRef<() => void>(() => {});
  const [failed, setFailed] = useState(false);
  const latest = useRef(props);
  const { model, palette } = props;
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => {
    refresh.current();
  }, [props.cuts, props.upper, props.zone, props.show]);
  useEffect(() => {
    const el = host.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const world = new Scene(),
      camera = new OrthographicCamera(-0.16, 0.16, 0.085, -0.085, 0.01, 4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minZoom = 0.7;
    controls.maxZoom = 3.8;
    const target = new Vector3(0.14, 0.058, 0);
    const render = () => renderer.render(world, camera);
    reset.current = () => {
      controls.target.copy(target);
      camera.position.copy(target).add(new Vector3(0.36, 0.19, -0.85));
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.update();
      render();
    };
    reset.current();
    controls.addEventListener("change", render);
    const rim = new DirectionalLight(0xffffff, 1.8);
    rim.position.set(0.5, 0.8, 0.7);
    const key = new DirectionalLight(0xfffafa, 2.35);
    key.position.set(0.2, 0.65, -0.6);
    world.add(new HemisphereLight(0xf1fbff, 0xb9c2cf, 1.55), rim, key);
    const marks = new Group();
    world.add(marks);
    const planes = stations.map(() => {
      const m = new Mesh(
        new PlaneGeometry(0.128, 0.066),
        new MeshBasicMaterial({
          color: 0x00a789,
          side: DoubleSide,
          opacity: 0.24,
          transparent: true,
          depthWrite: false,
        }),
      );
      m.rotation.y = Math.PI / 2;
      marks.add(m);
      return m;
    });
    const resize = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      const half = Math.max(0.16, (0.077 * w) / h);
      camera.left = -half;
      camera.right = half;
      camera.top = (half * h) / w;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      render();
    });
    resize.observe(el);
    let dead = false,
      shoe: Group | undefined;
    let highlighted: Mesh | undefined;
    const color = new MeshStandardMaterial({ color: "#00ad95", roughness: 0.46, side: DoubleSide });
    refresh.current = () => {
      const { cuts, show, zone, upper } = latest.current;
      planes.forEach((p, i) => {
        p.position.set(cuts[stations[i]] / 1000, 0.028, 0);
        p.visible = show;
      });
      shoe?.traverse((m) => {
        if (m instanceof Mesh && /cmf_(upper|print|film)/.test(m.name))
          m.visible = upper && m.userData.enabled !== false;
      });
      if (highlighted) {
        const range = model.record.zones.find((z) => z.id === zone);
        highlighted.visible = !!range;
        if (range) highlighted.geometry.setDrawRange(range.first * 3, range.count * 3);
      }
      render();
    };
    loadCmfScene(model.asset)
      .then((g) => {
        if (dead) {
          disposeAssetScene(g);
          return;
        }
        shoe = g;
        let folds: Mesh | undefined;
        g.traverse((m) => {
          if (!(m instanceof Mesh)) return;
          const a = palette.assignments[m.userData.cmfRegion];
          const layer = m.userData.cmfLayer;
          const print = layer === "print",
            film = layer === "film";
          m.userData.enabled = print ? a?.print?.enabled !== false : film ? a?.film?.enabled !== false : true;
          const tint = (print ? a?.print?.color : film ? a?.film?.tint : a?.color) || "#c6dce2";
          const mat = m.material as MeshStandardMaterial;
          if (mat.color) mat.color.copy(new Color(tint));
          mat.side = DoubleSide;
          mat.metalness = 0.015;
          mat.roughness = 0.74;
          if (film) {
            mat.transparent = true;
            mat.opacity = a?.film?.strength ?? 0.2;
          }
          if (m.name === "cmf_midsole_folds") {
            folds = m;
            if (palette.foldColors && Object.keys(palette.foldColors).length) {
              // Never mutate the CMF viewer's shared geometry or material.
              const geometry = m.geometry.clone();
              geometry.clearGroups();
              const materials = [mat];
              for (const zone of model.record.zones) {
                const tint = palette.foldColors[zone.id];
                const index = tint ? materials.length : 0;
                if (tint) {
                  const variant = mat.clone();
                  variant.color.set(tint);
                  materials.push(variant);
                }
                geometry.addGroup(zone.first * 3, zone.count * 3, index);
              }
              m.geometry = geometry;
              m.material = materials;
            }
          }
        });
        world.add(g);
        if (folds) {
          highlighted = new Mesh(folds.geometry.clone(), color);
          highlighted.position.copy(folds.position);
          highlighted.rotation.copy(folds.rotation);
          highlighted.scale.copy(folds.scale);
          color.polygonOffset = true;
          color.polygonOffsetFactor = -2;
          color.polygonOffsetUnits = -1;
          folds.parent!.add(highlighted);
        }
        refresh.current();
      })
      .catch(() => {
        if (!dead) setFailed(true);
      });
    const ray = new Raycaster();
    let start = new Vector2();
    function down(e: PointerEvent) {
      start = new Vector2(e.clientX, e.clientY);
    }
    function pick(e: PointerEvent) {
      if (!shoe || start.distanceTo(new Vector2(e.clientX, e.clientY)) > 5) return;
      const box = renderer.domElement.getBoundingClientRect();
      const m = new Vector2(
        (2 * (e.clientX - box.left)) / box.width - 1,
        1 - (2 * (e.clientY - box.top)) / box.height,
      );
      ray.setFromCamera(m, camera);
      const hit = ray.intersectObject(shoe, true).find((h) => h.object.visible && h.object !== highlighted);
      if (!hit || hit.object.name !== "cmf_midsole_folds") return;
      const face = hit.faceIndex ?? -1;
      const zone = model.record.zones.find((z) => face >= z.first && face < z.first + z.count);
      if (zone) latest.current.onPick(zone.id);
    }
    renderer.domElement.addEventListener("pointerdown", down);
    renderer.domElement.addEventListener("pointerup", pick);
    return () => {
      dead = true;
      resize.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", down);
      renderer.domElement.removeEventListener("pointerup", pick);
      if (shoe) disposeAssetScene(shoe);
      else color.dispose();
      disposeAssetScene(marks);
      renderer.dispose();
      renderer.domElement.remove();
      refresh.current = () => {};
      reset.current = () => {};
    };
  }, [model, palette]);
  return (
    <div className="eg-preview">
      <div ref={host} className="eg-render" title={tr("拖动旋转，点选折心", "Drag to orbit, pick a fold")} />
      {failed && <span>{tr("三维预览不可用", "3D preview unavailable")}</span>}
      <button className="eg-icon" title={tr("复位视角", "Reset view")} onClick={() => reset.current()}>
        <RotateCcw size={14} />
      </button>
    </div>
  );
}
