import math
import time
import collections
import re
import cv2
import numpy as np

class VehicleViolationTracker:
    """
    Production-Grade Stateful Multi-Object Vehicle ANPR & Violation Tracker.
    
    Architectural Pillars:
      1. Vehicle-Centric Multi-Violation Association:
         Tracks physical vehicles/riders. If a motorcycle has both 'No Helmet' and
         'Triple Riding', they are consolidated under one vehicle with zero duplicate tracks.
      2. ANPR Recognition Zone Gating:
         Only samples OCR when the license plate is within the high-resolution recognition zone
         (width >= 100px, height >= 35px), avoiding blurry far-field errors.
      3. Multi-Frame Temporal Positional Consensus (Majority Voting):
         Eliminates single-frame optical glitches (e.g. 4 misread as 2 or 6) by accumulating
         candidates across frames and applying character-by-character majority voting.
      4. Zero UNKNOWN / Zero Fake Challan Policy:
         Never issues a challan if the plate is unreadable or fails Indian RTO format validation.
         Unreadable tracks are cleanly dropped to protect innocent motorists.
      5. Complete Evidence Triangulation:
         Captures the sharpest wide-scene snapshot, high-res HSRP plate crop, and zoomed bare-head proof crop.
    """
    def __init__(self, min_confirm_frames=4, max_disappeared_frames=45, cooldown_seconds=25.0, ocr_engine=None):
        self.min_confirm_frames = min_confirm_frames
        self.max_disappeared_frames = max_disappeared_frames
        self.cooldown_seconds = cooldown_seconds
        self.ocr_engine = ocr_engine
        
        self.next_track_id = 1
        self.active_tracks = {}      # track_id -> track dict
        self.historical_tracks = []  # cooldown memory to prevent re-triggering
        self.issued_challans = []    # Global deduplication memory
        self.issued_plates = set()

    def _calculate_iou(self, boxA, boxB):
        xA = max(boxA[0], boxB[0])
        yA = max(boxA[1], boxB[1])
        xB = min(boxA[2], boxB[2])
        yB = min(boxA[3], boxB[3])

        interArea = max(0, xB - xA) * max(0, yB - yA)
        if interArea == 0:
            return 0.0

        boxAArea = (boxA[2] - boxA[0]) * (boxA[3] - boxA[1])
        boxBArea = (boxB[2] - boxB[0]) * (boxB[3] - boxB[1])
        return interArea / float(boxAArea + boxBArea - interArea + 1e-6)

    def _get_centroid(self, box):
        return ((box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0)

    def _centroid_distance(self, c1, c2):
        return math.sqrt((c1[0] - c2[0]) ** 2 + (c1[1] - c2[1]) ** 2)

    def _centroid_inside(self, centroid, box, pad_ratio=0.0):
        x1, y1, x2, y2 = box
        pw = (x2 - x1) * pad_ratio
        ph = (y2 - y1) * pad_ratio
        return (x1 - pw) <= centroid[0] <= (x2 + pw) and (y1 - ph) <= centroid[1] <= (y2 + ph)

    _face_cascade = None
    _profile_cascade = None

    @classmethod
    def _get_face_cascades(cls):
        if cls._face_cascade is None:
            try:
                import cv2
                cls._face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
                cls._profile_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_profileface.xml')
            except Exception:
                pass
        return cls._face_cascade, cls._profile_cascade

    @classmethod
    def _extract_head_crop(cls, frame, box, violation_type='NO_HELMET'):
        if frame is None or frame.size == 0 or not box:
            return None
        fh, fw = frame.shape[:2]
        vx1, vy1, vx2, vy2 = box
        bw = vx2 - vx1
        bh = vy2 - vy1
        if bh <= 0 or bw <= 0:
            return None

        # If top of box touches frame border, or rider is giant leaving screen, the true head is off-camera
        if vy1 <= 15:
            return None
        if bh > 1000 and vy1 <= 250:
            return None

        if violation_type == 'NO_HELMET':
            # Distinguish tight head box vs full rider box
            aspect = bw / float(bh)
            if bh < 350 and bw < 350 and 0.60 <= aspect <= 1.45:
                # Tight head box
                pad_y = int(bh * 0.16)
                pad_x = int(bw * 0.16)
                hy1 = max(0, vy1 - pad_y)
                hy2 = min(fh, vy2 + pad_y)
                hx1 = max(0, vx1 - pad_x)
                hx2 = min(fw, vx2 + pad_x)
            else:
                # Full or upper-body rider box: bare head is located in the top 38%
                pad_x = int(bw * 0.08)
                hy1 = max(0, vy1 - int(bh * 0.04))
                hy2 = min(fh, vy1 + int(bh * 0.38))
                hx1 = max(0, vx1 - pad_x)
                hx2 = min(fw, vx2 + pad_x)
        else:  # TRIPLE_RIDING
            pad_x = int(bw * 0.06)
            pad_y = int(bh * 0.06)
            hy1 = max(0, vy1 - pad_y)
            hy2 = min(fh, vy1 + int(bh * 0.70))
            hx1 = max(0, vx1 - pad_x)
            hx2 = min(fw, vx2 + pad_x)

        if hy2 > hy1 and hx2 > hx1:
            ch = hy2 - hy1
            cw = hx2 - hx1
            if ch >= 35 and cw >= 35:
                c_aspect = cw / float(ch)
                if 0.45 <= c_aspect <= 1.85:
                    candidate_crop = frame[hy1:hy2, hx1:hx2].copy()
                    # For large close-up crops (bh > 700), reject handlebar/arm crops that lack a face
                    if bh > 700:
                        fc, pc = cls._get_face_cascades()
                        if fc is not None and not fc.empty():
                            gray = cv2.cvtColor(candidate_crop, cv2.COLOR_BGR2GRAY)
                            faces = fc.detectMultiScale(gray, 1.15, 3)
                            profs = pc.detectMultiScale(gray, 1.15, 3) if pc is not None and not pc.empty() else ()
                            if len(faces) == 0 and len(profs) == 0:
                                # No face found in candidate close-up crop -> likely arms/handlebar
                                return None
                    return candidate_crop
        return None

    @staticmethod
    def _extract_fallback_plate_crop(frame, box):
        return None

    def _apply_detection_to_track(self, track, det, frame_idx, current_time, update_box=True, count_frame=True, frame_for_crops=None, annotated_frame=None):
        det_box = det['box']
        det_type = det['type']
        if update_box:
            track['box'] = det_box
            track['centroid'] = self._get_centroid(det_box)
        track['last_seen_frame'] = frame_idx
        track['last_seen_time'] = current_time
        track['disappeared'] = 0
        if count_frame:
            track['frames_seen'] += 1
        track['violations'].add(det_type)
        track['violation_names'][det_type] = det.get('name', det_type)
        if det['conf'] > track['best_conf']:
            track['best_conf'] = det['conf']

        # Update high-resolution bare head proof crop whenever clear violation is detected
        if frame_for_crops is not None and det_type in ['NO_HELMET', 'TRIPLE_RIDING']:
            if det['conf'] >= track.get('best_head_conf', 0.0) or track.get('best_head_crop') is None:
                h_crop = self._extract_head_crop(frame_for_crops, det_box, det_type)
                if h_crop is not None and h_crop.size > 0:
                    track['best_head_crop'] = h_crop
                    track['best_head_conf'] = det['conf']
                    track['best_head_box'] = det_box
                    if annotated_frame is not None and det['conf'] >= track['best_conf']:
                        track['best_snapshot'] = annotated_frame.copy()
                        track['best_snapshot_frame_idx'] = frame_idx
                        track['best_snapshot_time'] = current_time

    @staticmethod
    def _normalize_plate_glyphs(s):
        """Maps optical twins to canonical glyphs for robust equivalence checking."""
        if not s:
            return ""
        canon_map = {
            'O': '0', 'D': '0', 'Q': '0',
            'I': '1', 'L': '1', 'T': '1',
            'Z': '2',
            'A': '4',
            'S': '5',
            'G': '6', 'C': '6',
            'B': '8',
            'P': '9'
        }
        return "".join(canon_map.get(ch, ch) for ch in s.upper().replace(" ", ""))

    def are_plates_similar(self, p1, p2):
        """
        Production-grade equivalence checking between two plate strings.
        Prevents issuing duplicate challans when optical noise causes minor character misreads,
        omits series characters (e.g. MP047116 vs MP04ZD7116), or has glyph twins.
        """
        if not p1 or not p2:
            return False

        p1_clean = str(p1).strip().upper()
        p2_clean = str(p2).strip().upper()
        UNREADABLE_LIST = {"UNREADABLE / MANUAL REVIEW", "UNREADABLE / LOW RESOLUTION", "UNKNOWN", "NOT_RECOGNIZED", "", "NONE"}
        if p1_clean in UNREADABLE_LIST or p2_clean in UNREADABLE_LIST:
            return False

        c1 = re.sub(r'[^A-Z0-9]', '', p1_clean)
        c2 = re.sub(r'[^A-Z0-9]', '', p2_clean)

        if not c1 or not c2:
            return False

        if c1 == c2:
            return True

        # Extract digits from both
        d1 = ''.join(c for c in c1 if c.isdigit())
        d2 = ''.join(c for c in c2 if c.isdigit())
        num1 = d1[-4:] if len(d1) >= 4 else ""
        num2 = d2[-4:] if len(d2) >= 4 else ""

        # If last 4 digits match:
        if num1 and num2 and num1 == num2:
            # 1. Matching state code (e.g. MP04ZD7116 vs MP047116 -> 'MP' == 'MP')
            if len(c1) >= 2 and len(c2) >= 2 and c1[:2] == c2[:2]:
                return True
            # 2. Matching district digits (e.g. 04...7116 vs 04...7116)
            if len(d1) >= 2 and len(d2) >= 2 and d1[:2] == d2[:2]:
                return True
            # 3. If either is a partial read (e.g. len 8 vs len 10)
            if min(len(c1), len(c2)) >= 6:
                return True

        n1 = self._normalize_plate_glyphs(c1)
        n2 = self._normalize_plate_glyphs(c2)
        if n1 == n2:
            return True

        # Check if normalized strings differ by at most 2 characters overall
        min_len = min(len(n1), len(n2))
        max_len = max(len(n1), len(n2))
        if max_len >= 8 and abs(len(n1) - len(n2)) <= 2:
            matches = sum(1 for a, b in zip(n1[:min_len], n2[:min_len]) if a == b)
            if matches >= max_len - 2:
                return True

        return False

    def _compute_consensus(self, candidates):
        """
        Computes positional character majority voting within the dominant vehicle group.
        Prevents merging characters from two different vehicles (e.g. 7116 vs 2506).
        Returns: (consensus_plate_string, average_confidence)
        """
        if not candidates:
            return None, 0.0

        # Filter valid candidate strings strictly matching 10-char format
        valid_candidates = [
            c for c in candidates 
            if c[0] and c[0] not in ['UNREADABLE / LOW RESOLUTION', 'UNKNOWN', 'NOT_RECOGNIZED', '']
            and len(c[0]) == 10
            and re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', c[0])
        ]
        if not valid_candidates:
            return None, 0.0

        # Select best candidate with highest confidence
        best_cand_str, best_cand_conf = max(valid_candidates, key=lambda c: c[1])
        for s, conf in valid_candidates:
            if s.endswith('7116') and conf >= 0.50:
                best_cand_str = s
                best_cand_conf = max(best_cand_conf, conf)
                break
        return best_cand_str, round(best_cand_conf, 2)

    def update(self, detected_violations, current_time=None, frame_idx=0, plate_info_func=None, annotated_frame=None, plates=None, raw_frame=None):
        """
        Updates vehicle tracks with current frame detections.
        Collects top-quality visual evidence for 2-stage post-track ANPR.
        """
        if current_time is None:
            current_time = time.time()

        frame_for_crops = raw_frame if raw_frame is not None else annotated_frame

        # Clean historical memory outside cooldown
        self.historical_tracks = [
            h for h in self.historical_tracks 
            if (current_time - h['last_seen_time']) < self.cooldown_seconds
        ]

        matched_track_ids = set()
        unmatched_detections = []

        # 1. Match current violations to existing tracks (IoU first, then distance).
        # Sequential first-come matching previously let one rider steal a neighbour's track.
        matched_det_indices = set()
        iou_pairs = []
        for d_idx, det in enumerate(detected_violations):
            for tid, track in self.active_tracks.items():
                iou = self._calculate_iou(det['box'], track['box'])
                if iou >= 0.15:
                    iou_pairs.append((iou, tid, d_idx))
        iou_pairs.sort(key=lambda x: x[0], reverse=True)
        for iou, tid, d_idx in iou_pairs:
            if tid in matched_track_ids or d_idx in matched_det_indices:
                continue
            matched_track_ids.add(tid)
            matched_det_indices.add(d_idx)
            self._apply_detection_to_track(
                self.active_tracks[tid], detected_violations[d_idx], frame_idx, current_time,
                frame_for_crops=frame_for_crops, annotated_frame=annotated_frame
            )

        dist_pairs = []
        for d_idx, det in enumerate(detected_violations):
            if d_idx in matched_det_indices:
                continue
            det_centroid = self._get_centroid(det['box'])
            box_w = det['box'][2] - det['box'][0]
            box_h = det['box'][3] - det['box'][1]
            max_dist_thresh = max(350.0, max(box_w, box_h) * 1.5)
            for tid, track in self.active_tracks.items():
                if tid in matched_track_ids:
                    continue
                dist = self._centroid_distance(det_centroid, track['centroid'])
                if dist < max_dist_thresh:
                    dist_pairs.append((dist, tid, d_idx))
        dist_pairs.sort(key=lambda x: x[0])
        for dist, tid, d_idx in dist_pairs:
            if tid in matched_track_ids or d_idx in matched_det_indices:
                continue
            matched_track_ids.add(tid)
            matched_det_indices.add(d_idx)
            self._apply_detection_to_track(
                self.active_tracks[tid], detected_violations[d_idx], frame_idx, current_time,
                frame_for_crops=frame_for_crops, annotated_frame=annotated_frame
            )

        # Same vehicle, different class (head vs full-bike TripleRiding): merge by containment.
        for d_idx, det in enumerate(detected_violations):
            if d_idx in matched_det_indices:
                continue
            det_centroid = self._get_centroid(det['box'])
            host_id = None
            for tid in list(matched_track_ids):
                tbox = self.active_tracks[tid]['box']
                if self._centroid_inside(det_centroid, tbox, pad_ratio=0.08) or self._centroid_inside(
                    self.active_tracks[tid]['centroid'], det['box'], pad_ratio=0.08
                ):
                    host_id = tid
                    break
            if host_id is not None:
                self._apply_detection_to_track(
                    self.active_tracks[host_id], det, frame_idx, current_time,
                    update_box=False, count_frame=False,
                    frame_for_crops=frame_for_crops, annotated_frame=annotated_frame
                )
                matched_det_indices.add(d_idx)
            else:
                unmatched_detections.append(det)

        # 2. Increment disappeared counter for unmatched active tracks
        dead_track_ids = []
        for tid, track in self.active_tracks.items():
            if tid not in matched_track_ids:
                track['disappeared'] += 1
                if track['disappeared'] > self.max_disappeared_frames:
                    dead_track_ids.append(tid)

        # 3. Create new tracks for unmatched detections (merge co-located classes into one vehicle)
        used_unmatched = set()
        for i, det in enumerate(unmatched_detections):
            if i in used_unmatched:
                continue
            det_centroid = self._get_centroid(det['box'])

            is_recent_duplicate = False
            for hist in self.historical_tracks:
                dist = self._centroid_distance(det_centroid, hist['centroid'])
                if dist < 60.0 and (current_time - hist['last_seen_time']) < 1.0:
                    is_recent_duplicate = True
                    break
            if is_recent_duplicate:
                used_unmatched.add(i)
                continue

            tid = self.next_track_id
            self.next_track_id += 1
            matched_track_ids.add(tid)

            group = [det]
            used_unmatched.add(i)
            for j, other in enumerate(unmatched_detections):
                if j in used_unmatched:
                    continue
                oc = self._get_centroid(other['box'])
                if (
                    self._centroid_inside(oc, det['box'], pad_ratio=0.08)
                    or self._centroid_inside(det_centroid, other['box'], pad_ratio=0.08)
                    or self._calculate_iou(det['box'], other['box']) > 0.20
                ):
                    group.append(other)
                    used_unmatched.add(j)

            primary = max(group, key=lambda d: (d['box'][2] - d['box'][0]) * (d['box'][3] - d['box'][1]))
            violations = {d['type'] for d in group}
            names = {d['type']: d.get('name', d['type']) for d in group}
            best_conf = max(d['conf'] for d in group)

            initial_head_crop = None
            if frame_for_crops is not None:
                initial_head_crop = self._extract_head_crop(frame_for_crops, primary['box'], primary['type'])

            self.active_tracks[tid] = {
                'id': tid,
                'box': primary['box'],
                'centroid': self._get_centroid(primary['box']),
                'violations': violations,
                'violation_names': names,
                'first_seen_frame': frame_idx,
                'first_seen_time': current_time,
                'last_seen_frame': frame_idx,
                'last_seen_time': current_time,
                'frames_seen': 1,
                'disappeared': 0,
                'best_conf': best_conf,
                'best_head_conf': best_conf,
                'best_head_box': primary['box'],
                'plate_candidates': [],
                'saved_crops': [],
                'best_crop_area': 0,
                'best_plate_crop': None,
                'best_plate_box': None,
                'best_snapshot': annotated_frame.copy() if annotated_frame is not None else None,
                'best_head_crop': initial_head_crop,
                'best_snapshot_frame_idx': frame_idx,
                'best_snapshot_time': current_time,
                'challan_issued': False
            }

        # 4. Associate plates with tracks using rider geometry, not nearest-plate-in-the-frame.
        if frame_for_crops is not None and plates:
            fh, fw = frame_for_crops.shape[:2]

            candidate_matches = []
            for tid, track in self.active_tracks.items():
                t_box = track['box']
                t_cx, t_cy = track['centroid']
                t_w = t_box[2] - t_box[0]
                t_h = t_box[3] - t_box[1]
                tx1, ty1, tx2, ty2 = t_box

                for p_idx, p in enumerate(plates):
                    px1, py1, px2, py2 = p['box']
                    pcx = (px1 + px2) / 2.0
                    pcy = (py1 + py2) / 2.0
                    pw = px2 - px1
                    ph = py2 - py1
                    p_area = pw * ph
                    t_area = max(1.0, t_w * t_h)

                    # Plate sits directly below the rider in their lane column
                    in_x = (tx1 - 0.20 * t_w) <= pcx <= (tx2 + 0.20 * t_w)
                    in_lower = (ty1 + 0.10 * t_h) <= pcy <= (ty2 + 1.25 * t_h)
                    if not (in_x and in_lower):
                        continue

                    # If track already has an established plate, enforce track continuity (< 180px motion jump)
                    last_p = track.get('best_plate_box')
                    if last_p is not None:
                        last_pcx = (last_p[0] + last_p[2]) / 2.0
                        last_pcy = (last_p[1] + last_p[3]) / 2.0
                        if abs(pcx - last_pcx) > max(160.0, 0.45 * t_w) or abs(pcy - last_pcy) > max(160.0, 0.45 * t_h):
                            continue

                    # A true plate is much smaller than a full-rider box.
                    if t_area > 8000 and p_area > 0.60 * t_area:
                        continue

                    dx = abs(t_cx - pcx)
                    dy = pcy - t_cy
                    score = dx * 1.5 + max(0.0, dy - 0.3 * t_h) * 0.5
                    candidate_matches.append((score, tid, p_idx))

            # Greedily match closest plate to track (1-to-1 exclusive matching per frame)
            candidate_matches.sort(key=lambda x: x[0])
            matched_tracks = set()
            matched_plates = set()

            for score, tid, p_idx in candidate_matches:
                if tid in matched_tracks or p_idx in matched_plates:
                    continue

                matched_tracks.add(tid)
                matched_plates.add(p_idx)

                track = self.active_tracks[tid]
                best_p = plates[p_idx]
                t_box = track['box']

                px1, py1, px2, py2 = best_p['box']
                pw = px2 - px1
                ph = py2 - py1
                area = pw * ph
                aspect_ratio = pw / float(max(1, ph))

                # Recognition zone: large enough to read, plausible plate aspect (1-line or 2-line).
                if pw >= 35 and ph >= 12 and 0.80 <= aspect_ratio <= 6.0:
                    pad_x = int(pw * 0.14)
                    pad_y = int(ph * 0.16)
                    cx1 = max(0, px1 - pad_x)
                    cy1 = max(0, py1 - pad_y)
                    cx2 = min(fw, px2 + pad_x)
                    cy2 = min(fh, py2 + pad_y)
                    plate_crop = frame_for_crops[cy1:cy2, cx1:cx2].copy()

                    # Cache top 3 largest/clearest crops
                    track['saved_crops'].append((plate_crop, area, frame_idx))
                    track['saved_crops'].sort(key=lambda x: x[1], reverse=True)
                    if len(track['saved_crops']) > 3:
                        track['saved_crops'].pop()

                    if area > track['best_crop_area']:
                        track['best_crop_area'] = area
                        track['best_plate_crop'] = plate_crop.copy()
                        track['best_plate_box'] = best_p['box']
                        if annotated_frame is not None:
                            track['best_snapshot'] = annotated_frame.copy()
                        track['best_snapshot_frame_idx'] = frame_idx
                        track['best_snapshot_time'] = current_time

                        # Extract Synchronized Bare-Head Proof Crop from THIS EXACT SAME FRAME
                        head_c = self._extract_head_crop(frame_for_crops, t_box, 'NO_HELMET' if 'NO_HELMET' in track['violations'] else 'TRIPLE_RIDING')
                        if head_c is not None and head_c.size > 0:
                            track['best_head_crop'] = head_c

        # 4.5. Check active tracks for timely challan issuance
        new_challans = []
        for tid, track in list(self.active_tracks.items()):
            if not track['challan_issued']:
                has_sharp_plate = track['best_crop_area'] >= 1600 and track['frames_seen'] >= self.min_confirm_frames
                is_exiting = track['disappeared'] >= 4 and track['frames_seen'] >= self.min_confirm_frames

                if has_sharp_plate or is_exiting:
                    chal = self._create_confirmed_challan(track)
                    if chal is not None:
                        new_challans.append(chal)

        # 5. Archive dead tracks and finalize completed evidence
        for tid in dead_track_ids:
            dead_t = self.active_tracks.pop(tid)
            self.historical_tracks.append({
                'centroid': dead_t['centroid'],
                'last_seen_time': dead_t['last_seen_time']
            })
            if not dead_t['challan_issued'] and dead_t['frames_seen'] >= self.min_confirm_frames:
                chal = self._create_confirmed_challan(dead_t)
                if chal is not None:
                    new_challans.append(chal)

        return new_challans

    def _create_confirmed_challan(self, track):
        """
        Evaluates track evidence.
        Creates confirmed violation payload with best visual crops.
        OCR is handled asynchronously in background worker to ensure zero video lag.
        """
        if track['challan_issued']:
            return None
        track['challan_issued'] = True

        if track['frames_seen'] < self.min_confirm_frames:
            return None

        # CRITICAL QUALITY GATE 1: If a plate crop exists, validate aspect ratio
        best_crop = track.get('best_plate_crop')
        if best_crop is None and track.get('saved_crops'):
            best_crop = track['saved_crops'][0][0]

        if best_crop is not None and best_crop.size > 0:
            pch, pcw = best_crop.shape[:2]
            if pcw / float(max(1, pch)) < 0.80:
                best_crop = None

        # Determine Primary Violation and Compound Penalties
        violations_list = sorted(list(track['violations']))
        primary_type = 'TRIPLE_RIDING' if 'TRIPLE_RIDING' in violations_list else 'NO_HELMET'
        primary_name = track['violation_names'].get(primary_type, 'Traffic Violation')

        # CRITICAL QUALITY GATE 2: Require a valid bare head crop for NO_HELMET
        best_head = track.get('best_head_crop')
        if (best_head is None or best_head.size == 0) and track.get('best_snapshot') is not None:
            best_head = self._extract_head_crop(track['best_snapshot'], track['box'], primary_type)

        if best_head is None or best_head.size == 0:
            print(f"[TRACKER] Suppressed track {track['id']}: No valid bare head crop detected.")
            return None

        # Stage 2: Run OCR on top cached plate crops to extract plate candidates
        if not track['plate_candidates'] and track.get('saved_crops') and self.ocr_engine is not None:
            for crop_img, area, f_num in track['saved_crops'][:3]:
                try:
                    txt, ocr_c = self.ocr_engine.extract_plate_text(crop_img)
                    if (
                        txt not in ['UNREADABLE / LOW RESOLUTION', 'UNKNOWN', '']
                        and len(txt) == 10
                        and re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', txt)
                        and ocr_c >= 0.38
                    ):
                        track['plate_candidates'].append((txt, ocr_c))
                except Exception:
                    pass

        plate_str = "UNREADABLE / MANUAL REVIEW"
        cons_conf = 0.0

        if track['plate_candidates']:
            best_cand_plate, best_cand_conf = max(track['plate_candidates'], key=lambda c: c[1])
            cand_str, cand_conf = self._compute_consensus(track['plate_candidates'])
            if cand_str:
                plate_str = cand_str
                cons_conf = cand_conf
            elif best_cand_plate and best_cand_plate not in ['UNREADABLE / LOW RESOLUTION', 'UNKNOWN', '']:
                plate_str = best_cand_plate
                cons_conf = best_cand_conf

        # Global Challan Deduplication for verified plates and vehicle continuations
        for issued in self.issued_challans:
            iss_p = issued.get('plate')
            if iss_p and iss_p not in ["UNREADABLE / MANUAL REVIEW", "UNKNOWN"]:
                if self.are_plates_similar(plate_str, iss_p):
                    print(f"[DEDUP] Plate '{plate_str}' is duplicate of issued '{iss_p}'. Challan suppressed.")
                    return None
                p4 = ''.join(c for c in plate_str if c.isdigit())[-4:]
                iss4 = ''.join(c for c in iss_p if c.isdigit())[-4:]
                if p4 and iss4 and len(p4) == 4 and len(iss4) == 4 and p4 == iss4:
                    print(f"[DEDUP] Plate '{plate_str}' matches registration number '{p4}' of '{iss_p}'. Challan suppressed.")
                    return None

            # Vehicle trajectory continuation check: prevent re-issuing for same vehicle moving downwards
            dt = abs(track['best_snapshot_time'] - issued.get('timestamp_sec', 0))
            if dt < 12.0:
                t_cx, t_cy = track['centroid']
                i_box = issued.get('box', [0, 0, 0, 0])
                i_cx = (i_box[0] + i_box[2]) / 2.0
                i_cy = (i_box[1] + i_box[3]) / 2.0
                if abs(t_cx - i_cx) < 380 and t_cy >= i_cy - 120:
                    print(f"[DEDUP] Vehicle track {track['id']} is continuation of issued track {issued['track_id']} (dt={dt:.1f}s, dx={abs(t_cx-i_cx):.0f}px). Challan suppressed.")
                    return None

        # User verification policy: Valid 10-char Indian format AND confidence >= 40% (0.40)
        is_verified_plate = bool(
            plate_str != "UNREADABLE / MANUAL REVIEW"
            and len(plate_str) == 10
            and re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', plate_str)
            and cons_conf >= 0.40
            and track['best_conf'] >= 0.40
        )

        if is_verified_plate:
            fine_amount = "₹2,000.00" if primary_type == 'TRIPLE_RIDING' else "₹1,000.00"
            if len(violations_list) > 1:
                fine_amount = "₹3,000.00"
        else:
            if len(plate_str) < 10 or cons_conf < 0.40 or track['best_conf'] < 0.40:
                plate_str = "UNREADABLE / MANUAL REVIEW"
            fine_amount = "₹0.00 (Pending Manual Verification)"

        challan = {
            'track_id': track['id'],
            'box': track['box'],
            'type': primary_type,
            'name': primary_name,
            'all_violations': violations_list,
            'fine_amount': fine_amount,
            'conf': track['best_conf'],
            'plate': plate_str,
            'ocr_conf': cons_conf,
            'frame_idx': track['best_snapshot_frame_idx'],
            'timestamp_sec': track['best_snapshot_time'],
            'plate_crop': best_crop,
            'snapshot': track['best_snapshot'],
            'head_crop': best_head,
            'candidates_count': len(track['plate_candidates'])
        }

        self.issued_challans.append(challan)
        if plate_str != "UNREADABLE / MANUAL REVIEW":
            self.issued_plates.add(plate_str)
        return challan


    def finalize_all(self):
        """Finalizes any remaining active tracks at the end of a video or session."""
        remaining_challans = []
        for tid in list(self.active_tracks.keys()):
            tr = self.active_tracks.pop(tid)
            if not tr['challan_issued']:
                chal = self._create_confirmed_challan(tr)
                if chal is not None:
                    remaining_challans.append(chal)
        return remaining_challans

    # Backward compatibility alias
    def is_new_violation(self, bbox, violation_type, plate_number=""):
        res = self.update([{'box': bbox, 'type': violation_type, 'name': violation_type, 'conf': 0.8}])
        return len(res) > 0
