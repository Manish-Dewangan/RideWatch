import cv2
import easyocr
import re
import numpy as np
from src.plate_ocr import NumberPlateOCR

reader = easyocr.Reader(['en'], gpu=False)
img = cv2.imread('runs/realtime_violations/plate_crops/plate_20261013_150837_363.jpg')
h, w = img.shape[:2]

# Standard height 120
target_h = 120
target_w = int(w * (120.0 / h))
resized = cv2.resize(img, (target_w, target_h), interpolation=cv2.INTER_AREA)
rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)

ocr = NumberPlateOCR()
res = reader.readtext(rgb, detail=1)

# Filter out IND / ND strip on left 20%
filtered_res = []
for item in res:
    poly, text, conf = item
    t = text.strip().upper()
    pts = np.array(poly)
    min_x = np.min(pts[:, 0])
    # If text is IND or ND on left edge
    if t in ['IND', 'ND', 'IN', 'I ND'] and min_x < target_w * 0.20:
        print(f"Filtered out HSRP blue strip: '{t}' at x={min_x}")
        continue
    filtered_res.append(item)

text, conf = ocr._extract_and_sort_boxes(filtered_res)
print("Joined text after filtering:", text)
cleaned, score = ocr.clean_and_validate_indian_plate(text)
print("Cleaned result:", cleaned, score)
