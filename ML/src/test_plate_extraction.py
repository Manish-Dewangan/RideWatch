import os
import sys
import glob
import cv2
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ultralytics import YOLO
from src.plate_ocr import NumberPlateOCR

def run_plate_extraction_demo(
    weights_path="models/triple_riding_best.pt",
    source_images=None,
    output_dir="runs/plate_ocr_results",
    conf=0.25
):
    print("=" * 65)
    print("🔍 Number Plate Detection & OCR Visual Demo")
    print("=" * 65)

    os.makedirs(output_dir, exist_ok=True)
    crops_dir = os.path.join(output_dir, "plate_crops")
    os.makedirs(crops_dir, exist_ok=True)

    print(f"📦 Loading Model: {weights_path}")
    model = YOLO(weights_path)
    ocr_engine = NumberPlateOCR()

    if source_images is None:
        # Default sample images with prominent number plates
        source_images = [
            "Helmet_Dataset/test/images/VID20250912103432_mp4-0046_jpg.rf.40819d184467a962db73cd0541eac703.jpg",
            "Tripple_riding_dataset/test/images/ds1_007b51_CYB00EC198311557_jpg.rf.0f1d8ad88ab4fde81c6d26cb9562f0fa.jpg",
            "Tripple_riding_dataset/test/images/ds1_012628_CYB01EC198313881_jpg.rf.a05516b96c576a5ba9fb70ad59bdce42.jpg",
            "Tripple_riding_dataset/test/images/ds1_155b35_KBA01EC190474679_jpg.rf.0f408b6905169f5223d614230af611c9.jpg",
            "Tripple_riding_dataset/test/images/ds1_16dc2f_KBA01EC190751479_jpg.rf.024366ec7fe75f47f2ff70366eda7bfa.jpg"
        ]

    # Filter only existing images
    valid_images = [p for p in source_images if os.path.exists(p)]
    if not valid_images:
        print("⚠️ No sample images found!")
        return

    print(f"🎯 Processing {len(valid_images)} sample images for Number Plate OCR...\n")

    results_data = []

    for idx, img_path in enumerate(valid_images, 1):
        filename = os.path.basename(img_path)
        img = cv2.imread(img_path)
        h, w = img.shape[:2]

        pred = model.predict(source=img, conf=conf, verbose=False)[0]
        
        annotated_img = img.copy()
        plate_found = False
        extracted_text = "NOT_FOUND"
        ocr_confidence = 0.0
        crop_rel_path = ""

        # Find Plate detections
        for b in pred.boxes:
            cls_id = int(b.cls[0])
            cls_name = model.names[cls_id]

            if cls_name == "Plate":
                plate_found = True
                x1, y1, x2, y2 = [int(v) for v in b.xyxy[0].tolist()]
                
                # Add slight padding for OCR
                pad_x = int((x2 - x1) * 0.08)
                pad_y = int((y2 - y1) * 0.12)
                crop_x1 = max(0, x1 - pad_x)
                crop_y1 = max(0, y1 - pad_y)
                crop_x2 = min(w, x2 + pad_x)
                crop_y2 = min(h, y2 + pad_y)

                plate_crop = img[crop_y1:crop_y2, crop_x1:crop_x2]
                
                # Save cropped plate image
                crop_filename = f"crop_{idx}_{filename}"
                crop_save_path = os.path.join(crops_dir, crop_filename)
                cv2.imwrite(crop_save_path, plate_crop)
                crop_rel_path = f"plate_crops/{crop_filename}"

                # Extract Text using EasyOCR
                extracted_text, ocr_confidence = ocr_engine.extract_plate_text(plate_crop)

                # Draw bounding box on full image
                cv2.rectangle(annotated_img, (x1, y1), (x2, y2), (0, 255, 255), 3)

                # Draw sleek label banner above plate
                label = f"PLATE: {extracted_text} ({int(ocr_confidence*100)}%)"
                (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.8, 2)
                cv2.rectangle(annotated_img, (x1, y1 - th - 12), (x1 + tw + 10, y1), (0, 200, 255), -1)
                cv2.putText(annotated_img, label, (x1 + 5, y1 - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2)
                break # Process primary plate

        # Draw any violation boxes as well
        for b in pred.boxes:
            cls_id = int(b.cls[0])
            cls_name = model.names[cls_id]
            if cls_name in ["WithoutHelmet", "TripleRiding"]:
                x1, y1, x2, y2 = [int(v) for v in b.xyxy[0].tolist()]
                color = (0, 0, 255) if cls_name == "WithoutHelmet" else (255, 0, 255)
                cv2.rectangle(annotated_img, (x1, y1), (x2, y2), color, 3)
                v_label = f"VIOLATION: {cls_name}"
                cv2.putText(annotated_img, v_label, (x1, y1 - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2)

        # Save annotated result
        out_pred_filename = f"pred_plate_{filename}"
        out_pred_path = os.path.join(output_dir, out_pred_filename)
        cv2.imwrite(out_pred_path, annotated_img)

        print(f"[{idx}/{len(valid_images)}] {filename}")
        if plate_found:
            print(f"   📝 Extracted Plate: [ {extracted_text} ] (OCR Conf: {ocr_confidence:.2f})")
            print(f"   🖼️ Plate Crop Saved: {crop_save_path}")
        else:
            print("   ⚠️ No plate bounding box detected in this frame.")

        results_data.append({
            "full_img": out_pred_filename,
            "crop_img": crop_rel_path,
            "plate_text": extracted_text,
            "conf": f"{int(ocr_confidence*100)}%",
            "filename": filename
        })

    # Generate visual HTML report
    html_path = os.path.join(output_dir, "view_plates.html")
    generate_plate_html(results_data, html_path)
    print("\n" + "=" * 65)
    print(f"🎉 Success! Visual Number Plate Gallery generated:")
    print(f"👉 Open in Browser: {os.path.abspath(html_path)}")
    print("=" * 65)

def generate_plate_html(results, output_html):
    cards_html = ""
    for r in results:
        crop_block = f'<img src="{r["crop_img"]}" class="crop-img" alt="Plate Crop">' if r["crop_img"] else '<div class="no-crop">No Crop</div>'
        cards_html += f"""
        <div class="card">
            <div class="img-container">
                <img src="{r['full_img']}" class="full-img" alt="Detection">
            </div>
            <div class="card-details">
                <h3>{r['filename']}</h3>
                <div class="ocr-section">
                    <div class="crop-box">
                        <label>📸 Cropped Plate Image:</label>
                        {crop_block}
                    </div>
                    <div class="text-box">
                        <label>📝 Extracted Vehicle Number:</label>
                        <div class="plate-number-badge">{r['plate_text']}</div>
                        <div class="ocr-conf">OCR Confidence: <strong>{r['conf']}</strong></div>
                    </div>
                </div>
            </div>
        </div>
        """

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Number Plate OCR Extraction Gallery</title>
    <style>
        * {{ box-sizing: border-box; margin: 0; padding: 0; }}
        body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b0f19; color: #f1f5f9; padding: 30px; }}
        h1 {{ text-align: center; color: #38bdf8; font-size: 28px; margin-bottom: 8px; }}
        p.sub {{ text-align: center; color: #94a3b8; font-size: 15px; margin-bottom: 30px; }}
        .gallery {{ display: flex; flex-direction: column; gap: 30px; max-width: 1000px; margin: 0 auto; }}
        .card {{ background: #161f30; border: 1px solid #283548; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }}
        .full-img {{ width: 100%; max-height: 480px; object-fit: contain; background: #080c14; display: block; }}
        .card-details {{ padding: 20px 25px; }}
        .card-details h3 {{ font-size: 15px; color: #94a3b8; word-break: break-all; margin-bottom: 15px; }}
        .ocr-section {{ display: grid; grid-template-columns: 1fr 1fr; gap: 20px; background: #0d1524; padding: 18px; border-radius: 12px; border: 1px solid #1e293b; }}
        .crop-box label, .text-box label {{ font-size: 12px; font-weight: bold; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; display: block; margin-bottom: 8px; }}
        .crop-img {{ max-height: 70px; border-radius: 6px; border: 2px solid #38bdf8; display: block; background: #fff; }}
        .plate-number-badge {{ font-family: 'Courier New', Courier, monospace; font-size: 26px; font-weight: 900; background: #0369a1; color: #ffffff; padding: 8px 18px; border-radius: 8px; display: inline-block; letter-spacing: 3px; border: 2px solid #38bdf8; margin-bottom: 6px; }}
        .ocr-conf {{ font-size: 13px; color: #22c55e; }}
        @media (max-width: 600px) {{
            .ocr-section {{ grid-template-columns: 1fr; }}
        }}
    </style>
</head>
<body>
    <h1>🚗 Automated Number Plate OCR Extraction</h1>
    <p class="sub">YOLOv8 detects the plate region & EasyOCR extracts the vehicle registration number automatically:</p>
    <div class="gallery">
        {cards_html}
    </div>
</body>
</html>
"""
    with open(output_html, "w", encoding="utf-8") as f:
        f.write(html)

if __name__ == "__main__":
    run_plate_extraction_demo()
