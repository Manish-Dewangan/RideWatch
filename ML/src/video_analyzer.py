import os
import sys
import time
import datetime
import csv
import math
import cv2
import numpy as np
import threading

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from src.plate_ocr import NumberPlateOCR
from src.tracker import VehicleViolationTracker
from src.detection_utils import parse_yolo_boxes

class VideoAnalyzer:
    """
    Dedicated High-Accuracy Video Processing & Violation Audit Engine.
    Features:
      - Multi-Object Tracking with zero duplicate challans per vehicle.
      - 2-frame confirmation filter to eliminate flicker/false-positives.
      - Exact-frame synchronized evidence snapshot saving.
      - Spatial proximity number plate association & EasyOCR extraction.
      - Annotated video rendering with CCTV HUD.
      - CSV Challan report export.
    """
    def __init__(self, model, ocr_engine=None, output_base_dir="runs/video_analysis"):
        self.model = model
        self.ocr_engine = ocr_engine if ocr_engine is not None else NumberPlateOCR(use_gpu=False)
        self.output_base_dir = output_base_dir
        os.makedirs(self.output_base_dir, exist_ok=True)
        
        self.jobs = {}
        self.lock = threading.Lock()

    def get_job_status(self, job_id):
        with self.lock:
            return self.jobs.get(job_id, None)

    def start_analysis_job(self, job_id, video_path, conf_threshold=0.30, enable_ocr=True, on_violation=None):
        """Starts asynchronous video processing job."""
        job_dir = os.path.join(self.output_base_dir, job_id)
        os.makedirs(job_dir, exist_ok=True)
        snapshots_dir = os.path.join(job_dir, "snapshots")
        crops_dir = os.path.join(job_dir, "plate_crops")
        os.makedirs(snapshots_dir, exist_ok=True)
        os.makedirs(crops_dir, exist_ok=True)
        
        csv_path = os.path.join(job_dir, f"{job_id}_challan_report.csv")
        output_video_path = os.path.join(job_dir, f"{job_id}_annotated.mp4")

        job_info = {
            "job_id": job_id,
            "status": "queued",
            "progress": 0.0,
            "current_frame": 0,
            "total_frames": 0,
            "fps": 0.0,
            "video_fps": 24.0,
            "duration_sec": 0.0,
            "video_path": video_path,
            "filename": os.path.basename(video_path),
            "output_video_path": output_video_path,
            "output_video_filename": f"{job_id}_annotated.mp4",
            "csv_path": csv_path,
            "csv_filename": f"{job_id}_challan_report.csv",
            "job_dir": job_dir,
            "snapshots_dir": snapshots_dir,
            "crops_dir": crops_dir,
            "total_violations": 0,
            "no_helmet_count": 0,
            "triple_riding_count": 0,
            "plates_logged": 0,
            "violations_list": [],
            "start_time": time.time(),
            "end_time": None,
            "error": None
        }

        with self.lock:
            self.jobs[job_id] = job_info

        # Launch background worker
        thread = threading.Thread(
            target=self._process_video_worker,
            args=(job_id, video_path, output_video_path, csv_path, snapshots_dir, crops_dir, conf_threshold, enable_ocr, on_violation),
            daemon=True
        )
        thread.start()
        return job_info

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

            # Distance with horizontal alignment tolerance
            dx = abs(v_cx - p_cx)
            dy = p_cy - v_cy  # plate is typically below rider's head/body
            
            # If plate is reasonably aligned horizontally with rider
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

    def _process_video_worker(self, job_id, video_path, output_video_path, csv_path, snapshots_dir, crops_dir, conf_threshold, enable_ocr, on_violation=None):
        try:
            with self.lock:
                self.jobs[job_id]["status"] = "processing"

            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                raise RuntimeError(f"Could not open video file: {video_path}")

            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            video_fps = cap.get(cv2.CAP_PROP_FPS)
            if video_fps <= 0 or np.isnan(video_fps):
                video_fps = 24.0
            
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            duration_sec = total_frames / video_fps if total_frames > 0 else 0

            with self.lock:
                self.jobs[job_id]["total_frames"] = total_frames
                self.jobs[job_id]["video_fps"] = round(video_fps, 2)
                self.jobs[job_id]["duration_sec"] = round(duration_sec, 2)

            # Initialize CSV file with 2-image evidence headers
            with open(csv_path, mode='w', newline='', encoding='utf-8') as f:
                writer = csv.writer(f)
                writer.writerow([
                    "Event_ID",
                    "Timestamp_Sec",
                    "Formatted_Time",
                    "Frame_Number",
                    "Violation_Type",
                    "Plate_Number",
                    "OCR_Confidence",
                    "Model_Confidence",
                    "Head_Proof_File",
                    "Plate_Crop_File"
                ])

            # Adaptive Frame Stride: Process at ~15 FPS for optimal speed & tracking continuity
            frame_stride = max(1, round(video_fps / 15.0))
            output_fps = max(1.0, video_fps / frame_stride)

            # Setup Video Writer with matched output FPS so output plays at exact real-world duration
            fourcc = cv2.VideoWriter_fourcc(*'mp4v')
            writer = cv2.VideoWriter(output_video_path, fourcc, output_fps, (width, height))

            # Initialize 2-Stage consensus-driven vehicle ANPR tracker
            tracker = VehicleViolationTracker(
                min_confirm_frames=3,
                max_disappeared_frames=int(2.5 * output_fps),
                cooldown_seconds=15.0,
                ocr_engine=self.ocr_engine if enable_ocr else None
            )
            class_names = self.model.names

            frame_idx = 0
            processed_frames = 0
            start_proc_time = time.time()
            last_progress_update = time.time()
            violations_found = []
            active_alert = None
            curr_time_sec = 0.0

            no_helmet_count = 0
            triple_riding_count = 0
            plates_logged = 0

            def _record_challan(chal):
                nonlocal no_helmet_count, triple_riding_count, plates_logged, active_alert
                extracted_plate = chal['plate']

                # Multi-level Deduplication check against already recorded violations
                is_real_plate = extracted_plate not in ["UNREADABLE / MANUAL REVIEW", "UNKNOWN", "NOT_RECOGNIZED", "", None]
                if is_real_plate:
                    p4 = extracted_plate[-4:] if len(extracted_plate) >= 4 and extracted_plate[-4:].isdigit() else ""
                    for v in violations_found:
                        prev_p = v.get('plate', '')
                        if prev_p not in ["UNREADABLE / MANUAL REVIEW", "UNKNOWN", "NOT_RECOGNIZED", "", None]:
                            prev_p4 = prev_p[-4:] if len(prev_p) >= 4 and prev_p[-4:].isdigit() else ""
                            if tracker.are_plates_similar(extracted_plate, prev_p) or (p4 and prev_p4 and p4 == prev_p4):
                                print(f"[DEDUP] VideoAnalyzer: Plate {extracted_plate} is duplicate. Challan suppressed.")
                                return

                c_box = chal['box']
                c_type = chal['type']
                c_name = chal['name']
                c_conf = chal['conf']
                c_frame_idx = chal.get('frame_idx') or frame_idx
                c_time_sec = chal.get('timestamp_sec') or curr_time_sec
                c_time_str = str(datetime.timedelta(seconds=int(c_time_sec)))
                ocr_conf = chal['ocr_conf']

                active_alert = f"VIOLATION CONFIRMED: {c_name.upper()}"
                if c_type == 'NO_HELMET':
                    no_helmet_count += 1
                elif c_type == 'TRIPLE_RIDING':
                    triple_riding_count += 1

                event_id = len(violations_found) + 1

                # 2-IMAGE PIPELINE:
                # 1. Save Plate Crop
                crop_filename = f"plate_f{c_frame_idx}_{event_id}.jpg"
                plate_crop = chal.get('plate_crop')
                snap_fallback = chal.get('snapshot') if chal.get('snapshot') is not None else annotated
                if plate_crop is not None and plate_crop.size > 0:
                    cv2.imwrite(os.path.join(crops_dir, crop_filename), plate_crop)
                    if self.ocr_engine is not None and extracted_plate in ["UNREADABLE / MANUAL REVIEW", "UNKNOWN", "", None]:
                        extracted_plate, ocr_conf = self.ocr_engine.extract_plate_text(plate_crop)
                elif snap_fallback is not None and snap_fallback.size > 0:
                    sh, sw = snap_fallback.shape[:2]
                    fallback_crop = snap_fallback[int(sh * 0.65):sh, int(sw * 0.20):int(sw * 0.80)]
                    cv2.imwrite(os.path.join(crops_dir, crop_filename), fallback_crop if fallback_crop.size > 0 else snap_fallback)
                else:
                    crop_filename = ""

                # Verification Policy: Valid 10-character Indian plate AND OCR confidence >= 0.40 AND Model confidence >= 0.40
                import re
                is_verified = (
                    extracted_plate not in ["UNREADABLE / LOW RESOLUTION", "UNKNOWN", "NOT_RECOGNIZED", "UNREADABLE / MANUAL REVIEW", ""]
                    and len(extracted_plate) == 10
                    and bool(re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', extracted_plate))
                    and ocr_conf >= 0.40
                    and c_conf >= 0.40
                )

                if is_verified:
                    plates_logged += 1
                    status_str = "OFFICIAL E-CHALLAN ISSUED"
                    fine_amount = "₹2,000.00" if c_type == 'TRIPLE_RIDING' else "₹1,000.00"
                else:
                    if len(extracted_plate) < 10 or ocr_conf < 0.40 or c_conf < 0.40 or extracted_plate in ["UNKNOWN", "NOT_RECOGNIZED", "UNREADABLE / LOW RESOLUTION", "", None]:
                        extracted_plate = "UNREADABLE / MANUAL REVIEW"
                    status_str = "PENDING MANUAL REVIEW"
                    fine_amount = "₹0.00 (Pending Manual Verification)"

                # 2. Save Zoomed Bare-Head / Offense Proof Crop
                head_filename = f"head_proof_f{c_frame_idx}_{event_id}.jpg"
                head_crop = chal.get('head_crop')
                if head_crop is not None and head_crop.size > 0:
                    cv2.imwrite(os.path.join(snapshots_dir, head_filename), head_crop)
                else:
                    cv2.imwrite(os.path.join(snapshots_dir, head_filename), snap_fallback)

                event_info = {
                    "id": event_id,
                    "timestamp_sec": round(c_time_sec, 2),
                    "time_formatted": c_time_str,
                    "frame_number": c_frame_idx,
                    "type": c_type,
                    "name": c_name,
                    "all_violations": chal.get('all_violations', [c_type]),
                    "plate": extracted_plate,
                    "ocr_conf": f"{int(ocr_conf * 100)}%",
                    "model_conf": f"{int(c_conf * 100)}%",
                    "fine_amount": fine_amount,
                    "status": status_str,
                    "head_proof": f"snapshots/{head_filename}",
                    "crop": f"plate_crops/{crop_filename}" if crop_filename else "",
                    "snapshot": f"snapshots/{head_filename}" # Backward compatibility
                }
                violations_found.append(event_info)

                if on_violation:
                    try:
                        on_violation(event_info, job_id, video_path)
                    except Exception as cb_err:
                        print(f"[VIDEO ANALYZER CALLBACK ERROR] {cb_err}")

                # Append to CSV
                with open(csv_path, mode='a', newline='', encoding='utf-8') as f:
                    w = csv.writer(f)
                    w.writerow([
                        event_id,
                        round(c_time_sec, 2),
                        c_time_str,
                        c_frame_idx,
                        c_type,
                        extracted_plate,
                        f"{ocr_conf:.2f}",
                        f"{c_conf:.2f}",
                        head_filename,
                        crop_filename
                    ])

            # STAGE 1: Ultra-Fast Video Processing & Evidence Collection Loop
            while cap.isOpened():
                ret, frame = cap.read()
                if not ret or frame is None:
                    break

                frame_idx += 1
                if frame_idx % frame_stride != 0:
                    continue

                processed_frames += 1
                curr_time_sec = frame_idx / video_fps
                time_str = str(datetime.timedelta(seconds=int(curr_time_sec)))

                # Match the live pipeline: downscale wide frames, then map boxes back to original pixels.
                infer_w = 960 if width > 960 else width
                infer_h = int(height * (infer_w / float(width)))
                if width > 960:
                    small_frame = cv2.resize(frame, (infer_w, infer_h), interpolation=cv2.INTER_LINEAR)
                    scale_x = width / float(infer_w)
                    scale_y = height / float(infer_h)
                else:
                    small_frame = frame
                    scale_x = 1.0
                    scale_y = 1.0

                results = self.model.predict(
                    source=small_frame,
                    conf=conf_threshold,
                    imgsz=640,
                    iou=0.50,
                    verbose=False
                )
                plates, detected_violations, normal_riders = parse_yolo_boxes(
                    results[0], class_names, width, height, scale_x, scale_y
                )

                annotated = frame.copy()

                # Update Tracker (Zero OCR inside video playback - ultra fast!)
                confirmed_challans = tracker.update(
                    detected_violations=detected_violations,
                    current_time=curr_time_sec,
                    frame_idx=frame_idx,
                    annotated_frame=annotated,
                    plates=plates,
                    raw_frame=frame
                )

                # Draw Visual Elements on Frame
                for r in normal_riders:
                    rx1, ry1, rx2, ry2 = r['box']
                    cv2.rectangle(annotated, (rx1, ry1), (rx2, ry2), (34, 197, 94), 2)
                    cv2.putText(annotated, f"Helmet OK {int(r['conf']*100)}%", (rx1, max(15, ry1 - 6)),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.55, (34, 197, 94), 2)

                for p in plates:
                    px1, py1, px2, py2 = p['box']
                    cv2.rectangle(annotated, (px1, py1), (px2, py2), (255, 255, 0), 2)
                    cv2.putText(annotated, f"PLATE {int(p['conf']*100)}%", (px1, max(15, py1 - 6)),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 0), 2)

                active_alert = None
                for v in detected_violations:
                    vx1, vy1, vx2, vy2 = v['box']
                    color = (0, 0, 255) if v['type'] == 'NO_HELMET' else (255, 0, 255)
                    cv2.rectangle(annotated, (vx1, vy1), (vx2, vy2), color, 3)
                    badge_text = f"VIOLATION: {v['name']} ({int(v['conf']*100)}%)"
                    (tw, th), _ = cv2.getTextSize(badge_text, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
                    cv2.rectangle(annotated, (vx1, vy1 - th - 10), (vx1 + tw + 8, vy1), color, -1)
                    cv2.putText(annotated, badge_text, (vx1 + 4, vy1 - 6),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)

                # Process Newly Confirmed Challans if any finalized early
                for chal in confirmed_challans:
                    _record_challan(chal)

                # Draw HUD
                self._draw_video_hud(annotated, frame_idx, total_frames, len(violations_found), no_helmet_count, triple_riding_count, time_str, active_alert)

                # Write frame to output video
                writer.write(annotated)

                # Periodic progress update
                if time.time() - last_progress_update >= 0.25:
                    elapsed = time.time() - start_proc_time
                    proc_fps = processed_frames / elapsed if elapsed > 0 else 0
                    pct = min(92.0, (frame_idx / total_frames * 92.0)) if total_frames > 0 else 0
                    with self.lock:
                        self.jobs[job_id]["current_frame"] = frame_idx
                        self.jobs[job_id]["progress"] = round(pct, 1)
                        self.jobs[job_id]["fps"] = round(proc_fps, 1)
                        self.jobs[job_id]["total_violations"] = len(violations_found)
                        self.jobs[job_id]["no_helmet_count"] = no_helmet_count
                        self.jobs[job_id]["triple_riding_count"] = triple_riding_count
                        self.jobs[job_id]["plates_logged"] = plates_logged
                        self.jobs[job_id]["violations_list"] = violations_found
                    last_progress_update = time.time()

            # Finish video stream
            cap.release()
            writer.release()

            # STAGE 2: Post-Track Quality ANPR Verification & Deduplication
            with self.lock:
                self.jobs[job_id]["status"] = "finalizing_anpr"
                self.jobs[job_id]["progress"] = 95.0

            final_challans = tracker.finalize_all()
            for chal in final_challans:
                _record_challan(chal)

            elapsed_total = time.time() - start_proc_time
            with self.lock:
                self.jobs[job_id]["status"] = "completed"
                self.jobs[job_id]["progress"] = 100.0
                self.jobs[job_id]["current_frame"] = frame_idx
                self.jobs[job_id]["total_violations"] = len(violations_found)
                self.jobs[job_id]["no_helmet_count"] = no_helmet_count
                self.jobs[job_id]["triple_riding_count"] = triple_riding_count
                self.jobs[job_id]["plates_logged"] = plates_logged
                self.jobs[job_id]["violations_list"] = violations_found
                self.jobs[job_id]["end_time"] = time.time()
                self.jobs[job_id]["elapsed_sec"] = round(elapsed_total, 2)

            print(f"[COMPLETED] Video Analysis Job '{job_id}' completed! {len(violations_found)} unique violations detected in {elapsed_total:.2f}s.")

        except Exception as e:
            print(f"[ERROR] Error in video processing worker {job_id}: {e}")
            with self.lock:
                self.jobs[job_id]["status"] = "failed"
                self.jobs[job_id]["error"] = str(e)

    def _draw_video_hud(self, img, frame_idx, total_frames, total_violations, no_helmet, triple_riding, time_str, alert_text):
        h, w = img.shape[:2]
        
        # Top Bar
        overlay = img.copy()
        cv2.rectangle(overlay, (0, 0), (w, 50), (10, 15, 25), -1)
        cv2.addWeighted(overlay, 0.75, img, 0.25, 0, img)
        cv2.line(img, (0, 50), (w, 50), (56, 189, 248), 2)

        cv2.circle(img, (20, 25), 6, (56, 189, 248), -1)
        cv2.putText(img, "AI VIDEO ANALYSIS & VIOLATION AUDIT", (34, 31), cv2.FONT_HERSHEY_SIMPLEX, 0.62, (255, 255, 255), 2)
        
        frame_text = f"Time: {time_str} | Frame: {frame_idx}/{total_frames}"
        cv2.putText(img, frame_text, (w - 380, 31), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (56, 189, 248), 2)

        # Bottom Bar
        bot_overlay = img.copy()
        cv2.rectangle(bot_overlay, (15, h - 52), (w - 15, h - 12), (10, 15, 25), -1)
        cv2.addWeighted(bot_overlay, 0.75, img, 0.25, 0, img)
        cv2.rectangle(img, (15, h - 52), (w - 15, h - 12), (71, 85, 105), 1)

        stats_str = (
            f"VIOLATIONS DETECTED: {total_violations}   |   "
            f"No-Helmet: {no_helmet}   |   "
            f"Triple-Riding: {triple_riding}"
        )
        cv2.putText(img, stats_str, (30, h - 24), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (241, 245, 249), 2)

        if alert_text:
            alert_overlay = img.copy()
            cv2.rectangle(alert_overlay, (int(w * 0.2), 60), (int(w * 0.8), 105), (0, 0, 200), -1)
            cv2.addWeighted(alert_overlay, 0.85, img, 0.15, 0, img)
            cv2.rectangle(img, (int(w * 0.2), 60), (int(w * 0.8), 105), (0, 255, 255), 2)
            (tw, _), _ = cv2.getTextSize(alert_text, cv2.FONT_HERSHEY_SIMPLEX, 0.75, 2)
            cv2.putText(img, alert_text, (int((w - tw) / 2), 92), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (255, 255, 255), 2)
