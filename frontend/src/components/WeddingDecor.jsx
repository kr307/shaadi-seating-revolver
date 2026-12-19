/**
 * Vector SVG ceremonial decorations (marigold garlands, architectural header ogee curve,
 * and hairline dividers) for the Shaadi Seating Planner. Pure SVG — zero emojis.
 */

function MarigoldBlossom({ cx, cy, r = 9, tone = 'amber' }) {
  const palette =
    tone === 'saffron'
      ? { outer: '#D97706', mid: '#F59E0B', center: '#FEF3C7' }
      : tone === 'cream'
        ? { outer: '#C8A355', mid: '#FEF3C7', center: '#D97706' }
        : { outer: '#EA580C', mid: '#F59E0B', center: '#FDE68A' };

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      <circle r={r} fill={palette.outer} />
      <circle r={r * 0.82} fill={palette.mid} stroke={palette.outer} strokeWidth="0.9" strokeDasharray="2.2 1.8" />
      <circle r={r * 0.5} fill={palette.mid} />
      <circle r={r * 0.24} fill={palette.center} />
    </g>
  );
}

function LeafCluster({ x, y, mirror = false }) {
  const dir = mirror ? -1 : 1;
  return (
    <g transform={`translate(${x}, ${y}) scale(${dir}, 1)`}>
      <path d="M0,0 C-9,-4 -13,-1 -15,4 C-9,6 -3,4 0,0 Z" fill="#15803D" opacity="0.9" />
      <path d="M0,1 C-7,5 -11,10 -10,15 C-4,12 -1,7 0,1 Z" fill="#166534" opacity="0.85" />
    </g>
  );
}

/**
 * Full-height vertical floral garland (phool ki mala) with brushed gold hook & tassel,
 * rendered softly on the left & right edges below the header.
 */
