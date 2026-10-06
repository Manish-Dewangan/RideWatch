import os
import sys
import time
import json
import uuid
import cv2
import numpy as np
import threading
from werkzeug.utils import secure_filename
from flask import Flask, render_template, Response, request, jsonify, send_file, send_from_directory

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from src.camera_stream import CameraStream
from src.realtime_violation_system import RealtimeViolationDetector
from src.video_analyzer import VideoAnalyzer
from src.detection_utils import parse_yolo_boxes

app = Flask(__name__)

# Base directories
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_FOLDER = os.path.join(BASE_DIR, "uploads")
EVIDENCE_DIR = os.path.join(BASE_DIR, "runs", "realtime_violations")
VIDEO_ANALYSIS_DIR = os.path.join(BASE_DIR, "runs", "video_analysis")
INSPECTIONS_DIR = os.path.join(BASE_DIR, "runs", "image_inspections")

os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(EVIDENCE_DIR, exist_ok=True)
os.makedirs(VIDEO_ANALYSIS_DIR, exist_ok=True)
os.makedirs(INSPECTIONS_DIR, exist_ok=True)

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024  # 500MB max upload

ALLOWED_VIDEO_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'webm', 'ts'}

# Global instances
camera_stream = None
detector = None
video_analyzer = None

# Default source: Webcam 0 or first uploaded video if available
default_videos = [os.path.join(UPLOAD_FOLDER, f) for f in os.listdir(UPLOAD_FOLDER) if f.endswith(('.mp4', '.avi', '.mov', '.mkv'))]
current_source = default_videos[0] if default_videos else "0"

conf_threshold = 0.22
enable_sound = True
lock = threading.Lock()

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_VIDEO_EXTENSIONS

def get_or_create_detector():
    global detector
    if detector is None:
        detector = RealtimeViolationDetector(
            weights_path="models/triple_riding_best.pt",
            output_dir="runs/realtime_violations",
            conf_threshold=conf_threshold,
            enable_sound=enable_sound,
            use_gpu=False
        )
    return detector

def get_or_create_video_analyzer():
    global video_analyzer
    if video_analyzer is None:
        d = get_or_create_detector()
        video_analyzer = VideoAnalyzer(
            model=d.model,
            ocr_engine=d.ocr_engine,
            output_base_dir="runs/video_analysis"
        )
    return video_analyzer

def init_camera(source):
    global camera_stream, current_source
    with lock:
        if camera_stream is not None:
            camera_stream.stop()
            camera_stream = None
        
        current_source = source
        print(f"[STREAM] Initializing Camera Stream with source: {source}")
        camera_stream = CameraStream(source=source).start()
        time.sleep(0.5)

# Initialize detector, analyzer & default stream on startup
get_or_create_detector()
get_or_create_video_analyzer()
init_camera(current_source)

