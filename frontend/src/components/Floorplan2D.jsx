import { Accessibility, Flame, Sparkles, Wind } from 'lucide-react';

const TIER_STYLES = {
  warm: {
    fill: '#FFFBEB',
    stroke: '#F59E0B',
    badge: '#B45309',
    seatFilled: '#F59E0B',
    text: '#78350F',
  },
  moderate: {
    fill: '#F8FAFC',
    stroke: '#94A3B8',
    badge: '#475569',
    seatFilled: '#1EA83C',
    text: '#1E293B',
  },
  draughty: {
    fill: '#F0F9FF',
    stroke: '#38BDF8',
    badge: '#0369A1',
    seatFilled: '#0284C7',
    text: '#0C4A6E',
  },
};

export default function Floorplan2D({
  tables,
  assignments,
  guestMap,
  selectedTableId,
  onSelectTable,
  highlightedTableIds,
  changedTableIds,
  lateRsvpTableIds,
  activeKeepApartLine,
  filterTier,
}) {
  const hasFilter = Boolean(highlightedTableIds) || filterTier !== 'all';

  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Architectural 2D Floorplan ({tables.length} Tables)
          </h2>
          <p className="text-xs text-slate-500">
            Exact venue coordinates from demo_400.json · Click any table to inspect
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Flame className="h-3.5 w-3.5 text-amber-500" /> Warm (18)
          </span>
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" /> Moderate (17)
          </span>
          <span className="inline-flex items-center gap-1">
            <Wind className="h-3.5 w-3.5 text-sky-500" /> Breeze (10)
          </span>
          <span className="inline-flex items-center gap-1">
            <Accessibility className="h-3.5 w-3.5 text-teal-600" /> Wheelchair (14)
          </span>
        </div>
      </div>

      <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-[#FAFBFD]">
        <svg
          viewBox="0 0 1000 960"
          className="h-auto w-full select-none"
          role="img"
          aria-label="Architectural 2D wedding seating floorplan"
        >
          <defs>
            <pattern id="hallGridLight" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E2E8F0" strokeWidth="0.8" />
            </pattern>
          </defs>

          <rect x="0" y="0" width="1000" height="960" fill="url(#hallGridLight)" />

          {/* Royal Stage / Mandap */}
          <g>
            <rect
              x="250"
              y="18"
              width="500"
              height="48"
              rx="14"
              fill="#FEF3C7"
              stroke="#F59E0B"
              strokeWidth="1.5"
            />
            <text
              x="500"
              y="47"
              textAnchor="middle"
              fill="#92400E"
              fontSize="13.5"
              fontWeight="700"
              letterSpacing="2.2"
            >
              ✦ ROYAL MANDAP &amp; STAGE ✦
            </text>
          </g>

          {/* Zone Regions */}
          <rect
            x="160"
            y="84"
            width="680"
            height="226"
            rx="16"
            fill="#FEF3C7"
            fillOpacity="0.4"
            stroke="#F59E0B"
            strokeOpacity="0.45"
            strokeDasharray="6 4"
          />
          <text x="174" y="102" fill="#B45309" fontSize="11" fontWeight="700">
            INDOOR CORE · WARM (T01–T10)
          </text>

          <rect
            x="195"
            y="324"
            width="610"
            height="210"
            rx="16"
            fill="#FFEDD5"
            fillOpacity="0.4"
            stroke="#FB923C"
            strokeOpacity="0.45"
            strokeDasharray="6 4"
          />
          <text x="209" y="342" fill="#C2410C" fontSize="11" fontWeight="700">
            HEATER CANOPY PATIO · WARM (T11–T18)
          </text>

          <rect
            x="98"
            y="544"
            width="782"
            height="278"
            rx="16"
            fill="#F1F5F9"
            fillOpacity="0.7"
            stroke="#94A3B8"
            strokeOpacity="0.5"
            strokeDasharray="6 4"
          />
          <text x="112" y="562" fill="#475569" fontSize="11" fontWeight="700">
            SHAMIYANA CENTER · MODERATE (T19–T35)
          </text>

          <rect
            x="30"
            y="834"
            width="865"
            height="104"
            rx="14"
            fill="#E0F2FE"
            fillOpacity="0.6"
            stroke="#38BDF8"
            strokeOpacity="0.6"
            strokeDasharray="5 4"
          />
          <text x="46" y="852" fill="#0369A1" fontSize="11" fontWeight="700">
            ❄ MAIN GATE BREEZE · NO ELDERS / INFANTS (T36–T40)
          </text>

          <rect
            x="22"
            y="120"
            width="106"
            height="305"
            rx="14"
            fill="#E0F2FE"
            fillOpacity="0.6"
            stroke="#38BDF8"
            strokeOpacity="0.6"
            strokeDasharray="5 4"
          />
          <text x="75" y="138" textAnchor="middle" fill="#0369A1" fontSize="10" fontWeight="700">
            ❄ WINDOW
          </text>

          <rect
            x="868"
            y="120"
            width="104"
            height="495"
            rx="14"
            fill="#E0F2FE"
            fillOpacity="0.6"
            stroke="#38BDF8"
            strokeOpacity="0.6"
            strokeDasharray="5 4"
          />
          <text x="920" y="138" textAnchor="middle" fill="#0369A1" fontSize="10" fontWeight="700">
            ❄ WINDOW
          </text>

          {activeKeepApartLine && (
            <g>
              <line
                x1={activeKeepApartLine.from.x}
                y1={activeKeepApartLine.from.y}
                x2={activeKeepApartLine.to.x}
                y2={activeKeepApartLine.to.y}
                stroke="#F84464"
                strokeWidth="2.5"
                strokeDasharray="7 5"
              />
              <rect
                x={(activeKeepApartLine.from.x + activeKeepApartLine.to.x) / 2 - 74}
                y={(activeKeepApartLine.from.y + activeKeepApartLine.to.y) / 2 - 12}
                width="148"
                height="24"
                rx="12"
                fill="#F84464"
              />
              <text
                x={(activeKeepApartLine.from.x + activeKeepApartLine.to.x) / 2}
                y={(activeKeepApartLine.from.y + activeKeepApartLine.to.y) / 2 + 4}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10"
                fontWeight="700"
              >
                KEEP APART · SEPARATED ✓
              </text>
            </g>
          )}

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
            const wcUsed = seatedIds.filter((id) => guestMap.get(id)?.requires_wheelchair).length;

            const seatAngles = Array.from({ length: table.capacity }, (_, idx) => {
              const angle = (idx / table.capacity) * Math.PI * 2 - Math.PI / 2;
              return {
                cx: table.x + Math.cos(angle) * 33,
                cy: table.y + Math.sin(angle) * 33,
                filled: idx < occupied,
                isWc: idx < wcUsed,
              };
            });

            return (
              <g
                key={table.table_id}
                onClick={() => onSelectTable(table.table_id)}
                className="cursor-pointer transition-opacity duration-200"
                style={{ opacity: dimmed ? 0.22 : 1 }}
              >
                {(isSelected || isLateHost || isChanged) && (
                  <circle
                    cx={table.x}
                    cy={table.y}
                    r={isSelected ? 40 : 38}
                    fill="none"
                    stroke={isSelected ? '#F84464' : isLateHost ? '#F84464' : '#7C3AED'}
                    strokeWidth={isSelected ? 2.5 : 2}
                    strokeDasharray={isSelected ? undefined : '4 3'}
                  />
                )}

                {seatAngles.map((seat, idx) => (
                  <circle
                    key={idx}
                    cx={seat.cx}
                    cy={seat.cy}
                    r={3.2}
                    fill={seat.isWc ? '#14B8A6' : seat.filled ? style.seatFilled : '#FFFFFF'}
                    stroke={seat.filled ? style.stroke : '#94A3B8'}
                    strokeWidth="1"
                  />
                ))}

                <circle
                  cx={table.x}
                  cy={table.y}
                  r={26}
                  fill={style.fill}
                  stroke={isSelected ? '#F84464' : style.stroke}
                  strokeWidth={isSelected ? 2.6 : 1.7}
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

                {table.wheelchair_accessible && (
                  <g transform={`translate(${table.x + 17}, ${table.y - 23})`}>
                    <circle r="8.5" fill="#14B8A6" stroke="#FFFFFF" strokeWidth="1.2" />
                    <text x="0" y="3.5" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="700">
                      ♿
                    </text>
                  </g>
                )}

                {table.near_stage && (
                  <g transform={`translate(${table.x - 19}, ${table.y - 22})`}>
                    <circle r="7.5" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1" />
                    <text x="0" y="3" textAnchor="middle" fill="#FFFFFF" fontSize="9">
                      ★
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
