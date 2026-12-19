const TIER_STYLES = {
  warm: {
    fill: '#FFF7E6',
    stroke: '#C8A355',
    chair: '#D9B978',
    badge: '#8A6612',
    text: '#0E1A30',
  },
  moderate: {
    fill: '#F2FBF8',
    stroke: '#0F766E',
    chair: '#7FB7B1',
    badge: '#0F766E',
    text: '#0E1A30',
  },
  draughty: {
    fill: '#F7F5F0',
    stroke: '#64748B',
    chair: '#94A3B8',
    badge: '#475569',
    text: '#0E1A30',
  },
};

/**
 * Curated architectural blueprint coordinates (1040 x 960 canvas) for the default 45-table hall.
 */
const BLUEPRINT_COORDS = {
  T01: [230, 158], T02: [375, 158], T03: [520, 158], T04: [665, 158], T05: [810, 158],
  T06: [230, 254], T07: [375, 254], T08: [520, 254], T09: [665, 254], T10: [810, 254],
  T11: [280, 382], T12: [440, 382], T13: [600, 382], T14: [760, 382],
  T15: [280, 474], T16: [440, 474], T17: [600, 474], T18: [760, 474],
  T19: [155, 606], T20: [301, 606], T21: [447, 606], T22: [593, 606], T23: [739, 606], T24: [885, 606],
  T25: [155, 688], T26: [301, 688], T27: [447, 688], T28: [593, 688], T29: [739, 688], T30: [885, 688],
  T31: [228, 770], T32: [374, 770], T33: [520, 770], T34: [666, 770], T35: [812, 770],
  T36: [160, 888], T37: [340, 888], T38: [520, 888], T39: [700, 888], T40: [880, 888],
  T41: [964, 178], T42: [964, 318], T43: [964, 458],
  T44: [76, 218], T45: [76, 398],
};

const CHAIR_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

const DYNAMIC_ZONE_META = [
  { key: 'indoor_core', title: 'INDOOR HALL · WARM', fill: '#FFFDF8', stroke: '#DEC99B', titleColor: '#8A6612' },
  { key: 'heater_patio', title: 'HEATER CANOPY · WARM', fill: '#FFFDF8', stroke: '#DEC99B', titleColor: '#8A6612' },
  { key: 'tent_center', title: 'SHAMIYANA CENTER · MODERATE', fill: '#FFFFFF', stroke: '#99C2BD', titleColor: '#0F766E' },
  { key: 'entrance_draught', title: 'MAIN GATE · BREEZE', fill: '#F6F1E7', stroke: '#CBD5E1', titleColor: '#475569' },
  { key: 'window_draught', title: 'LAWN WINDOW · BREEZE', fill: '#F6F1E7', stroke: '#CBD5E1', titleColor: '#475569' },
];

/**
 * Automatically lay out any dynamic N-table hall into non-overlapping stacked architectural zones.
 */
function computeDynamicBlueprint(tables) {
  const coords = {};
  const boxes = [];
  let cursorY = 96;
  const maxPerRow = 6;
  const colSpacing = 148;
  const rowSpacing = 88;
  const centerX = 520;

  for (const meta of DYNAMIC_ZONE_META) {
    const zoneTables = tables.filter((t) => t.zone === meta.key);
    if (zoneTables.length === 0) continue;

    const numRows = Math.ceil(zoneTables.length / maxPerRow);
    const boxHeight = 58 + numRows * rowSpacing;
    const boxX = 70;
    const boxWidth = 900;

    boxes.push({
      ...meta,
      x: boxX,
      y: cursorY,
      width: boxWidth,
      height: boxHeight,
    });

    for (let r = 0; r < numRows; r += 1) {
      const rowTables = zoneTables.slice(r * maxPerRow, (r + 1) * maxPerRow);
      const span = (rowTables.length - 1) * colSpacing;
      const startX = centerX - span / 2;
      const cy = cursorY + 76 + r * rowSpacing;
      rowTables.forEach((tbl, idx) => {
        coords[tbl.table_id] = [Math.round(startX + idx * colSpacing), Math.round(cy)];
      });
    }

    cursorY += boxHeight + 20;
  }

  return { coords, boxes, viewBoxHeight: Math.max(460, cursorY + 12) };
}

