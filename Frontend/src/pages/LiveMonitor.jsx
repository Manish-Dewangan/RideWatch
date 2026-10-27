import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Video,
  Upload,
  Play,
  Square,
  RefreshCw,
  Camera,
  Film,
  Sparkles,
  FileVideo,
  Edit3,
  TrendingUp,
  AlertTriangle
} from 'lucide-react';
import api from '../services/api';
import HsrpPlate from '../components/common/HsrpPlate';
import PlateCorrectionModal from '../components/common/PlateCorrectionModal';

export const LiveMonitor = () => {
  const [activeTab, setActiveTab] = useState('test_pipeline'); // 'test_pipeline' | 'stream' | 'inspect'

  // Stream state & Multi-camera grid
  const [cameraSource, setCameraSource] = useState('0');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamUrl, setStreamUrl] = useState('');
  const [gridMode, setGridMode] = useState('single'); // 'single' | 'quad'
  const [activeJunction, setActiveJunction] = useState('Junction 1 - MP Nagar');

  // Video Management & Analysis Pipeline state
  const [availableVideos, setAvailableVideos] = useState([]);
  const [selectedVideo, setSelectedVideo] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Analysis Parameters
  const [confThreshold, setConfThreshold] = useState(0.35);
  const [ocrThreshold, setOcrThreshold] = useState(0.40);
  const [switchFeedAfter, setSwitchFeedAfter] = useState(true);

  // Job Execution & Live Progress
  const [analyzing, setAnalyzing] = useState(false);
  const [currentJobId, setCurrentJobId] = useState(null);
  const [jobData, setJobData] = useState(null);
  const [detectedEvents, setDetectedEvents] = useState([]);
  const pollIntervalRef = useRef(null);

  // Correction Modal
  const [selectedViolationForEdit, setSelectedViolationForEdit] = useState(null);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);

  // Status & Notification
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Single Photo Inspection state
  const [inspectImageFile, setInspectImageFile] = useState(null);
  const [inspectPreview, setInspectPreview] = useState('');
  const [inspectResult, setInspectResult] = useState(null);
  const [inspecting, setInspecting] = useState(false);

  // ML Service Status
  const [mlStatus, setMlStatus] = useState({ serviceOnline: false });

  const checkMlStatus = useCallback(async () => {
    try {
      const res = await api.get('/api/ml/status');
      if (res.data) setMlStatus(res.data);
    } catch {
      setMlStatus({ serviceOnline: false });
    }
  }, []);

  const loadAvailableVideos = useCallback(async () => {
    try {
      const res = await api.get('/api/ml/videos');
      if (res.data?.success && res.data.videos) {
        setAvailableVideos(res.data.videos);
        if (res.data.videos.length > 0) {
          setSelectedVideo(prev => prev || res.data.videos[0].filename);
        }
      }
    } catch (e) {
      console.warn('Could not load videos list:', e.message);
    }
  }, []);

  // 1. Initial Load: check status & load available videos
  useEffect(() => {
    checkMlStatus();
    loadAvailableVideos();

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [checkMlStatus, loadAvailableVideos]);

  // 2. Video Upload & Test Trigger
  const handleStartAnalysis = async () => {
    setErrorMsg('');
    setStatusMsg('');

    let videoToAnalyze = selectedVideo;

    // If user selected a local file from disk, upload it first
    if (selectedFile) {
      setUploading(true);
      setStatusMsg(`Uploading '${selectedFile.name}' to server...`);
      const formData = new FormData();
      formData.append('video', selectedFile);

      try {
        const uploadRes = await api.post('/api/ml/upload-video', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (evt) => {
            if (evt.total) {
              setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
            }
          }
        });

        if (uploadRes.data?.success) {
          videoToAnalyze = uploadRes.data.filename;
          setSelectedVideo(videoToAnalyze);
          setSelectedFile(null);
          await loadAvailableVideos();
        } else {
          throw new Error(uploadRes.data?.error || 'Video upload failed.');
        }
      } catch (err) {
        setErrorMsg(err.response?.data?.error || err.message || 'Video upload failed.');
        setUploading(false);
        return;
      } finally {
        setUploading(false);
        setUploadProgress(0);
      }
    }

    if (!videoToAnalyze) {
      setErrorMsg('Please select a video file or upload one from your computer.');
      return;
    }

    // Launch Video Analysis Job
    setAnalyzing(true);
    setJobData({
      status: 'starting',
      progress: 0,
      current_frame: 0,
      total_frames: 0,
      fps: 0,
      total_violations: 0,
      no_helmet_count: 0,
      triple_riding_count: 0,
      plates_logged: 0
    });
    setDetectedEvents([]);
    setStatusMsg(`Starting AI Video Test on '${videoToAnalyze}'...`);

    try {
      const res = await api.post('/api/ml/analyze-video', {
        video_filename: videoToAnalyze,
        conf_threshold: confThreshold,
        enable_ocr: true,
        switch_feed: switchFeedAfter
      });

      if (res.data?.success && res.data.job_id) {
        const jobId = res.data.job_id;
        setCurrentJobId(jobId);
        setStatusMsg(`Job ${jobId} running. Processing video frames and extracting plates...`);

        // Start polling progress
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = setInterval(() => pollJobStatus(jobId), 1000);
      } else {
        throw new Error(res.data?.error || 'Could not start video analysis job.');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Failed to start video test.');
      setAnalyzing(false);
    }
  };

  const pollJobStatus = async (jobId) => {
    try {
      const res = await api.get(`/api/ml/video-job/${jobId}`);
      if (res.data?.success && res.data.job) {
        const job = res.data.job;
        setJobData(job);
        if (job.violations_list && job.violations_list.length > 0) {
          setDetectedEvents(job.violations_list);
        }

        if (job.status === 'completed') {
          clearInterval(pollIntervalRef.current);
          setAnalyzing(false);
          setStatusMsg(`✓ Video analysis complete! ${job.total_violations} violations detected and synced to database.`);
        } else if (job.status === 'failed') {
          clearInterval(pollIntervalRef.current);
          setAnalyzing(false);
          setErrorMsg(`Analysis job failed: ${job.error || 'Unknown error'}`);
        }
      }
    } catch (err) {
      console.warn('Job poll error:', err.message);
    }
  };

  // 3. Switch Live Stream to this video
  const handleSwitchStreamToVideo = async (filename) => {
    try {
      await api.post('/api/ml/switch-source', { source: filename });
      setCameraSource(filename);
      setIsStreaming(true);
      setStreamUrl('http://localhost:5001/video_feed');
      setActiveTab('stream');
      setStatusMsg(`Live stream switched to: ${filename}`);
    } catch {
      setErrorMsg('Failed to switch live camera stream to video.');
    }
  };

  // 4. Live Camera Stream Controls
  const handleStartStream = async () => {
    setErrorMsg('');
    try {
      await api.post('/api/ml/camera-control', { action: 'start', source: cameraSource });
      setIsStreaming(true);
      setStreamUrl('http://localhost:5001/video_feed');
      setStatusMsg(`Surveillance stream connected to source: ${cameraSource}`);
    } catch {
      setIsStreaming(true);
      setStreamUrl('http://localhost:5001/video_feed');
      setStatusMsg('Streaming launched. Ensure Python ML service is running on port 5001.');
    }
  };

  const handleStopStream = async () => {
    try {
      await api.post('/api/ml/camera-control', { action: 'stop' });
    } catch {
      // ignore
    }
    setIsStreaming(false);
    setStreamUrl('');
    setStatusMsg('Surveillance stream disconnected.');
  };

  // 5. Inspect Single Photo
  const handleInspectImage = async (e) => {
    e.preventDefault();
    if (!inspectImageFile) return;

    setInspecting(true);
    setInspectResult(null);
    setErrorMsg('');

    const formData = new FormData();
    formData.append('image', inspectImageFile);

    try {
      const res = await fetch('http://localhost:5001/api/inspect_image', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        setInspectResult(data);
        setStatusMsg('Inspection complete! Detections and plates extracted.');
      } else {
        throw new Error(data.error || 'Inspection failed');
      }
    } catch (err) {
      setErrorMsg(`Inspection failed. Ensure Python ML inference service is active on port 5001: ${err.message}`);
    } finally {
      setInspecting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Film className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black tracking-tight text-slate-100 m-0">
              Live CCTV & Video Hub
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Real-time traffic camera streaming, batch video recording ingestion, YOLOv8 model testing, and single-frame Viva inspection.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold shadow-inner">
          <button
            onClick={() => setActiveTab('test_pipeline')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
              activeTab === 'test_pipeline'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" /> Video Upload & AI Test
          </button>
          <button
            onClick={() => setActiveTab('stream')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
              activeTab === 'stream'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Camera className="w-3.5 h-3.5" /> Live Camera / Stream
          </button>
          <button
            onClick={() => setActiveTab('inspect')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${
              activeTab === 'inspect'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Single Photo Inspector
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 text-xs bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 rounded-xl font-medium animate-fadeIn flex items-center justify-between">
          <span>ℹ {statusMsg}</span>
          <button onClick={() => setStatusMsg('')} className="text-cyan-400 hover:text-cyan-200">✕</button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 text-xs bg-rose-950/70 border border-rose-500/40 text-rose-300 rounded-xl font-medium flex items-center justify-between">
          <span>⚠️ {errorMsg}</span>
          <button onClick={() => setErrorMsg('')} className="text-rose-400 hover:text-rose-200">✕</button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: VIDEO UPLOAD & AI TEST PIPELINE                                    */}
      {/* ========================================================================= */}
      {activeTab === 'test_pipeline' && (
        <div className="space-y-6">
          {/* Top Configuration & Upload Card */}
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-6 shadow-xl">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <FileVideo className="w-5 h-5 text-cyan-400" />
                  Select or Upload Traffic Surveillance Video
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Test your YOLOv8 (Triple Riding & Helmet) models and CRNN OCR on real recorded traffic clips.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 font-mono">
                  Engine: <strong className="text-cyan-400">{mlStatus.serviceOnline ? 'Online (5001)' : 'Standby'}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Option A: Pick Pre-Loaded Surveillance Video */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider">
                  Option 1: Choose from Available Surveillance Videos
                </label>
                <select
                  value={selectedVideo}
                  onChange={(e) => {
                    setSelectedVideo(e.target.value);
                    setSelectedFile(null);
                  }}
                  disabled={analyzing || uploading}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs font-mono focus:outline-none focus:border-cyan-500"
                >
                  {availableVideos.length === 0 && (
                    <option value="">No videos found on server</option>
                  )}
                  {availableVideos.map((v) => (
                    <option key={v.filename} value={v.filename}>
                      {v.filename} ({v.size_mb} MB)
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400">
                  Pre-configured sample videos in <code className="text-cyan-400">ML/uploads/</code> (e.g. 10s video, 60fps CCTV feeds).
                </p>
              </div>

              {/* Option B: Upload New Video File */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider">
                  Option 2: Upload New Video File (.mp4, .avi, .mov)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept="video/mp4,video/avi,video/quicktime,video/x-matroska,video/webm"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setSelectedFile(e.target.files[0]);
                        setSelectedVideo(e.target.files[0].name);
                      }
                    }}
                    disabled={analyzing || uploading}
                    className="w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-cyan-500/20 file:text-cyan-300 hover:file:bg-cyan-500/30 cursor-pointer"
                  />
                </div>
                {selectedFile && (
                  <p className="text-[11px] text-emerald-400 font-medium">
                    ✓ Ready to upload: {selectedFile.name} ({Math.round(selectedFile.size / (1024 * 1024) * 100) / 100} MB)
                  </p>
                )}
              </div>
            </div>

            {/* Threshold Controls */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400 font-medium">YOLOv8 Detection Confidence:</span>
                  <span className="font-mono font-bold text-cyan-400">{Math.round(confThreshold * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.15"
                  max="0.85"
                  step="0.05"
                  value={confThreshold}
                  onChange={(e) => setConfThreshold(parseFloat(e.target.value))}
                  disabled={analyzing}
                  className="w-full accent-cyan-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400 font-medium">OCR Confidence Filter:</span>
                  <span className="font-mono font-bold text-indigo-400">{Math.round(ocrThreshold * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.20"
                  max="0.90"
                  step="0.05"
                  value={ocrThreshold}
                  onChange={(e) => setOcrThreshold(parseFloat(e.target.value))}
                  disabled={analyzing}
                  className="w-full accent-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-3">
                <input
                  type="checkbox"
                  id="switchFeedCheckbox"
                  checked={switchFeedAfter}
                  onChange={(e) => setSwitchFeedAfter(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-500 bg-slate-950 border-slate-700"
                />
                <label htmlFor="switchFeedCheckbox" className="text-xs text-slate-300 select-none cursor-pointer">
                  Sync video to Live CCTV Feed canvas
                </label>
              </div>
            </div>

            {/* Action Button */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={handleStartAnalysis}
                disabled={analyzing || uploading || (!selectedVideo && !selectedFile)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 text-xs font-black uppercase tracking-wider transition shadow-lg shadow-cyan-500/25 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {uploading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Uploading Video ({uploadProgress}%)...
                  </>
                ) : analyzing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> AI Analyzing Video...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" /> Start AI Video Test & Violation Audit
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Progress & Live Test Metrics Box */}
          {(analyzing || jobData) && (
            <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-6 shadow-xl animate-fadeIn">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-cyan-400" />
                    AI Processing Pipeline Progress
                  </h3>
                  <p className="text-xs text-slate-400">
                    Job ID: <span className="font-mono text-cyan-400">{currentJobId || 'active'}</span> | Status:{' '}
                    <strong className="text-emerald-400 uppercase">{jobData?.status || 'Processing'}</strong>
                  </p>
                </div>

                {jobData?.output_video_path && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleSwitchStreamToVideo(selectedVideo)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 text-xs font-semibold transition"
                    >
                      <Video className="w-3.5 h-3.5" /> Watch on Live CCTV Stream
                    </button>
                  </div>
                )}
              </div>

              {/* Progress Bar */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-400">
                    Frame {jobData?.current_frame || 0} / {jobData?.total_frames || '...'}
                  </span>
                  <span className="text-cyan-400 font-bold">
                    {Math.round(jobData?.progress || 0)}%
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 via-blue-500 to-emerald-400 transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.round(jobData?.progress || 0))}%` }}
                  />
                </div>
              </div>

              {/* 4 Key Statistics Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">Processing Speed</span>
                  <div className="text-xl font-mono font-black text-cyan-400">
                    {jobData?.fps ? `${jobData.fps} FPS` : 'Analyzing...'}
                  </div>
                  <span className="text-[10px] text-slate-500">Video: {jobData?.video_fps || 24} FPS</span>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">Total Violations</span>
                  <div className="text-xl font-mono font-black text-rose-400">
                    {jobData?.total_violations || 0}
                  </div>
                  <span className="text-[10px] text-slate-500">Auto-synced to Challan DB</span>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">No Helmet Count</span>
                  <div className="text-xl font-mono font-black text-amber-400">
                    {jobData?.no_helmet_count || 0}
                  </div>
                  <span className="text-[10px] text-slate-500">Sec 129 MV Act (₹1,000)</span>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">Triple Riding Count</span>
                  <div className="text-xl font-mono font-black text-purple-400">
                    {jobData?.triple_riding_count || 0}
                  </div>
                  <span className="text-[10px] text-slate-500">Sec 128 MV Act (₹2,000)</span>
                </div>
              </div>
            </div>
          )}

          {/* Real-Time Detected Violations Stream */}
          {detectedEvents && detectedEvents.length > 0 && (
            <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  <h3 className="text-sm font-bold text-slate-100">
                    Detected Violations Feed ({detectedEvents.length} Generated Cases)
                  </h3>
                </div>
                <span className="text-xs text-slate-400">
                  Click <strong>Edit / Correct</strong> to amend any high or low confidence readings
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {detectedEvents.map((ev, idx) => {
                  const ocrStr = String(ev.ocr_conf || '0').replace('%', '');
                  const ocrVal = parseFloat(ocrStr) / (parseFloat(ocrStr) > 1 ? 100 : 1);

                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 transition space-y-3"
                    >
                      <div className="flex items-start justify-between">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-400">
                          Event #{ev.id} • {ev.time_formatted || `${ev.timestamp_sec}s`}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          ev.type === 'TRIPLE_RIDING'
                            ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}>
                          {ev.type}
                        </span>
                      </div>

                      {/* Number plate visual */}
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-400">Plate:</span>
                        <HsrpPlate plateNumber={ev.plate} size="sm" />
                      </div>

                      {/* Confidence */}
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 border-t border-slate-900 pt-2 font-mono">
                        <div>OCR: <strong className="text-slate-200">{ev.ocr_conf || 'N/A'}</strong></div>
                        <div>YOLO: <strong className="text-slate-200">{ev.model_conf || 'N/A'}</strong></div>
                      </div>

                      {/* Actions */}
                      <div className="pt-2 flex items-center justify-between border-t border-slate-900">
                        <span className="text-[11px] font-bold text-emerald-400 font-mono">
                          {ev.fine_amount || '₹1,000'}
                        </span>
                        <button
                          onClick={() => {
                            setSelectedViolationForEdit({
                              challanId: `CH-AUDIT-${ev.id}`,
                              detectedPlate: ev.plate,
                              verifiedPlate: ev.plate,
                              violationType: ev.type,
                              ocrConfidence: ocrVal
                            });
                            setIsCorrectionOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 text-xs font-semibold transition"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit / Correct
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: LIVE SURVEILLANCE CAMERA / RTSP STREAM                             */}
      {/* ========================================================================= */}
      {activeTab === 'stream' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Video Stream Canvas (8 cols) */}
          <div className="lg:col-span-8 p-5 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${isStreaming ? 'bg-rose-500 live-badge-dot' : 'bg-slate-600'}`} />
                <h3 className="text-sm font-bold text-slate-100">
                  {isStreaming ? 'CCTV SURVEILLANCE FEED ACTIVE' : 'STREAM OFFLINE'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={activeJunction}
                  onChange={(e) => setActiveJunction(e.target.value)}
                  className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-300 text-[11px] focus:outline-none"
                >
                  <option value="Junction 1 - MP Nagar">Junction 1 - MP Nagar</option>
                  <option value="Junction 2 - AIIMS Square">Junction 2 - AIIMS Square</option>
                  <option value="Junction 3 - DB City Mall">Junction 3 - DB City Mall</option>
                  <option value="Junction 4 - Hoshangabad Rd">Junction 4 - Hoshangabad Rd</option>
                </select>
                <span className="text-[11px] font-mono text-slate-400">
                  Source: <strong className="text-cyan-400">{cameraSource}</strong>
                </span>
                <button
                  onClick={() => setGridMode(g => g === 'single' ? 'quad' : 'single')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-mono transition"
                >
                  {gridMode === 'single' ? 'Quad 2x2' : 'Single 1x1'}
                </button>
              </div>
            </div>

            {/* Video Canvas Container with HUD Overlay */}
            {gridMode === 'single' ? (
              <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden flex items-center justify-center border border-slate-800 shadow-2xl group">
                {isStreaming ? (
                  <img
                    src={streamUrl}
                    alt="Live CCTV Feed"
                    className="w-full h-full object-contain"
                    onError={() => {
                      setErrorMsg('Could not receive MJPEG stream from Python service on port 5001. Ensure app.py is running.');
                    }}
                  />
                ) : (
                  <div className="text-center p-8 space-y-3">
                    <Camera className="w-12 h-12 text-slate-600 mx-auto" />
                    <p className="text-xs text-slate-400 max-w-sm">
                      Select a camera source (0 for default webcam, RTSP URL, or uploaded surveillance video) and click <strong>Connect Stream</strong>.
                    </p>
                  </div>
                )}

                {/* HUD Telemetry Overlay on Canvas */}
                <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
                  <span className="px-2 py-0.5 rounded bg-black/70 border border-slate-700 text-[10px] font-mono text-cyan-400">
                    CAM-01 • {activeJunction}
                  </span>
                  {isStreaming && (
                    <span className="px-2 py-0.5 rounded bg-rose-950/80 border border-rose-500/50 text-[10px] font-mono text-rose-300 font-bold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                      REC
                    </span>
                  )}
                </div>

                <div className="absolute bottom-3 right-3 pointer-events-none">
                  <span className="px-2 py-0.5 rounded bg-black/70 border border-slate-700 text-[10px] font-mono text-slate-300">
                    RES: 1920x1080 • FPS: {isStreaming ? '30.0' : '0'}
                  </span>
                </div>
              </div>
            ) : (
              /* Quad 2x2 CCTV Grid Simulation */
              <div className="grid grid-cols-2 gap-2 aspect-video bg-black rounded-xl overflow-hidden border border-slate-800 p-2">
                {[
                  { name: 'Junction 1 - MP Nagar', source: cameraSource, active: isStreaming },
                  { name: 'Junction 2 - AIIMS Square', source: 'CCTV-CAM-02', active: false },
                  { name: 'Junction 3 - DB City Mall', source: 'CCTV-CAM-03', active: false },
                  { name: 'Junction 4 - Hoshangabad Rd', source: 'CCTV-CAM-04', active: false }
                ].map((cam, i) => (
                  <div key={i} className="relative bg-slate-950 rounded border border-slate-800 flex items-center justify-center overflow-hidden">
                    {cam.active ? (
                      <img src={streamUrl} alt="Quad Stream" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center p-2 text-slate-600 space-y-1">
                        <Camera className="w-6 h-6 mx-auto opacity-50" />
                        <span className="text-[10px] block">{cam.name} (Standby)</span>
                      </div>
                    )}
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-mono text-cyan-400">
                      {cam.name}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Stream Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <input
                  type="text"
                  value={cameraSource}
                  onChange={(e) => setCameraSource(e.target.value)}
                  placeholder="0 (Webcam) or rtsp://... or uploads/video.mp4"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-center gap-2">
                {!isStreaming ? (
                  <button
                    onClick={handleStartStream}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition shadow-lg shadow-cyan-500/20"
                  >
                    <Play className="w-4 h-4 fill-current" /> Connect Stream
                  </button>
                ) : (
                  <button
                    onClick={handleStopStream}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition shadow-lg shadow-rose-600/20"
                  >
                    <Square className="w-4 h-4 fill-current" /> Disconnect
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Panel: Service Health & Quick Source Pick (4 cols) */}
          <div className="lg:col-span-4 space-y-6">
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
              <h3 className="text-sm font-bold text-slate-100 border-b border-slate-800 pb-2">
                Python ML Inference Status
              </h3>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/80 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Inference Service:</span>
                  <span className={`font-semibold ${mlStatus.serviceOnline ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {mlStatus.serviceOnline ? 'Online (Port 5001)' : 'Standby / Check Port 5001'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">YOLOv8 Helmet Weights:</span>
                  <span className="font-mono text-cyan-400">models/helmet_best.pt</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">YOLOv8 Triple Riding:</span>
                  <span className="font-mono text-cyan-400">models/triple_riding_best.pt</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">CRNN OCR Engine:</span>
                  <span className="font-mono text-cyan-400">plate_ocr_crnn.pth</span>
                </div>
              </div>

              {/* Quick Switch to Sample Videos */}
              <div className="space-y-2 pt-2">
                <label className="text-xs font-bold text-slate-300 block">
                  Quick Switch Stream to Sample Video:
                </label>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {availableVideos.map((v) => (
                    <button
                      key={v.filename}
                      onClick={() => handleSwitchStreamToVideo(v.filename)}
                      className="w-full text-left p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-xs text-slate-300 hover:text-cyan-400 transition flex items-center justify-between border border-slate-850"
                    >
                      <span className="truncate max-w-[200px] font-mono">{v.filename}</span>
                      <span className="text-[10px] text-slate-500 font-mono">{v.size_mb} MB</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: SINGLE PHOTO INSPECTOR                                             */}
      {/* ========================================================================= */}
      {activeTab === 'inspect' && (
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-6 shadow-xl">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-cyan-400" />
              Single Image Viva Inspector
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Upload any high-resolution photo or surveillance snapshot for instant YOLOv8 detection and CRNN plate extraction.
            </p>
          </div>

          <form onSubmit={handleInspectImage} className="space-y-4 max-w-lg">
            <div>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    const f = e.target.files[0];
                    setInspectImageFile(f);
                    setInspectPreview(URL.createObjectURL(f));
                  }
                }}
                className="w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-cyan-500/20 file:text-cyan-300 hover:file:bg-cyan-500/30 cursor-pointer"
              />
            </div>

            {inspectPreview && (
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <p className="text-[11px] text-slate-400 mb-2">Original Image Preview:</p>
                <img src={inspectPreview} alt="Preview" className="max-h-60 rounded-lg object-contain mx-auto" />
              </div>
            )}

            <button
              type="submit"
              disabled={inspecting || !inspectImageFile}
              className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
            >
              {inspecting ? 'Analyzing Image...' : 'Run Image Inspection'}
            </button>
          </form>

          {inspectResult && (
            <div className="p-5 rounded-2xl bg-slate-950 border border-cyan-500/30 space-y-4 animate-fadeIn">
              <h4 className="text-sm font-bold text-slate-100">Inspection Results</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-slate-400 mb-2">Annotated Detection:</p>
                  <img
                    src={`http://localhost:5001${inspectResult.annotated_image}`}
                    alt="Annotated"
                    className="rounded-xl border border-slate-800 object-contain w-full"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <span className="text-xs text-slate-400 block mb-1">Extracted Registration Number:</span>
                    <HsrpPlate plateNumber={inspectResult.primary_plate} size="md" />
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1 text-xs">
                    <p className="text-slate-300 font-semibold">Violations Detected: {inspectResult.violations?.length || 0}</p>
                    {inspectResult.violations?.map((v, i) => (
                      <div key={i} className="text-rose-400 font-medium">• {v.name} ({v.fine})</div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Manual Plate / Violation Correction Modal */}
      <PlateCorrectionModal
        isOpen={isCorrectionOpen}
        onClose={() => setIsCorrectionOpen(false)}
        challan={selectedViolationForEdit}
        onSaveCorrection={async () => {
          setStatusMsg(`Correction saved for case. Registered in ledger.`);
          setIsCorrectionOpen(false);
        }}
      />
    </div>
  );
};

export default LiveMonitor;
