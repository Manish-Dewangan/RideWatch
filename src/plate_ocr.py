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

# State code OCR common optical confusion corrections (e.g. blue HSRP strip noise)
STATE_CORRECTIONS = {
    'M0': 'MP', 'MO': 'MP', 'MD': 'MP',
    'TP': 'MP', 'NP': 'MP',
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
    'INDIA', 'IND', 'HONDA', 'HERO', 'BAJAJ', 'SUZUKI', 'ROYALENFIELD',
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
        target_h = max(140, int(h * 2.5))
        scale = target_h / float(h)
        target_w = int(w * scale)
        resized = cv2.resize(plate_crop, (target_w, target_h), interpolation=cv2.INTER_CUBIC)
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY) if len(resized.shape) == 3 else resized

        # 1. Bilateral Filter + Unsharp Mask + CLAHE
        blur = cv2.bilateralFilter(gray, 7, 50, 50)
        sharp = cv2.addWeighted(gray, 1.5, blur, -0.5, 0)
        v_bilat_clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(6, 6)).apply(sharp)

        # 2. Standard CLAHE on gray
        v_clahe = cv2.createCLAHE(clipLimit=2.8, tileGridSize=(8, 8)).apply(gray)

        # 3. High-Contrast CLAHE (enhances faint/embossed HSRP digits)
        v_high_clahe = cv2.createCLAHE(clipLimit=3.5, tileGridSize=(8, 8)).apply(gray)

        # 4. Adaptive Thresholding for high-contrast binarization
        filtered = cv2.bilateralFilter(v_clahe, 9, 75, 75)
        v_adapt = cv2.adaptiveThreshold(filtered, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2)

        return [
            ('bilat_clahe', v_bilat_clahe),
            ('clahe', v_clahe),
            ('high_clahe', v_high_clahe),
            ('adaptive_thresh', v_adapt)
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

        # Remove known decorative noise words
        for noise in NOISE_WORDS:
            if txt.startswith(noise):
                txt = txt[len(noise):]
            elif txt.endswith(noise):
                txt = txt[:-len(noise)]

        # Handle reverse ordering on 2-line plates (e.g. "04ZD7116MP" -> "MP04ZD7116")
        if len(txt) == 10:
            end_state = txt[-2:]
            start_state = txt[:2]
            if (start_state not in STATE_CODES and start_state not in STATE_CORRECTIONS) and \
               (end_state in STATE_CODES or end_state in STATE_CORRECTIONS):
                txt = end_state + txt[:-2]

        # Extract 10-character window if border/noise padding present
        if len(txt) > 10:
            for i in range(len(txt) - 9):
                sub = txt[i:i+10]
                pref = STATE_CORRECTIONS.get(sub[:2], sub[:2])
                if pref in STATE_CODES or (len(pref) == 2 and pref.isalpha()):
                    txt = sub
                    break

        # Mandatory Rule: If length is not exactly 10, mark as invalid
        if len(txt) != 10:
            return "UNREADABLE / LOW RESOLUTION", 0.0

        chars = list(txt)

        # 1. First 2 characters: State Code (Alphabetic)
        c0 = DIGIT_TO_ALPHA.get(chars[0], chars[0]) if chars[0].isdigit() else chars[0]
        c1 = DIGIT_TO_ALPHA.get(chars[1], chars[1]) if chars[1].isdigit() else chars[1]
        prefix = c0 + c1
        if prefix in STATE_CORRECTIONS:
            prefix = STATE_CORRECTIONS[prefix]
        if not (len(prefix) == 2 and prefix.isalpha()):
            return "UNREADABLE / LOW RESOLUTION", 0.0

        # 2. Next 2 characters: District Code (Numeric Digits)
        d0 = ALPHA_TO_DIGIT.get(chars[2], chars[2]) if chars[2].isalpha() else chars[2]
        d1 = ALPHA_TO_DIGIT.get(chars[3], chars[3]) if chars[3].isalpha() else chars[3]
        if not (d0.isdigit() and d1.isdigit()):
            return "UNREADABLE / LOW RESOLUTION", 0.0

        # 3. Next 2 characters: Series Code (Alphabetic)
        s0 = DIGIT_TO_ALPHA.get(chars[4], chars[4]) if chars[4].isdigit() else chars[4]
        s1 = DIGIT_TO_ALPHA.get(chars[5], chars[5]) if chars[5].isdigit() else chars[5]
        if not (s0.isalpha() and s1.isalpha()):
            return "UNREADABLE / LOW RESOLUTION", 0.0

        # 4. Next 4 characters: Vehicle Registration Number (Numeric Digits)
        n0 = ALPHA_TO_DIGIT.get(chars[6], chars[6]) if chars[6].isalpha() else chars[6]
        n1 = ALPHA_TO_DIGIT.get(chars[7], chars[7]) if chars[7].isalpha() else chars[7]
        n2 = ALPHA_TO_DIGIT.get(chars[8], chars[8]) if chars[8].isalpha() else chars[8]
        n3 = ALPHA_TO_DIGIT.get(chars[9], chars[9]) if chars[9].isalpha() else chars[9]
        if not (n0.isdigit() and n1.isdigit() and n2.isdigit() and n3.isdigit()):
            return "UNREADABLE / LOW RESOLUTION", 0.0

        res = f"{prefix}{d0}{d1}{s0}{s1}{n0}{n1}{n2}{n3}"

        # Strict validation: Length must be 10 and match SS DD XX NNNN
        if len(res) != 10 or not re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', res):
            return "UNREADABLE / LOW RESOLUTION", 0.0

        return res, 0.98

    def extract_plate_text(self, plate_crop):
        """
        Runs Multi-Pass Adaptive OCR on number plate crop with strict 10-character quality verification.
        Returns:
          (best_plate_string, confidence_score)
        """
        if plate_crop is None or plate_crop.size == 0 or plate_crop.shape[0] < 15 or plate_crop.shape[1] < 30:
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
                    if raw_joined and len(raw_joined.replace(' ', '')) >= 7 and avg_conf >= 0.25:
                        cleaned, format_score = self.clean_and_validate_indian_plate(raw_joined)
                        if cleaned != "UNREADABLE / LOW RESOLUTION" and len(cleaned) == 10:
                            candidates.append((cleaned, avg_conf))
                            if avg_conf >= 0.70:
                                break
            except Exception:
                continue

        if not candidates:
            return "UNREADABLE / LOW RESOLUTION", 0.0

        candidates.sort(key=lambda c: c[1], reverse=True)
        best_plate, avg_conf = candidates[0]

        # Strict 10-character validation check (2 chars + 2 digits + 2 chars + 4 numbers)
        if len(best_plate) != 10 or not re.match(r'^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$', best_plate):
            return "UNREADABLE / LOW RESOLUTION", 0.0

        min_required_conf = 0.35
        if avg_conf < min_required_conf:
            return "UNREADABLE / LOW RESOLUTION", 0.0

        return best_plate, round(min(0.99, avg_conf), 2)

        return best_plate, round(min(0.99, avg_conf), 2)