export default function Floorplan2D({
  tables,
  assignments,
  selectedTableId,
  onSelectTable,
  highlightedTableIds,
  changedTableIds,
  lateRsvpTableIds,
  filterTier,
}) {
  const hasFilter = Boolean(highlightedTableIds) || filterTier !== 'all';

  const warmCount = tables.filter((t) => t.warmth_tier === 'warm').length;
  const moderateCount = tables.filter((t) => t.warmth_tier === 'moderate').length;
  const breezeCount = tables.filter((t) => t.warmth_tier === 'draughty').length;

  const usesDefault45 =
    tables.length === 45 && tables.every((t) => Object.prototype.hasOwnProperty.call(BLUEPRINT_COORDS, t.table_id));

  const dynamicLayout = usesDefault45 ? null : computeDynamicBlueprint(tables);
  const viewBoxHeight = usesDefault45 ? 960 : dynamicLayout.viewBoxHeight;

  return (
    <div className="rounded-t-[32px] rounded-b-[12px] border border-[#D8C6A8] bg-[#FFFDF9] p-5 shadow-[0_14px_36px_-18px_rgba(14,26,48,0.14)]">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#EDE1CE] pb-3">
        <div>
          <h2 className="font-serif text-base font-bold text-[#0E1A30]">
            Venue Blueprint ({tables.length} Tables)
          </h2>
          <p className="text-xs text-[#6A5A46]">
            Click any banquet table to inspect seated guests on the right
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#6A5A46]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#C8A355]" /> Warm ({warmCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0F766E]" /> Moderate ({moderateCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#64748B]" /> Breeze ({breezeCount})
          </span>
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-2xl border border-[#DFD0B8] bg-[#FAF4E8]/75">
        <svg
          viewBox={`0 0 1040 ${viewBoxHeight}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="2D wedding venue architectural floorplan"
        >
          <defs>
            <pattern id="venue-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#C8A355"
                strokeOpacity="0.08"
                strokeWidth="0.75"
              />
            </pattern>
          </defs>
          <rect x="0" y="0" width="1040" height={viewBoxHeight} fill="url(#venue-grid)" />

          {/* Arched Mandap & Stage Canopy */}
          <path
            d="M 270,68 L 270,32 Q 520,6 770,32 L 770,68 Z"
            fill="#0E1A30"
            stroke="#C8A355"
            strokeWidth="2.2"
          />
          <path
            d="M 288,62 L 288,37 Q 520,14 752,37 L 752,62"
            fill="none"
            stroke="#C8A355"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <text
            x="520"
            y="48"
            textAnchor="middle"
            fill="#FAF3E8"
            fontSize="14"
            fontWeight="700"
            letterSpacing="2.4"
            fontFamily="Libre Baskerville, Baskerville, Georgia, serif"
          >
            MANDAP &amp; STAGE
          </text>
          {/* Left Stage Marigold Garland */}
          <line x1="288" y1="30" x2="288" y2="80" stroke="#15803D" strokeWidth="2" />
          <circle cx="288" cy="36" r="4.8" fill="#F59E0B" />
          <circle cx="288" cy="47" r="3.8" fill="#FEF3C7" />
          <circle cx="288" cy="58" r="4.8" fill="#EA580C" />
          <circle cx="288" cy="68" r="4.2" fill="#F59E0B" />
          <polygon points="284,73 292,73 290,81 286,81" fill="#C8A355" />
          {/* Right Stage Marigold Garland */}
          <line x1="752" y1="30" x2="752" y2="80" stroke="#15803D" strokeWidth="2" />
          <circle cx="752" cy="36" r="4.8" fill="#F59E0B" />
          <circle cx="752" cy="47" r="3.8" fill="#FEF3C7" />
          <circle cx="752" cy="58" r="4.8" fill="#EA580C" />
          <circle cx="752" cy="68" r="4.2" fill="#F59E0B" />
          <polygon points="748,73 756,73 754,81 750,81" fill="#C8A355" />

          {usesDefault45 ? (
            <>
              <rect x="154" y="96" width="732" height="208" rx="20" fill="#FFFDF8" stroke="#DEC99B" strokeWidth="1.2" />
              <text x="174" y="117" fill="#8A6612" fontSize="11" fontWeight="700" letterSpacing="1.2" fontFamily="Libre Baskerville, Georgia, serif">
                INDOOR HALL · WARM
              </text>

              <rect x="184" y="320" width="672" height="202" rx="20" fill="#FFFDF8" stroke="#DEC99B" strokeWidth="1.2" />
              <text x="204" y="341" fill="#8A6612" fontSize="11" fontWeight="700" letterSpacing="1.2" fontFamily="Libre Baskerville, Georgia, serif">
                HEATER CANOPY · WARM
              </text>

              <rect x="26" y="114" width="100" height="390" rx="24" fill="#F6F1E7" stroke="#CBD5E1" strokeWidth="1.2" />
              <text x="76" y="138" textAnchor="middle" fill="#475569" fontSize="10" fontWeight="700" letterSpacing="1.1" fontFamily="Libre Baskerville, Georgia, serif">
                WINDOW
              </text>

              <rect x="914" y="114" width="100" height="408" rx="24" fill="#F6F1E7" stroke="#CBD5E1" strokeWidth="1.2" />
              <text x="964" y="138" textAnchor="middle" fill="#475569" fontSize="10" fontWeight="700" letterSpacing="1.1" fontFamily="Libre Baskerville, Georgia, serif">
                WINDOW
              </text>

              <rect x="80" y="542" width="880" height="272" rx="22" fill="#FFFFFF" stroke="#99C2BD" strokeWidth="1.2" />
              <text x="104" y="565" fill="#0F766E" fontSize="11" fontWeight="700" letterSpacing="1.2" fontFamily="Libre Baskerville, Georgia, serif">
                SHAMIYANA CENTER · MODERATE
              </text>

              <rect x="80" y="832" width="880" height="106" rx="22" fill="#F6F1E7" stroke="#CBD5E1" strokeWidth="1.2" />
              <text x="104" y="854" fill="#475569" fontSize="11" fontWeight="700" letterSpacing="1.2" fontFamily="Libre Baskerville, Georgia, serif">
                MAIN GATE · BREEZE
              </text>
            </>
          ) : (
            dynamicLayout.boxes.map((box) => (
              <g key={box.key}>
                <rect x={box.x} y={box.y} width={box.width} height={box.height} rx="20" fill={box.fill} stroke={box.stroke} strokeWidth="1.2" />
                <text
                  x={box.x + 22}
                  y={box.y + 23}
                  fill={box.titleColor}
                  fontSize="11"
                  fontWeight="700"
                  letterSpacing="1.2"
                  fontFamily="Libre Baskerville, Georgia, serif"
                >
                  {box.title}
                </text>
              </g>
            ))
          )}

          {tables.map((table) => {
            const [cx, cy] = usesDefault45
              ? BLUEPRINT_COORDS[table.table_id] || [table.x, table.y]
              : dynamicLayout.coords[table.table_id] || [table.x, table.y];
            const seatedIds = assignments[table.table_id] || [];
            const occupied = seatedIds.length;
            const style = TIER_STYLES[table.warmth_tier] || TIER_STYLES.moderate;
            const isSelected = selectedTableId === table.table_id;
            const isLateHost = lateRsvpTableIds.has(table.table_id);
            const isChanged = changedTableIds.has(table.table_id);

            const matchesTier =
              filterTier === 'all' ||
              (filterTier === 'wheelchair' && table.wheelchair_accessible) ||
              (filterTier === 'changed' && (isChanged || isLateHost)) ||
              table.warmth_tier === filterTier;

            const matchesSearch = !highlightedTableIds || highlightedTableIds.has(table.table_id);
            const dimmed = hasFilter && !(matchesTier && matchesSearch);

            return (
              <g
                key={table.table_id}
                onClick={() => onSelectTable(table.table_id)}
                className="cursor-pointer transition-opacity"
                style={{ opacity: dimmed ? 0.22 : 1 }}
              >
                {CHAIR_ANGLES.map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  const px = cx + Math.cos(rad) * 30;
                  const py = cy + Math.sin(rad) * 30;
                  return (
                    <circle
                      key={deg}
                      cx={px}
                      cy={py}
                      r={2.4}
                      fill={isLateHost ? '#C8A355' : isSelected ? '#0E1A30' : style.chair}
                      opacity={occupied > 0 ? 0.95 : 0.45}
                    />
                  );
                })}

                {isSelected && (
                  <circle cx={cx} cy={cy} r={36} fill="none" stroke="#0E1A30" strokeWidth="2.2" strokeDasharray="4 3" />
                )}

                <circle
                  cx={cx}
                  cy={cy}
                  r={24}
                  fill={isLateHost ? '#FEF0D1' : style.fill}
                  stroke={isSelected ? '#0E1A30' : isLateHost ? '#B45309' : isChanged ? '#0F766E' : style.stroke}
                  strokeWidth={isSelected || isLateHost ? 2.4 : 1.5}
                />
                <text
                  x={cx}
                  y={cy - 2}
                  textAnchor="middle"
                  fill={style.text}
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="Libre Baskerville, Georgia, serif"
                >
                  {table.table_id}
                </text>
                <text
                  x={cx}
                  y={cy + 11}
                  textAnchor="middle"
                  fill={style.badge}
                  fontSize="9.5"
                  fontWeight="600"
                >
                  {occupied}/{table.capacity}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
