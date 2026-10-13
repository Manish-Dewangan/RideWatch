import cv2
from ultralytics import YOLO
from src.detection_utils import parse_yolo_boxes

model = YOLO('models/triple_riding_best.pt')
cap = cv2.VideoCapture('uploads/14571068_3840_2160_60fps_1791565714.mp4')
print('Video opened:', cap.isOpened(), 'FPS:', cap.get(cv2.CAP_PROP_FPS), 'Frames:', cap.get(cv2.CAP_PROP_FRAME_COUNT))

for f_idx in range(120):
    ret, frame = cap.read()
    if not ret:
        break
    if f_idx % 15 == 0:
        h, w = frame.shape[:2]
        res = model.predict(frame, conf=0.35, imgsz=640, verbose=False)
        plates, violations, normal = parse_yolo_boxes(res[0], model.names, w, h)
        print(f"--- Frame {f_idx} (shape {w}x{h}) ---")
        print(f"Plates: {len(plates)}, Violations: {len(violations)}, Normal: {len(normal)}")
        for i, v in enumerate(violations):
            bw = v['box'][2] - v['box'][0]
            bh = v['box'][3] - v['box'][1]
            print(f"  V{i}: {v['type']} box={v['box']} (w={bw}, h={bh}) conf={v['conf']:.2f}")
        for i, p in enumerate(plates):
            pw = p['box'][2] - p['box'][0]
            ph = p['box'][3] - p['box'][1]
            print(f"  P{i}: box={p['box']} (w={pw}, h={ph}) conf={p['conf']:.2f}")
cap.release()
