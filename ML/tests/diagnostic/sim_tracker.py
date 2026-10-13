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
    if not ret or f_idx > 150:
        break
    h, w = frame.shape[:2]
    # Simulate realtime stride:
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
            print(f"\n*** Frame {f_idx}: Issued {len(challans)} challans! ***")
            for c in challans:
                p_crop = c.get('plate_crop')
                h_crop = c.get('head_crop')
                print(f"  Challan: type={c['type']} tid={c.get('track_id')} box={c['box']}")
                print(f"           plate={c.get('plate')} ocr_conf={c.get('ocr_conf')}")
                print(f"           plate_crop_shape={p_crop.shape if p_crop is not None else None}")
                print(f"           head_crop_shape={h_crop.shape if h_crop is not None else None}")
    f_idx += 1
cap.release()
