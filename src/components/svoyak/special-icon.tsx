import type { SpecialType } from '@application/dtos/svoyak.dto';
import {
  MASCOT_VIEW_BOX,
  mascotShapes,
} from '@components/brand/beaver-mascot-shapes';
import { cn } from '@/lib/utils';

/** From the approved page, 120 by 120; its beaver in the bag is the app's own. */
const SHAPES: Record<SpecialType, React.ReactNode> = {
  all: <path d="M22 98l6-26 52-52 20 20-52 52zM68 32l20 20M62 104h40" />,
  bonus: (
    <path d="M18 52h84v50H18zM12 32h96v20H12zM60 32v70M60 32c-34 2-30-28-10-20 8 4 10 20 10 20s2-16 10-20c20-8 24 22-10 20" />
  ),
  cat: (
    <g className="stroke-none">
      <svg x="14" y="-2" width="92" height="92" viewBox={MASCOT_VIEW_BOX}>
        {mascotShapes()}
      </svg>
      <path
        d="M14 66q46 13 92 0l8 44q-54 16-108 0z"
        className="fill-pine-key"
      />
      <path
        d="M14 66q46 13 92 0l1.5 8q-47 13-95 0z"
        className="fill-pine-edge"
      />
    </g>
  ),
  double: (
    <>
      <rect x="14" y="34" width="62" height="62" rx="12" />
      <path d="M44 20h42a14 14 0 0 1 14 14v42" />
    </>
  ),
  flip: (
    <path d="M60 12v96M38 32l22-20 22 20M38 88l22 20 22-20M16 60h22M82 60h22" />
  ),
  melt: (
    <>
      <path d="M60 12q34 42 34 64a34 34 0 0 1-68 0q0-22 34-64z" />
      <path d="M60 92a16 16 0 0 0 16-16" />
    </>
  ),
  swap: <path d="M16 42h80M78 22l20 20-20 20M104 80H24M42 60 22 80l20 20" />,
  thief: (
    <>
      <path d="M10 46q50-22 100 0v14q-6 22-26 22-16 0-24-16-8 16-24 16-20 0-26-22z" />
      <g className="fill-pine-key stroke-none">
        <circle cx="38" cy="60" r="7" />
        <circle cx="82" cy="60" r="7" />
      </g>
    </>
  ),
};

/** The picture of a special cell; its name always stands beside it. */
export function SpecialIcon({
  special,
  className,
}: {
  special: SpecialType;
  className?: string;
}) {
  return (
    <svg
      data-m="special-icon"
      aria-hidden
      viewBox="0 0 120 120"
      className={cn(
        'fill-none stroke-pine-key stroke-[9] [stroke-linecap:round] [stroke-linejoin:round]',
        className
      )}
    >
      {SHAPES[special]}
    </svg>
  );
}
