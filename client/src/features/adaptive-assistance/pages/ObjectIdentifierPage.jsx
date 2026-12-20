// Module: Adaptive Assistance | Computer Vision Object Identifier (/adaptive/vision)
// Uses on-device @mediapipe/tasks-vision ObjectDetector (EfficientDet-Lite0) with live camera + image upload fallback.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';
import { Camera, CameraOff, RotateCcw, ScanEye, Volume2 } from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import SettingToggle from '../components/SettingToggle';
import { useAdaptive } from '../core/adaptiveContext';
import { speak } from '../core/speech';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

const summarizeDetections = (items) => {
  if (!items.length) return 'I do not see any clear objects right now. Try moving closer or improving the lighting.';
  const counts = {};
  items.forEach((item) => {
    counts[item.label] = (counts[item.label] || 0) + 1;
  });
  const parts = Object.entries(counts).map(([label, count]) => (count > 1 ? `${count} ${label}s` : `a ${label}`));
  if (parts.length === 1) return `I see ${parts[0]}.`;
  const last = parts.pop();
  return `I see ${parts.join(', ')} and ${last}.`;
};

export default function ObjectIdentifierPage() {
  const navigate = useNavigate();
  const { profile, updateProfile, logEvent } = useAdaptive();
  const { vision, reader, voice } = profile;

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const detectorRef = useRef(null);
  const lastVideoTimeRef = useRef(-1);
  const lastSpokenAtRef = useRef(0);
  const lastSummaryRef = useRef('');
  const runningModeRef = useRef('VIDEO');

  const [modelStatus, setModelStatus] = useState('loading'); // loading | ready | error
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [error, setError] = useState('');
  const [detections, setDetections] = useState([]);
  const [history, setHistory] = useState([]);
  const [uploadedPreview, setUploadedPreview] = useState('');

  // Load MediaPipe ObjectDetector once
  useEffect(() => {
    let cancelled = false;

    const initDetector = async () => {
      try {
        const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
        let detector;
        try {
          detector = await ObjectDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            scoreThreshold: vision.minConfidence,
            maxResults: vision.maxResults
          });
        } catch {
          detector = await ObjectDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            scoreThreshold: vision.minConfidence,
            maxResults: vision.maxResults
          });
        }
        if (cancelled) {
          detector.close();
          return;
        }
        detectorRef.current = detector;
        runningModeRef.current = 'VIDEO';
        setModelStatus('ready');
      } catch {
        if (!cancelled) {
          setModelStatus('error');
          setError('Could not load the on-device vision model. Check your internet connection and try again.');
        }
      }
    };

    initDetector();

    return () => {
      cancelled = true;
      if (detectorRef.current) {
        detectorRef.current.close();
        detectorRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update thresholds live when user adjusts settings
  useEffect(() => {
    if (!detectorRef.current) return;
    detectorRef.current.setOptions({
      scoreThreshold: vision.minConfidence,
      maxResults: vision.maxResults
    }).catch(() => {});
  }, [vision.minConfidence, vision.maxResults]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const drawBoxes = (width, height, rawDetections) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);

    const rootStyles = getComputedStyle(document.documentElement);
    const accent = rootStyles.getPropertyValue('--aa-primary').trim() || 'CanvasText';
    const ink = rootStyles.getPropertyValue('--aa-ink').trim() || 'Canvas';

    rawDetections.forEach((det) => {
      const box = det.boundingBox;
      const cat = det.categories?.[0];
      if (!box || !cat) return;

      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(box.originX, box.originY, box.width, box.height);

      const label = `${cat.categoryName} ${Math.round(cat.score * 100)}%`;
      ctx.font = 'bold 16px system-ui, sans-serif';
      const textWidth = ctx.measureText(label).width;
      const labelY = Math.max(24, box.originY);
      ctx.fillStyle = accent;
      ctx.fillRect(box.originX, labelY - 24, textWidth + 14, 24);
      ctx.fillStyle = ink;
      ctx.fillText(label, box.originX + 7, labelY - 7);
    });
  };

  const recordDetections = useCallback((items, shouldSpeak) => {
    setDetections(items);
    if (!items.length) return;

    const top = items[0];
    setHistory((prev) => {
      if (prev[0]?.label === top.label) return prev;
      return [{ label: top.label, score: top.score, at: new Date().toLocaleTimeString() }, ...prev].slice(0, 8);
    });

    if (shouldSpeak && vision.speakResults) {
      const now = Date.now();
      const summary = summarizeDetections(items);
      const minGap = (vision.announceIntervalSec || 4) * 1000;
      if (now - lastSpokenAtRef.current >= minGap && (summary !== lastSummaryRef.current || now - lastSpokenAtRef.current >= minGap * 2)) {
        lastSpokenAtRef.current = now;
        lastSummaryRef.current = summary;
        logEvent('object_identified', top.label, `${Math.round(top.score * 100)}%`);
        speak(summary, { rate: reader.rate, pitch: reader.pitch, voiceURI: reader.voiceURI, lang: voice.language });
      }
    }
  }, [logEvent, reader.pitch, reader.rate, reader.voiceURI, vision.announceIntervalSec, vision.speakResults, voice.language]);

  const startCamera = useCallback(async (mode = facingMode) => {
    setError('');
    setUploadedPreview('');
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not available in this browser. You can upload a photo below instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();
      setCameraActive(true);

      if (detectorRef.current && runningModeRef.current !== 'VIDEO') {
        await detectorRef.current.setOptions({ runningMode: 'VIDEO' });
        runningModeRef.current = 'VIDEO';
      }

      const loop = () => {
        if (!streamRef.current || !videoRef.current) return;
        const vid = videoRef.current;
        if (detectorRef.current && vid.readyState >= 2 && vid.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = vid.currentTime;
          const result = detectorRef.current.detectForVideo(vid, performance.now());
          const raw = result?.detections || [];
          drawBoxes(vid.videoWidth, vid.videoHeight, raw);
          const parsed = raw
            .map((det) => ({
              label: det.categories?.[0]?.categoryName || 'object',
              score: det.categories?.[0]?.score || 0
            }))
            .sort((a, b) => b.score - a.score);
          recordDetections(parsed, true);
        }
        rafRef.current = window.requestAnimationFrame(loop);
      };
      rafRef.current = window.requestAnimationFrame(loop);
    } catch {
      setError('Could not access the camera. Please allow camera permission or upload an image below.');
    }
  }, [facingMode, recordDetections, stopCamera]);

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) startCamera(next);
  };

  const handleDescribeNow = () => {
    const summary = summarizeDetections(detections);
    if (detections[0]) logEvent('object_identified', detections[0].label, 'manual describe');
    speak(summary, { rate: reader.rate, pitch: reader.pitch, voiceURI: reader.voiceURI, lang: voice.language });
  };

  const handlePhotoUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file || !detectorRef.current) return;
    stopCamera();
    setError('');

    const url = URL.createObjectURL(file);
    setUploadedPreview(url);

    const img = new Image();
    img.onload = async () => {
      try {
        if (runningModeRef.current !== 'IMAGE') {
          await detectorRef.current.setOptions({ runningMode: 'IMAGE' });
          runningModeRef.current = 'IMAGE';
        }
        const result = detectorRef.current.detect(img);
        const raw = result?.detections || [];
        drawBoxes(img.naturalWidth, img.naturalHeight, raw);
        const parsed = raw
          .map((det) => ({
            label: det.categories?.[0]?.categoryName || 'object',
            score: det.categories?.[0]?.score || 0
          }))
          .sort((a, b) => b.score - a.score);
        setDetections(parsed);
        if (parsed[0]) {
          logEvent('object_identified', parsed[0].label, 'uploaded photo');
          setHistory((prev) => [
            { label: parsed[0].label, score: parsed[0].score, at: new Date().toLocaleTimeString() },
            ...prev
          ].slice(0, 8));
        }
        if (vision.speakResults) {
          speak(summarizeDetections(parsed), {
            rate: reader.rate,
            pitch: reader.pitch,
            voiceURI: reader.voiceURI,
            lang: voice.language
          });
        }
      } catch {
        setError('Could not analyze that photo. Please try another image.');
      }
    };
    img.src = url;
  };

  return (
    <FeaturePage
      title="Computer Vision Object Identifier"
      description="Identify everyday objects around you on-device using your camera or a photo, with spoken audio descriptions."
      backLabel="Adaptive Assistance"
      onBack={() => navigate('/adaptive')}
      actions={(
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={handleDescribeNow} disabled={!detections.length}>
            <Volume2 size={16} /> Describe Now
          </Button>
          {cameraActive ? (
            <Button variant="danger" size="sm" onClick={stopCamera}>
              <CameraOff size={16} /> Stop Camera
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={() => startCamera()} disabled={modelStatus !== 'ready'}>
              <Camera size={16} /> {modelStatus === 'loading' ? 'Loading Vision Model...' : 'Start Camera'}
            </Button>
          )}
        </div>
      )}
    >
      {error && <StatusAlert variant="error">{error}</StatusAlert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Camera / Image Viewport */}
        <div className="space-y-4 lg:col-span-2">
          <FeatureCard className="p-4">
            <div className="relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl bg-gray-900">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-auto w-full object-contain ${cameraActive ? 'block' : 'hidden'}`}
              />
              {uploadedPreview && !cameraActive && (
                <img src={uploadedPreview} alt="Uploaded for object identification" className="h-auto max-h-[480px] w-full object-contain" />
              )}
              <canvas
                ref={canvasRef}
                className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${cameraActive || uploadedPreview ? 'block' : 'hidden'}`}
              />
              {!cameraActive && !uploadedPreview && (
                <div className="p-8 text-center text-white">
                  <ScanEye size={48} className="mx-auto mb-3 text-brand-card" />
                  <p className="text-lg font-semibold">
                    {modelStatus === 'loading' ? 'Loading on-device computer vision model...' : 'Ready to identify objects'}
                  </p>
                  <p className="mt-1 text-sm text-gray-300">
                    Start the camera or upload a photo. All image processing runs privately on your device.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {cameraActive && (
                  <Button size="sm" variant="secondary" onClick={handleFlipCamera}>
                    <RotateCcw size={16} /> Flip Camera
                  </Button>
                )}
                <label className="motion-interactive inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gray-200 px-3 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300">
                  Analyze a Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    disabled={modelStatus !== 'ready'}
                    className="sr-only"
                  />
                </label>
              </div>
              <p className="text-xs text-gray-500">
                100% on-device MediaPipe EfficientDet — images are never uploaded.
              </p>
            </div>
          </FeatureCard>

          {/* Current Detections */}
          <FeatureCard>
            <h2 className="mb-3 text-lg font-bold text-brand-primary">Detected Right Now</h2>
            {detections.length === 0 ? (
              <p className="text-sm text-gray-600">No objects detected yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {detections.map((item, idx) => (
                  <span
                    key={`${item.label}-${idx}`}
                    className="inline-flex items-center gap-2 rounded-full bg-brand-card px-4 py-2 text-sm font-bold text-brand-primary"
                  >
                    <span className="capitalize">{item.label}</span>
                    <span className="text-xs font-semibold opacity-80">{Math.round(item.score * 100)}%</span>
                  </span>
                ))}
              </div>
            )}
          </FeatureCard>
        </div>

        {/* Settings & Recent History */}
        <div className="space-y-4">
          <FeatureCard>
            <h2 className="mb-4 text-lg font-bold text-brand-primary">Vision Settings</h2>
            <div className="space-y-4">
              <SettingToggle
                id="vision-speak"
                label="Speak Detected Objects"
                description="Automatically announce what the camera sees."
                checked={vision.speakResults}
                onChange={(value) => updateProfile({ vision: { speakResults: value } })}
              />
              <div>
                <div className="flex justify-between text-sm">
                  <label htmlFor="vision-conf" className="font-semibold text-gray-900">Minimum Confidence</label>
                  <span className="font-bold text-brand-primary">{Math.round(vision.minConfidence * 100)}%</span>
                </div>
                <input
                  id="vision-conf"
                  type="range"
                  min="0.25"
                  max="0.85"
                  step="0.05"
                  value={vision.minConfidence}
                  onChange={(e) => updateProfile({ vision: { minConfidence: Number(e.target.value) } })}
                  className="aa-range mt-1"
                />
              </div>
              <div>
                <div className="flex justify-between text-sm">
                  <label htmlFor="vision-gap" className="font-semibold text-gray-900">Announcement Interval</label>
                  <span className="font-bold text-brand-primary">{vision.announceIntervalSec}s</span>
                </div>
                <input
                  id="vision-gap"
                  type="range"
                  min="2"
                  max="15"
                  step="1"
                  value={vision.announceIntervalSec}
                  onChange={(e) => updateProfile({ vision: { announceIntervalSec: Number(e.target.value) } })}
                  className="aa-range mt-1"
                />
              </div>
            </div>
          </FeatureCard>

          <FeatureCard>
            <h2 className="mb-3 text-lg font-bold text-brand-primary">Recent Sightings</h2>
            {history.length === 0 ? (
              <p className="text-sm text-gray-600">Objects you identify in this session will appear here.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {history.map((entry, idx) => (
                  <li key={`${entry.label}-${idx}`} className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2">
                    <span className="font-semibold capitalize text-gray-900">{entry.label}</span>
                    <span className="text-xs text-gray-500">{Math.round(entry.score * 100)}% · {entry.at}</span>
                  </li>
                ))}
              </ul>
            )}
          </FeatureCard>
        </div>
      </div>
    </FeaturePage>
  );
}
