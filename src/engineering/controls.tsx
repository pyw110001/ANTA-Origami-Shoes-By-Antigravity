import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { clamp, round, type Section, type Station } from "./geometry.ts";
import { tr } from "./work.ts";

export function Num({
  value,
  min,
  max,
  step = 0.1,
  onValue,
  label,
  digits = 2,
  disabled = false,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onValue: (n: number) => void;
  label: string;
  digits?: number;
  disabled?: boolean;
}) {
  const [temp, setTemp] = useState<string>();
  return (
    <input
      type="number"
      aria-label={label}
      disabled={disabled}
      min={min}
      max={max}
      step={step}
      value={temp ?? round(value, digits)}
      onChange={(e) => setTemp(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") {
          setTemp(undefined);
          e.stopPropagation();
        }
      }}
      onBlur={() => {
        if (temp && Number.isFinite(+temp) && +temp !== round(value, digits)) onValue(clamp(+temp, min, max));
        setTemp(undefined);
      }}
    />
  );
}
export function Icon({
  title,
  action,
  children,
  pressed,
  disabled,
}: {
  title: string;
  action: () => void;
  children: ReactNode;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="eg-icon"
      onClick={action}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  close,
  children,
  large,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  large?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"eg-modal" + (large ? " eg-wide" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="eg-modalhead">
        <h2>{title}</h2>
        <Icon title={tr("关闭", "Close")} action={close}>
          <X size={18} />
        </Icon>
      </div>
      {children}
    </dialog>
  );
}
export function SectionCard({
  id,
  section,
  onX,
  expand,
  expanded,
}: {
  id: Station;
  section: Section;
  onX: (n: number) => void;
  expand?: () => void;
  expanded?: boolean;
}) {
  const pattern = useId().replaceAll(":", "");
  const { minZ, maxZ, minY, maxY, width, height, paths, x } = section;
  const a = (minZ + maxZ) / 2,
    h = (maxY + minY) / 2;
  const vy = Math.max(41, height + 17);
  return (
    <div className="eg-section" data-cut={id}>
      <div className="eg-sectionhead">
        <b>
          {id}–{id}′
        </b>{" "}
        <span>{id === "C" ? tr("前掌", "Forefoot") : tr("后跟", "Heel")}</span>
        <label>
          X{" "}
          <Num
            label={id + " X (mm)"}
            min={id === "C" ? 130 : 10}
            max={id === "C" ? 260 : 125}
            value={x}
            onValue={onX}
          />{" "}
          mm
        </label>
      </div>
      <svg
        role={expand ? "button" : "img"}
        tabIndex={expand ? 0 : undefined}
        onClick={expand}
        onKeyDown={(e) => {
          if (e.key === "Enter") expand?.();
        }}
        aria-label={id + " " + tr("横剖面", "cross section")}
        className={expanded ? "eg-enlarged" : ""}
        viewBox={`-73 ${-h - vy / 2 + 4} 146 ${vy}`}
      >
        <defs>
          <pattern
            id={pattern}
            width="3.5"
            height="3.5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(40)"
          >
            <rect width="3.5" height="3.5" fill="#d9f4ef" />
            <path d="M0 0V3.5" stroke="#038776" strokeWidth=".66" />
          </pattern>
        </defs>
        <g
          fill="none"
          strokeWidth={expanded ? 0.31 : 0.53}
          stroke="#142b2d"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          {paths.map((p) => (
            <g key={p.part}>
              <path d={p.closed} fill={`url(#${pattern})`} fillRule="evenodd" />
              <path d={p.open} />
            </g>
          ))}
        </g>
        <g stroke="#64797c" strokeWidth=".37" fill="none">
          <path
            d={`M${minZ},${3 - minY}v6 M${maxZ},${3 - minY}v6 M${minZ},${6 - minY}H${maxZ} M${maxZ + 2},${-minY}h6 M${maxZ + 2},${-maxY}h6 M${maxZ + 5},${-minY}V${-maxY}`}
          />
        </g>
        <path transform={`translate(${minZ} ${6 - minY})`} d="M0 0l3 -1v2z" fill="#495d60" />
        <path transform={`translate(${maxZ} ${6 - minY})`} d="M0 0l-3 -1v2z" fill="#495d60" />
        <g
          fontSize="5.6"
          fill="#183033"
          textAnchor="middle"
          fontWeight="500"
          stroke="#fff"
          strokeWidth="2.7"
          paintOrder="stroke"
        >
          <text x={a} y={8 - minY}>
            {width.toFixed(2)}
          </text>
          <text transform={`translate(${maxZ + 7},${-h}) rotate(-90)`}>{height.toFixed(2)}</text>
          <text x="-65" y={-h + 1.5} fill="#64777a">
            {tr("外", "LAT")}
          </text>
          <text x="-65" y={-h - 6} fill="#007e70">
            {id}′
          </text>
          <text x="67" y={-h + 1.5} fill="#64777a">
            {tr("内", "MED")}
          </text>
          <text x="67" y={-h - 6} fill="#007e70">
            {id}
          </text>
        </g>
      </svg>
      <div className="eg-stats">
        <span>
          {tr("外包宽", "Width")} <strong>{width.toFixed(2)}</strong>
        </span>
        <span>
          {tr("外包高", "Height")} <strong>{height.toFixed(2)}</strong>
        </span>
      </div>
    </div>
  );
}
