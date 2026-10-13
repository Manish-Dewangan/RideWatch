import cv2
from ultralytics import YOLO
from src.detection_utils import parse_yolo_boxes
from src.tracker import VehicleViolationTracker

model = YOLO('models/triple_riding_best.pt')
cap = cv2.VideoCapture('uploads/14571068_3840_2160_60fps_1791565714.mp4')
tracker = VehicleViolationTracker()

f_idx = 0
while True:
    ret, frame = cap.read()
    if not ret or f_idx > 200:
        break
    h, w = frame.shape[:2]
    if f_idx % 2 == 1:
        res = model.predict(frame, conf=0.30, imgsz=640, verbose=False)
        plates, violations, normal = parse_yolo_boxes(res[0], model.names, w, h)
        
        # Check active tracks before update
        challans = tracker.update(
            detected_violations=violations,
            current_time=f_idx / 60.0,
            frame_idx=f_idx,
            annotated_frame=frame,
            plates=plates,
            raw_frame=frame
        )
        for tid, t in tracker.active_tracks.items():
            if t['best_plate_box'] is not None and t.get('_logged_box') != t['best_plate_box']:
                t['_logged_box'] = t['best_plate_box']
                print(f"F{f_idx}: Track {tid} (box {t['box']}) got plate box {t['best_plate_box']}")
        if challans:
            for c in challans:
                print(f"--> F{f_idx} CHALLAN ISSUED: tid={c['track_id']} box={c['box']} plate_box={tracker.historical_tracks} plate={c.get('plate')}")
    f_idx += 1
cap.release()