def generate_video_frames():
    """MJPEG streaming generator with YOLO detection, HUD overlays, and speed optimization."""
    global camera_stream, detector
    
    blank_frame = None
    was_connected = False

    while True:
        frame = None
        d = get_or_create_detector()

        if camera_stream is not None and camera_stream.is_connected:
            was_connected = True
            ret, frame = camera_stream.read()
            if not ret or frame is None:
                if was_connected:
                    was_connected = False
                    d.flush_remaining_challans()
                time.sleep(0.02)
                continue
        else:
            if was_connected:
                was_connected = False
                d.flush_remaining_challans()

            if blank_frame is None:
                blank_frame = 20 * np.ones((540, 960, 3), dtype='uint8')
            frame = blank_frame.copy()
            cv2.putText(frame, "STREAM FINISHED / OFFLINE", (260, 270), 
                        cv2.FONT_HERSHEY_SIMPLEX, 0.95, (100, 116, 139), 2)
            cv2.putText(frame, "Select video or camera source & click Connect", (240, 310), 
                        cv2.FONT_HERSHEY_SIMPLEX, 0.60, (56, 189, 248), 1)

        # Process frame with YOLOv8 & async OCR
        if camera_stream is not None and camera_stream.is_connected and frame is not None:
            annotated_frame, violations, stats = d.process_frame(frame)
        else:
            annotated_frame = frame

        # Optimize display frame for lag-free HTTP streaming
        dh, dw = annotated_frame.shape[:2]
        if dw > 1280:
            disp_w = 1280
            disp_h = int(dh * (1280.0 / dw))
            disp_frame = cv2.resize(annotated_frame, (disp_w, disp_h), interpolation=cv2.INTER_AREA)
        else:
            disp_frame = annotated_frame

        # Fast JPEG encode with 75% quality (takes ~3ms instead of 50ms)
        ret, buffer = cv2.imencode('.jpg', disp_frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
        if not ret:
            continue
            
        frame_bytes = buffer.tobytes()
        yield (b'--frame\r\n'
               b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
        
        time.sleep(0.015) # Smooth 30+ FPS stream

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/video_feed')
def video_feed():
    """Video streaming route for <img> tag."""
    return Response(generate_video_frames(), 
                    mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/api/stats')
def api_stats():
    """Returns current live statistics & recent violation events."""
    d = get_or_create_detector()
    is_connected = camera_stream is not None and camera_stream.is_connected
    
    data = {
        "is_connected": is_connected,
        "source": str(current_source),
        "fps": d.current_fps if is_connected else 0.0,
        "total_frames": d.total_frames,
        "total_violations": d.total_violations,
        "no_helmet": d.no_helmet_count,
        "triple_riding": d.triple_riding_count,
        "plates_logged": d.plates_logged,
        "active_alert": d.active_alert if (d.active_alert and time.time() < d.alert_expiry) else None,
        "recent_violations": d.recent_violations[:25]
    }
    return jsonify(data)

@app.route('/api/connect_camera', methods=['POST'])
def connect_camera():
    """Switch camera or video source."""
    d = get_or_create_detector()
    d.flush_remaining_challans()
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
    d = get_or_create_detector()
    d.flush_remaining_challans()
    with lock:
        if camera_stream is not None:
            camera_stream.stop()
            camera_stream = None
    return jsonify({"success": True, "connected": False})

@app.route('/api/update_settings', methods=['POST'])
def update_settings():
    global conf_threshold, enable_sound
    req = request.get_json() or {}
    if 'conf' in req:
        conf_threshold = float(req['conf'])
        get_or_create_detector().conf_threshold = conf_threshold
    if 'sound' in req:
        enable_sound = bool(req['sound'])
        get_or_create_detector().enable_sound = enable_sound
    return jsonify({"success": True, "conf": conf_threshold, "sound": enable_sound})

@app.route('/api/snapshot', methods=['POST'])
def capture_snapshot():
    """Captures manual snapshot."""
    d = get_or_create_detector()
    if camera_stream is not None and camera_stream.is_connected:
        ret, frame = camera_stream.read()
        if ret and frame is not None:
            annotated_frame, _, _ = d.process_frame(frame)
            snap_name = f"manual_snap_{int(time.time())}.jpg"
            save_path = os.path.join(d.snapshots_dir, snap_name)
            cv2.imwrite(save_path, annotated_frame)
            return jsonify({"success": True, "file": f"snapshots/{snap_name}"})
    return jsonify({"success": False, "error": "Camera not active"})

@app.route('/api/download_csv')
def download_csv():
    """Download the live violation challan history log."""
    d = get_or_create_detector()
    if os.path.exists(d.csv_log_path):
        return send_file(d.csv_log_path, as_attachment=True, download_name="traffic_violations_log.csv")
    return jsonify({"error": "No log file found"}), 404

@app.route('/api/clear_history', methods=['POST'])
def clear_history():
    d = get_or_create_detector()
    d.recent_violations = []
    d.total_violations = 0
    d.no_helmet_count = 0
    d.triple_riding_count = 0
    d.plates_logged = 0
    d.total_frames = 0
    # Reinitialize CSV header
    if os.path.exists(d.csv_log_path):
        os.remove(d.csv_log_path)
    d._init_csv_log()
    return jsonify({"success": True})

@app.route('/evidence/<path:filename>')
def serve_evidence(filename):
    """Serve live violation snapshot images and plate crops."""
    return send_from_directory(EVIDENCE_DIR, filename)

# ==========================================
# VIDEO UPLOAD & TESTING API ENDPOINTS
# ==========================================

@app.route('/api/upload_video', methods=['POST'])
def upload_video():
    """Uploads a video file to the server for live streaming or deep testing."""
    if 'video' not in request.files and 'file' not in request.files:
        return jsonify({"success": False, "error": "No video file provided in request."}), 400

    file = request.files.get('video') or request.files.get('file')
    if file.filename == '':
        return jsonify({"success": False, "error": "Empty filename."}), 400

    if file and allowed_file(file.filename):
        orig_name = secure_filename(file.filename)
        base, ext = os.path.splitext(orig_name)
        safe_name = f"{base}_{int(time.time())}{ext}"
        save_path = os.path.join(UPLOAD_FOLDER, safe_name)
        file.save(save_path)

        # Get video metadata using OpenCV
        cap = cv2.VideoCapture(save_path)
        fps = 0.0
        total_frames = 0
        width = 0
        height = 0
        duration_sec = 0.0
        if cap.isOpened():
            fps = round(cap.get(cv2.CAP_PROP_FPS), 2)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            duration_sec = round(total_frames / fps, 1) if fps > 0 else 0
            cap.release()

        size_mb = round(os.path.getsize(save_path) / (1024 * 1024), 2)

        return jsonify({
            "success": True,
            "filename": safe_name,
            "original_name": orig_name,
            "file_path": save_path,
            "relative_path": f"uploads/{safe_name}",
            "size_mb": size_mb,
            "fps": fps,
            "total_frames": total_frames,
            "resolution": f"{width}x{height}",
            "duration_sec": duration_sec
        })

    return jsonify({"success": False, "error": f"Invalid file format. Allowed: {', '.join(ALLOWED_VIDEO_EXTENSIONS)}"}), 400

@app.route('/api/uploaded_videos', methods=['GET'])
def get_uploaded_videos():
    """Lists all available videos in the uploads directory."""
    videos = []
    if os.path.exists(UPLOAD_FOLDER):
        for f in os.listdir(UPLOAD_FOLDER):
            if allowed_file(f):
                full_path = os.path.join(UPLOAD_FOLDER, f)
                stat = os.stat(full_path)
                size_mb = round(stat.st_size / (1024 * 1024), 2)
                
                # Fast metadata check
                cap = cv2.VideoCapture(full_path)
                duration_sec = 0.0
                fps = 0.0
                res = "Unknown"
                if cap.isOpened():
                    fps = round(cap.get(cv2.CAP_PROP_FPS), 1)
                    frames = cap.get(cv2.CAP_PROP_FRAME_COUNT)
                    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                    if fps > 0:
                        duration_sec = round(frames / fps, 1)
                    res = f"{w}x{h}"
                    cap.release()

                videos.append({
                    "filename": f,
                    "relative_path": f"uploads/{f}",
                    "size_mb": size_mb,
                    "fps": fps,
                    "resolution": res,
                    "duration_sec": duration_sec,
                    "created_at": datetime_from_timestamp(stat.st_mtime)
                })

    videos.sort(key=lambda x: x["created_at"], reverse=True)
    return jsonify({"success": True, "videos": videos})

def datetime_from_timestamp(ts):
    import datetime
    return datetime.datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S")

@app.route('/api/analyze_video', methods=['POST'])
def analyze_video():
    """Starts deep frame-by-frame analysis of an uploaded video."""
    req = request.get_json() or {}
    rel_path = req.get('video_path') or req.get('filename')
    conf = float(req.get('conf', conf_threshold))
    enable_ocr = bool(req.get('enable_ocr', True))

    if not rel_path:
        return jsonify({"success": False, "error": "No video specified."}), 400

    # Locate video file
    if os.path.isabs(rel_path) and os.path.exists(rel_path):
        target_path = rel_path
    elif os.path.exists(os.path.join(BASE_DIR, rel_path)):
        target_path = os.path.join(BASE_DIR, rel_path)
    elif os.path.exists(os.path.join(UPLOAD_FOLDER, rel_path)):
        target_path = os.path.join(UPLOAD_FOLDER, rel_path)
    else:
        return jsonify({"success": False, "error": f"Video file '{rel_path}' not found."}), 404

    analyzer = get_or_create_video_analyzer()
    job_id = uuid.uuid4().hex[:8]

    job_info = analyzer.start_analysis_job(
        job_id=job_id,
        video_path=target_path,
        conf_threshold=conf,
        enable_ocr=enable_ocr
    )

    return jsonify({
        "success": True,
        "job_id": job_id,
        "filename": os.path.basename(target_path),
        "status": job_info["status"]
    })

@app.route('/api/video_job_status/<job_id>', methods=['GET'])
def get_video_job_status(job_id):
    """Returns status and results for a video analysis job."""
    analyzer = get_or_create_video_analyzer()
    job = analyzer.get_job_status(job_id)
    if job is None:
        return jsonify({"success": False, "error": "Job not found."}), 404

    return jsonify({
        "success": True,
        "job": {
            "job_id": job["job_id"],
            "status": job["status"],
            "progress": job["progress"],
            "current_frame": job["current_frame"],
            "total_frames": job["total_frames"],
            "fps": job["fps"],
            "video_fps": job["video_fps"],
            "duration_sec": job["duration_sec"],
            "filename": job["filename"],
            "total_violations": job["total_violations"],
            "no_helmet_count": job["no_helmet_count"],
            "triple_riding_count": job["triple_riding_count"],
            "plates_logged": job["plates_logged"],
            "violations_list": job["violations_list"],
            "elapsed_sec": job.get("elapsed_sec", round(time.time() - job["start_time"], 1)),
            "error": job.get("error")
        }
    })

@app.route('/api/video_output/<job_id>')
def serve_video_output(job_id):
    """Serve the annotated processed video file."""
    analyzer = get_or_create_video_analyzer()
    job = analyzer.get_job_status(job_id)
    if job is None or not os.path.exists(job["output_video_path"]):
        return jsonify({"error": "Video output not found"}), 404
    return send_file(job["output_video_path"], mimetype="video/mp4", as_attachment=False)

@app.route('/api/download_video_output/<job_id>')
def download_video_output(job_id):
    """Download the annotated processed video file as an attachment."""
    analyzer = get_or_create_video_analyzer()
    job = analyzer.get_job_status(job_id)
    if job is None or not os.path.exists(job["output_video_path"]):
        return jsonify({"error": "Video output not found"}), 404
    return send_file(job["output_video_path"], as_attachment=True, download_name=f"annotated_{job['filename']}")

@app.route('/api/download_video_csv/<job_id>')
def download_video_csv(job_id):
    """Download the CSV challan report for a specific analyzed video."""
    analyzer = get_or_create_video_analyzer()
    job = analyzer.get_job_status(job_id)
    if job is None or not os.path.exists(job["csv_path"]):
        return jsonify({"error": "CSV report not found"}), 404
    return send_file(job["csv_path"], as_attachment=True, download_name=f"challan_report_{job['job_id']}.csv")

@app.route('/api/video_evidence/<job_id>/<path:filename>')
def serve_video_evidence(job_id, filename):
    """Serve snapshots and plate crops generated during a specific video analysis job."""
    job_dir = os.path.join(VIDEO_ANALYSIS_DIR, job_id)
    return send_from_directory(job_dir, filename)

@app.route('/inspections/<path:filename>')
def serve_inspections(filename):
    """Serve single image inspection results and plate crops."""
    return send_from_directory(INSPECTIONS_DIR, filename)

@app.route('/api/inspect_image', methods=['POST'])
def inspect_single_image():
    """Single photo analysis endpoint for instant Viva and Demo testing."""
    if 'image' not in request.files and 'file' not in request.files:
        return jsonify({"success": False, "error": "No image file provided."}), 400

    file = request.files.get('image') or request.files.get('file')
    if not file or file.filename == '':
        return jsonify({"success": False, "error": "Empty filename."}), 400

    d = get_or_create_detector()
    np_img = np.frombuffer(file.read(), np.uint8)
    frame = cv2.imdecode(np_img, cv2.IMREAD_COLOR)
    if frame is None:
        return jsonify({"success": False, "error": "Could not decode image file."}), 400

    h, w = frame.shape[:2]
    ts = int(time.time() * 1000)
    conf = float(request.form.get('conf', conf_threshold))

    # Run YOLO Model
    results = d.model.predict(source=frame, conf=conf, iou=0.50, verbose=False)
    plates_raw, detected_violations, helmet_ok = parse_yolo_boxes(
        results[0], d.class_names, w, h, 1.0, 1.0
    )
    annotated = frame.copy()

    detected_items = []
    plates_found = []
    violations_found = []
    total_fine = 0

    for p in plates_raw:
        x1, y1, x2, y2 = p['box']
        b_conf = p['conf']
        pad_x = int((x2 - x1) * 0.12)
        pad_y = int((y2 - y1) * 0.15)
        cx1, cy1 = max(0, x1 - pad_x), max(0, y1 - pad_y)
        cx2, cy2 = min(w, x2 + pad_x), min(h, y2 + pad_y)
        plate_crop = frame[cy1:cy2, cx1:cx2].copy()

        plate_txt, ocr_c = d.ocr_engine.extract_plate_text(plate_crop)
        crop_name = f"crop_{ts}_{len(plates_found)+1}.jpg"
        cv2.imwrite(os.path.join(INSPECTIONS_DIR, crop_name), plate_crop)

        is_readable = (
            plate_txt != "UNREADABLE / LOW RESOLUTION"
            and len(plate_txt) == 10
            and bool(re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', plate_txt))
            and ocr_c >= 0.35
        )
        plates_found.append({
            "box": p['box'],
            "plate_number": plate_txt if is_readable else "UNREADABLE / MANUAL REVIEW",
            "ocr_conf": f"{int(ocr_c * 100)}%" if is_readable else "0%",
            "det_conf": f"{int(b_conf * 100)}%",
            "crop_url": f"/inspections/{crop_name}",
            "state": plate_txt[:2] if (is_readable and len(plate_txt) >= 2) else "UNKNOWN",
            "is_verified": is_readable
        })

        box_color = (255, 255, 0) if is_readable else (148, 163, 184)
        cv2.rectangle(annotated, (x1, y1), (x2, y2), box_color, 2)
        tag = f"PLATE: {plate_txt if is_readable else 'UNREADABLE'}"
        (tw, th), _ = cv2.getTextSize(tag, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
        cv2.rectangle(annotated, (x1, y1 - th - 8), (x1 + tw + 6, y1), box_color, -1)
        cv2.putText(annotated, tag, (x1 + 3, y1 - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 0), 2)

    for v in detected_violations:
        x1, y1, x2, y2 = v['box']
        b_conf = v['conf']
        if v['type'] == 'NO_HELMET':
            violations_found.append({
                "type": "NO_HELMET",
                "name": "No Helmet Offense",
                "section": "Sec 129 / 194D MV Act",
                "fine": "Rs 1,000",
                "box": v['box'],
                "conf": f"{int(b_conf * 100)}%"
            })
            total_fine += 1000
            color = (0, 0, 255)
            tag = f"VIOLATION: NO HELMET ({int(b_conf * 100)}%)"
        else:
            violations_found.append({
                "type": "TRIPLE_RIDING",
                "name": "Triple Riding Offense",
                "section": "Sec 128 / 194C MV Act",
                "fine": "Rs 2,000",
                "box": v['box'],
                "conf": f"{int(b_conf * 100)}%"
            })
            total_fine += 2000
            color = (255, 0, 255)
            tag = f"VIOLATION: TRIPLE RIDING ({int(b_conf * 100)}%)"
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3)
        (tw, th), _ = cv2.getTextSize(tag, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
        cv2.rectangle(annotated, (x1, y1 - th - 10), (x1 + tw + 8, y1), color, -1)
        cv2.putText(annotated, tag, (x1 + 4, y1 - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)

    for r in helmet_ok:
        x1, y1, x2, y2 = r['box']
        cv2.rectangle(annotated, (x1, y1), (x2, y2), (34, 197, 94), 2)
        tag = f"Helmet OK ({int(r['conf']*100)}%)"
        cv2.putText(annotated, tag, (x1, max(15, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (34, 197, 94), 2)

    # If violations exist but NO readable plate was found, fine is withheld pending manual police review
    has_verified_plate = any(p.get("is_verified") for p in plates_found)
    fine_display = f"Rs {total_fine:,}" if (has_verified_plate and total_fine > 0) else ("Rs 0 (Manual Review - Unreadable Plate)" if total_fine > 0 else "Rs 0")

    annotated_filename = f"inspect_{ts}.jpg"
    cv2.imwrite(os.path.join(INSPECTIONS_DIR, annotated_filename), annotated)

    return jsonify({
        "success": True,
        "annotated_image": f"/inspections/{annotated_filename}",
        "resolution": f"{w}x{h}",
        "violations": violations_found,
        "plates": plates_found,
        "total_fine": fine_display,
        "has_violations": len(violations_found) > 0,
        "primary_plate": plates_found[0]["plate_number"] if plates_found else "NO PLATE DETECTED"
    })

if __name__ == '__main__':
    print("=" * 75)
    print(">> SMART TRAFFIC VIOLATION CCTV & VIDEO TESTING HUB")
    print("=" * 75)
    print(">> Dashboard URL: http://127.0.0.1:5000")
    print(">> Video Uploads: uploads/")
    print(f">> Active Source: {current_source}")
    print("=" * 75)
    app.run(host='0.0.0.0', port=5000, debug=False, threaded=True)
