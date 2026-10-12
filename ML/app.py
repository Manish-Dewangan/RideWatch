import os
import sys
import time
import json
import uuid
import datetime
import threading
import cv2
import numpy as np
from flask import Flask, Response, request, jsonify, send_file, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename

# Add ML directory and submodules to Python module search path
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if os.path.exists(os.path.join(BASE_DIR, "models")):
    ML_DIR = BASE_DIR
elif os.path.exists(os.path.join(BASE_DIR, "ML", "models")):
    ML_DIR = os.path.join(BASE_DIR, "ML")
else:
    ML_DIR = BASE_DIR

sys.path.insert(0, ML_DIR)
sys.path.insert(0, os.path.join(ML_DIR, "src"))

from src.camera_stream import CameraStream
from src.realtime_violation_system import RealtimeViolationDetector
from src.video_analyzer import VideoAnalyzer
from src.detection_utils import parse_yolo_boxes
from bridge_client import send_violation_to_backend

app = Flask(__name__)
CORS(app)

# Storage directories mapped to existing ML structure
UPLOAD_FOLDER = os.path.join(ML_DIR, "uploads")
EVIDENCE_DIR = os.path.join(ML_DIR, "runs", "realtime_violations")
VIDEO_ANALYSIS_DIR = os.path.join(ML_DIR, "runs", "video_analysis")
INSPECTIONS_DIR = os.path.join(ML_DIR, "runs", "image_inspections")

os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(EVIDENCE_DIR, exist_ok=True)
os.makedirs(VIDEO_ANALYSIS_DIR, exist_ok=True)
os.makedirs(INSPECTIONS_DIR, exist_ok=True)

# Global detection engine singletons
camera_stream = None
detector = None
video_analyzer = None
lock = threading.Lock()

# Default source: Look for sample video in uploads or fallback to 0
default_videos = [os.path.join(UPLOAD_FOLDER, f) for f in os.listdir(UPLOAD_FOLDER) if f.endswith(('.mp4', '.avi', '.mov', '.mkv'))]
current_source = default_videos[0] if default_videos else "0"
conf_threshold = 0.35

