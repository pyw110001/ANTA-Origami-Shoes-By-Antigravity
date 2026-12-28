# SUPER A 7.0　从折痕到中底

本页记录 7.0 的外形重建、纸样推导和网格检查方法。选评和 CMF 页均可打开 **Design origins / 原案与推导**。四步依次是原稿对照、纸样折叠、分区成型、整鞋装配。主工作流保留四个阶段，结构工程工具仍在二级菜单。

## 原案提供了哪些证据

项目输入为《cn折纸交流汇报-安踏&同济大学.pdf》共 54 页，SHA-256 为 `ddab867728b53f175be9d6b8c5bc02aa519feca0f3ff28d5f0715e5cf9f9d2ca`。定位按 PDF 文件页序。工作台仅嵌入第 24、25、26、28、29、30、47 页相关局部图示。[八张局部参考图](../src/study/reference/)随网页与离线版提供，完整汇报 PDF 未纳入仓库。

| 页码 | 读到的内容 | 如何使用 |
| --- | --- | --- |
| 16、23 | 稳定跑者和通勤，前后掌分工，中足以 A 连接 | 保留三款共同的总体轮廓、桥脚和分区。缓冲与推进是设计意图。 |
| 24、25 | 前掌三组、后掌一组收腰结构，侧视可见四个逐渐收小的前掌折心和尾翼 | 先固定桥、窗与外轮廓，再排折心。开孔需要由网格检查。 |
| 26、28、29 | 后跟分岔、A 桥两侧倒三角、底部分段及海报机位 | 在斜视、侧视、底视和 P.28 机位核对。 |
| 27、30、32 | 海洋色系、黑色鞋带与印花、针织分区、热熔与胶印、ETPU 和潜在碳板 | 新版第一套配方为海雾蓝。色彩与纹理为预览，碳板未装配。 |
| 37–40、47、48 | 研究问题、折痕到三维的运动学、H/SLASH 产品参考与多种折纸拓扑 | 采用纸样、取形、实模三个层次分开说明。不能将 H/SLASH 机理当作本款的已测性能。 |

第 40 页把 Waterbomb 用在 H/SLASH 的说明中。第 47 页列举水雷折、吉村折、Kresling 与 Square Twist。报告没有给出 SUPER A 内部的完整折痕坐标或三浦折、吉村折整鞋定稿。水雷折沿用本项目指定的对应，重建可见外形。三浦折、吉村折是两款新增的同楦衍生设计。三维模型由代码生成，参考图不会贴到鞋面或鞋底上。

## 为什么 6.1 与海报不同

6.1 展示的是现有 GH 全鞋资产。旧水雷折的后掌由两片折壁和两个收拢点描述，前掌另做带浅槽的扫掠面。旧三浦折以三段局部斜带为主，旧吉村折主要落在桥脚过渡。原有模型能说明当时如何分区，却缺少一套从纸样到整底排布的解释。新版保留这些档案和其着色面段，可在「比较条件 → 几何版本」中重新查看。

第 25 页侧图裁片为 1,278 × 632 px。以鞋头 u ≈ 21、后跟 u ≈ 1,261、设计长 280 mm 为参考，令 X = 280 × (1261 − u) / 1240。X 从后跟向脚趾递增，Y 向上，负 Z 为外侧。GLB 用米，设计数据和量测表用毫米。包含鞋头包胶的模型包围盒长 280.63 mm。

| 标记 | 图上 u 值 | 估读 X / mm | 设计 X / mm |
| --- | ---: | ---: | ---: |
| F1 前掌首窗 | 541 | 162.6 | 164.5 |
| A 桥 | 793 | 105.7 | 105.0 |
| H1 后掌窗 | 1045 | 48.8 | 47.0 |

「原稿对照 → 侧图叠合」把原图和正交 GLB 放在同一视窗内，地面估在 v ≈ 602 px，缩放时保持原有长宽比。详见 [registration.ts](../src/study/registration.ts)。另手动估读 W01–W05 的折心 u 值约为 955、624、444、296、172 px。表中设计值是折心布置位置或孔位测线，差值为设计值减估读值。尾翼 W00 因分岔不设单一读图中心。两款衍生型只列共用 A 桥。滑动叠合可看到鞋舌、穿带节奏、前掌窗口斜度和后跟收尾尚有差异。

