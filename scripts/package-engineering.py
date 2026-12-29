"""Assemble a clean 7.1 offline review package using the browser-verified pilot."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys
import zipfile

ROOT=Path(__file__).resolve().parents[1]
CHECKS=ROOT/"output"/"playwright"/"engineering"
NAME="SUPER-A-7.1"
BASE=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else ROOT/"output"/"study"/"release"
TARGET=BASE/NAME
ZIP=BASE/(NAME+".zip")
def digest(p:Path):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def copy(path,relative):
    dest=TARGET/relative
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(path,dest)

def main():
    if (TARGET.exists() and any(TARGET.iterdir())) or ZIP.exists():
        raise FileExistsError("Choose a fresh destination to preserve the previous release.")
    version=json.loads((ROOT/"package.json").read_text(encoding="utf-8"))["version"]
    assert version=="7.1.0"
    source=(ROOT/"dist-offline"/"index.html").read_text(encoding="utf-8")
    pilot=(CHECKS/"waterbomb-V01.engineering.json").read_text(encoding="utf-8")
    project=json.loads(pilot)
    qa=json.loads((CHECKS/"qa.json").read_text(encoding="utf-8"))
    assert qa["marks"]==5 and qa["offline"] and qa["preserved_after_cmf"]
    assert project["sha256"]==json.loads((ROOT/"src/study/assets/construction.json").read_text(encoding="utf8"))["records"][0]["sha256"]
    assert project==json.loads((CHECKS/"roundtrip.json").read_text(encoding="utf8"))
    assert project["rev"]==1 and project["cuts"]=={"C":184,"E":47}
    assert all(not m.get("photo") and m["status"]=="open" for m in project["marks"])
    assert list(project["plates"])==["outer"] and project["plates"]["outer"]["original"]
    assert not project["plates"]["outer"].get("calibration")
    assert '<html lang="en">' in source and 'v7.1.0</title>' in source and 'id="root"' in source
    # No executable interpolation. The app validates this sample exactly as an imported JSON.
    source=source.replace('<html lang="en">','<html lang="zh-CN" data-engineering="zh">',1)
    sample='<script type="application/json" id="engineering-example">'+pilot.replace("<","\\u003c")+'</script>'
    source=source.replace('<div id="root"></div>',sample+'<div id="root"></div>',1)
    assert source.count('id="engineering-example"')==1
    TARGET.mkdir(parents=True,exist_ok=True)
    (TARGET/(NAME+".html")).write_text(source,encoding="utf-8",newline="\n")
    for ext,label in [("pdf","水雷折-V01-工程评审.pdf"),("svg","水雷折-V01-三视图与剖面.svg"),("engineering.json","水雷折-V01.engineering.json")]:
        copy(CHECKS/("waterbomb-V01."+ext),label)
    for filename in ["editor.png","pilot.png","P25.png","qa.json"]:
        copy(CHECKS/filename,Path("Checks")/filename)
    copy(ROOT/"docs/engineering-7.1.md","先看这里.md")
    copy(ROOT/"src/engineering/fonts/OFL.txt","Licenses/ReviewSC-OFL.txt")
    for path in ["pdfjs-dist/LICENSE","pdfjs-dist/cmaps/LICENSE","pdf-lib/LICENSE.md",
                 "pdfjs-dist/standard_fonts/LICENSE_LIBERATION","pdfjs-dist/standard_fonts/LICENSE_FOXIT"]:
        copy(ROOT/"node_modules"/path,"Licenses/"+path.replace("/","-")+".txt")
    for file in (ROOT/"node_modules"/"pdfjs-dist"/"wasm").glob("LICENSE*"):
        copy(file,"Licenses/"+file.name+".txt")
    deps=json.loads((ROOT/"package.json").read_text(encoding="utf-8"))["dependencies"]
    notices=[]
    for key in sorted(deps):
        folder=ROOT/"node_modules"/key
        obj=json.loads((folder/"package.json").read_text(encoding="utf-8"))
        notices.append("  ".join([key,obj["version"],str(obj.get("license","see distribution"))]))
        for path in folder.glob("LICENSE*"):
            if path.is_file():copy(path,"Licenses/"+key.replace("/","-")+"-"+path.name+".txt")
    (TARGET/"Licenses"/"packages.txt").write_text("\n".join(notices)+"\n",encoding="utf-8")
    # Source allowlist. Do not include local profiles, caches, recordings or QA inputs.
    for f in ["README.md","package.json","package-lock.json","index.html","tsconfig.json","vite.config.ts",".gitignore",".gitattributes"]:
        copy(ROOT/f,"Source/"+f)
    exts={".ts",".tsx",".json",".mjs",".cjs",".css",".md",".jpg",".png",".glb",".py",".txt",".woff"}
    for d in ["src","tests","docs","scripts","exports"]:
        for path in (ROOT/d).rglob("*"):
            if path.is_file() and not path.is_symlink() and path.suffix.lower() in exts and "__pycache__" not in path.parts:
                copy(path,Path("Source")/path.relative_to(ROOT))
    paths=sorted(p for p in TARGET.rglob("*") if p.is_file())
    manifest=[]
    for path in paths:
        rel=path.relative_to(TARGET).as_posix()
        if re.search(r"(?i)(node_modules|\.env|__pycache__|\.mp[34]$|\.wav$|\.tmp$|\.log$|^\.git/|\.safetensors$)",rel):
            raise ValueError("Unexpected release content: "+rel)
        manifest.append(digest(path)+"  "+rel)
    (TARGET/"SHA256SUMS.txt").write_text("\n".join(manifest)+"\n",encoding="utf-8",newline="\n")
    with zipfile.ZipFile(ZIP,"x",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as out:
        for path in sorted(TARGET.rglob("*")):
            if path.is_file():out.write(path,path.relative_to(BASE).as_posix())
    with zipfile.ZipFile(ZIP) as archive:
        assert archive.testzip() is None and len(archive.namelist())==len(manifest)+1
        for s in manifest:
            expected,name=s.split("  ",1)
            assert hashlib.sha256(archive.read(NAME+"/"+name)).hexdigest()==expected
    print(TARGET)
    print(len(paths)+1,"files",ZIP.stat().st_size,"bytes",digest(ZIP))

if __name__=="__main__":
    main()
