import { MapPin } from 'lucide-react';
import {
  CAMPUS_ZONES,
  getCampusZoneByName,
  type ItemReport,
  type MatchCase,
} from '../types/detective';

interface CampusZoneMapProps {
  items: ItemReport[];
  matches: MatchCase[];
  selectedZone: string | null;
  onSelectZone: (zoneName: string | null) => void;
}

export function CampusZoneMap({
  items,
  matches,
  selectedZone,
  onSelectZone,
}: CampusZoneMapProps) {
  const itemsById = new Map(items.map((item) => [item.id, item]));

  const zoneStats = CAMPUS_ZONES.map((zone) => {
    const zoneItems = items.filter((item) => item.locationZone === zone.name);
    const lostCount = zoneItems.filter((i) => i.type === 'lost' && i.status !== 'recovered').length;
    const foundCount = zoneItems.filter((i) => i.type === 'found' && i.status !== 'recovered').length;
    return { zone, lostCount, foundCount, total: lostCount + foundCount };
  });

  // Spatial lines connecting active match pairs across campus zones
  const matchLinks = matches
    .filter((m) => m.status !== 'rejected')
    .map((m) => {
      const lostItem = itemsById.get(m.lostItemId);
      const foundItem = itemsById.get(m.foundItemId);
      if (!lostItem || !foundItem) return null;
      const zLost = getCampusZoneByName(lostItem.locationZone);
      const zFound = getCampusZoneByName(foundItem.locationZone);
      return {
        id: m.id,
        x1: zLost.x,
        y1: zLost.y,
        x2: zFound.x,
        y2: zFound.y,
        verified: m.status === 'verified' || m.status === 'recovered',
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const activeZone = selectedZone ? getCampusZoneByName(selectedZone) : null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Campus Spatial Activity Map</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any building zone to filter reports and view its designated Recovery Desk.
          </p>
        </div>
        <div className="flex items-center gap-5 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
            Lost Reports
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" />
            Found Items
          </span>
          {selectedZone && (
            <button
              type="button"
              onClick={() => onSelectZone(null)}
              className="text-blue-700 hover:text-blue-800 font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
            >
              Clear zone filter
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Architectural SVG Campus Grid */}
        <div className="lg:col-span-8 p-6 bg-slate-50/70 border-b lg:border-b-0 lg:border-r border-slate-200">
          <div className="relative w-full aspect-[16/10] bg-white border border-slate-200 rounded-lg overflow-hidden">
            <svg
              viewBox="0 0 100 62"
              className="w-full h-full"
              role="img"
              aria-label="Campus Lost and Found Zone Schematic Map"
            >
              {/* Subtle architectural blueprint grid */}
              <defs>
                <pattern id="campus-grid" width="8" height="8" patternUnits="userSpaceOnUse">
                  <path
                    d="M 8 0 L 0 0 0 8"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="0.25"
                  />
                </pattern>
              </defs>
              <rect width="100" height="62" fill="url(#campus-grid)" />

              {/* Campus main walkways */}
              <path
                d="M 12 30 Q 45 26 78 19 M 24 16 L 52 27 L 76 42 M 22 45 Q 42 38 76 42 M 42 38 L 52 27"
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="0.6"
                strokeDasharray="1.4 1.2"
              />

              {/* Match spatial linkage corridors */}
              {matchLinks.map((link) => {
                const y1 = link.y1 * 0.62;
                const y2 = link.y2 * 0.62;
                if (link.x1 === link.x2 && y1 === y2) {
                  return (
                    <circle
                      key={link.id}
                      cx={link.x1}
                      cy={y1}
                      r={4.2}
                      fill="none"
                      stroke={link.verified ? '#15803d' : '#1d4ed8'}
                      strokeWidth="0.5"
                      strokeDasharray="1 0.8"
                    />
                  );
                }
                return (
                  <line
                    key={link.id}
                    x1={link.x1}
                    y1={y1}
                    x2={link.x2}
                    y2={y2}
                    stroke={link.verified ? '#15803d' : '#1d4ed8'}
                    strokeWidth="0.55"
                    strokeDasharray="1.5 1"
                  />
                );
              })}

              {/* Interactive Campus Building Nodes */}
              {zoneStats.map(({ zone, lostCount, foundCount }) => {
                const cy = zone.y * 0.62;
                const isSelected = selectedZone === zone.name;
                return (
                  <g
                    key={zone.id}
                    onClick={() => onSelectZone(isSelected ? null : zone.name)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={zone.x - 5.2}
                      y={cy - 3.3}
                      width="10.4"
                      height="6.6"
                      rx="1.2"
                      fill={isSelected ? '#1e40af' : '#ffffff'}
                      stroke={isSelected ? '#1e3a8a' : '#64748b'}
                      strokeWidth={isSelected ? '0.6' : '0.4'}
                    />
                    <text
                      x={zone.x}
                      y={cy + 0.9}
                      textAnchor="middle"
                      fontSize="2.5"
                      fontWeight="600"
                      fontFamily="IBM Plex Mono, monospace"
                      fill={isSelected ? '#ffffff' : '#0f172a'}
                    >
                      {zone.shortCode}
                    </text>

                    {/* Lost / Found numeric counts */}
                    {lostCount > 0 && (
                      <g transform={`translate(${zone.x - 5.2}, ${cy - 5.1})`}>
                        <rect width="3.8" height="2.6" rx="0.6" fill="#dc2626" />
                        <text
                          x="1.9"
                          y="1.95"
                          textAnchor="middle"
                          fontSize="1.8"
                          fontWeight="600"
                          fill="#ffffff"
                        >
                          {lostCount}
                        </text>
                      </g>
                    )}
                    {foundCount > 0 && (
                      <g transform={`translate(${zone.x + 1.4}, ${cy - 5.1})`}>
                        <rect width="3.8" height="2.6" rx="0.6" fill="#1d4ed8" />
                        <text
                          x="1.9"
                          y="1.95"
                          textAnchor="middle"
                          fontSize="1.8"
                          fontWeight="600"
                          fill="#ffffff"
                        >
                          {foundCount}
                        </text>
                      </g>
                    )}

                    <text
                      x={zone.x}
                      y={cy + 5.7}
                      textAnchor="middle"
                      fontSize="2.05"
                      fontWeight="500"
                      fill={isSelected ? '#1e40af' : '#475569'}
                    >
                      {zone.name.split(' ').slice(0, 2).join(' ')}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Campus Zone Directory & Recovery Desks */}
        <div className="lg:col-span-4 divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
          {zoneStats.map(({ zone, lostCount, foundCount }) => {
            const isSelected = selectedZone === zone.name;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => onSelectZone(isSelected ? null : zone.name)}
                className={`w-full text-left px-5 py-3.5 transition-colors flex items-start justify-between gap-3 ${
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                      {zone.shortCode}
                    </span>
                    <span className="text-sm font-medium text-slate-900 truncate">{zone.name}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{zone.recoveryDesk}</p>
                </div>
                <div className="text-right shrink-0 font-mono-tabular text-xs text-slate-600">
                  <span className="text-red-700 font-medium">{lostCount}L</span>
                  <span className="text-slate-300 mx-1">/</span>
                  <span className="text-blue-700 font-medium">{foundCount}F</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {activeZone && (
        <div className="px-6 py-3 bg-blue-50/50 border-t border-slate-200 flex items-center justify-between gap-4 text-xs text-slate-700">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
            <span className="truncate">
              <strong className="font-semibold text-slate-900">{activeZone.name}</strong>
              {' · '}
              {activeZone.buildingGroup}
              {' · '}
              Designated Desk: {activeZone.recoveryDesk}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
