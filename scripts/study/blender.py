"""Make an editable review file from the verified GLBs.

Run in Blender 5.1 after npm run build:study from the project root:
  blender -b --factory-startup --python-exit-code 1 -P scripts/study/blender.py
No UI, add-ons, external textures or source .blend are required.
"""
from pathlib import Path
from hashlib import sha256
from math import radians
import json
import struct
import bpy
from mathutils import Vector, Quaternion

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "output/study"
ASSETS = ROOT / "src/study/assets"
BOOK = json.loads((ASSETS / "construction.json").read_text(encoding="utf-8"))
LABELS = ["W1", "W2", "M", "Y"]
TITLE = ["Waterbomb 1.00", "Waterbomb 1.12", "Miura", "Yoshimura"]
FILE = DEST / "SUPER-A-7.0.blend"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
main = bpy.context.scene
world = bpy.data.worlds.new("Soft grey studio")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (.62, .74, .79, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = .58

def setup(s):
    s.unit_settings.system = "METRIC"
    s.unit_settings.length_unit = "MILLIMETERS"
    s.world = world
    s.render.engine = "CYCLES"
    s.cycles.samples = 24
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.render.resolution_x = 1920
    s.render.resolution_y = 1080
    s.render.resolution_percentage = 100
    s.view_settings.view_transform = "AgX"
    s.render.film_transparent = False
    s.render.image_settings.file_format = "PNG"
    s.render.filepath = "//renders/" + s.name + ".png"

def group(owner, name):
    coll = bpy.data.collections.new(name)
    owner.children.link(coll)
    return coll

def place(owner, name, data=None):
    ob = bpy.data.objects.new(name, data)
    owner.objects.link(ob)
    return ob

def camera(owner, label, direction, size, roll=0, center=(0,0,.059)):
    cam = bpy.data.cameras.new(label)
    ob = place(owner, label, cam)
    cam.type = "ORTHO"
    cam.ortho_scale = size
    cam.clip_start = .0005
    cam.clip_end = 20
    cam.lens = 70
    cam.passepartout_alpha = .90
    cam.display_size = .048
    ob.location = Vector(center)+Vector(direction)
    ob.rotation_euler = ((-Vector(direction)).to_track_quat("-Z","Y") @ Quaternion((0,0,1), radians(roll))).to_euler()
    ob.hide_select = True
    return ob

rig = group(main.collection,"Studio · lighting and views")
def softbox(name, xyz, watts, size, rgb):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.shape = "DISK"
    lamp.energy = watts
    lamp.size = size
    lamp.color = rgb
    ob = place(rig,name,lamp)
    ob.location = xyz
    ob.rotation_euler = (Vector((0,0,.06))-ob.location).to_track_quat("-Z","Y").to_euler()
    ob.hide_select = True

softbox("Key · textile",(-.32,-.43,.55),7,.46,(.95,.99,1))
softbox("Rear · edge",(.12,.31,.40),9,.34,(.73,.91,1))
softbox("Heel · fill",(.48,-.16,.21),2.4,.27,(.96,1,.96))
softbox("Tread · bounce",(-.02,-.15,-.25),.92,.35,(.62,.79,.93))
hero = camera(rig,"01 Three-quarter",(-.3,-1,.18),.337)
side = camera(rig,"02 Profile",(0,-1,0),.32)
poster = camera(rig,"03 Poster · P28",(-.068,-1,.094),.39,-26.76)
sole = camera(rig,"04 Tread",(0,-.0001,-1),.33,180)
top = camera(rig,"05 Top",(0,-.0001,1),.33)
heel = camera(rig,"06 Heel",(.92,-.57,.22),.321)

def color(hexcode):
    values = [int(hexcode[i:i+2],16)/255. for i in (0,2,4)]
    return tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in values)+(1.,)

palette = {
  "midsole.shell":"e4ecef", "midsole.folds":"f5f8fa", "midsole.bridge":"f1f5f6",
  "midsole.window":"589d9d","midsole.forefoot":"e5edf0", "outsole.rubber":"15181a",
  "upper.vamp":"87d0d7","upper.lateral":"8ed5d8","upper.medial":"8ed5d8",
  "upper.heel":"80c4cb","upper.tongue":"afe0de","upper.collar":"121619","upper.laces":"101417",
}

