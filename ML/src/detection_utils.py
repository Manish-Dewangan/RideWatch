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


def _is_invalid_rider_box(box, frame_w, frame_h, conf=1.0):
    """
    Drop spurious rider boxes:
      1. Glitch boxes that cover virtually the whole frame.
      2. Boundary clipping artifacts where only an arm, elbow, or partial body is entering/exiting.
      3. Implausible aspect ratios for a human rider on a two-wheeler.
    """
    x1, y1, x2, y2 = box
    bw, bh = x2 - x1, y2 - y1
    if bw <= 0 or bh <= 0:
        return True

    area = bw * bh
    frame_area = max(1, frame_w * frame_h)

    # 1. Dropping oversized glitch boxes
    if area / frame_area > 0.75:
        return True
    if bw > 0.85 * frame_w and bh > 0.85 * frame_h:
        return True

    # 2. Too small to be a discernible violator
    if bh < 45 or bw < 25:
        return True

    aspect = bw / float(max(1, bh))
    # A human rider on a bike cannot be a thin vertical line (< 0.20) or flat horizontal strip (> 2.8)
    if aspect < 0.20 or aspect > 2.8:
        return True

    # 3. Frame boundary clipping filter:
    # If the box touches the frame edge (x1 <= 8, x2 >= frame_w - 8, y1 <= 8), only a partial
    # limb/arm or truncated vehicle is in view. Drop until they properly enter the frame.
    touches_side_border = (x1 <= 8) or (x2 >= frame_w - 8)
    touches_top_border = (y1 <= 8)

    if touches_side_border:
        # Thin sliver on the edge (e.g. arm entering the screen: aspect < 0.38)
        if aspect < 0.38 or bw < 0.07 * frame_w:
            return True
        if conf < 0.40:
            return True

    if touches_top_border and bh < 0.15 * frame_h and aspect > 1.5:
        return True

    return False


def _is_plausible_plate(box, frame_w, frame_h, is_single_image=False):
    """Validates plate dimensions including 2-line square plates, wide 1-line plates, and close-ups."""
    x1, y1, x2, y2 = box
    pw, ph = x2 - x1, y2 - y1
    if pw < 15 or ph < 8:
        return False
    max_w_ratio = 0.96 if is_single_image else 0.55
    max_h_ratio = 0.85 if is_single_image else 0.40
    if pw > max_w_ratio * frame_w or ph > max_h_ratio * frame_h:
        return False
    aspect = pw / float(max(1, ph))
    # 2-line bike plates range from 0.70 to 1.6; wide plates range up to 6.5
    if aspect < 0.70 or aspect > 6.5:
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


def parse_yolo_boxes(result, class_names, frame_w, frame_h, scale_x=1.0, scale_y=1.0, is_single_image=False):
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
            if _is_plausible_plate(box, frame_w, frame_h, is_single_image=is_single_image):
                plates.append(item)
        elif cls_name in NO_HELMET_CLASSES:
            if not _is_invalid_rider_box(box, frame_w, frame_h, conf=conf):
                no_helmet.append({**item, "type": "NO_HELMET", "name": "No Helmet"})
        elif cls_name in TRIPLE_CLASSES:
            if not _is_invalid_rider_box(box, frame_w, frame_h, conf=conf):
                triple.append({**item, "type": "TRIPLE_RIDING", "name": "Triple Riding"})
        elif cls_name in HELMET_OK_CLASSES:
            if not _is_invalid_rider_box(box, frame_w, frame_h, conf=conf):
                helmet_ok.append(item)

    no_helmet, helmet_ok = _resolve_helmet_conflicts(no_helmet, helmet_ok)
    detected_violations = no_helmet + triple
    return plates, detected_violations, helmet_ok
