"""Exercise the actual built workbench with Playwright and save the Waterbomb pilot.
Requires Python Playwright and Chrome (PLAYWRIGHT_CHROMIUM_EXECUTABLE overrides).
With pdfplumber installed, validate A2 size, scale, vector output and text.
No HTTP server, disabled security switches or outside network access needed.
"""
from __future__ import annotations
import json
import os
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "playwright" / "engineering"
OUT.mkdir(parents=True, exist_ok=True)
SOURCE = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else ROOT / "dist-offline" / "index.html"
PILOT = OUT / "waterbomb-V01.engineering.json"
expected = json.loads((ROOT / "src/study/assets/construction.json").read_text(encoding="utf8"))["records"][0]
results = {}

def press(page, name):
    page.locator(".eg").get_by_role("button",name=name,exact=True).first.click()

def wait(page):
    page.locator(".eg-busy").wait_for(state="hidden",timeout=45000)
    notice=page.locator(".eg-toast")
    if notice.count():
        notice.last.click(force=True)

def tap(page,x,y):
    xy=page.locator(".eg-paper").evaluate("""(element,[x,y])=>{
      const p=new DOMPoint(x,y).matrixTransform(element.getScreenCTM());
      return [p.x,p.y];
    }""",[x,y])
    page.mouse.click(*xy)

def ready(page):
    page.locator(".eg-vectors path").first.wait_for(state="attached",timeout=35000)
    page.locator(".eg-section").last.wait_for(state="visible")
    page.wait_for_timeout(620)

def capture(page,title):
    wait(page)
    page.wait_for_timeout(260)
    page.screenshot(path=OUT/(title+".png"))

def save(page,path):
    wait(page)
    with page.expect_download(timeout=20000) as event:
        press(page,"保存")
    event.value.save_as(path)
    wait(page)
    return json.loads(path.read_text(encoding="utf8"))

def verify_pdf(path):
    try:
        import pdfplumber
    except ImportError:
        results["pdf_geometry"]="skipped (install pdfplumber)"
        return
    mm = 25.4 / 72
    def span(page, x, top, width):
        return any(
            abs(line["x0"] * mm - x) < .001 and abs(line["top"] * mm - top) < .001
            and abs(line["width"] * mm - width) < .001 and line["height"] * mm < .001
            for line in page.lines
        )
    with pdfplumber.open(path) as pdf:
        assert len(pdf.pages) == 2
        front, notes = pdf.pages
        for page in pdf.pages:
            assert abs(page.width * mm - 420) < .001 and abs(page.height * mm - 594) < .001
            assert span(page, 271, 578, 100), "100 mm print witness changed"
            assert not page.images, "Pilot has a rasterized label or an uncalibrated plate"
        assert span(front, 70, 192, 280), "Design datum changed"
        assert len(front.curves) + len(front.lines) > 2000
        drawing, register = front.extract_text(), notes.extract_text()
        assert all(term in drawing for term in ["鞋底工程图", "104.63", "35.75", "78.70", "50.01"])
        assert register.count("待确认") == 5
        assert all(term in register for term in ["8.200", "9.184", "+0.984", "未校准", "N01", "N02", "D03", "N04", "N05"])
        results["pdf_geometry"] = {
            "page_mm": [420, 594], "pages": 2, "raster_images": 0,
            "print_witness_mm": 100, "design_datum_mm": 280,
        }

def export(page,ext,stem="waterbomb-V01"):
    wait(page)
    press(page,"导出图纸")
    target=OUT/(stem+"."+ext)
    with page.expect_download(timeout=45000) as event:
        press(page,"评审 PDF" if ext=="pdf" else "分层 SVG")
    event.value.save_as(target)
    wait(page)
    if ext=="svg":
        svg=ET.parse(target).getroot()
        assert svg.get("width")=="420mm" and svg.get("height")=="594mm"
        assert svg.get("viewBox")=="0 0 420 594"
        layers=svg.findall("{*}g")
        groups={g.get("id") for g in layers}
        assert len(groups)==len(layers), "Duplicate SVG layer IDs"
        for label in ("C-section","E-section","scale-100mm","section-lines"):
            assert label in groups
        data=json.loads(svg.find("{*}metadata").text)
        assert data["sha256"]==expected["sha256"] and data["cuts"]=={"C":184,"E":47}
        assert [m["id"] for m in data["marks"]]==["N01","N02","D03","N04","N05"]
        for mark in data["marks"]:
            assert "annotation-"+mark["id"] in groups and "photo" not in mark
        for label in ("outer","bottom","inner"):
            assert label+"-sole-outline" in groups
        assert not svg.findall(".//{*}image"),"Uncalibrated underlay leaked into export"
        assert len(svg.findall(".//{*}path"))>130
        results["svg_layers"]=len(groups)
    else:
        assert target.read_bytes().startswith(b"%PDF-")
        verify_pdf(target)
    return target

def note(page,loc,body,delta=None):
    panel=page.locator("dialog.eg-modal")
    panel.get_by_label("关联位置",exact=True).fill(loc)
    panel.get_by_label("复核与修改说明",exact=True).fill(body)
    if delta is not None:
        panel.get_by_placeholder("可留空，有正负").fill(str(delta))
    press(page,"保存标注")
    panel.wait_for(state="detached")