def material(name,region,layer):
    knit = region.startswith("upper.") and layer=="base"
    trim = region in ("upper.laces","upper.collar")
    matte = region in ("midsole.shell","midsole.forefoot","midsole.window")
    mat=bpy.data.materials.new(name)
    col=color("0b0d10" if layer=="print" else "c8efed" if layer=="film" else palette[region])
    mat.diffuse_color=col
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    connect=mat.node_tree.links.new
    bs=nodes.get("Principled BSDF")
    bs.location=(620,230)
    nodes["Material Output"].location=(945,230)
    bs.inputs["Roughness"].default_value=.78 if knit or matte else .55 if layer=="base" else .46
    bs.inputs["Base Color"].default_value=col
    def add(kind,label,x,y):
        n=nodes.new("ShaderNode"+kind)
        n.label=label
        n.location=(x,y)
        return n
    if layer=="film":
        bs.inputs["Alpha"].default_value=.15
        bs.inputs["Coat Weight"].default_value=.28
        mat.diffuse_color=col[:3]+(.15,)
    if layer!="base":
        return mat
    ao=add("VertexColor","Baked visibility", -50,530)
    ao.layer_name="Visibility"
    ink=add("RGB","CMF · base colour",-800,620)
    ink.outputs[0].default_value=col
    base=ink.outputs[0]
    if knit:
        bs.inputs["Sheen Weight"].default_value=.18
        bs.inputs["Sheen Tint"].default_value=col
        if not trim and region!="upper.tongue":
            coords=add("TexCoord","Local position",-1220,380)
            sep=add("SeparateXYZ","Height",-1020,380)
            ramp=add("MapRange","Hem → collar",-790,380)
            ramp.inputs["From Min"].default_value=.041
            ramp.inputs["From Max"].default_value=.088
            ramp.interpolation_type='SMOOTHSTEP'
            connect(coords.outputs["Object"],sep.inputs[0])
            connect(sep.outputs[2],ramp.inputs[0])
            gradient=add("MixRGB","Sea Mist",-505,610)
            gradient.inputs[1].default_value=color("387e90")
            connect(ramp.outputs[0],gradient.inputs[0])
            connect(base,gradient.inputs[2])
            base=gradient.outputs[0]
    multiply=add("MixRGB","Tint × visibility",210,450)
    multiply.blend_type='MULTIPLY'
    multiply.inputs[0].default_value=.8
    connect(base,multiply.inputs[1])
    connect(ao.outputs[0],multiply.inputs[2])
    tex=add("TexCoord","Surface coordinates",-1260,-50)
    if knit:
        wave=add("TexWave","Warp yarn",-920,-80)
        weft=add("TexWave","Weft yarn",-920,-483)
        wave.bands_direction="X"
        weft.bands_direction="Y"
        density=240 if region=="upper.vamp" else 450 if trim else 351
        for i,n in enumerate((wave,weft)):
            connect(tex.outputs["UV"],n.inputs["Vector"])
            n.inputs["Scale"].default_value=density*(1. if i==0 else .64)
            n.inputs["Distortion"].default_value=1.18
            n.inputs["Detail"].default_value=1.
            n.inputs["Detail Scale"].default_value=.65
        weave=add("Math","Interlace",-546,-138)
        weave.operation='MULTIPLY'
        connect(wave.outputs[0],weave.inputs[0])
        connect(weft.outputs[0],weave.inputs[1])
        height=weave.outputs[0]
        grain=add("MixRGB","Yarn contrast",383,325)
        grain.blend_type="MULTIPLY"
        grain.inputs[0].default_value=.45 if region=="upper.vamp" else .23
        connect(multiply.outputs[0],grain.inputs[1])
        connect(height,grain.inputs[2])
        connect(grain.outputs[0],bs.inputs["Base Color"])
    else:
        noise=add("TexNoise","Pore texture",-875,-23)
        noise.inputs["Scale"].default_value=2050
        noise.inputs["Detail"].default_value=2
        connect(tex.outputs["Object"],noise.inputs[0])
        height=noise.outputs["Fac"]
        connect(multiply.outputs[0],bs.inputs["Base Color"])
    bump=add("Bump","Microrelief",174,-115)
    bump.inputs["Strength"].default_value=.28 if knit else .17
    bump.inputs["Distance"].default_value=.00023 if knit else .000078
    connect(height,bump.inputs["Height"])
    connect(bump.outputs[0],bs.inputs["Normal"])
    return mat


def read_glb(record):
    data=(ASSETS/(record["revision"]+".glb")).read_bytes()
    assert sha256(data).hexdigest()==record["sha256"]
    count=struct.unpack_from("<I",data,12)[0]
    doc=json.loads(data[20:20+count])
    def fetch(index):
        a=doc["accessors"][index]
        v=doc["bufferViews"][a["bufferView"]]
        dim={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]]
        layout=struct.Struct("<"+str(dim)+{5126:"f",5125:"I",5123:"H",5121:"B"}[a["componentType"]])
        start=28+count+v["byteOffset"]+a.get("byteOffset",0)
        return list(layout.iter_unpack(data[start:start+layout.size*a["count"]]))
    for node in doc["nodes"]:
        prim=doc["meshes"][node["mesh"]]["primitives"][0]
        attrib={k:fetch(i) for k,i in prim["attributes"].items()}
        indices=[a[0] for a in fetch(prim["indices"])] if "indices" in prim else list(range(len(attrib["POSITION"])))
        yield node,attrib,indices

