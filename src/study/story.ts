import type { ShoeFold } from "../cmf/cmfProject.ts";
import { getLanguage } from "../i18n.ts";

export const tr = (zh: string, en: string) => (getLanguage() === "zh" ? zh : en);

export function story(fold: ShoeFold) {
  const isW = fold === "waterbomb";
  const common = {
    title: tr("先分前后掌，再用 A 桥连接", "Two zones, linked by an A"),
    source: tr(
      "第 16、24 页把后掌落地、前掌蹬伸分区。第 25、29 页给出桥脚、前掌分段和后跟收尾的外形。",
      "Pages 16 and 24 separate heel strike from toe-off. Pages 25 and 29 show the bridge, forefoot breaks and heel termination.",
    ),
    assembly: tr(
      "从下往上依次装入分区外底、下沿、折胞与中足桥、承托层和鞋面。用侧视检查窗孔，用底视检查分段，用后斜检查包跟。",
      "From the ground up: tread, lower rail, folded core and bridge, carrier, then upper. Check apertures in profile, segmentation underneath and heel wrap from the rear.",
    ),
    status: isW ? tr("原案外形重建", "Profile reconstruction") : tr("衍生设计", "Design extension"),
  };
  if (isW)
    return {
      ...common,
      title: tr("四个折心围出三组前掌窗", "Four nodes frame three forefoot windows"),
      source: tr(
        "第 24 页标出前掌三组、后掌一组收腰单元。第 25、28、29 页显示折心沿鞋长递减，镂空 A 桥两侧各留一处倒三角。",
        "Page 24 shows three pinched bays in the forefoot and one at the heel. Pages 25, 28 and 29 show tapering junctions and an inverted opening on each side of the A bridge.",
      ),
      basis: tr(
        "本研究把该轮廓解释为水雷折衍生结构。第 47 页展示的是纸样，汇报没有给出这款鞋的带尺寸折痕图。",
        "We interpret the silhouette as a Waterbomb derivative. Page 47 shows the paper family. No dimensioned crease pattern ties it to this shoe.",
      ),
      old: tr(
        "旧版只在后跟生成两片折壁和两个收拢体，前掌另做扫掠面。本次让前后掌都沿用收口与折心。",
        "The archived GH shoe used two heel walls and two pinches with a separate forefoot sweep. The rebuild carries the pinch motif into both zones.",
      ),
      law: tr("六条折线围绕一个中心", "Six creases meet at one vertex"),
      motion: tr(
        "以 24 × 30 mm 矩形为母型。四条谷折连接四角，两条山折指向边中点。收起时两端靠近中心，六个三角面的边长保持不变。",
        "A 24 × 30 mm rectangle has four valley folds to the corners and two mountain folds to the side midpoints. The side hinges draw in while all six triangles retain their edge lengths.",
      ),
      formula: "w = a sin(q/2)     φ = 2 atan(w/b)\nv = b cos φ       d = b sin φ",
      notation: tr(
        "a = 15，b = 12。v 为半收口，d 为中心到铰点的折深。",
        "a = 15, b = 12. v is half the waist and d is the hinge depth.",
      ),
      cut: tr("收肩、翻脊，再围出孔道", "Narrow the shoulders and form the ridge"),
      form: tr(
        "保留六面相接的次序。把四角收窄到上下承托边，横向铰点向外拉，折心翻成有圆角的双凹折脊。相邻折心之间放样出贯通腰窗。",
        "Keep the six sectors in order. Trim the corners to the rails, pull the two side hinges outward and invert the centre into a rounded ridge with two recesses. Loft a through-window between adjacent nodes.",
      ),
      placement: tr(
        "前掌折心距后跟 144、184、218、245 mm，节距逐级缩小。后掌一侧延伸为分岔尾翼。",
        "Forefoot nodes sit 144, 184, 218 and 245 mm from the heel. Pitch shortens towards the toe. The rear node stretches into a split fin.",
      ),
      test: tr(
        "核对孔壁首次接触、孔边疲劳和清洁。1.12× 仅放大后掌孔喉，不能据此判定回弹。",
        "Test wall contact, edge fatigue and cleaning. The 1.12× setting only changes the rear throat. It does not predict rebound.",
      ),
    };
  if (fold === "miura")
    return {
      ...common,
      basis: tr(
        "第 47 页没有三浦折。本款沿用 SUPER A 鞋楦与 A 桥，自行引入平行四边形折带，作为轻跑视觉方向。",
        "Miura does not appear on page 47. This light-running direction applies a parallelogram strip to the shared SUPER A last and bridge.",
      ),
      old: tr(
        "旧版前掌为三条独立斜带，后掌另做过渡。本次用同一行错移和折高规则生成前后掌。",
        "The archived shoe used three forefoot strips and a separate heel transition. Here both zones share one offset and height rule.",
      ),
      law: tr("一条折带怎样连续转向", "How a pleat changes direction"),
      motion: tr(
        "两排平行四边形共边，中间一排交点沿鞋长错开。面倾角增大时，折高增加，投影节距缩短。前后掌都取两列为一组。",
        "Two rows of parallelograms share edges. Middle-row vertices shift lengthwise. Tilting a panel raises the fold and shortens its projected pitch. Two columns form one repeat.",
      ),
      formula: "H = a sin θ sin γ     L² = a² − H²\nV = ab cos γ / L     S² = b² − V²",
      notation: tr(
        "a = 18，b = 15，γ = 61°。H 为折高，L 为投影节距，V 为行错移。",
        "a = 18, b = 15, γ = 61°. H is rise, L projected pitch and V row offset.",
      ),
      cut: tr("两列一组，隔列开槽", "Two columns per repeat"),
      form: tr(
        "取投影错移比 V/L 定位中排。将两行端点贴合上下沿，交替保留整面或开斜窗，另一侧镜像连接。开窗和倒角是二次设计。",
        "Use V/L to shift the middle row. Fit the boundaries to both rails. Alternate a solid column with two slotted faces, then connect the mirrored sides. Slots and fillets are added in the mould.",
      ),
      placement: tr(
        "后掌 9–78 mm 排两组，前掌 132–247 mm 排三组。中足断开折带，为 A 桥让位。",
        "Two repeats span 9–78 mm and three span 132–247 mm. The band breaks at the arch to clear the A bridge.",
      ),
      test: tr(
        "核对前掌弯折力矩、斜槽闭合与积泥。连续斜线属于造型意图，推进效果待测。",
        "Check forefoot bending moment, slot closure and debris. Directional lines are visual. Propulsion has not been tested.",
      ),
    };
  return {
    ...common,
    basis: tr(
      "第 47 页给出吉村折的三角网和曲面。汇报没有独立的吉村折整鞋。本款把这组拓扑移植到相同鞋楦。",
      "Page 47 illustrates the Yoshimura triangulation and curved shell. No separate shoe is shown. This design transfers that topology to the shared last.",
    ),
    old: tr(
      "旧版只在桥脚附近做两段菱面过渡。本次把连续错排的三角网铺到前后掌，并在桥脚两侧收口。",
      "The archive used two transitions beside the bridge. Staggered triangular facets now span both zones and stop at the bridge feet.",
    ),
    law: tr("半格错排，三角面形成曲带", "A half-step stagger forms a curved strip"),
    motion: tr(
      "上下排同位，中排错半格。让各点落在圆弧上，按弦高修正行距，保持每条斜边的长度。相邻三角面沿横向谷线接成菱形。",
      "Offset the middle row by half a pitch. Place the vertices on an arc and compensate the row rise for its sag. Diagonal lengths stay fixed. Paired triangles meet along a transverse valley.",
    ),
    formula: "R = a / (2 sin α)    d = a/2 tan(α/2)\nh² = b² − d²",
    notation: tr(
      "a = 22，b = 13。d 为半弦处弦高，h 为折后的行距。",
      "a = 22, b = 13. d is the sag at mid-chord and h the folded row rise.",
    ),
    cut: tr("保留错排，交替开三角窗", "Keep the stagger, alternate the cutouts"),
    form: tr(
      "保留上下错半格的连接关系，把圆弧整体弯曲改为局部浮雕。横脊两侧加深成菱面，上下排交替开窗，收进中足桥。",
      "Keep the half-step connectivity. Replace the global arc with local relief. Recess the paired facets along their common ridge and alternate triangular cutouts above and below.",
    ),
    placement: tr(
      "后掌 8–79 mm 排三格，前掌 131–248 mm 排五格。跨格的菱面归入靠近后跟的一格。",
      "Three cells span 8–79 mm and five span 131–248 mm. A shared diamond belongs to the cell nearer the heel.",
    ),
    test: tr(
      "核对桥脚偏载、扭转与三角窗顶角的耐久性。稳定感是视觉目标，支撑性能待测。",
      "Check off-axis loading at the bridge feet, torsion and corner fatigue. The appearance suggests stability. Support still needs testing.",
    ),
  };
}
