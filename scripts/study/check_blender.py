"""Read the saved .blend in a new Blender process and verify it against construction.json."""
import bpy, json, sys
from pathlib import Path
root = Path(__file__).resolve().parents[2]
dst = root / 'output/study'
src = root / 'src/study/assets'
(dst/'verify').mkdir(exist_ok=True, parents=True)
book = json.loads((src / 'construction.json').read_text(encoding='utf-8'))
bpy.ops.wm.open_mainfile(filepath=str(dst/'SUPER-A-7.0.blend'), load_ui=False)
scenes = sorted(bpy.data.scenes, key=lambda s:s.name)
assert len(scenes)==6
assert not list(bpy.data.libraries)
assert not [i for i in bpy.data.images if i.source == 'FILE' and not i.packed_file and i.filepath]
items=[]
for s, rec in zip(scenes,book['records']):
    assert s['GLB_SHA256'] == rec['sha256']
    meshes = [o for o in s.objects if o.type=='MESH']
    assert all(o.data.uv_layers and o.active_material and o.active_material.node_tree for o in meshes)
    manifest=json.loads((src/(rec['revision']+'.json')).read_text(encoding='utf-8'))
    n=sum(len(o.data.polygons) for o in meshes)
    assert n==sum(r["faceCount"] for r in manifest["regions"])
    assert set(o["cmfRegion"] for o in meshes)=={r["id"] for r in manifest["regions"]}
    folds={o['zone']:o for o in meshes if 'zone' in o}
    assert len(folds)==len(rec["zones"])
    for zone in rec['zones']:
        o=folds[zone['id']]
        assert o["startTriangle"]==zone["first"] and o["triangleCount"]==len(o.data.polygons)==zone["count"]
        assert o.data.color_attributes.get("Visibility")
    print("RELOADED",s.name,n,len(folds))
    items.append([s.name,rec["sha256"],n,len(folds)])
assert len([o for o in scenes[-1].objects if o.type=="MESH"])==6
assert len([o for o in scenes[-2].objects if o.instance_collection])==3
(dst/"verify/blender.json").write_text(json.dumps(items,indent=2),encoding='utf-8')
if '--render-check' in sys.argv:
    for i in [0,4,5]:
        s=scenes[i]
        bpy.context.window.scene=s
        s.cycles.samples=6
        s.render.resolution_percentage=50
        s.render.filepath=str(dst/("verify/scene-"+str(i)+".png"))
        bpy.ops.render.render(write_still=True)
