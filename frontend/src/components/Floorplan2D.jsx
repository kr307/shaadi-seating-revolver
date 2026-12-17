const TIER_STYLES = {
  warm: {
    fill: '#FFF8EB',
    stroke: '#D97706',
    badge: '#92400E',
    seatFilled: '#D97706',
    text: '#0F1111',
  },
  moderate: {
    fill: '#F7FAFA',
    stroke: '#007185',
    badge: '#007185',
    seatFilled: '#007185',
    text: '#0F1111',
  },
  draughty: {
    fill: '#F3F4F6',
    stroke: '#6B7280',
    badge: '#4B5563',
    seatFilled: '#6B7280',
    text: '#0F1111',
  },
};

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

  return (
    <div className="rounded-lg border border-[#D5D9D9] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#EAEDED] pb-2.5">
        <div>
          <h2 className="text-sm font-bold text-[#0F1111]">
            Venue Floorplan ({tables.length} Tables)
          </h2>
          <p className="text-xs text-[#565959]">
            Click any table circle to view its seated guests on the right
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#565959]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" /> Warm (18)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#007185]" /> Moderate (17)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#6B7280]" /> Breeze (10)
          </span>
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-md border border-[#EAEDED] bg-[#FAFAFA]">
        <svg
          viewBox="0 0 1000 960"
          className="h-auto w-full select-none"
          role="img"
          aria-label="2D wedding venue floorplan"
        >
          {/* Stage */}
          <rect x="260" y="20" width="480" height="44" rx="6" fill="#232F3E" />
          <text x="500" y="47" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="700">
            STAGE / MANDAP
          </text>

          {/* Zone Labels */}
          <rect x="160" y="84" width="680" height="226" rx="8" fill="#FFFDF7" stroke="#E5E7EB" />
          <text x="174" y="102" fill="#92400E" fontSize="11" fontWeight="700">
            INDOOR HALL · WARM
          </text>

          <rect x="195" y="324" width="610" height="210" rx="8" fill="#FFFDF7" stroke="#E5E7EB" />
          <text x="209" y="342" fill="#92400E" fontSize="11" fontWeight="700">
            HEATER CANOPY · WARM
          </text>

          <rect x="98" y="544" width="782" height="278" rx="8" fill="#FFFFFF" stroke="#E5E7EB" />
          <text x="112" y="562" fill="#007185" fontSize="11" fontWeight="700">
            SHAMIYANA CENTER · MODERATE
          </text>

          <rect x="30" y="834" width="865" height="104" rx="8" fill="#F3F4F6" stroke="#D1D5DB" />
          <text x="46" y="852" fill="#4B5563" fontSize="11" fontWeight="700">
            MAIN GATE BREEZE
          </text>

          <rect x="22" y="120" width="106" height="305" rx="8" fill="#F3F4F6" stroke="#D1D5DB" />
          <text x="75" y="138" textAnchor="middle" fill="#4B5563" fontSize="10" fontWeight="700">
            WINDOW
          </text>

          <rect x="868" y="120" width="104" height="495" rx="8" fill="#F3F4F6" stroke="#D1D5DB" />
          <text x="920" y="138" textAnchor="middle" fill="#4B5563" fontSize="10" fontWeight="700">
            WINDOW
          </text>

          {tables.map((table) => {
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
                style={{ opacity: dimmed ? 0.25 : 1 }}
              >
                {isSelected && (
                  <circle cx={table.x} cy={table.y} r={34} fill="none" stroke="#FF9900" strokeWidth="3" />
                )}
                <circle
                  cx={table.x}
                  cy={table.y}
                  r={27}
                  fill={isLateHost ? '#FFF2E8' : style.fill}
                  stroke={isLateHost ? '#C45500' : isChanged ? '#007185' : style.stroke}
                  strokeWidth={isSelected || isLateHost ? 2.5 : 1.5}
                />
                <text
                  x={table.x}
                  y={table.y - 3}
                  textAnchor="middle"
                  fill={style.text}
                  fontSize="11.5"
                  fontWeight="700"
                >
                  {table.table_id}
                </text>
                <text
                  x={table.x}
                  y={table.y + 11}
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
