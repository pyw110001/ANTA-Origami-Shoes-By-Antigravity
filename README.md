# SUPER A 7.1 ｜ 折纸鞋履 CMF 与工程评审工作台

[在线工程评审](https://pyw110001.github.io/ANTA-Origami-Shoes-By-Antigravity/#engineering) · [在线 CMF 工作台](https://pyw110001.github.io/ANTA-Origami-Shoes-By-Antigravity/) · [工程评审与离线交付](docs/engineering-7.1.md) · [设计推导与量测](docs/study-7.md) · [三维模型](#三维模型) · [本地运行](#本地运行)

SUPER A 用同一套色彩、材料与表面工艺（CMF）比较三种折纸鞋底。选定鞋型后，可以追溯一个折面的来历，单独调整它的颜色，最后把主推版本整理成评审提案与用料表。

[![海雾蓝同色选评，从左到右为水雷折、三浦折、吉村折](docs/images/studio-7.jpg)](https://pyw110001.github.io/ANTA-Origami-Shoes-By-Antigravity/)

**首次打开**使用英文界面、深色外观和轮廓光，默认选中海雾蓝水雷折。点右上角 **中文** 切换语言。拖动整鞋旋转，滚轮缩放。灯光、界面深浅色和鞋款配方可以分别调整。

## 先用二维图评审鞋底

点击 CMF 顶栏的 **Drawings / 工程评审** 可沿用选定鞋型。直接打开[在线工程评审](https://pyw110001.github.io/ANTA-Origami-Shoes-By-Antigravity/#engineering)时，默认显示水雷折三视图，批注为空。中文离线交付版内置 5 条 V01 示例批注。两种入口都可以打开已保存的 `.engineering.json` 工程。

[![SUPER A 7.1 工程评审，水雷折三视图、前掌和后跟横剖面及三维预览](docs/images/engineering-7.1.png)](https://pyw110001.github.io/ANTA-Origami-Shoes-By-Antigravity/#engineering)

1. 三视图来自同一套整鞋网格。拖动 C、E 剖线或输入距后跟的 X 值，检查横剖面。点选 W03 或 H1 联动定位。
2. 选定视图，导入 PDF、SVG 或图片。用已知长度做两点校准，再对齐后跟和接地位置。未校准的底图在导出时自动排除。
3. 描龙骨线，按相同口径录入前后掌脚下厚度。包裹高度与剖面外包高度独立记录。添加带位置、建议改变量和照片的批注。
4. 保存独立工程 JSON，导出分层 SVG 或 A2 评审 PDF。用图纸上的 100 mm 校核尺检查打印比例。

**范围**　P.25 是设计原稿，64.5 mm 是校准示例。正式楦图和样件读数须另行核准。工程读数与批注不修改三维网格。

## 从一处折面开始

以水雷折前掌的 **W03** 为例，试着找到它、解释它，再独立改色。

1. 在「鞋型选评」打开 **Design origins / 原案与推导**。在「原稿对照」选 P.28，看海报与三维模型。再拖动「旧版 / 新版」分隔线，比较 6.1 的前掌浅槽和 7.0 的三个贯通窗口。
2. 点「侧图叠合 → 前掌 → W03」，拖动滑杆切换第 25 页原图和正交模型。绿实线表示原图估读位置，橙虚线表示模型设计位置。按 280 mm 鞋长换算，W03 的读图位置距后跟约 184.5 mm，模型取 184 mm。
3. 在「纸样折叠」拖动折角，再进入「分区成型 → 单元对照」。选 W03，展开「怎样定位 W03？」查看设计半宽、实际网格范围和邻近窗口 F1、F2。点孔位即可在整鞋中核对量测线。
4. 返回「分区成型」，点「定位到 W03 → 只改此处」后选色。内外两侧同一组折面一起变色，其他折心保持原配色。点「恢复联动」可撤下这一处的独立颜色。

![W03 从折叠纸样到成型处理，再到整鞋中实际可着色的三角网格](docs/images/waterbomb-w03.jpg)

纸样滑杆演示折痕运动。成鞋以固定角度取形，随后按鞋楦重新排布、裁切、开窗、加厚和倒圆。**纸样折角不会实时改变成鞋，也不能用来推断泡棉受压后的形变。**

## 三维模型

7.0 以 SUPER A 侧视和多角度设计资料为依据，将水雷折作为外形重建方向。三浦折与吉村折是沿用同一鞋楦和中足 A 桥的衍生方案。三款均有 13 个 CMF 大分区，折壁共支持 19 组局部着色。

| 设计 | 识别特征 | 局部着色组 | 整鞋与分区 |
| --- | --- | --- | --- |
| 水雷折 Waterbomb | 前掌四个折心围出三窗，后掌单窗与分岔尾翼 | W00–W05 | [GLB](src/study/assets/super-a-waterbomb-07.glb) · [JSON](src/study/assets/super-a-waterbomb-07.json) |
| 水雷折 1.12× | 仅加高后掌 H1 指定截线的孔喉 | 同上 | [GLB](src/study/assets/super-a-waterbomb-07-h112.glb) · [JSON](src/study/assets/super-a-waterbomb-07-h112.json) |
| 三浦折 Miura | 两排平行四边形错移，形成五组上下斜窗 | M01–M05 | [GLB](src/study/assets/super-a-miura-07.glb) · [JSON](src/study/assets/super-a-miura-07.json) |
| 吉村折 Yoshimura | 前掌五格、后掌三格，菱形折面与三角窗交替 | Y01–Y08 | [GLB](src/study/assets/super-a-yoshimura-07.glb) · [JSON](src/study/assets/super-a-yoshimura-07.json) |

上表链接为基础网格。若要把当前配方、纹理和局部色带到其他软件，在「CMF 设计」的项目菜单中选择「导出烘焙 GLB」。鞋面包含分区针织、覆膜、胶印、穿带环、扁鞋带、包边与衬里。材质微距请以工作台和实物样板分别核对。

**如何解读量测**　打开「整鞋装配 → 量测」，切换水雷折两档查看 H1。7.0 的净高为 8.200 / 9.184 mm。6.1 GH 的 4.532 / 5.076 mm 取自另一套几何及截线。所有读数均为未受力网格上的局部距离。四份整鞋的 30 处测点、版本摘要与面段索引记录在 [construction.json](src/study/assets/construction.json)。

<details>
<summary>6.1 GH 历史资产与工程工具</summary>

在「比较条件 → 几何版本」切换至历史 GH。旧档案继续使用原面序与原版或精修鞋面。相同的折面编号在不同几何上可能代表不同部位。

| 版本 | 整鞋 | 分区表 |
| --- | --- | --- |
| 水雷折 | [GLB](src/cmf/assets/super-a-waterbomb-02.glb) | [JSON](src/cmf/assets/super-a-waterbomb-02.json) |
| 水雷折 1.12× | [GLB](src/cmf/assets/super-a-waterbomb-02-h112.glb) | [JSON](src/cmf/assets/super-a-waterbomb-02-h112.json) |
| 三浦折 | [GLB](src/cmf/assets/super-a-miura-01.glb) | [JSON](src/cmf/assets/super-a-miura-01.json) |
| 吉村折 | [GLB](src/cmf/assets/super-a-yoshimura-01.glb) | [JSON](src/cmf/assets/super-a-yoshimura-01.json) |

右上角「工程工具」保留折痕追踪、阵列生成、参数调校、压缩实验、力流示意与原六维评价。「同步鞋底轮廓」只传递长、宽和留边。挂载实验中底后会生成独立装配，包含四个实验鞋底分区和七个鞋面分区。工程估算绑定装配、材料、工况与位移，8 km/h 和 10 km/h 的实样记录独立保存。

[6.1 操作与验收记录](docs/studio-6.1.md) · [水雷折工程研究说明](docs/waterbomb-research.md)

</details>

## 从选型到交付

| 阶段 | 操作 | 留下的设计记录 |
| --- | --- | --- |
| 01 鞋型选评 | 固定配方、机位和光照，切换整鞋、后跟、中足和前掌。点鞋型名称或折纸热点查看建议。 | 任务书、选型理由、鞋型与几何版本 |
| 02 CMF 设计 | 点鞋身或「部位」编辑色彩、材质、表面和工艺。用「方案库」新建、改名及保存版本。 | 独立候选配方、局部颜色、样号及工艺记录 |
| 03 方案对比 | 同一几何可对照两至三款，任取两款滑动分屏。记录评审意见并指定主推和备选。 | 主推版本、评语、修改方向与可选评分 |
| 04 提案交付 | 默认八页，可重排、改写或隐藏。在「演示」中用方向键翻页，Esc 退出。 | 横版提案、主推用料 CSV 和待打样项 |

- **保存与重开**　关闭网页前用「保存方案」下载 `super-a-review v2` 项目 JSON。支持读取 v1、历史 CMF 与 1–4 版结构档案，上限 128 MB。浏览器单独记住语言与外观偏好。
- **版本与分色**　主推和备选指向已保存版本。修改草稿后，在「方案对比」重新指定要交付的版本。更换整套预设默认保留局部色，可勾选重置。局部着色只覆盖颜色，材质与工艺仍按所属大区共享。
- **工艺与打样**　可启用 A 桥点色或防尘膜，记录负责人与送样日期。关联配方发生变化时，旧样号和记录留在历史版本，新版提示复核。
- **提案与清单**　打印时选「另存为 PDF」并关闭浏览器页眉、页脚。提案和用料表跟随界面语言，自定义文字保留原文。核对页脚与 CSV 中的候选编号、版本和几何版号。

## 本地运行

建议使用 Node.js 24 和支持 WebGL 2 的桌面浏览器。在仓库根目录执行以下命令，开发地址为 [127.0.0.1:4198](http://127.0.0.1:4198/)。

```sh
npm ci
npm run dev
```

### 测试、网页与离线包

```sh
npm test
npm run build
npm run build:offline
npm run verify:release
```

| 命令 | 用途 |
| --- | --- |
| `npm run build` | 生成 `dist/` 网页，可用 `npm run preview` 预览。推送到 `main` 会触发 [GitHub Pages 工作流](.github/workflows/pages.yml)。 |
| `npm run build:offline` | 生成可双击打开的 `dist-offline/index.html`，内嵌模型与计算线程。 |
| `npm run verify:release` | 核对版本、两代八份整鞋、着色面段、生成脚本、测点、参考图、工程评审模块和 PDF 字体。 |
| `npm run build:study` | 按源码重新生成 7.0 研究资产，覆盖同名 GLB 与记录，同时将独立鞋底、纸样和量测表写入 `output/study/`。常规运行无需执行。 |

**资料范围**　网页与离线版均使用《cn折纸交流汇报-安踏&同济大学》第 24、25、26、28、29、30、47 页的 [8 张局部参考图](src/study/reference/)，其中第 47 页有两张折纸母型图。仓库不含完整汇报 PDF。推导公式、参考文献、纸样导出与 Blender 重建方法见[设计研究记录](docs/study-7.md)。

**研究边界**　模型用于设计推导、CMF 和几何评审。原始资料缺少完整内部折痕坐标与生产 CAD。鞋舌、穿带走向及后跟收尾包含造型判断。开模、材料性能、清洁、耐久与成鞋表现需结合结构工程资料及实样验证。
