"""Shared YOLO post-processing for traffic violation detections."""

PLATE_CLASSES = {"Plate", "license_plate"}
NO_HELMET_CLASSES = {"WithoutHelmet", "no_helmet"}
HELMET_OK_CLASSES = {"WithHelmet", "helmet"}
TRIPLE_CLASSES = {"TripleRiding"}


def box_iou(box_a, box_b):
    x_a = max(box_a[0], box_b[0])
    y_a = max(box_a[1], box_b[1])
    x_b = min(box_a[2], box_b[2])
    y_b = min(box_a[3], box_b[3])
    inter = max(0, x_b - x_a) * max(0, y_b - y_a)
    if inter <= 0:
        return 0.0
    area_a = max(0, box_a[2] - box_a[0]) * max(0, box_a[3] - box_a[1])
    area_b = max(0, box_b[2] - box_b[0]) * max(0, box_b[3] - box_b[1])
    return inter / float(area_a + area_b - inter + 1e-6)


def _scale_xyxy(xyxy, scale_x, scale_y, frame_w, frame_h):
    x1 = int(max(0, min(frame_w - 1, xyxy[0] * scale_x)))
    y1 = int(max(0, min(frame_h - 1, xyxy[1] * scale_y)))
    x2 = int(max(0, min(frame_w, xyxy[2] * scale_x)))
    y2 = int(max(0, min(frame_h, xyxy[3] * scale_y)))
    if x2 <= x1 or y2 <= y1:
        return None
    return [x1, y1, x2, y2]


def _is_oversized_rider(box, frame_w, frame_h):
    """Drop boxes that cover virtually the whole frame (glitch boxes), while keeping close-up riders."""
    x1, y1, x2, y2 = box
    bw, bh = x2 - x1, y2 - y1
    area = bw * bh
    frame_area = max(1, frame_w * frame_h)
    if area / frame_area > 0.75:
        return True
    if bw > 0.85 * frame_w and bh > 0.85 * frame_h:
        return True
    if bw / float(max(1, bh)) < 0.08:
        return True
    return False


def _is_plausible_plate(box, frame_w, frame_h):
    """Validates plate dimensions including 2-line square plates and wide 1-line plates."""
    x1, y1, x2, y2 = box
    pw, ph = x2 - x1, y2 - y1
    if pw < 20 or ph < 10:
        return False
    if pw > 0.40 * frame_w or ph > 0.28 * frame_h:
        return False
    aspect = pw / float(max(1, ph))
    # 2-line bike plates range from 0.80 to 1.5; wide plates range up to 6.0
    if aspect < 0.80 or aspect > 6.0:
        return False
    return True


def _resolve_helmet_conflicts(no_helmet, helmet_ok):
    """If WithHelmet and WithoutHelmet overlap, resolve cleanly using confidence."""
    drop_nh = set()
    drop_ok = set()
    for i, nh in enumerate(no_helmet):
        for j, ok in enumerate(helmet_ok):
            if box_iou(nh["box"], ok["box"]) < 0.30:
                continue
            # Give slightly higher weight to definitive WithoutHelmet bare head cues
            if nh["conf"] >= (ok["conf"] - 0.05):
                drop_ok.add(j)
            else:
                drop_nh.add(i)
    no_helmet = [d for i, d in enumerate(no_helmet) if i not in drop_nh]
    helmet_ok = [d for i, d in enumerate(helmet_ok) if i not in drop_ok]
    return no_helmet, helmet_ok


def parse_yolo_boxes(result, class_names, frame_w, frame_h, scale_x=1.0, scale_y=1.0):
    """
    Convert a Ultralytics result into plates / violations / helmet-ok lists.
    Coordinates are mapped back onto the original frame.
    """
    plates = []
    no_helmet = []
    triple = []
    helmet_ok = []

    if result is None or result.boxes is None or len(result.boxes) == 0:
        return plates, [], helmet_ok

    for b in result.boxes:
        cls_id = int(b.cls[0])
        cls_name = class_names.get(cls_id, str(cls_id))
        conf = float(b.conf[0])
        xy = b.xyxy[0].tolist()
        box = _scale_xyxy(xy, scale_x, scale_y, frame_w, frame_h)
        if box is None:
            continue

        item = {"box": box, "conf": conf, "cls_name": cls_name}

        if cls_name in PLATE_CLASSES:
            if _is_plausible_plate(box, frame_w, frame_h):
                plates.append(item)
        elif cls_name in NO_HELMET_CLASSES:
            if not _is_oversized_rider(box, frame_w, frame_h):
                no_helmet.append({**item, "type": "NO_HELMET", "name": "No Helmet"})
        elif cls_name in TRIPLE_CLASSES:
            if not _is_oversized_rider(box, frame_w, frame_h):
                triple.append({**item, "type": "TRIPLE_RIDING", "name": "Triple Riding"})
        elif cls_name in HELMET_OK_CLASSES:
            if not _is_oversized_rider(box, frame_w, frame_h):
                helmet_ok.append(item)

    no_helmet, helmet_ok = _resolve_helmet_conflicts(no_helmet, helmet_ok)
    detected_violations = no_helmet + triple
    return plates, detected_violations, helmet_ok