def xyz(q):
    return (-q[0],q[2],q[1])

def make_mesh(label,raw,indices):
    # The renderer uses independent corners to color fold bands. Rejoin
    # coincident points for editing and keep the normals, UV and AO per loop.
    vertices=[]
    lookup={}
    triangles=[]
    corners=[]
    for k in range(0,len(indices),3):
        tri=indices[k:k+3]
        face=[]
        for j in tri:
            x,y,z=xyz(raw["POSITION"][j])
            co=(x+.14,y,z)
            if co not in lookup:
                lookup[co]=len(vertices)
                vertices.append(co)
            face.append(lookup[co])
        if len(set(face))<3:
            continue
        triangles.append(face)
        corners.extend(tri)
    mesh=bpy.data.meshes.new(label)
    mesh.from_pydata(vertices,[],triangles)
    mesh.update()
    assert len(mesh.loops)==len(corners)
    mesh.polygons.foreach_set("use_smooth",[True]*len(mesh.polygons))
    for key,data in (("UVMap","TEXCOORD_0"),("Pattern","TEXCOORD_1")):
        if data not in raw: continue
        uv=mesh.uv_layers.new(name=key)
        uv.data.foreach_set("uv",[v for i in corners for v in (raw[data][i][0],1-raw[data][i][1])])
    mesh.uv_layers.active_index=0
    if "COLOR_0" in raw:
        attr=mesh.color_attributes.new(name="Visibility",type="FLOAT_COLOR",domain="CORNER")
        attr.data.foreach_set("color",[v/255 for i in corners for v in raw["COLOR_0"][i]])
    mesh.normals_split_custom_set([xyz(raw["NORMAL"][i]) for i in corners])
    mesh.update()
    return mesh

assemblies=[]
counts=[]
for i,record in enumerate(BOOK["records"]):
    code=LABELS[i]
    s=main if i==0 else bpy.data.scenes.new(TITLE[i])
    s.name="0"+str(i+1)+" · "+TITLE[i]
    setup(s)
    if i>0: s.collection.children.link(rig)
    s.camera=hero
    s["GLB_SHA256"]=record["sha256"]
    s["revision"]=record["revision"]
    s["source_pages"]=record["referencePages"]
    s["status"]=record["lineage"]
    s["paper_angle_degrees"]=record["paper"]["degrees"]
    family=group(s.collection,code+" · "+TITLE[i])
    assemblies.append(family)
    main_parts={k:group(family,code+" / "+k) for k in ("01 Upper","02 Fold zones","03 Sole and bridge","04 Film and logo")}
    root=place(family,code+" | assembly")
    root.empty_display_size=.003
    root["GLB_SHA256"]=record["sha256"]
    root["sole_SHA256"]=record["soleSha256"]
    root["Build_SHA256"]=record["sourceHash"]
    root["measurement_mm"]=json.dumps(record["probes"],separators=(",",":"))
    n=0
    for node,raw,faces in read_glb(record):
        region=node["extras"]["cmfRegion"]
        layer=node["extras"]["cmfLayer"]
        zones=node["extras"].get("sections") or [None]
        for zone in zones:
            if zone:
                label=code+" / "+zone["id"]+" · "+zone["name"]
                sub=faces[3*zone["first"]:3*(zone["first"]+zone["count"])]
                bucket=main_parts["02 Fold zones"]
            else:
                label=code+" / "+node["name"].replace("cmf_","")
                sub=faces
                bucket=main_parts["04 Film and logo" if layer!="base" else "01 Upper" if region.startswith("upper.") else "03 Sole and bridge"]
            mesh=make_mesh(label,raw,sub)
            obj=place(bucket,label,mesh)
            obj.parent=root
            obj["cmfRegion"]=region
            obj["cmfLayer"]=layer
            obj["sourceNode"]=node["name"]
            if zone:
                obj["zone"]=zone["id"]
                obj["startTriangle"]=zone["first"]
                obj["triangleCount"]=zone["count"]
                obj["sourceFeature"]=zone["feature"]
            mat=material(label,region,layer)
            mesh.materials.append(mat)
            obj.color=mat.diffuse_color
            n+=len(mesh.polygons)
    counts.append(n)
    print("STUDY",s.name,n,"triangles",len(family.all_objects),"objects")
    manifest=json.loads((ASSETS/(record["revision"]+".json")).read_text(encoding="utf-8"))
    f=sum(a["faceCount"] for a in manifest["regions"])
    assert n==f,(n,f)