export function VerticalGarlandSvg({ side = 'left', count = 16, className = '' }) {
  const isRight = side === 'right';
  const allFlowerOffsets = [
    { y: 26, r: 9.5, tone: 'amber', leaf: true },
    { y: 46, r: 7.5, tone: 'cream', leaf: false },
    { y: 65, r: 9.5, tone: 'saffron', leaf: true },
    { y: 86, r: 9.5, tone: 'amber', leaf: false },
    { y: 106, r: 7, tone: 'cream', leaf: true },
    { y: 125, r: 9.5, tone: 'saffron', leaf: false },
    { y: 146, r: 9.5, tone: 'amber', leaf: true },
    { y: 166, r: 7.5, tone: 'cream', leaf: false },
    { y: 185, r: 9.5, tone: 'saffron', leaf: true },
    { y: 206, r: 9.5, tone: 'amber', leaf: false },
    { y: 226, r: 7, tone: 'cream', leaf: true },
    { y: 245, r: 9.5, tone: 'saffron', leaf: false },
    { y: 266, r: 9.5, tone: 'amber', leaf: true },
    { y: 286, r: 7.5, tone: 'cream', leaf: false },
    { y: 305, r: 9, tone: 'saffron', leaf: true },
    { y: 325, r: 8.5, tone: 'amber', leaf: false },
  ];
  const flowerOffsets = allFlowerOffsets.slice(0, Math.max(1, count));
  const lastY = flowerOffsets[flowerOffsets.length - 1].y;
  const tasselTop = lastY + 15;
  const viewHeight = tasselTop + 45;

  return (
    <svg viewBox={`0 0 56 ${viewHeight}`} className={className} aria-hidden="true">
      <circle cx="28" cy="4" r="3.2" fill="#C8A355" />
      <line x1="28" y1="7" x2="28" y2={tasselTop + 12} stroke="#15803D" strokeWidth="2.2" />

      {flowerOffsets.map((f, idx) => (
        <g key={idx}>
          {f.leaf && <LeafCluster x={28} y={f.y - 4} mirror={isRight ? idx % 2 === 0 : idx % 2 === 1} />}
          <circle cx="28" cy={f.y + 10} r="2.3" fill="#9F1239" />
          <MarigoldBlossom cx={28} cy={f.y} r={f.r} tone={f.tone} />
        </g>
      ))}

      <circle cx="28" cy={tasselTop} r="4" fill="#C8A355" stroke="#92400E" strokeWidth="0.8" />
      <path d={`M22,${tasselTop + 4} L34,${tasselTop + 4} L31,${tasselTop + 16} L25,${tasselTop + 16} Z`} fill="#C8A355" />
      <circle cx="28" cy={tasselTop + 20} r="2.8" fill="#9F1239" />
      <line x1="25" y1={tasselTop + 23} x2="23" y2={tasselTop + 35} stroke="#C8A355" strokeWidth="1.4" strokeLinecap="round" />
      <line x1="28" y1={tasselTop + 23} x2="28" y2={tasselTop + 38} stroke="#C8A355" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="31" y1={tasselTop + 23} x2="33" y2={tasselTop + 35} stroke="#C8A355" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Side garlands positioned cleanly along the outer left & right margins of the
 * cream-peach architectural wall without overlapping cards or buttons.
 */
export function PageSideGarlands({ sway = true, double = true }) {
  return (
    <>
      {/* Left corner: primary long garland + optional secondary shorter full-size garland */}
      <div
        className={`${sway ? 'garland-sway-long-left ' : ''}pointer-events-none absolute top-1 left-1.5 z-10 hidden w-12 opacity-90 xl:block 2xl:left-4 2xl:w-14`}
        aria-hidden="true"
      >
        <VerticalGarlandSvg side="left" className="h-auto w-full drop-shadow-sm" />
      </div>
      {double && (
        <div
          className={`${sway ? 'garland-sway-left ' : ''}pointer-events-none absolute top-1 left-12 z-10 hidden w-12 origin-top opacity-85 xl:block 2xl:left-16 2xl:w-14`}
          aria-hidden="true"
        >
          <VerticalGarlandSvg side="left" count={10} className="h-auto w-full drop-shadow-sm" />
        </div>
      )}

      {/* Right corner: primary long garland + optional secondary shorter full-size garland */}
      <div
        className={`${sway ? 'garland-sway-long-right ' : ''}pointer-events-none absolute top-1 right-1.5 z-10 hidden w-12 opacity-90 xl:block 2xl:right-4 2xl:w-14`}
        aria-hidden="true"
      >
        <VerticalGarlandSvg side="right" className="h-auto w-full drop-shadow-sm" />
      </div>
      {double && (
        <div
          className={`${sway ? 'garland-sway-right ' : ''}pointer-events-none absolute top-1 right-12 z-10 hidden w-12 origin-top opacity-85 xl:block 2xl:right-16 2xl:w-14`}
          aria-hidden="true"
        >
          <VerticalGarlandSvg side="right" count={10} className="h-auto w-full drop-shadow-sm" />
        </div>
      )}
    </>
  );
}

/**
 * Subtle curved architectural ogee border attached seamlessly to the bottom edge
 * of the midnight-navy header so the masthead flows with sculpted golden curves.
 */
export function HeaderArchCurve() {
  return (
    <div className="pointer-events-none relative z-20 -mt-[1px] w-full overflow-hidden leading-none" aria-hidden="true">
      <svg
        viewBox="0 0 1440 22"
        preserveAspectRatio="none"
        className="block h-[16px] w-full sm:h-[20px]"
      >
        <path
          d="M0,0 L1440,0 L1440,3 C1120,3 900,3 780,10 C745,12 729,18 720,20 C711,18 695,12 660,10 C540,3 320,3 0,3 Z"
          fill="#0E1A30"
        />
        <path
          d="M0,3 C320,3 540,3 660,10 C695,12 711,18 720,20 C729,18 745,12 780,10 C900,3 1120,3 1440,3"
          fill="none"
          stroke="#C8A355"
          strokeWidth="2.2"
        />
      </svg>
    </div>
  );
}

/**
 * Compact floral garland framing the left and right of the Mandap & Stage.
 */
export function MandapSideGarland({ side = 'left', className = '' }) {
  const mirror = side === 'right';
  return (
    <svg viewBox="0 0 88 96" className={className} aria-hidden="true">
      <g transform={mirror ? 'translate(88, 0) scale(-1, 1)' : undefined}>
        <path
          d="M 18 4 Q 44 26 84 12"
          fill="none"
          stroke="#15803D"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <line x1="18" y1="4" x2="18" y2="74" stroke="#15803D" strokeWidth="2.2" />
        <line x1="42" y1="15" x2="42" y2="54" stroke="#15803D" strokeWidth="1.8" />

        <MarigoldBlossom cx={64} cy={14} r={6.5} tone="cream" />
        <MarigoldBlossom cx={48} cy={16} r={7.5} tone="amber" />
        <MarigoldBlossom cx={32} cy={13} r={7} tone="saffron" />

        <LeafCluster x={18} y={18} />
        <MarigoldBlossom cx={18} cy={18} r={8.5} tone="saffron" />
        <MarigoldBlossom cx={18} cy={35} r={7.5} tone="cream" />
        <MarigoldBlossom cx={18} cy={52} r={8.5} tone="amber" />
        <circle cx="18" cy="64" r="2.6" fill="#9F1239" />
        <path d="M13,68 L23,68 L20.5,79 L15.5,79 Z" fill="#C8A355" />
        <line x1="18" y1="79" x2="18" y2="88" stroke="#C8A355" strokeWidth="1.5" strokeLinecap="round" />

        <MarigoldBlossom cx={42} cy={30} r={7} tone="amber" />
        <MarigoldBlossom cx={42} cy={45} r={6.5} tone="cream" />
        <circle cx="42" cy="56" r="2.2" fill="#9F1239" />
        <path d="M38,59 L46,59 L44,67 L40,67 Z" fill="#C8A355" />
      </g>
    </svg>
  );
}

/**
 * Delicate architectural hairline lotus divider used inside invitation banners.
 */
export function ArchitecturalDivider({ className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-3 ${className}`} aria-hidden="true">
      <span className="h-px w-12 bg-[#C8A355]/70 sm:w-20" />
      <span className="h-1.5 w-1.5 rounded-full bg-[#C8A355]" />
      <span className="h-px w-12 bg-[#C8A355]/70 sm:w-20" />
    </div>
  );
}

/**
 * Clean golden hairline divider with a centered classical Devanagari Om (ॐ) glyph
 * for the top of the Shubh Vivah banner.
 */
export function OmDivider({ className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-3.5 ${className}`} aria-hidden="true">
      <span className="h-px w-14 bg-[#C8A355]/75 sm:w-24" />
      <span
        className="text-lg leading-none font-semibold text-[#9A6E1C] select-none sm:text-xl"
        style={{
          fontFamily:
            '"Noto Serif Devanagari", "Kohinoor Devanagari", "Devanagari Sangam MN", serif',
        }}
      >
        ॐ
      </span>
      <span className="h-px w-14 bg-[#C8A355]/75 sm:w-24" />
    </div>
  );
}
