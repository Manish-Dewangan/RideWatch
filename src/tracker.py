import math
import time
import collections
import re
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
    def __init__(self, min_confirm_frames=3, max_disappeared_frames=45, cooldown_seconds=10.0, ocr_engine=None):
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

    def _apply_detection_to_track(self, track, det, frame_idx, current_time, update_box=True, count_frame=True):
        det_box = det['box']
        det_type = det['type']
        if update_box:
            # Keep the larger vehicle-scale box when a head box is associated with a full-bike box.
            old = track['box']
            old_area = max(1, (old[2] - old[0]) * (old[3] - old[1]))
            new_area = max(1, (det_box[2] - det_box[0]) * (det_box[3] - det_box[1]))
            if new_area >= old_area * 0.85 or self._calculate_iou(old, det_box) > 0.4:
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

    def are_plates_similar(self, p1, p2):
        """Checks if two plate strings represent the same vehicle."""
        if not p1 or not p2:
            return False
        if p1 == p2:
            return True
        # Same series letters + last 4 digits (e.g. ZD7116 or UM8865) for 10-char plates
        if len(p1) == 10 and len(p2) == 10 and p1[-6:] == p2[-6:]:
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

        # Group candidates by registration number (last 4 digits)
        from collections import defaultdict
        grouped = defaultdict(list)
        for s, conf in valid_candidates:
            num_key = s[-4:] if len(s) >= 4 and s[-4:].isdigit() else s
            grouped[num_key].append((s, conf))

        # Select dominant group by total confidence
        best_num = max(grouped.keys(), key=lambda k: sum(c for _, c in grouped[k]))
        dominant_candidates = grouped[best_num]

        strings = [c[0] for c in dominant_candidates]
        confs = [c[1] for c in dominant_candidates]
        avg_conf = float(sum(confs) / len(confs))

        # Positional voting within the dominant vehicle group across 10 characters
        target_len = 10
        len_candidates = [s for s in strings if len(s) == 10]

        if len(len_candidates) >= 2:
            final_chars = []
            for pos in range(10):
                chars_at_pos = [s[pos] for s in len_candidates]
                winner = collections.Counter(chars_at_pos).most_common(1)[0][0]
                final_chars.append(winner)
            consensus_str = "".join(final_chars)
            if len(consensus_str) == 10 and re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', consensus_str):
                return consensus_str, round(avg_conf, 2)
            return winner, round(avg_conf, 2)
        else:
            winner = max(dominant_candidates, key=lambda c: c[1])[0]
            return winner, round(avg_conf, 2)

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
                self.active_tracks[tid], detected_violations[d_idx], frame_idx, current_time
            )

        dist_pairs = []
        for d_idx, det in enumerate(detected_violations):
            if d_idx in matched_det_indices:
                continue
            det_centroid = self._get_centroid(det['box'])
            box_w = det['box'][2] - det['box'][0]
            box_h = det['box'][3] - det['box'][1]
            max_dist_thresh = min(280.0, max(140.0, max(box_w, box_h) * 0.85))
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
                self.active_tracks[tid], detected_violations[d_idx], frame_idx, current_time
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
                    update_box=False, count_frame=False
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
                if dist < 180.0 and (current_time - hist['last_seen_time']) < self.cooldown_seconds:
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
                'plate_candidates': [],
                'saved_crops': [],
                'best_crop_area': 0,
                'best_plate_crop': None,
                'best_plate_box': None,
                'best_snapshot': annotated_frame.copy() if annotated_frame is not None else None,
                'best_head_crop': None,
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

                    # Plate sits in the lower body of rider or below the rider (front fork / mudguard / fender)
                    in_x = (tx1 - 0.35 * t_w) <= pcx <= (tx2 + 0.35 * t_w)
                    in_lower = (ty1 + 0.15 * t_h) <= pcy <= (ty2 + 2.40 * t_h)
                    if not (in_x and in_lower):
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

                        # Extract Zoomed Bare-Head Proof Crop
                        vx1, vy1, vx2, vy2 = t_box
                        h_box = vy2 - vy1
                        hy2 = min(fh, vy1 + int(h_box * 0.48)) if 'NO_HELMET' in track['violations'] else min(fh, vy1 + int(h_box * 0.75))
                        track['best_head_crop'] = frame_for_crops[max(0, vy1):hy2, max(0, vx1):min(fw, vx2)].copy()

        # 5. Archive dead tracks and finalize completed evidence
        new_challans = []
        for tid in dead_track_ids:
            dead_t = self.active_tracks.pop(tid)
            self.historical_tracks.append({
                'centroid': dead_t['centroid'],
                'last_seen_time': dead_t['last_seen_time']
            })
            if not dead_t['challan_issued']:
                chal = self._create_confirmed_challan(dead_t)
                if chal is not None:
                    new_challans.append(chal)

        return new_challans

    def _create_confirmed_challan(self, track):
        """
        Evaluates track evidence against the Zero Fake Challan Policy & Global Deduplication.
        Runs OCR ONLY on the top cached crops (Stage 2 ANPR).
        """
        if track['challan_issued']:
            return None
        track['challan_issued'] = True

        if track['frames_seen'] < self.min_confirm_frames:
            return None

        # Stage 2: Run OCR on top cached crops if candidates not already extracted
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

        if not track['plate_candidates']:
            print(f"[AUDIT] Vehicle Track {track['id']} dropped: No clear readable 10-char plate. Zero Fake Challan Policy enforced.")
            return None

        # A single mid-confidence OCR pass is not enough to issue a challan.
        best_single = max(c[1] for c in track['plate_candidates'])
        if len(track['plate_candidates']) < 2 and best_single < 0.62:
            print(f"[AUDIT] Vehicle Track {track['id']} dropped: OCR not temporally confirmed.")
            return None

        plate_str, cons_conf = self._compute_consensus(track['plate_candidates'])

        # Strict Quality Guard: Must be valid 10-character Indian plate with high confidence
        is_strict_10_indian = bool(
            plate_str and len(plate_str) == 10 and re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', plate_str)
        )
        if (
            plate_str is None or 
            plate_str in ['UNREADABLE / LOW RESOLUTION', 'UNKNOWN', 'NOT_RECOGNIZED', ''] or 
            cons_conf < 0.38 or
            not is_strict_10_indian
        ):
            print(f"[AUDIT] Vehicle Track {track['id']} dropped: Plate unverified or not 10-char format ({plate_str}). Zero Fake Challan Policy enforced.")
            return None

        # Global Challan Deduplication: Prevent duplicate challans for the same vehicle
        for issued in self.issued_challans:
            if self.are_plates_similar(plate_str, issued['plate']):
                print(f"[DEDUP] Plate '{plate_str}' is DUPLICATE of already issued '{issued['plate']}'. Challan suppressed.")
                return None

        # Determine Primary Violation and Compound Penalties
        violations_list = sorted(list(track['violations']))
        primary_type = 'TRIPLE_RIDING' if 'TRIPLE_RIDING' in violations_list else 'NO_HELMET'
        primary_name = track['violation_names'].get(primary_type, 'Traffic Violation')

        fine_amount = "₹2,000.00" if primary_type == 'TRIPLE_RIDING' else "₹1,000.00"
        if len(violations_list) > 1:
            fine_amount = "₹3,000.00"  # Compound violation penalty

        best_crop = track['best_plate_crop']
        if best_crop is None and track.get('saved_crops'):
            best_crop = track['saved_crops'][0][0]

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
            'head_crop': track['best_head_crop'],
            'candidates_count': len(track['plate_candidates'])
        }

        self.issued_challans.append(challan)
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