def pilot(page):
    press(page,"叠合水雷折原稿 P.25")
    wait(page)
    assert "原稿估读" in page.locator(".eg-base").inner_text()
    capture(page,"P25")
    press(page,"适合窗口")
    # Leave the estimated underlay available in the project, hidden on paper.
    press(page,"显示底图")
    press(page,"基准线")
    press(page,"版本记录")
    page.get_by_label("图纸项目名").fill("SUPER A  ·  水雷折首轮工程评审")
    press(page,"应用名称")
    press(page,"添加批注")
    tap(page,233,136-20.894)
    note(page,"H1 后跟窗口","同一测线下，标准版净高 8.200 mm，放宽版 9.184 mm。请确认打样优先采用哪一档，再按开模方向复核贯穿条件和孔上下余量。",.984)
    press(page,"添加批注")
    tap(page,96,136-16)
    note(page,"W03 前掌折心","C 剖位取 X = 184 mm。P.25 按设计长度估读约 184.5 mm，约 0.5 mm 的差异仅供定位。请用正式底图核对相邻 F1、F2 孔和折心的相对位置。")
    press(page,"两点量测")
    tap(page,96,210-51.31442)
    tap(page,96,210+53.31674)
    note(page,"C 前掌外包宽","取 C 剖面两端的投影距离。请叠加楦底口线，分别核对内、外侧的外扩余量。此值包含折心凸出部位。")
    press(page,"添加批注")
    tap(page,175,210+3.2)
    note(page,"A 中足桥","桥孔中心测线净高 13.000 mm。请核对桥肩和相邻接地区域的过渡，确认是否保留现有开窗边界。")
    press(page,"添加批注")
    tap(page,233,410-50.1182)
    note(page,"E 后跟内侧","E 剖面外包高 50.01 mm，含边墙。请提供同楦侧视底图与脚下厚度口径，以核对龙骨线、两侧包裹高度及跟差。")
    doc=save(page,PILOT)
    assert doc["sha256"]==expected["sha256"] and doc["revision"]==expected["revision"]
    assert doc["cuts"]=={"C":184,"E":47}
    assert len(doc["marks"])==5 and all(m["status"]=="open" for m in doc["marks"])
    assert not doc["layers"]["base"] and not doc["plates"]["outer"].get("calibration")
    assert doc["plates"]["outer"]["w"]==1278 and doc["plates"]["outer"]["h"]==632
    assert doc["marks"][0]["delta"]==.984
    assert abs(doc["marks"][2]["end"][1]-doc["marks"][2]["at"][1]-104.631)<.003
    assert "inspection" not in doc
    return doc

def run():
    with sync_playwright() as pw:
        exe=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        browser=pw.chromium.launch(**({"executable_path":exe} if exe else {"channel":"chrome"}))
        results["chrome"]=browser.version
        errors=[]
        remote=[]
        page=browser.new_page(viewport={"width":1520,"height":960},accept_downloads=True,locale="zh-CN",offline=True)
        page.set_default_timeout(12000)
        page.on("pageerror",lambda e:errors.append(str(e)[:400]))
        page.on("console",lambda m:errors.append(m.text[:300]) if m.type=="error" else None)
        page.on("request",lambda r:remote.append(r.url[:140]) if r.url.startswith(("https:","http:")) else None)
        packaged=SOURCE.name!="index.html"
        try:
            if not packaged:
                page.add_init_script("try {localStorage.setItem('super-a.language','zh')}catch{}")
            page.goto(SOURCE.as_uri()+("" if packaged else "#engineering"))
            ready(page)
            assert "v7.1.0" in page.title()
            assert page.locator(".eg-head h1").inner_text()=="工程评审"
            if not packaged:
                capture(page,"editor")
                doc=pilot(page)
            else:
                doc=save(page,OUT/"restored.engineering.json")
                assert doc==json.loads(PILOT.read_text(encoding="utf8"))
            capture(page,"pilot")
            pdf=export(page,"pdf")
            svg=export(page,"svg")
            results["pdf_bytes"]=pdf.stat().st_size
            results["svg_bytes"]=svg.stat().st_size
            if packaged:
                press(page,"另开空白图纸")
                assert page.locator(".eg-note").count()==0
                press(page,"载入评审样例")
                assert page.locator(".eg-note").count()==5
            page.locator(".eg-base input[type=file]").set_input_files(pdf)
            page.locator("dialog input[type=number]").fill("2")
            press(page,"导入选定页")
            wait(page)
            assert "p.2" in page.locator(".eg-base").inner_text()
            page.locator(".eg-base input[type=file]").set_input_files(svg)
            wait(page)
            assert svg.name in page.locator(".eg-base").inner_text()
            page.locator(".eg-nav input[type=file]").set_input_files(PILOT)
            press(page,"打开并替换")
            ready(page)
            assert save(page,OUT/"roundtrip.json")==doc
            p=page.locator(".eg")
            p.get_by_title("返回 CMF").click()
            page.locator(".sa-head").wait_for(state="visible")
            page.wait_for_timeout(1000)
            capture(page,"cmf")
            page.locator(".sa-drawing").click()
            ready(page)
            assert page.locator(".eg-note").count()==5
            results.update({
                "offline": True, "pdf_import": True, "svg_import": True,
                "preserved_after_cmf": True, "version": doc["rev"],
                "marks": len(doc["marks"]),
            })
            assert not remote,remote
            assert not errors,errors
            print(json.dumps(results,ensure_ascii=False,indent=2))
            (OUT/"qa.json").write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf8")
        except Exception:
            print(errors,remote)
            page.screenshot(path=OUT/"failed.png")
            raise
        finally:
            browser.close()

if __name__=="__main__":
    run()
