import { useEffect, useState } from 'react';
import { Loader2, Lock, MapPin, Search, Sparkles, Trash2, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  getCampusZoneByName,
  type ItemPrivateClues,
  type ItemReport,
  type VisualIntelligence,
} from '../types/detective';
import { deleteItemReport, getPrivateCluesForItem } from '../lib/firestoreService';
import { extractVisualIntelligence } from '../lib/apiClient';
import { ItemImage } from './ItemImage';
import { VisualIntelligenceCard } from './VisualIntelligenceCard';

interface ItemDetailModalProps {
  item: ItemReport | null;
  user: User;
  scanning: boolean;
  onClose: () => void;
  onScanSingleItem: (item: ItemReport) => Promise<void>;
  onDeleted: () => void;
}

export function ItemDetailModal({
  item,
  user,
  scanning,
  onClose,
  onScanSingleItem,
  onDeleted,
}: ItemDetailModalProps) {
  const [privateClues, setPrivateClues] = useState<ItemPrivateClues | null>(null);
  const [loadingClues, setLoadingClues] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [visualIntel, setVisualIntel] = useState<VisualIntelligence | null>(null);
  const [extractingVisual, setExtractingVisual] = useState(false);
  const [visualError, setVisualError] = useState('');

  const isOwner = Boolean(item && item.reporterId === user.uid);

  useEffect(() => {
    if (!item || !isOwner || item.type !== 'found') {
      setPrivateClues(null);
      return;
    }
    let active = true;
    setLoadingClues(true);
    getPrivateCluesForItem(item.id)
      .then((clues) => {
        if (active) setPrivateClues(clues);
      })
      .finally(() => {
        if (active) setLoadingClues(false);
      });
    return () => {
      active = false;
    };
  }, [item, isOwner]);

  if (!item) return null;

  const zone = getCampusZoneByName(item.locationZone);

  async function handleExtractVisual() {
    if (!item?.imageUrl) return;
    setExtractingVisual(true);
    setVisualError('');
    try {
      const res = await extractVisualIntelligence({
        imageUrl: item.imageUrl,
        userNotes: item.description,
      });
      setVisualIntel(res);
    } catch (err) {
      setVisualError(err instanceof Error ? err.message : 'Visual extraction failed.');
    } finally {
      setExtractingVisual(false);
    }
  }

  async function handleDelete() {
    if (!item) return;
    setDeleting(true);
    try {
      await deleteItemReport(item.id);
      onDeleted();
      onClose();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-detail-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className={item.type === 'lost' ? 'font-semibold text-red-700' : 'font-semibold text-blue-700'}>
                {item.type === 'lost' ? 'Lost Item' : 'Found Item'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.category}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{item.status}</span>
            </div>
            <h2 id="item-detail-title" className="text-lg font-semibold text-slate-900 truncate mt-0.5">
              {item.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item details"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="space-y-3">
            <ItemImage
              src={item.imageUrl}
              alt={item.title}
              category={item.category}
              className="aspect-[16/10] rounded-lg"
            />

            {item.imageUrl && !visualIntel && (
              <button
                type="button"
                onClick={handleExtractVisual}
                disabled={extractingVisual}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50/80 hover:bg-blue-100/80 border border-blue-200 rounded-lg transition-colors"
              >
                {extractingVisual ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                )}
                <span>
                  {extractingVisual
                    ? 'Extracting visual features, colors, and logos...'
                    : 'Extract Visual Intelligence & Logos'}
                </span>
              </button>
            )}

            {visualError && (
              <div className="p-2 text-xs text-red-700 bg-red-50 rounded-lg border border-red-200">
                {visualError}
              </div>
            )}

            {visualIntel && (
              <VisualIntelligenceCard
                data={visualIntel}
                isFoundItem={item.type === 'found'}
              />
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-y border-slate-200 py-4 text-xs">
            <div>
              <div className="text-slate-500">Primary Color</div>
              <div className="font-medium text-slate-900 mt-0.5">{item.primaryColor}</div>
            </div>
            <div>
              <div className="text-slate-500">Brand / Model</div>
              <div className="font-medium text-slate-900 mt-0.5">
                {item.brandOrModel || 'Not specified'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Reported Time</div>
              <div className="font-mono-tabular font-medium text-slate-900 mt-0.5">
                {new Date(item.eventTimestamp).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-700">Public Description</h3>
            <p className="text-sm text-slate-700 leading-relaxed">{item.description}</p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
              <span>
                {item.locationZone}
                {item.locationDetail ? ` — ${item.locationDetail}` : ''}
              </span>
            </div>
            <p className="text-slate-600 pl-6">
              Nearest Campus Recovery Desk: {zone.recoveryDesk}
            </p>
          </div>

          {item.type === 'found' && isOwner && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Finder-Only Private Forensic Clues</span>
              </div>
              {loadingClues ? (
                <p className="text-xs text-amber-800">Loading private clues...</p>
              ) : privateClues && privateClues.distinctiveMarks.length > 0 ? (
                <ul className="space-y-1 text-xs text-amber-950 list-disc pl-5">
                  {privateClues.distinctiveMarks.map((mark, idx) => (
                    <li key={idx}>{mark}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-amber-900">
                  Sealed forensic clues are stored for AI ownership verification.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            {isOwner && item.status !== 'recovered' ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Removing...' : 'Delete Report'}
              </button>
            ) : (
              <span className="text-xs text-slate-500">Reported by {item.reporterName}</span>
            )}

            <div className="flex items-center gap-3">
              {item.status !== 'recovered' && (
                <button
                  type="button"
                  onClick={() => onScanSingleItem(item)}
                  disabled={scanning}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {scanning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  {scanning ? 'Scanning Matches...' : 'Run AI Detective Scan'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
