import React, { useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronUp, Crosshair, Loader2, Lock, MapPin, Sparkles, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CAMPUS_ZONES,
  ITEM_CATEGORIES,
  type CampusZone,
  type ItemCategory,
  type ItemReport,
  type ItemType,
  type VisualIntelligence,
} from '../types/detective';
import { compressImageFileToDataUrl } from '../lib/imageCompression';
import { analyzeItemWithVisionAgent, sealForensicCluesBatch } from '../lib/apiClient';
import { createItemReport } from '../lib/firestoreService';
import { CameraViewfinder } from './CameraViewfinder';
import { GoogleMapsLocationPicker } from './GoogleMapsLocationPicker';
import { VisualIntelligenceCard } from './VisualIntelligenceCard';

interface ReportItemModalProps {
  open: boolean;
  initialType?: ItemType;
  user: User;
  onClose: () => void;
  onCreated: (item: ItemReport) => Promise<void> | void;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ReportItemModal({
  open,
  initialType = 'lost',
  user,
  onClose,
  onCreated,
}: ReportItemModalProps) {
  const [itemType, setItemType] = useState<ItemType>(initialType);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [primaryColor, setPrimaryColor] = useState('');
  const [brandOrModel, setBrandOrModel] = useState('');
  const [description, setDescription] = useState('');
  const [locationZone, setLocationZone] = useState(CAMPUS_ZONES[0].name);
  const [locationDetail, setLocationDetail] = useState('');
  const [eventTimeLocal, setEventTimeLocal] = useState(() => toLocalDateTimeInput(new Date()));
  const [imageUrl, setImageUrl] = useState('');
  const [aiTags, setAiTags] = useState<string[]>([]);
  const [distinctiveMarksText, setDistinctiveMarksText] = useState('');
  const [sealedForensics, setSealedForensics] = useState('');
  const [agentFeedback, setAgentFeedback] = useState('');
  const [visualIntel, setVisualIntel] = useState<VisualIntelligence | null>(null);

  // Exact Google Maps Coordinates
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: CAMPUS_ZONES[0].lat,
    lng: CAMPUS_ZONES[0].lng,
  });
  const [showMapPicker, setShowMapPicker] = useState(false);

  // Live Camera Viewfinder State
  const [cameraOpen, setCameraOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setImageUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process image file.');
    }
  }

  async function handleCameraCapture(dataUrl: string) {
    setImageUrl(dataUrl);
    setCameraOpen(false);
  }

  async function handleVisionAnalyze() {
    if (!imageUrl && description.trim().length < 5) {
      setError('Upload or take a photo or type brief notes first so the Vision Agent has evidence to analyze.');
      return;
    }
    setError('');
    setAnalyzing(true);
    setAgentFeedback('');
    try {
      const res = await analyzeItemWithVisionAgent({
        itemType,
        imageUrl: imageUrl || undefined,
        userNotes: description || title || undefined,
        locationZone,
      });
      setTitle(res.title);
      setCategory(res.category);
      setPrimaryColor(res.primaryColor);
      setBrandOrModel(res.brandOrModel);
      setDescription(res.publicSummary);
      setAiTags(res.aiTags);
      if (res.visualIntelligence) {
        setVisualIntel(res.visualIntelligence);
      }
      if (itemType === 'found') {
        setDistinctiveMarksText(res.distinctiveMarks.join('\n'));
        setSealedForensics(res.sealedForensics);
      }
      setAgentFeedback(res.agentNotes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  function handleMapCoordinatesSelected(lat: number, lng: number, nearestZone: CampusZone) {
    setCoords({ lat, lng });
    setLocationZone(nearestZone.name);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (title.trim().length < 2) {
      setError('Please enter a short item title.');
      return;
    }
    if (description.trim().length < 5) {
      setError('Please provide a description (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const marks = distinctiveMarksText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 10);

      let finalSealed = sealedForensics;
      if (itemType === 'found' && marks.length > 0 && !finalSealed) {
        const [token] = await sealForensicCluesBatch([
          {
            distinctiveMarks: marks,
            finderNotes: description,
            brandOrModel,
            primaryColor: primaryColor || 'Unspecified',
          },
        ]);
        finalSealed = token || '';
      }

      const isoTimestamp = new Date(eventTimeLocal).toISOString();
      const created = await createItemReport(user, {
        type: itemType,
        title: title.trim(),
        category,
        description: description.trim(),
        primaryColor: primaryColor.trim() || 'Unspecified',
        brandOrModel: brandOrModel.trim(),
        locationZone,
        locationDetail: locationDetail.trim(),
        eventTimestamp: isoTimestamp,
        imageUrl,
        aiTags:
          aiTags.length > 0
            ? aiTags
            : [category.toLowerCase(), primaryColor.toLowerCase()].filter(Boolean),
        sealedForensics: itemType === 'found' ? finalSealed : '',
        privateClues:
          itemType === 'found'
            ? {
                distinctiveMarks: marks,
                finderNotes: locationDetail.trim() || description.trim(),
              }
            : undefined,
      });

      // Augment report with exact coordinates
      created.lat = coords.lat;
      created.lng = coords.lng;

      await onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-end"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-item-title"
      >
        <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-slate-200 flex flex-col shadow-2xl">
          {/* Header */}
          <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
            <div>
              <h2 id="report-item-title" className="text-lg font-semibold text-slate-900">
                File Campus Lost &amp; Found Report
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Capture live camera photo near the scene &amp; pinpoint exact Google Maps coordinates.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report form"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-6 flex-1">
            {/* Segmented Report Type */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">Report Type</label>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setItemType('lost')}
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    itemType === 'lost'
                      ? 'bg-white text-red-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  I Lost an Item
                </button>
                <button
                  type="button"
                  onClick={() => setItemType('found')}
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    itemType === 'found'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  I Found an Item
                </button>
              </div>
            </div>

            {/* Live Camera & Image Intake Section */}
            <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/70 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    On-Site Evidence Photograph
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Capture photo near lost location or choose from files, then run Vision Agent.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleVisionAnalyze}
                  disabled={analyzing}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {analyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {analyzing ? 'Analyzing Evidence...' : 'Analyze with Vision Agent'}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row items-start gap-4">
                <div className="w-full sm:w-48 aspect-[4/3] bg-white border border-dashed border-slate-300 rounded-lg overflow-hidden flex items-center justify-center shrink-0 relative shadow-inner">
                  {imageUrl ? (
                    <>
                      <img
                        src={imageUrl}
                        alt="Item photo preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setImageUrl('')}
                        aria-label="Remove photo"
                        className="absolute top-1.5 right-1.5 p-1 bg-slate-900/75 text-white rounded-md hover:bg-slate-900"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center w-full h-full text-slate-400 p-3 text-center">
                      <Camera className="w-8 h-8 mb-1.5 stroke-[1.4]" />
                      <span className="text-[11px] font-medium text-slate-500">
                        No photo attached yet
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-2.5 w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCameraOpen(true)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-sm"
                    >
                      <Camera className="w-4 h-4" />
                      Take Photo with Camera
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload File
                    </button>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  <p className="text-xs text-slate-500 leading-relaxed">
                    Uses your device camera with live preview, framing reticle, and flash.
                    For Found items, the Vision Agent automatically seals private marks for blind ownership verification.
                  </p>

                  {agentFeedback && (
                    <p className="text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                      {agentFeedback}
                    </p>
                  )}
                </div>
              </div>

              {visualIntel && (
                <div className="pt-2 border-t border-slate-200">
                  <VisualIntelligenceCard
                    data={visualIntel}
                    isFoundItem={itemType === 'found'}
                  />
                </div>
              )}
            </div>

            {/* Exact Google Maps & GPS Location Selection */}
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900">
                    Exact Google Maps Location &amp; GPS Pin
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMapPicker((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  <span>{showMapPicker ? 'Hide Interactive Map' : 'Open Google Map & GPS'}</span>
                  {showMapPicker ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5">
                <div className="flex items-center gap-2">
                  <Crosshair className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-mono">
                    {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-slate-900">{locationZone}</span>
                </div>
                {!showMapPicker && (
                  <button
                    type="button"
                    onClick={() => setShowMapPicker(true)}
                    className="text-blue-700 hover:underline font-medium text-[11px]"
                  >
                    Change Pin
                  </button>
                )}
              </div>

              {showMapPicker && (
                <div className="pt-1">
                  <GoogleMapsLocationPicker
                    initialLat={coords.lat}
                    initialLng={coords.lng}
                    selectedZoneName={locationZone}
                    onSelectCoordinates={handleMapCoordinatesSelected}
                    className="h-64"
                  />
                </div>
              )}
            </div>

            {/* Structured Item Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="item-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Item Title
                </label>
                <input
                  id="item-title"
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    itemType === 'lost'
                      ? 'e.g., Matte Black Wireless Headphones in Zip Case'
                      : 'e.g., Silver Keyring with Campus Lanyard'
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="item-category" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Category
                </label>
                <select
                  id="item-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {ITEM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="item-color" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Primary Color
                </label>
                <input
                  id="item-color"
                  type="text"
                  maxLength={50}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  placeholder="e.g., Forest Green, Matte Black"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="item-brand" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Brand or Model (optional)
                </label>
                <input
                  id="item-brand"
                  type="text"
                  maxLength={80}
                  value={brandOrModel}
                  onChange={(e) => setBrandOrModel(e.target.value)}
                  placeholder="e.g., Sony WH-1000XM4, Hydro Flask"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="item-time" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {itemType === 'lost' ? 'Estimated Time Lost' : 'Time Found'}
                </label>
                <input
                  id="item-time"
                  type="datetime-local"
                  required
                  value={eventTimeLocal}
                  onChange={(e) => setEventTimeLocal(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="item-zone" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Campus Zone / Building
                </label>
                <select
                  id="item-zone"
                  value={locationZone}
                  onChange={(e) => {
                    const zName = e.target.value;
                    setLocationZone(zName);
                    const z = CAMPUS_ZONES.find((cz) => cz.name === zName);
                    if (z) setCoords({ lat: z.lat, lng: z.lng });
                  }}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {CAMPUS_ZONES.map((z) => (
                    <option key={z.id} value={z.name}>
                      {z.name} ({z.shortCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="item-location-detail" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Exact Spot / Room Detail
                </label>
                <input
                  id="item-location-detail"
                  type="text"
                  maxLength={160}
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="e.g., 2nd floor reading table near north window"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="item-description" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Public Description
                </label>
                <textarea
                  id="item-description"
                  rows={3}
                  required
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    itemType === 'lost'
                      ? 'Describe the item, where you last had it, and any helpful context.'
                      : 'Provide a clear public summary without revealing hidden verification details.'
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {itemType === 'found' && (
                <div className="sm:col-span-2 bg-amber-50/70 border border-amber-200/80 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-amber-900">
                    <Lock className="w-4 h-4 shrink-0" />
                    <label htmlFor="private-clues" className="text-xs font-semibold">
                      Private Ownership Verification Clues (Encrypted &amp; Hidden from Public)
                    </label>
                  </div>
                  <p className="text-xs text-amber-800/90">
                    List one unique mark per line (stickers, scratches, keychain charms, inside contents).
                    The Verification Agent uses these privately to test claimants.
                  </p>
                  <textarea
                    id="private-clues"
                    rows={3}
                    maxLength={600}
                    value={distinctiveMarksText}
                    onChange={(e) => {
                      setDistinctiveMarksText(e.target.value);
                      setSealedForensics('');
                    }}
                    placeholder="e.g., Blue diamond sticker on bottom corner&#10;Small silver scratch near left hinge"
                    className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                  />
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}

            {/* Sticky Footer Actions */}
            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Filing & Scanning...' : 'Submit Report & Scan Matches'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Live Working Camera Viewfinder Modal */}
      {cameraOpen && (
        <CameraViewfinder
          onCapture={handleCameraCapture}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </>
  );
}
