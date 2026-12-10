import { useCallback, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map,
  Pin,
} from '@vis.gl/react-google-maps';
import { Crosshair, Layers, Loader2, MapPin } from 'lucide-react';
import { CAMPUS_ZONES, type CampusZone } from '../types/detective';

interface GoogleMapsLocationPickerProps {
  initialLat?: number;
  initialLng?: number;
  selectedZoneName: string;
  onSelectCoordinates: (lat: number, lng: number, nearestZone: CampusZone) => void;
  className?: string;
}

const DEFAULT_CENTER = { lat: 37.4275, lng: -122.1697 };

export function GoogleMapsLocationPicker({
  initialLat,
  initialLng,
  selectedZoneName,
  onSelectCoordinates,
  className = 'h-72',
}: GoogleMapsLocationPickerProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() => {
    if (typeof initialLat === 'number' && typeof initialLng === 'number') {
      return { lat: initialLat, lng: initialLng };
    }
    const matchingZone = CAMPUS_ZONES.find((z) => z.name === selectedZoneName);
    return matchingZone
      ? { lat: matchingZone.lat, lng: matchingZone.lng }
      : DEFAULT_CENTER;
  });

  const [locating, setLocating] = useState(false);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'satellite'>('roadmap');

  const findNearestZone = useCallback((lat: number, lng: number): CampusZone => {
    let bestZone = CAMPUS_ZONES[0];
    let minD = Infinity;
    for (const zone of CAMPUS_ZONES) {
      const dLat = zone.lat - lat;
      const dLng = zone.lng - lng;
      const dist = dLat * dLat + dLng * dLng;
      if (dist < minD) {
        minD = dist;
        bestZone = zone;
      }
    }
    return bestZone;
  }, []);

  const handleMapClick = useCallback(
    (e: { detail: { latLng: { lat: number; lng: number } | null } }) => {
      if (!e.detail.latLng) return;
      const { lat, lng } = e.detail.latLng;
      const roundedLat = Math.round(lat * 100000) / 100000;
      const roundedLng = Math.round(lng * 100000) / 100000;
      setCoords({ lat: roundedLat, lng: roundedLng });
      const nearest = findNearestZone(roundedLat, roundedLng);
      onSelectCoordinates(roundedLat, roundedLng, nearest);
    },
    [findNearestZone, onSelectCoordinates],
  );

  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lng = Math.round(pos.coords.longitude * 100000) / 100000;
        setCoords({ lat, lng });
        const nearest = findNearestZone(lat, lng);
        onSelectCoordinates(lat, lng, nearest);
      },
      (err) => {
        setLocating(false);
        console.warn('Geolocation failed:', err.message);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, [findNearestZone, onSelectCoordinates]);

  if (!apiKey) {
    return (
      <div className={`w-full bg-slate-100 border border-slate-200 rounded-lg p-6 flex flex-col items-center justify-center text-center ${className}`}>
        <MapPin className="w-8 h-8 text-slate-400 mb-2 stroke-[1.5]" />
        <span className="text-xs font-semibold text-slate-700">Google Maps Platform API Key</span>
        <span className="text-xs text-slate-500 mt-1 max-w-sm">
          Awaiting provisioned key. You can select campus zones from the dropdown or pinpoint locations on the 3D campus twin.
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-slate-200">
      <APIProvider apiKey={apiKey}>
        <div className={`w-full relative ${className}`}>
          <Map
            defaultCenter={coords}
            defaultZoom={16}
            mapId="DEMO_MAP_ID"
            mapTypeId={mapTypeId}
            gestureHandling="greedy"
            disableDefaultUI
            onClick={handleMapClick}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {/* Campus Zone Anchor Markers */}
            {CAMPUS_ZONES.map((zone) => (
              <AdvancedMarker
                key={zone.id}
                position={{ lat: zone.lat, lng: zone.lng }}
                title={`${zone.name} (${zone.shortCode})`}
                onClick={() => {
                  setCoords({ lat: zone.lat, lng: zone.lng });
                  onSelectCoordinates(zone.lat, zone.lng, zone);
                }}
              >
                <div className="px-2 py-0.5 bg-slate-900/90 text-white rounded text-[10px] font-mono font-semibold shadow-md border border-white/20 whitespace-nowrap">
                  {zone.shortCode}
                </div>
              </AdvancedMarker>
            ))}

            {/* Target Draggable Location Pin */}
            <AdvancedMarker
              position={coords}
              draggable
              onDragEnd={(e) => {
                if (!e.latLng) return;
                const lat = Math.round(e.latLng.lat * 100000) / 100000;
                const lng = Math.round(e.latLng.lng * 100000) / 100000;
                setCoords({ lat, lng });
                const nearest = findNearestZone(lat, lng);
                onSelectCoordinates(lat, lng, nearest);
              }}
            >
              <Pin
                background="#2563eb"
                borderColor="#1e3a8a"
                glyphColor="#ffffff"
                scale={1.2}
              />
            </AdvancedMarker>
          </Map>

          {/* Floating Map HUD & Controls */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
            <div className="bg-slate-900/85 backdrop-blur-xs text-white text-[11px] px-3 py-1.5 rounded-lg shadow-md font-mono flex items-center gap-2 pointer-events-auto">
              <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>
                {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={handleLocateMe}
                disabled={locating}
                className="px-2.5 py-1.5 bg-white text-slate-800 hover:bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium shadow-sm transition-colors flex items-center gap-1.5"
                title="Use current device GPS location"
              >
                {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5 text-blue-600" />}
                <span className="hidden sm:inline">GPS Locate</span>
              </button>

              <button
                type="button"
                onClick={() => setMapTypeId((prev) => (prev === 'roadmap' ? 'satellite' : 'roadmap'))}
                className="p-1.5 bg-white text-slate-800 hover:bg-slate-50 border border-slate-300 rounded-lg shadow-sm transition-colors"
                title="Toggle Satellite / Roadmap view"
                aria-label="Toggle Satellite / Roadmap view"
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="absolute bottom-2 inset-x-3 pointer-events-none text-center">
            <span className="inline-block px-2.5 py-1 rounded bg-slate-900/75 text-white text-[10px] shadow">
              Click anywhere on map or drag pin to specify exact location
            </span>
          </div>
        </div>
      </APIProvider>
    </div>
  );
}
