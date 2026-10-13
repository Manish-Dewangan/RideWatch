import cv2
import easyocr
import re
from src.plate_ocr import NumberPlateOCR

reader = easyocr.Reader(['en'], gpu=False)
img = cv2.imread('runs/realtime_violations/plate_crops/plate_20261013_150837_363.jpg')
h, w = img.shape[:2]

# Test standard height 120
scaled = cv2.resize(img, (int(w * (120.0 / h)), 120))
rgb = cv2.cvtColor(scaled, cv2.COLOR_BGR2RGB)

ocr = NumberPlateOCR()
# Let's see what easyocr readtext gives on rgb
res = reader.readtext(rgb, detail=1)
print("EasyOCR on RGB H=120:")
for r in res:
    print(r[1], r[2])

text, conf = ocr._extract_and_sort_boxes(res)
print("Extracted & sorted:", text, conf)
cleaned, score = ocr.clean_and_validate_indian_plate(text)
print("Cleaned:", cleaned, score)
