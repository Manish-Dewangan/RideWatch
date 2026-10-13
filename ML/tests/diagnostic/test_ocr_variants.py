import cv2
import easyocr
import numpy as np

reader = easyocr.Reader(['en'], gpu=False)
img = cv2.imread('runs/realtime_violations/plate_crops/plate_20261013_150837_363.jpg')
h, w = img.shape[:2]
print(f"Original image shape: {w}x{h}")

# Test 1: Raw RGB
rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
res1 = reader.readtext(rgb, detail=1)
print("\n--- 1. Raw RGB ---")
for r in res1:
    print(f"  {r[1]} (conf: {r[2]:.2f})")

# Test 2: Crop out IND blue strip (left ~12%)
ind_cropped = rgb[:, int(w * 0.11):]
res2 = reader.readtext(ind_cropped, detail=1)
print("\n--- 2. Without IND strip (left 11% cropped) ---")
for r in res2:
    print(f"  {r[1]} (conf: {r[2]:.2f})")

# Test 3: Grayscale + Bilateral Filter (no unsharp halo)
gray = cv2.cvtColor(ind_cropped, cv2.COLOR_RGB2GRAY)
denoised = cv2.bilateralFilter(gray, 9, 75, 75)
res3 = reader.readtext(denoised, detail=1)
print("\n--- 3. Denoised Gray without IND strip ---")
for r in res3:
    print(f"  {r[1]} (conf: {r[2]:.2f})")

# Test 4: Otsu Binarization (black text on white background)
thresh = cv2.threshold(denoised, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
res4 = reader.readtext(thresh, detail=1)
print("\n--- 4. Otsu Binarization ---")
for r in res4:
    print(f"  {r[1]} (conf: {r[2]:.2f})")

# Test 5: Contrast stretch (normalize min-max)
norm = cv2.normalize(gray, None, alpha=0, beta=255, norm_type=cv2.NORM_MINMAX)
res5 = reader.readtext(norm, detail=1)
print("\n--- 5. Contrast Stretched ---")
for r in res5:
    print(f"  {r[1]} (conf: {r[2]:.2f})")
