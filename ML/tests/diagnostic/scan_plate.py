import cv2
from ultralytics import YOLO
from src.detection_utils import parse_yolo_boxes

model = YOLO('models/triple_riding_best.pt')
cap = cv2.VideoCapture('uploads/14571068_3840_2160_60fps_1791565714.mp4')
total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
print('Total frames:', total)

for f in range(0, min(total, 450), 10):
    cap.set(cv2.CAP_PROP_POS_FRAMES, f)
    ret, frame = cap.read()
    if not ret:
        break
    h, w = frame.shape[:2]
    res = model.predict(frame, conf=0.30, imgsz=640, verbose=False)
    plates, violations, _ = parse_yolo_boxes(res[0], model.names, w, h)
    for p in plates:
        px1, py1, px2, py2 = p['box']
        if px1 < 500 and py1 > 1500:
            print(f"Frame {f}: BIG PLATE {p['box']} (w={px2-px1}, h={py2-py1})")
            for v in violations:
                print(f"   Near V: {v['type']} {v['box']}")
cap.release()
