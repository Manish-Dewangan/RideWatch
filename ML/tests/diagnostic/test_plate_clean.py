from src.plate_ocr import NumberPlateOCR
ocr = NumberPlateOCR()

# Test raw joined strings
test_raws = [
    "MP 04ZD 7116",
    "MP '0ZZ 7116 ND",
    "ND TP042D7116",
    "IND MP 04 ZD 7116",
    "MP-04-ZD-7116",
    "MP04ZD7116",
]

for raw in test_raws:
    clean, score = ocr.clean_and_validate_indian_plate(raw)
    print(f"'{raw}' -> '{clean}' (score: {score})")