上述各点是估读与选择后的结果。最终宽度、截面、遮挡处形态、内侧和壁厚涉及造型判断。视图投影有偏差，表中差值不代表制造公差。

## 三种取形

纸样几何见 [folds.ts](../src/study/folds.ts)。拖动角度只演示对应的等边长纸样。成鞋对应固定取形角，之后再按 [last.mjs](../scripts/study/last.mjs) 的曲线和 [sole.mjs](../scripts/study/sole.mjs) 的分区重新映射、开窗、加厚和倒圆。这些二次处理会改变原纸样的边长与拓扑，工作台不会把纸样动画当作泡棉压缩试验。

### Waterbomb 水雷折

24 × 30 mm 矩形按两山四谷建立六个三角面，取 q = 64°。令 a = 15、b = 12、w = a sin(q/2)、φ = 2 atan(w/b)，半收口 v = b cos φ ≈ 4.681 mm，折深 d = b sin φ ≈ 11.049 mm。保留六面相接的顺序，把四角向上下沿收肩，归一肩半宽取 0.24v/b，横向铰点拉到两侧，中心翻成双凹脊。该系数是本版的视觉取舍。

- W00、W01 的中心为 19.2、68 mm，W00 向后拉长成分岔尾翼。H1 位于 47 mm。
- W02–W05 的中心依次为 144、184、218、245 mm。相邻间距为 40、34、27 mm，半宽依次为 12.5、10.9、8.8、6.7 mm。相邻折心夹出 F1–F3。
- A 桥中心在 105 mm，脚点为 78.8、131.2 mm。前后掌折胞在桥脚附近截断。

### Miura 三浦折

取 a = 18、b = 15、γ = 61°、θ = 34°。由 H = a sin θ sin γ、L = √(a² − H²)、V = ab cos γ / L 得 H ≈ 8.803 mm、L ≈ 15.700 mm、V ≈ 8.337 mm。中排行错移取 V/L ≈ 0.531 个列距。后掌 9–78 mm 排四列，前掌 132–247 mm 排六列。每两列为一组，一列保留折面，一列开上下斜窗，五组共有十个孔位。M04a 是下排，M04b 是上排。