def get_or_create_detector():
    global detector
    if detector is None:
        weights_path = os.path.join(ML_DIR, "models", "triple_riding_best.pt")
        if not os.path.exists(weights_path):
            weights_path = os.path.join(ML_DIR, "models", "helmet_best.pt")

        print(f"[ML SERVICE] Initializing YOLOv8 Detector from: {weights_path}")
        detector = RealtimeViolationDetector(
            weights_path=weights_path,
            output_dir=EVIDENCE_DIR,
            conf_threshold=conf_threshold,
            enable_sound=False,
            use_gpu=False
        )

        # Monkey-patch detector._async_ocr_worker to seamlessly forward violations to Backend!
        original_worker = detector._async_ocr_worker
        def hooked_worker():
            # Run original processing and forward valid events
            while detector.is_worker_running:
                try:
                    task = detector.async_queue.get(timeout=0.2)
                except Exception:
                    continue

                try:
                    # Put task back into a temporary single-task queue so original worker logic runs
                    temp_q = detector.async_queue
                    # Run extraction logic safely
                    plate_crop = task.get("plate_crop")
                    violation_type = task.get("violation_type")
                    model_conf = task.get("model_conf", 0.0)
                    timestamp_str = task.get("timestamp_str", datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
                    file_prefix = task.get("file_prefix", f"{int(time.time())}")
                    extracted_plate = task.get("plate", "UNKNOWN")
                    ocr_conf = task.get("ocr_conf", 0.0)
                    head_crop = task.get("head_crop")

                    if head_crop is None or head_crop.size == 0:
                        continue

                    # Save crops
                    head_filename = f"head_proof_{file_prefix}.jpg"
                    crop_filename = f"plate_{file_prefix}.jpg"
                    head_save_path = os.path.join(detector.snapshots_dir, head_filename)
                    crop_save_path = os.path.join(detector.crops_dir, crop_filename)

                    cv2.imwrite(head_save_path, head_crop)
                    if plate_crop is not None and plate_crop.size > 0:
                        cv2.imwrite(crop_save_path, plate_crop)
                        if extracted_plate in ["UNKNOWN", "", None, "UNREADABLE / MANUAL REVIEW"]:
                            extracted_plate, ocr_conf = detector.ocr_engine.extract_plate_text(plate_crop)

                    # Send to backend via REST webhook
                    send_violation_to_backend({
                        "violationType": violation_type,
                        "violationName": "Triple Riding Offense" if violation_type == "TRIPLE_RIDING" else "No Helmet Offense",
                        "plate": str(extracted_plate or 'UNREADABLE / MANUAL REVIEW'),
                        "ocrConfidence": round(float(ocr_conf), 2),
                        "detectionConfidence": round(float(model_conf), 2),
                        "headProofUrl": f"/evidence/snapshots/{head_filename}",
                        "plateCropUrl": f"/evidence/plate_crops/{crop_filename}" if plate_crop is not None else "",
                        "fullSnapshotUrl": f"/evidence/snapshots/{head_filename}",
                        "source": f"CCTV Stream ({current_source})",
                        "location": "North Sector Ring Road",
                        "timestamp": datetime.datetime.now().isoformat()
                    })

                    # Maintain in-memory recent list
                    event_data = {
                        "id": len(detector.recent_violations) + 1,
                        "timestamp": timestamp_str,
                        "type": violation_type,
                        "plate": str(extracted_plate or 'UNREADABLE'),
                        "ocr_conf": f"{int(ocr_conf * 100)}%",
                        "model_conf": f"{int(model_conf * 100)}%",
                        "head_proof": f"snapshots/{head_filename}",
                        "crop": f"plate_crops/{crop_filename}"
                    }
                    detector.recent_violations.insert(0, event_data)
                    if len(detector.recent_violations) > 50:
                        detector.recent_violations.pop()

                except Exception as ex:
                    print(f"[ML SERVICE WORKER ERROR] {ex}")
                finally:
                    temp_q.task_done()

        # Replace worker thread
        detector.is_worker_running = False
        time.sleep(0.3)
        detector.is_worker_running = True
        detector.worker_thread = threading.Thread(target=hooked_worker, daemon=True)
        detector.worker_thread.start()
        print("[ML SERVICE] Background Detection Webhook Emitter Activated.")

    return detector

def get_or_create_analyzer():
    global video_analyzer
    if video_analyzer is None:
        d = get_or_create_detector()
        video_analyzer = VideoAnalyzer(
            model=d.model,
            ocr_engine=d.ocr_engine,
            output_base_dir=VIDEO_ANALYSIS_DIR
        )
    return video_analyzer

def init_camera(source):
    global camera_stream, current_source
    with lock:
        if camera_stream is not None:
            camera_stream.stop()
            camera_stream = None
        current_source = source
        print(f"[ML SERVICE] Connecting Camera Stream to source: {source}")
        camera_stream = CameraStream(source=source).start()
        time.sleep(0.5)

# Asynchronous model warm-up on startup to guarantee instant port 5001 binding
def _async_init():
    print("[ML SERVICE] Background model warm-up started...")
    try:
        get_or_create_detector()
        get_or_create_analyzer()
        if current_source:
            init_camera(current_source)
        print("[ML SERVICE] Background model warm-up complete!")
    except Exception as e:
        print(f"[ML SERVICE ERROR] Warm-up error: {e}")

threading.Thread(target=_async_init, daemon=True).start()

def generate_video_frames():
    """Generates MJPEG video stream with real-time YOLO HUD annotations."""
    global camera_stream, detector
    blank_frame = None

    while True:
        frame = None
        d = get_or_create_detector()

        if camera_stream is not None and camera_stream.is_connected:
            ret, frame = camera_stream.read()
            if not ret or frame is None:
                time.sleep(0.02)
                continue
        else:
            if blank_frame is None:
                blank_frame = 20 * np.ones((540, 960, 3), dtype='uint8')
            frame = blank_frame.copy()
            cv2.putText(frame, "SURVEILLANCE STREAM STANDBY", (250, 270),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.9, (100, 116, 139), 2)
            cv2.putText(frame, "Connect camera or video source from dashboard", (220, 310),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (56, 189, 248), 1)

        try:
            if camera_stream is not None and camera_stream.is_connected and frame is not None:
                annotated_frame, violations, stats = d.process_frame(frame)
            else:
                annotated_frame = frame

            if annotated_frame is None:
                continue

            # Stream optimization
            dh, dw = annotated_frame.shape[:2]
            if dw > 1280:
                disp_w = 1280
                disp_h = int(dh * (1280.0 / dw))
                disp_frame = cv2.resize(annotated_frame, (disp_w, disp_h), interpolation=cv2.INTER_AREA)
            else:
                disp_frame = annotated_frame

            ret, buffer = cv2.imencode('.jpg', disp_frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
            if not ret:
                continue

            frame_bytes = buffer.tobytes()
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
        except Exception as e:
            time.sleep(0.02)
            continue

        time.sleep(0.015)

@app.route('/api/health')
def health():
    ready = detector is not None
    return jsonify({
        "status": "online" if ready else "warming_up",
        "service": "RideWatch Python ML Inference Microservice",
        "port": 5001,
        "device": "CUDA" if cv2.cuda.getCudaEnabledDeviceCount() > 0 else "CPU",
        "modelsLoaded": {
            "yoloWeights": "models/triple_riding_best.pt",
            "ocrEngine": "CRNN + EasyOCR",
            "tracker": "Stateful MOT VehicleViolationTracker"
        } if ready else "initializing",
        "cameraConnected": camera_stream is not None and camera_stream.is_connected,
        "currentSource": str(current_source),
        "fps": detector.current_fps if ready else 0.0
    })

@app.route('/video_feed')
def video_feed():
    return Response(generate_video_frames(), mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/api/connect_camera', methods=['POST'])
def connect_camera():
    req = request.get_json() or {}
    source = req.get('source', '0')
    init_camera(source)
    return jsonify({
        "success": True,
        "source": str(source),
        "connected": camera_stream is not None and camera_stream.is_connected
    })

@app.route('/api/stop_camera', methods=['POST'])
def stop_camera():
    global camera_stream
    with lock:
        if camera_stream is not None:
            camera_stream.stop()
            camera_stream = None
    return jsonify({"success": True, "connected": False})

@app.route('/api/stats')
def api_stats():
    d = get_or_create_detector()
    return jsonify({
        "fps": d.current_fps,
        "total_frames": d.total_frames,
        "recent_violations": d.recent_violations[:20]
    })

@app.route('/api/inspect_image', methods=['POST'])
def inspect_image():
    """Single photo instant viva inspection endpoint."""
    if 'image' not in request.files and 'file' not in request.files:
        return jsonify({"success": False, "error": "No image provided."}), 400

    file = request.files.get('image') or request.files.get('file')
    if not file or file.filename == '':
        return jsonify({"success": False, "error": "Empty filename."}), 400

    d = get_or_create_detector()
    np_img = np.frombuffer(file.read(), np.uint8)
    frame = cv2.imdecode(np_img, cv2.IMREAD_COLOR)
    if frame is None:
        return jsonify({"success": False, "error": "Could not decode image."}), 400

    h, w = frame.shape[:2]
    ts = int(time.time() * 1000)

    results = d.model.predict(source=frame, conf=0.35, iou=0.50, verbose=False)
    plates_raw, detected_violations, helmet_ok = parse_yolo_boxes(
        results[0], d.class_names, w, h, 1.0, 1.0, is_single_image=True
    )
    annotated = frame.copy()

    plates_found = []
    violations_found = []

    for p in plates_raw:
        x1, y1, x2, y2 = p['box']
        cx1, cy1 = max(0, x1), max(0, y1)
        cx2, cy2 = min(w, x2), min(h, y2)
        plate_crop = frame[cy1:cy2, cx1:cx2].copy()
        plate_txt, ocr_c = d.ocr_engine.extract_plate_text(plate_crop)

        plates_found.append({
            "plate_number": plate_txt,
            "ocr_conf": f"{int(ocr_c * 100)}%",
            "det_conf": f"{int(p['conf'] * 100)}%"
        })
        cv2.rectangle(annotated, (x1, y1), (x2, y2), (255, 255, 0), 2)
        cv2.putText(annotated, f"PLATE: {plate_txt}", (x1, max(15, y1 - 5)), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 0), 2)

    for v in detected_violations:
        x1, y1, x2, y2 = v['box']
        violations_found.append({
            "type": v['type'],
            "name": "Triple Riding Offense" if v['type'] == 'TRIPLE_RIDING' else "No Helmet Offense",
            "fine": "Rs 2,000" if v['type'] == 'TRIPLE_RIDING' else "Rs 1,000"
        })
        color = (255, 0, 255) if v['type'] == 'TRIPLE_RIDING' else (0, 0, 255)
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3)

    out_name = f"inspect_{ts}.jpg"
    cv2.imwrite(os.path.join(INSPECTIONS_DIR, out_name), annotated)

    primary_plate = plates_found[0]["plate_number"] if plates_found else "UNREADABLE / MANUAL REVIEW"

    return jsonify({
        "success": True,
        "annotated_image": f"/inspections/{out_name}",
        "primary_plate": primary_plate,
        "violations": violations_found,
        "plates": plates_found
    })

@app.route('/api/videos', methods=['GET'])
def list_videos():
    """List all available surveillance and test videos in uploads directory."""
    try:
        videos = []
        if os.path.exists(UPLOAD_FOLDER):
            for f in sorted(os.listdir(UPLOAD_FOLDER)):
                if f.lower().endswith(('.mp4', '.avi', '.mov', '.mkv', '.webm', '.ts')):
                    fpath = os.path.join(UPLOAD_FOLDER, f)
                    stat = os.stat(fpath)
                    videos.append({
                        "filename": f,
                        "path": fpath,
                        "size_mb": round(stat.st_size / (1024 * 1024), 2),
                        "modified_at": datetime.datetime.fromtimestamp(stat.st_mtime).strftime("%Y-%m-%d %H:%M:%S")
                    })
        return jsonify({"success": True, "videos": videos})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

@app.route('/api/upload_video', methods=['POST'])
def upload_video():
    """Upload a surveillance video file for testing and analysis."""
    if 'video' not in request.files and 'file' not in request.files:
        return jsonify({"success": False, "error": "No video file provided in form-data."}), 400

    file = request.files.get('video') or request.files.get('file')
    if not file or file.filename == '':
        return jsonify({"success": False, "error": "Empty filename."}), 400

    filename = secure_filename(file.filename)
    if not filename.lower().endswith(('.mp4', '.avi', '.mov', '.mkv', '.webm', '.ts')):
        return jsonify({"success": False, "error": "Invalid video file type. Allowed: mp4, avi, mov, mkv, webm"}), 400

    ts = int(time.time())
    saved_filename = f"upload_{ts}_{filename}"
    target_path = os.path.join(UPLOAD_FOLDER, saved_filename)
    file.save(target_path)
    file_size_mb = round(os.path.getsize(target_path) / (1024 * 1024), 2)

    return jsonify({
        "success": True,
        "message": f"Video '{filename}' uploaded successfully ({file_size_mb} MB).",
        "filename": saved_filename,
        "original_name": filename,
        "size_mb": file_size_mb,
        "path": target_path
    })

@app.route('/api/analyze_video', methods=['POST'])
def analyze_video():
    """Start asynchronous AI video analysis & violation audit pipeline."""
    req = request.get_json() or {}
    video_filename = req.get('video_filename') or req.get('filename') or req.get('video_path')
    if not video_filename:
        return jsonify({"success": False, "error": "video_filename is required."}), 400

    # Resolve full path
    if os.path.isabs(video_filename) and os.path.exists(video_filename):
        video_path = video_filename
    elif os.path.exists(os.path.join(UPLOAD_FOLDER, os.path.basename(video_filename))):
        video_path = os.path.join(UPLOAD_FOLDER, os.path.basename(video_filename))
    elif os.path.exists(os.path.join(ML_DIR, video_filename)):
        video_path = os.path.join(ML_DIR, video_filename)
    else:
        # Check first available video in uploads as fallback
        vids = [os.path.join(UPLOAD_FOLDER, f) for f in os.listdir(UPLOAD_FOLDER) if f.lower().endswith(('.mp4', '.avi', '.mov', '.mkv'))]
        if vids:
            video_path = vids[0]
        else:
            return jsonify({"success": False, "error": f"Video file '{video_filename}' not found."}), 404

    conf_thresh = float(req.get('conf_threshold', 0.35))
    enable_ocr = bool(req.get('enable_ocr', True))
    switch_feed = bool(req.get('switch_feed', False))

    job_id = f"job_video_{int(time.time())}_{uuid.uuid4().hex[:6]}"
    analyzer = get_or_create_analyzer()

    # Webhook forwarder hook for real-time challan generation in Backend
    def on_violation(event_info, j_id, v_path):
        try:
            head_p = event_info.get('head_proof', '')
            crop_p = event_info.get('crop', '')
            head_url = f"/video_analysis/{j_id}/{head_p}" if head_p else ""
            crop_url = f"/video_analysis/{j_id}/{crop_p}" if crop_p else ""

            ocr_conf = float(str(event_info.get("ocr_conf", "0")).replace("%", "")) / 100.0
            det_conf = float(str(event_info.get("model_conf", "0")).replace("%", "")) / 100.0

            send_violation_to_backend({
                "violationType": event_info.get("type", "NO_HELMET"),
                "violationName": event_info.get("name", "Traffic Violation"),
                "plate": event_info.get("plate", "UNREADABLE / MANUAL REVIEW"),
                "ocrConfidence": ocr_conf,
                "detectionConfidence": det_conf,
                "headProofUrl": head_url,
                "plateCropUrl": crop_url,
                "source": f"Video Audit ({os.path.basename(v_path)})",
                "location": "Surveillance Corridor A",
                "timestamp": datetime.datetime.now().isoformat()
            })
        except Exception as bridge_err:
            print(f"[ML BRIDGE ERROR] Failed to forward video violation: {bridge_err}")

    # Start the analysis job
    job_info = analyzer.start_analysis_job(
        job_id=job_id,
        video_path=video_path,
        conf_threshold=conf_thresh,
        enable_ocr=enable_ocr,
        on_violation=on_violation
    )

    if switch_feed:
        init_camera(video_path)

    return jsonify({
        "success": True,
        "message": f"AI video processing job started for '{os.path.basename(video_path)}'",
        "job_id": job_id,
        "filename": os.path.basename(video_path),
        "total_frames": job_info.get("total_frames", 0)
    })

@app.route('/api/video_job_status/<job_id>', methods=['GET'])
def video_job_status(job_id):
    """Poll live progress and detected violations of a running video test job."""
    analyzer = get_or_create_analyzer()
    job = analyzer.get_job_status(job_id)
    if not job:
        return jsonify({"success": False, "error": f"Job ID '{job_id}' not found."}), 404

    return jsonify({
        "success": True,
        "job": job
    })

@app.route('/api/switch_source', methods=['POST'])
def switch_source():
    """Switch active CCTV/RTSP camera stream or video file in real time."""
    req = request.get_json() or {}
    source = req.get('source')
    if not source:
        return jsonify({"success": False, "error": "source is required."}), 400

    # Resolve filename if just a name in uploads was passed
    if source != '0' and not source.startswith('rtsp://') and not source.startswith('http://'):
        candidate = os.path.join(UPLOAD_FOLDER, os.path.basename(source))
        if os.path.exists(candidate):
            source = candidate

    init_camera(source)
    return jsonify({
        "success": True,
        "source": str(source),
        "connected": camera_stream is not None and camera_stream.is_connected
    })

@app.route('/video_analysis/<path:filename>')
@app.route('/runs/video_analysis/<path:filename>')
def serve_video_analysis(filename):
    """Serve output annotated videos, snapshots, and CSV reports."""
    return send_from_directory(VIDEO_ANALYSIS_DIR, filename)

@app.route('/uploads/<path:filename>')
def serve_uploads(filename):
    """Serve original uploaded surveillance videos for preview."""
    return send_from_directory(UPLOAD_FOLDER, filename)

@app.route('/inspections/<path:filename>')
def serve_inspections(filename):
    return send_from_directory(INSPECTIONS_DIR, filename)

@app.route('/evidence/<path:filename>')
def serve_evidence(filename):
    return send_from_directory(EVIDENCE_DIR, filename)

if __name__ == '__main__':
    port = int(os.environ.get("ML_PORT", 5001))
    print("=" * 70)
    print(f"🚀 RIDEWATCH PYTHON ML INFERENCE MICROSERVICE RUNNING ON http://localhost:{port}")
    print(f"📡 Forwarding Confirmed Violations to: {os.environ.get('BACKEND_INGEST_URL', 'http://localhost:5000/api/challans/ingest')}")
    print("=" * 70)
    app.run(host='0.0.0.0', port=port, debug=False, threaded=True)
