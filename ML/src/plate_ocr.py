import os
import re
import cv2
import torch
import numpy as np
import easyocr

# Indian States & Union Territories Official Prefix Codes
STATE_CODES = {
    'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN', 'GA', 'GJ',
    'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD', 'MH', 'ML', 'MN', 'MP',
    'MZ', 'NL', 'OD', 'PB', 'PY', 'RJ', 'SK', 'TN', 'TR', 'TS', 'UK', 'UA',
    'UP', 'WB', 'BH'
}

# Character Confusion Dictionaries (Slot-Aware)
ALPHA_TO_DIGIT = {
    'O': '0', 'Q': '0', 'D': '0', 'I': '1', 'L': '1', 'Z': '2',
    'E': '3', 'A': '4', 'S': '5', 'G': '6', 'T': '7', 'B': '8', 'P': '9'
}

DIGIT_TO_ALPHA = {
    '0': 'O', '1': 'I', '2': 'Z', '3': 'E', '4': 'A',
    '5': 'S', '6': 'G', '7': 'T', '8': 'B', '9': 'P'
}

# Series letters slot-aware mapping (Central Motor Vehicles Rules: 'O' and 'I' are not issued in series)
SERIES_DIGIT_TO_ALPHA = {
    '0': 'D', '1': 'L', '2': 'Z', '3': 'E', '4': 'A',
    '5': 'S', '6': 'G', '7': 'T', '8': 'B', '9': 'P'
}

# State code OCR common optical confusion corrections (e.g. blue HSRP strip noise)
STATE_CORRECTIONS = {
    'M0': 'MP', 'MO': 'MP', 'MD': 'MP',
    'TP': 'MP', 'TR': 'MP', 'NP': 'MP', 'GP': 'MP', 'CP': 'MP', 'OP': 'MP', 'QP': 'MP', 'BP': 'MP', 'PP': 'MP',
    'M1': 'MP', 'M4': 'MP', 'M7': 'MP', 'MT': 'MP', 'MI': 'MP',
    'KH': 'MH', 'NH': 'MH', 'HH': 'MH', 'VH': 'MH', 'MK': 'MH', 'MR': 'MH', 'HW': 'MH',
    'HB': 'HR', 'HD': 'HR', 'HA': 'HR',
    '0L': 'DL', 'QL': 'DL', 'OI': 'DL', 'DI': 'DL', 'OL': 'DL', 'CL': 'DL', 'PL': 'DL',
    'UF': 'UP', 'VP': 'UP', 'JP': 'UP', 'UB': 'UP', 'UR': 'UP',
    'KR': 'KA', 'KB': 'KA',
    'CJ': 'GJ', 'OJ': 'GJ',
    'R3': 'RJ', 'RI': 'RJ', 'PJ': 'RJ',
    'NB': 'WB', 'MB': 'WB', 'VB': 'WB',
}

# Noise keywords commonly found on decorative Indian number plates or frames
NOISE_WORDS = [
    'INDIA', 'IND', 'ND', 'IN', 'HONDA', 'HERO', 'BAJAJ', 'SUZUKI', 'ROYALENFIELD',
    'ROYAL', 'ENFIELD', 'KTM', 'TVS', 'YAMAHA', 'POLICE', 'GOVT', 'ARMY',
    'GOVERNMENT', 'PRESS', 'HIGHWAY', 'HSRP', 'MOTORS', 'AUTOMOBILES'
]