纸样投影公式参见 [Schenk 与 Guest，Geometry of Miura-folded metamaterials，图 1、式 1–4](https://www-g.eng.cam.ac.uk/advancedstructures/files/pdf/2013GuestD.pdf#page=2)。论文没有给出鞋底的窗口尺寸与重排规则。

### Yoshimura 吉村折

弦长 a = 22、平面行距 b = 13、单格圆心角 α = 36°。弦高 d = a tan(α/2)/2 ≈ 3.574 mm，折后行距 h = √(b² − d²) ≈ 12.499 mm。中排半格错位，纸样先用 h 保持斜边长。随后将整体圆弧转为局部菱面浮雕，交替开三角窗。后掌 8–79 mm 分三格，前掌 131–248 mm 分五格，跨格的菱面归入靠近后跟的一格。

水雷折和吉村折拓扑可对照 [Tachi，Rigid Folding of Periodic Triangulated Origami Tessellations，图 9、10](https://origami.c.u-tokyo.ac.jp/~tachi/cg/rigid-origami-tessellation.pdf#page=11)。本版角度、简化纸样和鞋楦映射是原型设计选择。

## 从应用追到网格

在「分区成型 → 单元对照」选择一个编号，展开「怎样定位」。该处显示母型参数、排布名义区间和可点击的相邻孔位。网格范围来自该分区真实三角面的 X 极值。上下错排会带来重叠，名义区间与网格极值通常有差别。点击「定位到」进入对应 CMF 部位，颜色默认联动，可点「只改此处」。同一组内外两侧联动，材质、工艺和打样按所属 CMF 大区记录。

- [construction.json](../src/study/assets/construction.json) 包含版本身份、生成脚本摘要、参考图坐标、纸样、分区和测点。着色面段来自 `cmf_midsole_folds` 节点，三角面编号从 0 开始，范围为 `[first, first + count)`。
- [placement.ts](../src/study/placement.ts) 解释区间，[tables.mjs](../scripts/study/tables.mjs) 输出 `zones.csv` 和 `apertures.csv`。两档水雷折分别计入，共有 25 条着色组记录和 30 条孔位记录。
- [measure.mjs](../scripts/study/measure.mjs) 直接读取序列化后的三角网格。在各 X 站、鞋楦横向中心线沿 ±Y 找到上下壁，再于局部高度的 ¼、½、¾ 检查贯通射线。另抽查 A 桥两侧两个倒三角。局部净高不表示全孔最小净距。
- 新版水雷折 H1 的两个局部尺寸为 8.200、9.184 mm。1.12× 只作用于 H1 的垂直孔喉。A 桥净高为 13 mm，F1–F3 为 7、6、4.5 mm。旧版 GH 的 4.532、5.076 mm 使用另一截线，禁止混用。
- 整鞋、独立底、纸样与生成脚本由摘要区分。同名外来资产不会套用这一份分区和测量记录。原工程中底的计算和实测对象单独管理。

## 精修与预算

[upper.mjs](../scripts/study/upper.mjs) 定义针织截面、鞋头覆膜、衬里、鞋舌固定环、六对穿带位置、交叠扁带、印花和鞋垫。覆膜按真实针织三角面裁切，减少近景穿插。[tread.mjs](../scripts/study/tread.mjs) 根据第 29 页补出前掌三角底纹和后跟分岔。顶点遮蔽由 [bake.mjs](../scripts/study/bake.mjs) 离线取样 96 个方向。GLB 保留基础材质、UV 和顶点色，运行时针织细节以工作台为准。Blender 独立节点近似这些外观。

| 形态 | 旧版整鞋三角面 | 新版整鞋三角面 | 新版整鞋文件字节 |
| --- | ---: | ---: | ---: |
| 水雷折 | 55,378 | 53,527 | 2,010,236 |
| 水雷折 1.12× | 55,378 | 53,527 | 2,010,252 |
| 三浦折 | 61,690 | 51,407 | 1,955,656 |
| 吉村折 | 52,138 | 50,095 | 1,851,224 |

整鞋保持 21 个网格节点、13 个 CMF 大分区。离线包同时包含两代模型、说明图和工作台，约 34 MB。网格采用相交和开放曲面，只供观察、分色和初步几何核对。开模与力学分析需补齐鞋楦、厚度、制造约束、材料曲线、闭合实体和实样测试。

## 可复现构建

在项目根目录使用 Node.js 24 执行。修改生成源后请为新模型另分配版本号，同时同步资源导入，避免用旧档案替代新网格。

```sh
npm ci
npm run build:study
npm test
npm run build
npm run build:offline
npm run verify:release
```

整鞋输出到 `src/study/assets`，独立中底与外底总成在 `output/study/parts`，A4 SVG 和纸样点面在 `output/study/patterns`，位置表在 `output/study/tables`。模型构建不依赖外部 PDF、GH、联网材质或 Blender。

使用 Blender 5.1.2 重建与重开检查。生成器将输出 `output/study/SUPER-A-7.0.blend`。请在另一个文件名下保存手工改动。

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/study/blender.py
blender -b --factory-startup --python-exit-code 1 -P scripts/study/check_blender.py -- --render-check
```

可选浏览器检查使用 Playwright 与 Chromium，通过环境变量 `PLAYWRIGHT_MODULE`、`PLAYWRIGHT_CHROMIUM_EXECUTABLE` 可指定现有安装。默认使用本地构建目录，网页检查由脚本拦截并提供本地资产。镜头测量请在目标硬件上复测。

```sh
node scripts/study-qa.cjs dist-offline/index.html
node scripts/studio-qa.cjs study-web
node scripts/studio-qa.cjs study-offline
node scripts/studio-qa.cjs web
node scripts/studio-qa.cjs offline
node scripts/studio-qa.cjs performance 2 3000 1500
node scripts/export-study.cjs
```

最后一条命令通过实际工作台导出四份海雾蓝整鞋到 `output/study/sea-mist`。这些 GLB 保留分区、纹理贴图、顶点色、局部点色、源模型摘要和配方信息，可独立载入。着色器里的鞋面渐变在导出时按顶点采样，纱线等高频细节使用贴图表达。各软件照明、色调映射及对扩展材质的支持有差异。几何比对请使用未烘焙的源 GLB。
