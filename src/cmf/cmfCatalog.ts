import { FOLD_NAMES, readCmfManifest, type CmfAsset, type ShoeFold } from "./cmfProject.ts";
import { registerCmfAssetUrl } from "./cmfAsset.ts";
import waterbombUrl from "./assets/super-a-waterbomb-02.glb?url";
import waterbombManifest from "./assets/super-a-waterbomb-02.json";
import wideWaterbombUrl from "./assets/super-a-waterbomb-02-h112.glb?url";
import wideWaterbombManifest from "./assets/super-a-waterbomb-02-h112.json";
import miuraUrl from "./assets/super-a-miura-01.glb?url";
import miuraManifest from "./assets/super-a-miura-01.json";
import yoshimuraUrl from "./assets/super-a-yoshimura-01.glb?url";
import yoshimuraManifest from "./assets/super-a-yoshimura-01.json";

function loadAsset(manifestJson: unknown, url: string): CmfAsset {
  const manifest = readCmfManifest(manifestJson);
  if (url.startsWith("data:")) {
    const comma = url.indexOf(",");
    return { manifest, glbBase64: comma >= 0 ? url.slice(comma + 1) : "" };
  }
  registerCmfAssetUrl(manifest.sha256, url);
  return { manifest, glbBase64: "" };
}

export interface FoldEntry {
  key: ShoeFold;
  label: string;
  asset: CmfAsset;
}

export const FOLD_ENTRIES: readonly FoldEntry[] = [
  { key: "waterbomb", label: FOLD_NAMES.waterbomb, asset: loadAsset(waterbombManifest, waterbombUrl) },
  { key: "miura", label: FOLD_NAMES.miura, asset: loadAsset(miuraManifest, miuraUrl) },
  { key: "yoshimura", label: FOLD_NAMES.yoshimura, asset: loadAsset(yoshimuraManifest, yoshimuraUrl) },
];

export const WIDE_WATERBOMB = loadAsset(wideWaterbombManifest, wideWaterbombUrl);

export const CMF_ASSEMBLIES: readonly CmfAsset[] = [
  ...FOLD_ENTRIES.map(entry => entry.asset),
  WIDE_WATERBOMB,
];
