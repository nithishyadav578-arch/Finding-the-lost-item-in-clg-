import { useEffect, useRef, useState } from 'react';
import { Camera, Check, FlipHorizontal, RefreshCw, Sparkles, Upload, VideoOff, X } from 'lucide-react';
import { soundFx } from '../lib/soundFx';

interface CameraViewfinderProps {
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
}

export function CameraViewfinder({ onCapture, onClose }: CameraViewfinderProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;

    async function startCamera() {
      setError(null);
      setCameraActive(false);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Camera access is not supported by your browser or environment. Please upload a photo instead.');
        return;
      }

      // Stop existing tracks
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
          setCameraActive(true);
        }
      } catch (err) {
        console.warn('Camera stream request failed:', err);
        setError('Unable to access camera. Please allow camera permissions or upload an image file.');
      }
    }

    void startCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode]);

  function handleCapture() {
    if (!videoRef.current || !cameraActive) return;
    const video = videoRef.current;
    soundFx.playShutter();

    // Trigger visual flash
    setFlash(true);
    setTimeout(() => setFlash(false), 140);

    const canvas = document.createElement('canvas');
    const w = video.videoWidth || 960;
    const h = video.videoHeight || 720;
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedPhoto(dataUrl);
  }

  function handleFlip() {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  }

  function handleConfirmPhoto() {
    if (capturedPhoto) {
      onCapture(capturedPhoto);
      onClose();
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCapturedPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-between p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
    >
      {/* Top Controls */}
      <div className="w-full max-w-2xl flex items-center justify-between text-white z-10">
        <div className="flex items-center gap-2">
          <Camera className="w-5 h-5 text-blue-400" />
          <span id="camera-modal-title" className="text-sm font-semibold tracking-wide">
            On-Site Evidence Viewfinder
          </span>
        </div>
        <div className="flex items-center gap-3">
          {!capturedPhoto && cameraActive && (
            <button
              type="button"
              onClick={handleFlip}
              className="p-2 text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 rounded-full transition-colors"
              title="Flip camera"
              aria-label="Flip camera front and back"
            >
              <FlipHorizontal className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera viewfinder"
            className="p-2 text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Viewfinder Frame */}
      <div className="w-full max-w-2xl aspect-[4/3] relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 shadow-2xl flex items-center justify-center my-auto">
        {/* White Flash overlay */}
        {flash && <div className="absolute inset-0 bg-white z-30 transition-opacity" />}

        {capturedPhoto ? (
          <img
            src={capturedPhoto}
            alt="Captured item evidence"
            className="w-full h-full object-cover"
          />
        ) : error ? (
          <div className="text-center p-8 text-slate-300 space-y-4 max-w-md">
            <VideoOff className="w-10 h-10 text-slate-500 mx-auto" />
            <p className="text-sm leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Upload Photo File Instead
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
            {/* Viewfinder Reticle & HUD */}
            <div className="absolute inset-0 pointer-events-none p-6 flex flex-col justify-between">
              {/* Corner brackets */}
              <div className="flex justify-between">
                <div className="w-6 h-6 border-t-2 border-l-2 border-white/60" />
                <div className="w-6 h-6 border-t-2 border-r-2 border-white/60" />
              </div>
              {/* Center focus crosshair */}
              <div className="self-center flex flex-col items-center gap-1 opacity-70">
                <div className="w-12 h-12 border border-white/50 rounded-full flex items-center justify-center">
                  <div className="w-1.5 h-1.5 bg-blue-400 rounded-full" />
                </div>
                <span className="text-[11px] font-mono tracking-wider text-white/80 bg-slate-950/60 px-2 py-0.5 rounded">
                  ALIGN OBJECT IN FRAME
                </span>
              </div>
              <div className="flex justify-between">
                <div className="w-6 h-6 border-b-2 border-l-2 border-white/60" />
                <div className="w-6 h-6 border-b-2 border-r-2 border-white/60" />
              </div>
            </div>
          </>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileUpload}
          className="hidden"
        />
      </div>

      {/* Bottom Shutter & Confirmation Controls */}
      <div className="w-full max-w-2xl flex items-center justify-center gap-6 z-10 py-2">
        {capturedPhoto ? (
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setCapturedPhoto(null)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Retake Photo
            </button>
            <button
              type="button"
              onClick={handleConfirmPhoto}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-lg transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              Use This Photo
            </button>
          </div>
        ) : cameraActive ? (
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-3 text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 rounded-full transition-colors"
              title="Upload file"
              aria-label="Upload photo from disk"
            >
              <Upload className="w-5 h-5" />
            </button>

            {/* Shutter Button */}
            <button
              type="button"
              onClick={handleCapture}
              className="w-18 h-18 rounded-full border-4 border-white/80 p-1 flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-xl bg-white/20"
              aria-label="Take picture"
            >
              <div className="w-full h-full rounded-full bg-white hover:bg-slate-100 flex items-center justify-center">
                <Sparkles className="w-6 h-6 text-slate-900" />
              </div>
            </button>

            <div className="w-11" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Select Photo from Gallery
          </button>
        )}
      </div>
    </div>
  );
}
