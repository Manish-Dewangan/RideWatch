import os
import sys
import time
import datetime
import csv
import queue
import math
import threading
import cv2
import numpy as np
from ultralytics import YOLO

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from src.plate_ocr import NumberPlateOCR
from src.tracker import VehicleViolationTracker
from src.detection_utils import parse_yolo_boxes

class RealtimeViolationDetector:
    """
    High-Accuracy Real-Time Traffic Violation Detection Engine.
    Features:
      - Multi-Object Tracking with zero duplicate challans per vehicle.
      - 3-frame confirmation filter to eliminate flicker/false-positives.
      - Synchronized, exact-frame evidence snapshot saving.
      - Asynchronous EasyOCR plate extraction with accurate timestamping.
      - Live CCTV HUD rendering.
    """
    def __init__(
        self,
        weights_path="models/triple_riding_best.pt",
        output_dir="runs/realtime_violations",
        conf_threshold=0.30,
        enable_sound=False,
        use_gpu=False
    ):
        self.output_dir = output_dir
        self.snapshots_dir = os.path.join(output_dir, "snapshots")
        self.crops_dir = os.path.join(output_dir, "plate_crops")
        self.logs_dir = os.path.join(output_dir, "logs")
        
        os.makedirs(self.snapshots_dir, exist_ok=True)
        os.makedirs(self.crops_dir, exist_ok=True)
        os.makedirs(self.logs_dir, exist_ok=True)
        
        self.csv_log_path = os.path.join(self.logs_dir, "violations_log.csv")
        self._init_csv_log()

        self.conf_threshold = conf_threshold
        self.enable_sound = enable_sound
        
        # Load YOLO Model
        if not os.path.exists(weights_path):
            if os.path.exists("triple_riding_best.pt"):
                weights_path = "triple_riding_best.pt"
            elif os.path.exists("models/helmet_best.pt"):
                weights_path = "models/helmet_best.pt"
                
        print(f"[MODEL] Loading YOLO Weights: {weights_path}")
        self.model = YOLO(weights_path)
        self.class_names = self.model.names
        
        # Initialize OCR & Stateful ANPR Tracker
        self.ocr_engine = NumberPlateOCR(use_gpu=use_gpu)
        self.tracker = VehicleViolationTracker(
            min_confirm_frames=3,
            max_disappeared_frames=45,
            cooldown_seconds=10.0,
            ocr_engine=self.ocr_engine
        )

        # Async Background Queue for OCR & File Writing
        self.async_queue = queue.Queue()
        self.is_worker_running = True
        self.worker_thread = threading.Thread(target=self._async_ocr_worker, daemon=True)
        self.worker_thread.start()

        # Session Stats
        self.total_frames = 0
        self.total_violations = 0
        self.no_helmet_count = 0
        self.triple_riding_count = 0
        self.plates_logged = 0
        
        # Real-time state
        self.current_fps = 0.0
        self.fps_timer = time.time()
        self.fps_frame_count = 0
        self.active_alert = None
        self.alert_expiry = 0.0
        
        # In-memory history for Web Dashboard
        self.recent_violations = []

    def _init_csv_log(self):
        if not os.path.exists(self.csv_log_path):
            with open(self.csv_log_path, mode='w', newline='', encoding='utf-8') as f:
                writer = csv.writer(f)
                writer.writerow([
                    "Timestamp", 
                    "Violation_Type", 
                    "Plate_Number", 
                    "OCR_Confidence", 
                    "Model_Confidence", 
                    "Snapshot_File", 
                    "Plate_Crop_File"
                ])

    def _find_closest_plate(self, v_box, plates, frame_w, frame_h, raw_frame):
        """Finds closest plate to a violation box using Euclidean distance and spatial alignment."""
        if not plates or raw_frame is None:
            return None, None

        vx1, vy1, vx2, vy2 = v_box
        v_cx = (vx1 + vx2) / 2.0
        v_cy = (vy1 + vy2) / 2.0

        best_plate = None
        min_dist = float('inf')

        for p in plates:
            px1, py1, px2, py2 = p['box']
            p_cx = (px1 + px2) / 2.0
            p_cy = (py1 + py2) / 2.0

            dx = abs(v_cx - p_cx)
            dy = p_cy - v_cy
            
            if dx < (vx2 - vx1) * 1.8:
                dist = math.sqrt(dx**2 + (max(0, dy))**2)
                if dist < min_dist:
                    min_dist = dist
                    best_plate = p

        if best_plate is not None and min_dist < max(frame_w, frame_h) * 0.55:
            px1, py1, px2, py2 = best_plate['box']
            pad_x = int((px2 - px1) * 0.15)
            pad_y = int((py2 - py1) * 0.20)
            cx1 = max(0, px1 - pad_x)
            cy1 = max(0, py1 - pad_y)
            cx2 = min(frame_w, px2 + pad_x)
            cy2 = min(frame_h, py2 + pad_y)
            plate_crop = raw_frame[cy1:cy2, cx1:cx2].copy()
            return plate_crop, best_plate

        return None, None

    def _async_ocr_worker(self):
        """Background thread that runs OCR & saves evidence without slowing down video feed."""
        while self.is_worker_running:
            try:
                task = self.async_queue.get(timeout=0.2)
            except queue.Empty:
                continue

            try:
                plate_crop = task.get("plate_crop")
                snapshot_frame = task.get("snapshot_frame")
                violation_type = task.get("violation_type")
                model_conf = task.get("model_conf")
                timestamp_str = task.get("timestamp_str")
                file_prefix = task.get("file_prefix")

                extracted_plate = task.get("plate", "UNKNOWN")
                ocr_conf = task.get("ocr_conf", 0.0)
                crop_rel_path = ""
                crop_filename = ""

                # Save plate crop and fallback to direct OCR only if consensus plate missing
                if plate_crop is not None and plate_crop.size > 0:
                    crop_filename = f"plate_{file_prefix}.jpg"
                    crop_save_path = os.path.join(self.crops_dir, crop_filename)
                    cv2.imwrite(crop_save_path, plate_crop)
                    crop_rel_path = f"plate_crops/{crop_filename}"
                    if extracted_plate in ["UNKNOWN", "", None]:
                        extracted_plate, ocr_conf = self.ocr_engine.extract_plate_text(plate_crop)

                # Strict Quality & Verification Policy: Plate MUST be valid 10-character Indian plate format
                import re
                is_verified = (
                    extracted_plate not in ["UNREADABLE / LOW RESOLUTION", "UNKNOWN", "NOT_RECOGNIZED"]
                    and len(extracted_plate) == 10
                    and bool(re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', extracted_plate))
                    and ocr_conf >= 0.40
                )
                if not is_verified:
                    print(f"[POLICY ENFORCED] Plate unreadable/invalid format ({extracted_plate}) -> Challan dropped. Zero fake challans.")
                    continue

                self.plates_logged += 1
                penalty_str = "₹2,000.00" if violation_type == 'TRIPLE_RIDING' else "₹1,000.00"
                status_str = "OFFICIAL E-CHALLAN ISSUED"

                # Save Full Snapshot
                snapshot_filename = f"violation_{file_prefix}_{violation_type}.jpg"
                snapshot_save_path = os.path.join(self.snapshots_dir, snapshot_filename)
                cv2.imwrite(snapshot_save_path, snapshot_frame)
                snapshot_rel_path = f"snapshots/{snapshot_filename}"

                # Save Head / Offense Proof Crop
                head_crop = task.get("head_crop")
                head_rel_path = ""
                if head_crop is not None and head_crop.size > 0:
                    head_filename = f"head_proof_{file_prefix}.jpg"
                    cv2.imwrite(os.path.join(self.snapshots_dir, head_filename), head_crop)
                    head_rel_path = f"snapshots/{head_filename}"

                # Append to CSV
                with open(self.csv_log_path, mode='a', newline='', encoding='utf-8') as f:
                    writer = csv.writer(f)
                    writer.writerow([
                        timestamp_str,
                        violation_type,
                        extracted_plate,
                        f"{ocr_conf:.2f}",
                        f"{model_conf:.2f}",
                        snapshot_filename,
                        crop_filename
                    ])

                # Update in-memory recent violations list for web UI
                event_data = {
                    "id": len(self.recent_violations) + 1,
                    "timestamp": timestamp_str,
                    "type": violation_type,
                    "plate": extracted_plate,
                    "ocr_conf": f"{int(ocr_conf * 100)}%",
                    "model_conf": f"{int(model_conf * 100)}%",
                    "fine_amount": penalty_str,
                    "status": status_str,
                    "snapshot": snapshot_rel_path,
                    "crop": crop_rel_path,
                    "head_proof": head_rel_path or snapshot_rel_path
                }
                self.recent_violations.insert(0, event_data)
                if len(self.recent_violations) > 50:
                    self.recent_violations.pop()

                print(f"[VIOLATION LOGGED] {violation_type} | Plate: {extracted_plate} ({int(ocr_conf*100)}%) -> Status: {status_str}")

            except Exception as e:
                print(f"[ERROR] Async OCR worker error: {e}")
            finally:
                self.async_queue.task_done()

    def _play_alert_sound(self):
        if self.enable_sound and sys.platform == "win32":
            try:
                import winsound
                threading.Thread(target=lambda: winsound.Beep(1200, 250), daemon=True).start()
            except Exception:
                pass

    def process_frame(self, frame):
        """
        Process a single live video frame:
          1. Runs YOLOv8
          2. Analyzes violations & plates
          3. Tracks vehicles & enqueues newly confirmed violations (Zero duplicates)
          4. Draws on-screen HUD & bounding boxes
        """
        if frame is None:
            return None, [], {}

        self.total_frames += 1
        self.fps_frame_count += 1
        h, w = frame.shape[:2]

        now = time.time()
        if now - self.fps_timer >= 0.5:
            self.current_fps = round(self.fps_frame_count / (now - self.fps_timer), 1)
            self.fps_frame_count = 0
            self.fps_timer = now

        # Stride: YOLO every other frame for FPS. Do NOT re-feed stale boxes into the tracker —
        # frozen coordinates on a moving vehicle produce wrong plate crops and duplicate IDs.
        run_infer = (self.total_frames % 2 == 1) or (not hasattr(self, '_last_plates'))
        if run_infer:
            infer_w = 960 if w > 960 else w
            infer_h = int(h * (infer_w / float(w)))
            if w > 960:
                small_frame = cv2.resize(frame, (infer_w, infer_h), interpolation=cv2.INTER_LINEAR)
                scale_x = w / float(infer_w)
                scale_y = h / float(infer_h)
            else:
                small_frame = frame
                scale_x = 1.0
                scale_y = 1.0

            results = self.model.predict(
                source=small_frame,
                conf=self.conf_threshold,
                imgsz=640,
                iou=0.50,
                verbose=False
            )
            plates, detected_violations, normal_riders = parse_yolo_boxes(
                results[0], self.class_names, w, h, scale_x, scale_y
            )
            self._last_plates = plates
            self._last_detected_violations = detected_violations
            self._last_normal_riders = normal_riders
        else:
            plates = getattr(self, '_last_plates', [])
            detected_violations = getattr(self, '_last_detected_violations', [])
            normal_riders = getattr(self, '_last_normal_riders', [])

        annotated = frame.copy()

        if run_infer:
            confirmed_challans = self.tracker.update(
                detected_violations=detected_violations,
                current_time=now,
                frame_idx=self.total_frames,
                annotated_frame=annotated,
                plates=plates,
                raw_frame=frame
            )
        else:
            confirmed_challans = []

        # Draw Bounding Boxes on annotated frame first
        for r in normal_riders:
            x1, y1, x2, y2 = r['box']
            cv2.rectangle(annotated, (x1, y1), (x2, y2), (34, 197, 94), 2)
            cv2.putText(annotated, f"Helmet OK {int(r['conf']*100)}%", (x1, max(15, y1 - 6)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.55, (34, 197, 94), 2)

        for p in plates:
            px1, py1, px2, py2 = p['box']
            cv2.rectangle(annotated, (px1, py1), (px2, py2), (255, 255, 0), 2)
            cv2.putText(annotated, f"PLATE {int(p['conf']*100)}%", (px1, max(15, py1 - 6)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 0), 2)

        for v in detected_violations:
            x1, y1, x2, y2 = v['box']
            color = (0, 0, 255) if v['type'] == 'NO_HELMET' else (255, 0, 255)
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3)
            badge_text = f"VIOLATION: {v['name']} ({int(v['conf']*100)}%)"
            (tw, th), _ = cv2.getTextSize(badge_text, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
            cv2.rectangle(annotated, (x1, y1 - th - 10), (x1 + tw + 8, y1), color, -1)
            cv2.putText(annotated, badge_text, (x1 + 4, y1 - 6),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)

        # Process Confirmed Challans
        for chal in confirmed_challans:
            c_box = chal['box']
            c_type = chal['type']
            c_name = chal['name']
            c_conf = chal['conf']

            self.total_violations += 1
            if c_type == 'NO_HELMET':
                self.no_helmet_count += 1
            elif c_type == 'TRIPLE_RIDING':
                self.triple_riding_count += 1

            self.active_alert = f"VIOLATION: {c_name.upper()} CONFIRMED!"
            self.alert_expiry = time.time() + 2.5
            self._play_alert_sound()

            best_plate_crop = chal.get('plate_crop')
            best_snapshot = chal.get('snapshot') if chal.get('snapshot') is not None else annotated.copy()
            best_head_crop = chal.get('head_crop')

            # Capture exact current timestamp and snapshot right now
            timestamp_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            file_prefix = datetime.datetime.now().strftime("%Y%m%d_%H%M%S_%f")[:19]

            # Queue async evidence logging with pre-verified consensus plate
            self.async_queue.put({
                "plate": chal.get('plate'),
                "ocr_conf": chal.get('ocr_conf', 0.0),
                "plate_crop": best_plate_crop,
                "snapshot_frame": best_snapshot,
                "head_crop": best_head_crop,
                "violation_type": c_type,
                "model_conf": c_conf,
                "timestamp_str": timestamp_str,
                "file_prefix": file_prefix
            })

        # Draw HUD Overlay
        self._draw_hud(annotated)

        stats = {
            "fps": self.current_fps,
            "total_frames": self.total_frames,
            "total_violations": self.total_violations,
            "no_helmet": self.no_helmet_count,
            "triple_riding": self.triple_riding_count,
            "plates_logged": self.plates_logged,
            "queue_size": self.async_queue.qsize()
        }

        return annotated, detected_violations, stats

    def _draw_hud(self, img):
        h, w = img.shape[:2]
        
        # 1. Top HUD Bar
        overlay = img.copy()
        cv2.rectangle(overlay, (0, 0), (w, 52), (10, 15, 25), -1)
        cv2.addWeighted(overlay, 0.75, img, 0.25, 0, img)
        cv2.line(img, (0, 52), (w, 52), (56, 189, 248), 2)

        cv2.circle(img, (20, 26), 6, (0, 255, 0), -1)
        cv2.putText(img, "LIVE CCTV SURVEILLANCE", (34, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (255, 255, 255), 2)

        fps_text = f"FPS: {self.current_fps:.1f}"
        cv2.putText(img, fps_text, (w - 140, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (56, 189, 248), 2)

        # 2. Bottom Stats Widget
        bottom_overlay = img.copy()
        cv2.rectangle(bottom_overlay, (15, h - 55), (w - 15, h - 12), (10, 15, 25), -1)
        cv2.addWeighted(bottom_overlay, 0.75, img, 0.25, 0, img)
        cv2.rectangle(img, (15, h - 55), (w - 15, h - 12), (71, 85, 105), 1)

        stats_str = (
            f"TOTAL VIOLATIONS: {self.total_violations}   |   "
            f"No-Helmet: {self.no_helmet_count}   |   "
            f"Triple-Riding: {self.triple_riding_count}   |   "
            f"Plates Logged: {self.plates_logged}"
        )
        cv2.putText(img, stats_str, (30, h - 25), cv2.FONT_HERSHEY_SIMPLEX, 0.58, (241, 245, 249), 2)

        # 3. Flashing Alert Banner
        if self.active_alert and time.time() < self.alert_expiry:
            alert_overlay = img.copy()
            cv2.rectangle(alert_overlay, (int(w * 0.15), 65), (int(w * 0.85), 115), (0, 0, 200), -1)
            cv2.addWeighted(alert_overlay, 0.85, img, 0.15, 0, img)
            cv2.rectangle(img, (int(w * 0.15), 65), (int(w * 0.85), 115), (0, 255, 255), 3)
            
            (tw, th), _ = cv2.getTextSize(self.active_alert, cv2.FONT_HERSHEY_SIMPLEX, 0.85, 2)
            alert_x = int((w - tw) / 2)
            cv2.putText(img, self.active_alert, (alert_x, 98), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (255, 255, 255), 2)
        elif self.active_alert and time.time() >= self.alert_expiry:
            self.active_alert = None

    def flush_remaining_challans(self):
        """Flushes and issues challans for all remaining completed active tracks when stream stops/finishes."""
        confirmed_challans = self.tracker.finalize_all()
        for chal in confirmed_challans:
            c_type = chal['type']
            c_name = chal['name']
            c_conf = chal['conf']
            self.total_violations += 1
            if c_type == 'NO_HELMET':
                self.no_helmet_count += 1
            elif c_type == 'TRIPLE_RIDING':
                self.triple_riding_count += 1

            best_plate_crop = chal.get('plate_crop')
            best_snapshot = chal.get('snapshot')
            best_head_crop = chal.get('head_crop')

            timestamp_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            file_prefix = datetime.datetime.now().strftime("%Y%m%d_%H%M%S_%f")[:19]

            self.async_queue.put({
                "plate": chal.get('plate'),
                "ocr_conf": chal.get('ocr_conf', 0.0),
                "plate_crop": best_plate_crop,
                "snapshot_frame": best_snapshot,
                "head_crop": best_head_crop,
                "violation_type": c_type,
                "model_conf": c_conf,
                "timestamp_str": timestamp_str,
                "file_prefix": file_prefix
            })
        return len(confirmed_challans)

    def close(self):
        self.flush_remaining_challans()
        self.is_worker_running = False