comp=bpy.data.scenes.new("05 · Common last")
setup(comp)
comp.collection.children.link(rig)
comp.render.resolution_y=780
comp.render.resolution_x=3000
comp.camera=camera(comp.collection,"07 Three silhouettes",(0,-1,.04),.96,0,(0,0,.059))
for j,i in enumerate((0,2,3)):
    ob=place(comp.collection,TITLE[i])
    ob.instance_type="COLLECTION"
    ob.instance_collection=assemblies[i]
    ob.location.x=(j-1)*.317
    ob.empty_display_size=.004

paper_scene=bpy.data.scenes.new("06 · Paper study")
setup(paper_scene)
paper_scene.collection.children.link(rig)
paper_scene.camera=camera(paper_scene.collection,"08 Flat and folded",(.003,-1,.17),.32,0,(0,0,0))
def solid_mat(name,value):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=color(value)
    mat.use_nodes=True
    mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value=color(value)
    return mat
sheet=solid_mat("Paper","ccdfdc")
pen={k:solid_mat(k,c) for k,c in {"M":"d15024","V":"0565bf","B":"263235"}.items()}
for j,net in enumerate(json.loads((DEST / "patterns/nets.json").read_text(encoding="utf-8"))):
    name=net["family"].capitalize()
    col=group(paper_scene.collection,name+" · Patterns")
    for k,stage in enumerate(["flat","formed"]):
        entry=net[stage]
        label=name+" | "+stage
        m=bpy.data.meshes.new(label)
        pts=[(.001*x,-.001*z,.001*y) for x,y,z in entry["points"]]
        m.from_pydata(pts,[],entry["faces"])
        m.update()
        m.materials.append(sheet)
        ob=place(col,label,m)
        ob.location=((j-1)*.097,0,.034-k*.073)
        ob["degrees"]=net["spec"]["degrees"] if k else 0
        ob["paper_type"]=net["family"]
        for kind in ["M","V","B"]:
            data=bpy.data.curves.new(label+" "+kind,"CURVE")
            data.dimensions="3D"
            data.bevel_depth=.00024 if kind!="B" else .00015
            data.bevel_resolution=2
            data.materials.append(pen[kind])
            for u,v,c in entry["creases"]:
                if kind!=c:continue
                spl=data.splines.new("POLY")
                spl.points.add(1)
                spl.points[0].co=(*pts[u],1.)
                spl.points[1].co=(*pts[v],1.)
            lines=place(col,data.name,data)
            lines.parent=ob

bpy.data.texts.new("00 · 使用说明.txt").write("""SUPER A 07   ·   形态与工艺研究
01、02 水雷折两档后窗。03 三浦折。04 吉村折。05 三款同机位。06 二维与折后纸样。
上方场景选择器可切换。每款 02 Fold zones 可逐区编辑。材质 CMF · base colour 控制颜色。
三维纸样和模压重建是两个层次。平面图橙色山折、蓝色谷折、深灰裁边。
单位为米，界面使用毫米。各鞋中点在世界 X=0。GLB 距后跟 x 毫米换算为 Blender X=0.14-x/1000。
水雷折是对 P.24–30 的外形解释，三浦折与吉村折为衍生方案。原稿无鞋楦与模具精确尺寸。
原始 GLB 经过同位顶点合并。折面对象自带原网格的分区编码、首三角面编号和三角面数量。
此文件用 Blender 节点近似织纹、色彩和微孔。CMF 配方与联动编辑以工作台为准。
模型由多片开放表面和相交壳体组成，用于形态研究，不能直接作为模具或力学分析实体。
""")
bpy.data.texts.new("01 · construction.json").write(json.dumps(BOOK,ensure_ascii=False,indent=2))
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type!="VIEW_3D": continue
        space=area.spaces.active
        space.clip_start=.0005
        space.clip_end=20
        space.overlay.show_overlays=False
        space.shading.type="SOLID"
        space.shading.color_type="MATERIAL"
        space.shading.light="STUDIO"
        space.shading.show_cavity=True
        space.shading.cavity_type="BOTH"
        v=space.region_3d
        v.view_location=(0,0,.06)
        v.view_distance=.31
        v.view_rotation=hero.rotation_euler.to_quaternion()
        v.view_perspective="CAMERA"
        v.view_camera_zoom=15
bpy.context.window.scene=main
bpy.ops.wm.save_as_mainfile(filepath=str(FILE),compress=True)
print("WROTE",FILE,counts)
