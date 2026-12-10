import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  Lock,
  Palette,
  Shield,
  Sparkles,
  Tag,
} from 'lucide-react';
import type { VisualIntelligence } from '../types/detective';

interface VisualIntelligenceCardProps {
  data: VisualIntelligence;
  isFoundItem?: boolean;
  compact?: boolean;
  className?: string;
}

export function VisualIntelligenceCard({
  data,
  isFoundItem = false,
  compact = false,
  className = '',
}: VisualIntelligenceCardProps) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(!compact);

  const copyHex = (hex: string) => {
    navigator.clipboard.writeText(hex).catch(() => undefined);
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex(null), 1800);
  };

  return (
    <div
      className={`border border-blue-200/80 bg-gradient-to-br from-blue-50/70 via-indigo-50/40 to-slate-50/80 rounded-xl p-4 shadow-xs text-xs space-y-3.5 ${className}`}
    >
      {/* Header bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-900 text-xs">Image Intelligence Module</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-800 border border-blue-200">
                AI Vision
              </span>
            </div>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {data.itemArchetype || 'Extracted visual features, colors, and logos'}
            </p>
          </div>
        </div>

        {compact && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="p-1 text-slate-500 hover:text-slate-800 rounded transition-colors shrink-0"
            aria-label={expanded ? 'Collapse visual intelligence' : 'Expand visual intelligence'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        )}
      </div>

      {expanded && (
        <div className="space-y-3 pt-1 border-t border-blue-100/80">
          {/* Section 1: Detected Logos & Brand Marks */}
          {data.detectedLogos && data.detectedLogos.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-slate-700 font-medium mb-1.5">
                <Tag className="w-3 h-3 text-blue-700" />
                <span>Detected Logos &amp; Brand Marks</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {data.detectedLogos.map((logo, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-1.5 bg-white border border-slate-200/90 rounded-md px-2.5 py-1 text-slate-800 shadow-xs"
                    title={logo.visualDescription || logo.location || 'Detected Brand'}
                  >
                    <span className="font-semibold text-blue-900">{logo.brand}</span>
                    {logo.location && (
                      <span className="text-[10px] text-slate-500 font-mono">
                        ({logo.location})
                      </span>
                    )}
                    <span className="text-[10px] font-mono-tabular bg-blue-50 text-blue-700 px-1 py-0.2 rounded border border-blue-200/60">
                      {logo.confidence}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 2: Extracted Color Palette */}
          {data.colorPalette && data.colorPalette.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                  <Palette className="w-3 h-3 text-blue-700" />
                  <span>Color Palette Breakdown</span>
                </div>
                <span className="text-[10px] text-slate-400">Click hex to copy</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {data.colorPalette.map((col, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => copyHex(col.hex)}
                    className="flex items-center gap-2 p-1.5 bg-white border border-slate-200 rounded-lg hover:border-blue-400 text-left transition-colors group cursor-pointer shadow-2xs"
                  >
                    <span
                      className="w-5 h-5 rounded-md border border-black/10 shrink-0 shadow-inner flex items-center justify-center text-[10px]"
                      style={{ backgroundColor: col.hex }}
                    >
                      {copiedHex === col.hex && <Check className="w-3 h-3 text-white drop-shadow" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-slate-800 truncate leading-tight">
                        {col.name}
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-slate-400 font-mono">
                        <span>{col.hex.toUpperCase()}</span>
                        <span className="capitalize text-[9px] text-slate-500">· {col.role}</span>
                      </div>
                    </div>
                    <Copy className="w-3 h-3 text-slate-300 group-hover:text-slate-600 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Section 3: Materials & Distinctive Features */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {data.materials && data.materials.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-slate-700 font-medium mb-1">
                  <Layers className="w-3 h-3 text-indigo-700" />
                  <span>Physical Materials</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {data.materials.map((mat, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-indigo-50/80 border border-indigo-200 text-indigo-900 text-[10px] capitalize font-medium"
                    >
                      {mat}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {data.wearCondition && (
              <div>
                <div className="flex items-center gap-1.5 text-slate-700 font-medium mb-1">
                  <Shield className="w-3 h-3 text-emerald-700" />
                  <span>Wear &amp; Condition</span>
                </div>
                <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px] capitalize font-medium">
                  {data.wearCondition.replace('_', ' ')}
                </span>
              </div>
            )}
          </div>

          {/* Section 4: Key Visual Features */}
          {data.visualFeatures && data.visualFeatures.length > 0 && (
            <div>
              <div className="text-slate-700 font-medium mb-1">Structural &amp; Aesthetic Traits</div>
              <ul className="grid grid-cols-1 gap-1 text-[11px] text-slate-600 pl-4 list-disc marker:text-blue-500">
                {data.visualFeatures.map((feat, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {feat}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Shielded Verification Micro-Details for Found items */}
          {isFoundItem && data.distinctiveMarks && data.distinctiveMarks.length > 0 && (
            <div className="bg-amber-50/90 border border-amber-200/90 rounded-lg p-2.5 space-y-1">
              <div className="flex items-center gap-1.5 text-amber-900 font-semibold text-[11px]">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Verification Shield Active</span>
              </div>
              <p className="text-[10px] text-amber-800 leading-relaxed">
                {data.distinctiveMarks.length} micro-details (stickers, engravings, micro-scratches) have been sealed into encrypted records. The Autonomous Verification Agent uses them to test claimants without public leakage.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
