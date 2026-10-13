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
    if not ret or f_idx > 40:
        break
    h, w = frame.shape[:2]
    if f_idx % 2 == 1:
        res = model.predict(frame, conf=0.35, imgsz=640, verbose=False)
        plates, violations, normal = parse_yolo_boxes(res[0], model.names, w, h)
        challans = tracker.update(
            detected_violations=violations,
            current_time=f_idx / 60.0,
            frame_idx=f_idx,
            annotated_frame=frame,
            plates=plates,
            raw_frame=frame
        )
        if challans:
            for c in challans:
                tid = c['track_id']
                print(f"Frame {f_idx}: Challan tid={tid}, box={c['box']}, plate_crop shape={c['plate_crop'].shape if c['plate_crop'] is not None else None}")
                if c['plate_crop'] is not None:
                    cv2.imwrite(f"scratch_plate_tid_{tid}.jpg", c['plate_crop'])
                if c['head_crop'] is not None:
                    cv2.imwrite(f"scratch_head_tid_{tid}.jpg", c['head_crop'])
                if c['snapshot'] is not None:
                    cv2.imwrite(f"scratch_snap_tid_{tid}.jpg", c['snapshot'])
    f_idx += 1
cap.release()
print("Done saving scratch files")