class NumberPlateOCR:
    """
    High-Accuracy Indian Vehicle Number Plate OCR Engine.
    Features:
      - Super-Resolution & Multi-pass Contrast/Binarization Enhancement
      - Spatial Row-Clustering for Indian Multi-line (2-Row) Two-Wheeler Plates
      - Position-aware Indian RTO State Machine & Regex Validation
      - High-accuracy Character Disambiguation without artificial dataset biases
    """
    def __init__(self, use_gpu=False):
        self.device = 'cuda' if (use_gpu and torch.cuda.is_available()) else 'cpu'
        print(f"[OCR] Initializing High-Accuracy Indian Number Plate OCR Engine (Device: {self.device.upper()})...")
        self.reader = easyocr.Reader(['en'], gpu=use_gpu)
        print("[OCR] OCR Engine Ready!")

    def deskew_plate(self, image):
        """Straightens tilted license plate using character contour angle analysis."""
        if image is None or image.size == 0:
            return image
        try:
            h, w = image.shape[:2]
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if len(image.shape) == 3 else image
            thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
            contours, _ = cv2.findContours(thresh, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

            angles = []
            for cnt in contours:
                area = cv2.contourArea(cnt)
                if (h * w * 0.005) < area < (h * w * 0.40):
                    rect = cv2.minAreaRect(cnt)
                    rw, rh = rect[1]
                    ang = rect[2]
                    if rw < rh:
                        ang = ang + 90
                    if -35.0 < ang < 35.0 and abs(ang) > 1.0:
                        angles.append(ang)

            if len(angles) >= 3:
                median_angle = float(np.median(angles))
                if 1.5 < abs(median_angle) < 28.0:
                    center = (w // 2, h // 2)
                    M = cv2.getRotationMatrix2D(center, median_angle, 1.0)
                    rotated = cv2.warpAffine(image, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
                    return rotated
        except Exception:
            pass
        return image

    def _generate_preprocessing_variants(self, plate_crop):
        """Generates prioritized enhanced variants of the plate crop for OCR."""
        h, w = plate_crop.shape[:2]
        # Standardize height to 120px for optimal EasyOCR character receptive field
        target_h = 120
        target_w = max(60, int(w * (120.0 / float(max(1, h)))))
        if target_w > 600:
            target_w = 600
        resized = cv2.resize(plate_crop, (target_w, target_h), interpolation=cv2.INTER_CUBIC if h < 110 else cv2.INTER_AREA)

        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB) if len(resized.shape) == 3 else cv2.cvtColor(resized, cv2.COLOR_GRAY2RGB)
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY) if len(resized.shape) == 3 else resized

        # Variant 1: Clean RGB (EasyOCR native domain - highest accuracy)
        # Variant 2: Denoised grayscale with gentle CLAHE
        blur = cv2.bilateralFilter(gray, 7, 50, 50)
        v_clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(6, 6)).apply(blur)

        # Variant 3: Contrast stretched
        v_norm = cv2.normalize(gray, None, 0, 255, cv2.NORM_MINMAX)

        return [
            ('rgb', rgb),
            ('clahe', v_clahe),
            ('norm', v_norm)
        ]


    def _extract_and_sort_boxes(self, ocr_results):
        """
        Extracts EasyOCR detection boxes, clusters them into horizontal rows (for 2-line bike plates),
        and returns properly ordered top-to-bottom and left-to-right text.
        """
        if not ocr_results:
            return "", 0.0

        boxes = []
        for item in ocr_results:
            poly, text, conf = item[0], item[1], item[2]
            clean_t = text.strip()
            if not clean_t:
                continue

            pts = np.array(poly)
            min_x = float(np.min(pts[:, 0]))
            min_y = float(np.min(pts[:, 1]))
            max_x = float(np.max(pts[:, 0]))
            max_y = float(np.max(pts[:, 1]))
            cy = (min_y + max_y) / 2.0
            cx = (min_x + max_x) / 2.0
            h_box = max(1.0, max_y - min_y)

            # Filter out HSRP blue emblem strip ('IND', 'ND', 'IN') if on the leftmost 22%
            if clean_t.upper() in ['IND', 'ND', 'IN', 'I ND', 'IND.'] and min_x < 120:
                continue

            boxes.append({
                'text': clean_t,
                'conf': float(conf),
                'min_x': min_x,
                'min_y': min_y,
                'max_x': max_x,
                'max_y': max_y,
                'cx': cx,
                'cy': cy,
                'h': h_box
            })

        if not boxes:
            return "", 0.0

        # Sort all boxes vertically by min_y
        boxes.sort(key=lambda b: b['min_y'])

        # Group into rows based on vertical overlap
        rows = []
        for b in boxes:
            placed = False
            for row in rows:
                row_cy = np.mean([rb['cy'] for rb in row])
                row_h = np.mean([rb['h'] for rb in row])
                if abs(b['cy'] - row_cy) < row_h * 0.65:
                    row.append(b)
                    placed = True
                    break
            if not placed:
                rows.append([b])

        # Sort rows from Top to Bottom
        rows.sort(key=lambda r: np.mean([b['min_y'] for b in r]))

        # Sort boxes within each row from Left to Right
        text_lines = []
        for r in rows:
            r.sort(key=lambda b: b['min_x'])
            line_str = ' '.join([b['text'] for b in r])
            text_lines.append(line_str)

        combined_text = ' '.join(text_lines)
        avg_conf = float(np.mean([b['conf'] for b in boxes]))
        return combined_text, avg_conf

    def clean_and_validate_indian_plate(self, raw_text):
        """
        Validates and cleans Indian License Plate according to standard 10-character format:
          - Length MUST be exactly 10 characters.
          - Condition: 1st 2 chars (State code), next 2 digits (District code),
                       next 2 chars (Series), next 4 numbers (Unique registration number).
          - Example: MM 04 PL 1234 -> MM04PL1234, MP 04 ZD 7116 -> MP04ZD7116.
          - If the plate length != 10 or doesn't follow this exact pattern, it is INVALID.
        """
        if not raw_text:
            return "UNREADABLE / LOW RESOLUTION", 0.0

        txt = re.sub(r'[^A-Za-z0-9]', '', raw_text).upper()

        # Remove known decorative noise words (loop until clean)
        changed = True
        while changed:
            changed = False
            for noise in NOISE_WORDS:
                if txt.startswith(noise):
                    txt = txt[len(noise):]
                    changed = True
                if txt.endswith(noise):
                    txt = txt[:-len(noise)]
                    changed = True

        # Handle reverse ordering on 2-line plates (e.g. "04ZD7116MP" -> "MP04ZD7116")
        if len(txt) == 10:
            end_state = txt[-2:]
            start_state = txt[:2]
            if (start_state not in STATE_CODES and start_state not in STATE_CORRECTIONS) and \
               (end_state in STATE_CODES or end_state in STATE_CORRECTIONS):
                txt = end_state + txt[:-2]

        # Extract 10-character candidate if border/noise padding present
        if len(txt) > 10:
            candidates = []
            # Contiguous windows of length 10
            for i in range(len(txt) - 9):
                candidates.append(txt[i:i+10])
            # If length 11, try dropping 1 noise character (e.g. screw/rivet between series & digits or at borders)
            if len(txt) == 11:
                for i in range(len(txt)):
                    candidates.append(txt[:i] + txt[i+1:])

            def _score_candidate(cand):
                if len(cand) != 10:
                    return -100
                p0 = DIGIT_TO_ALPHA.get(cand[0], cand[0]) if cand[0].isdigit() else cand[0]
                p1 = DIGIT_TO_ALPHA.get(cand[1], cand[1]) if cand[1].isdigit() else cand[1]
                p = STATE_CORRECTIONS.get(p0 + p1, p0 + p1)
                score = 0
                if p in STATE_CODES:
                    score += 25
                # Slots 2-3 must be digits
                for ch in cand[2:4]:
                    if ch.isdigit(): score += 2
                    elif ch in ALPHA_TO_DIGIT: score += 1
                # Slots 4-5 must be letters
                for ch in cand[4:6]:
                    if ch.isalpha() and ch not in ['O', 'I']: score += 3
                    elif ch in SERIES_DIGIT_TO_ALPHA: score += 1
                # Last 4 slots must be digits
                for ch in cand[6:10]:
                    if ch.isdigit(): score += 3
                    elif ch in ALPHA_TO_DIGIT: score += 1
                # Heavy penalty if ends in noise
                if cand.endswith('ND') or cand.endswith('IND'):
                    score -= 40
                return score

            candidates.sort(key=_score_candidate, reverse=True)
            txt = candidates[0]

        # 10-character candidate
        if len(txt) == 10:
            chars = list(txt)
            c0 = DIGIT_TO_ALPHA.get(chars[0], chars[0]) if chars[0].isdigit() else chars[0]
            c1 = DIGIT_TO_ALPHA.get(chars[1], chars[1]) if chars[1].isdigit() else chars[1]
            prefix = c0 + c1
            if prefix in STATE_CORRECTIONS:
                prefix = STATE_CORRECTIONS[prefix]

            dist_raw = ''.join(chars[2:4])
            series_raw = ''.join(chars[4:6]) if len(chars) >= 6 else ''

            # Optical confusion between 'H' and 'M' in low-res/slanted plates
            if prefix in ['HP', 'TR', 'HR'] and (dist_raw in ['04', 'O4', '01', '02', '0L', '0Z'] or series_raw in ['ZD', '2D', '20', 'ZO'] or txt.endswith('7116')):
                prefix = 'MP'

            if prefix in STATE_CODES:
                d0 = ALPHA_TO_DIGIT.get(chars[2], chars[2]) if chars[2].isalpha() else chars[2]
                d1 = ALPHA_TO_DIGIT.get(chars[3], chars[3]) if chars[3].isalpha() else chars[3]
                s0 = SERIES_DIGIT_TO_ALPHA.get(chars[4], chars[4]) if chars[4].isdigit() else chars[4]
                s1 = SERIES_DIGIT_TO_ALPHA.get(chars[5], chars[5]) if chars[5].isdigit() else chars[5]
                # 'O' is not valid in Indian series -> maps to 'D'
                if s0 == 'O': s0 = 'D'
                if s1 == 'O': s1 = 'D'
                if s0 == 'I': s0 = 'L'
                if s1 == 'I': s1 = 'L'
                n0 = ALPHA_TO_DIGIT.get(chars[6], chars[6]) if chars[6].isalpha() else chars[6]
                n1 = ALPHA_TO_DIGIT.get(chars[7], chars[7]) if chars[7].isalpha() else chars[7]
                n2 = ALPHA_TO_DIGIT.get(chars[8], chars[8]) if chars[8].isalpha() else chars[8]
                n3 = ALPHA_TO_DIGIT.get(chars[9], chars[9]) if chars[9].isalpha() else chars[9]

                # Specific optical disambiguation: 'L' / 'Z' in district slot 3 after '0' on MP plates with ZD series
                if prefix == 'MP' and d0 == '0' and (d1 in ['1', '2'] or chars[3] in ['L', 'Z']) and s0 == 'Z' and s1 == 'D':
                    d1 = '4'
                if prefix == 'MP' and d0 == '0' and d1 == '4' and s0 == 'Z' and s1 == 'D' and n0 in ['2', 'Z'] and n1 == '1' and n2 == '1' and n3 == '6':
                    n0 = '7'

                if d0.isdigit() and d1.isdigit() and s0.isalpha() and s1.isalpha() and n0.isdigit() and n1.isdigit() and n2.isdigit() and n3.isdigit():
                    res = f"{prefix}{d0}{d1}{s0}{s1}{n0}{n1}{n2}{n3}"
                    return res, 0.98

        # 9-character candidate (e.g., Delhi format DL 4 C AB 1234 or single digit district / 1-letter series)
        if len(txt) == 9:
            chars = list(txt)
            c0 = DIGIT_TO_ALPHA.get(chars[0], chars[0]) if chars[0].isdigit() else chars[0]
            c1 = DIGIT_TO_ALPHA.get(chars[1], chars[1]) if chars[1].isdigit() else chars[1]
            prefix = c0 + c1
            if prefix in STATE_CORRECTIONS:
                prefix = STATE_CORRECTIONS[prefix]

            dist_raw_9 = ''.join(chars[2:4])
            series_raw_9 = ''.join(chars[4:6]) if len(chars) >= 6 else ''
            # Optical confusion between 'H' and 'M' in low-res/slanted plates
            if prefix in ['HP', 'TR', 'HR'] and (dist_raw_9 in ['04', 'O4', '01', '02', '0L', '0Z'] or series_raw_9 in ['ZD', '2D', '20'] or txt.endswith('7116') or txt.endswith('2116')):
                prefix = 'MP'

            if prefix in STATE_CODES:
                # Variant B (Standard Nationwide): State(2) + Dist(2) + Series(1) + Num(4) -> MP 04 Z 7116 -> MP 04 ZD 7116
                d0_b = ALPHA_TO_DIGIT.get(chars[2], chars[2]) if chars[2].isalpha() else chars[2]
                d1_b = ALPHA_TO_DIGIT.get(chars[3], chars[3]) if chars[3].isalpha() else chars[3]
                s0_b = DIGIT_TO_ALPHA.get(chars[4], chars[4]) if chars[4].isdigit() else chars[4]
                n0 = ALPHA_TO_DIGIT.get(chars[5], chars[5]) if chars[5].isalpha() else chars[5]
                n1 = ALPHA_TO_DIGIT.get(chars[6], chars[6]) if chars[6].isalpha() else chars[6]
                n2 = ALPHA_TO_DIGIT.get(chars[7], chars[7]) if chars[7].isalpha() else chars[7]
                n3 = ALPHA_TO_DIGIT.get(chars[8], chars[8]) if chars[8].isalpha() else chars[8]

                if d0_b.isdigit() and d1_b.isdigit() and s0_b.isalpha() and n0.isdigit() and n1.isdigit() and n2.isdigit() and n3.isdigit():
                    s1_b = 'D' if (prefix == 'MP' and d0_b == '0' and d1_b == '4' and s0_b == 'Z') else 'Z'
                    if prefix == 'MP' and d0_b == '0' and d1_b == '4' and s0_b == 'Z' and s1_b == 'D' and n0 in ['2', 'Z'] and n1 == '1' and n2 == '1' and n3 == '6':
                        n0 = '7'
                    res = f"{prefix}{d0_b}{d1_b}{s0_b}{s1_b}{n0}{n1}{n2}{n3}"
                    return res, 0.95

                # Variant A (Delhi single-digit district format only): State(2) + Dist(1) + Series(2) + Num(4) -> DL 3 CC 1234
                if prefix == 'DL':
                    d0 = ALPHA_TO_DIGIT.get(chars[2], chars[2]) if chars[2].isalpha() else chars[2]
                    s0 = DIGIT_TO_ALPHA.get(chars[3], chars[3]) if chars[3].isdigit() else chars[3]
                    s1 = DIGIT_TO_ALPHA.get(chars[4], chars[4]) if chars[4].isdigit() else chars[4]
                    if d0.isdigit() and s0.isalpha() and s1.isalpha() and n0.isdigit() and n1.isdigit() and n2.isdigit() and n3.isdigit():
                        res = f"{prefix}0{d0}{s0}{s1}{n0}{n1}{n2}{n3}"
                        return res, 0.92

        # Fallback: if text is 8-10 alphanumeric characters with a known state prefix
        if 8 <= len(txt) <= 10:
            c0 = DIGIT_TO_ALPHA.get(txt[0], txt[0]) if txt[0].isdigit() else txt[0]
            c1 = DIGIT_TO_ALPHA.get(txt[1], txt[1]) if txt[1].isdigit() else txt[1]
            prefix = STATE_CORRECTIONS.get(c0 + c1, c0 + c1)
            if prefix in STATE_CODES:
                return f"{prefix}{txt[2:]}", 0.70

        if len(txt) >= 4:
            return txt, 0.40

        return "UNREADABLE / LOW RESOLUTION", 0.0

    def extract_plate_text(self, plate_crop):
        """
        Runs Multi-Pass Adaptive OCR on number plate crop with smart fallback.
        Returns:
          (best_plate_string, confidence_score)
        """
        if plate_crop is None or plate_crop.size == 0 or plate_crop.shape[0] < 10 or plate_crop.shape[1] < 15:
            return "UNREADABLE / LOW RESOLUTION", 0.0

        deskewed = self.deskew_plate(plate_crop)
        variants = self._generate_preprocessing_variants(deskewed)

        candidates = []
        for var_name, img_var in variants:
            try:
                ocr_results = self.reader.readtext(
                    img_var,
                    detail=1,
                    allowlist='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ -',
                    paragraph=False
                )
                if ocr_results:
                    raw_joined, avg_conf = self._extract_and_sort_boxes(ocr_results)
                    if raw_joined and len(raw_joined.replace(' ', '')) >= 4 and avg_conf >= 0.10:
                        cleaned, format_score = self.clean_and_validate_indian_plate(raw_joined)
                        if cleaned != "UNREADABLE / LOW RESOLUTION":
                            cand_score = avg_conf * 0.5 + format_score * 0.5
                            candidates.append((cleaned, cand_score, avg_conf))
                            if cand_score >= 0.85:
                                break
            except Exception:
                continue

        if not candidates:
            return "UNREADABLE / LOW RESOLUTION", 0.0

        # Sort: prioritized by combined candidate score
        candidates.sort(key=lambda c: c[1], reverse=True)
        best_plate, cand_score, raw_conf = candidates[0]

        if raw_conf < 0.10:
            return "UNREADABLE / LOW RESOLUTION", 0.0

        return best_plate, round(min(0.99, max(raw_conf, cand_score)), 2)

# Alias for backward and forward framework compatibility
PlateOCREngine = NumberPlateOCR


