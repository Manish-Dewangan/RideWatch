import os
import sys
import glob
import cv2
import argparse
from ultralytics import YOLO

def test_helmet_model(weights_path="models/helmet_best.pt", source="Helmet_Dataset/test/images", conf=0.3, save_dir="runs/helmet_test_results"):
    print("=" * 60)
    print("🏍️ Helmet & No-Helmet Detection Testing Script")
    print("=" * 60)

    if not os.path.exists(weights_path):
        # Fallback check if weights are in runs or current dir
        if os.path.exists("helmet_best.pt"):
            weights_path = "helmet_best.pt"
        else:
            print(f"❌ Error: Model weights '{weights_path}' not found!")
            print("💡 Please download 'helmet_best.pt' from Colab and place it in the 'models/' folder.")
            return

    os.makedirs(save_dir, exist_ok=True)

    print(f"📦 Loading YOLOv8 Model: {weights_path}")
    model = YOLO(weights_path)
    print(f"🎯 Model Classes: {model.names}")
    print(f"📂 Source: {source}")
    print(f"⚡ Confidence Threshold: {conf}")

    # Check if source is image folder, single image, or video
    if os.path.isdir(source):
        image_extensions = ('*.jpg', '*.jpeg', '*.png', '*.bmp')
        images = []
        for ext in image_extensions:
            images.extend(glob.glob(os.path.join(source, ext)))
        
        if not images:
            print(f"⚠️ No images found in directory: {source}")
            return
        
        print(f"🖼️ Total {len(images)} images found in {source}.")
        
        # Test images that have non-empty label files first
        labeled_images = []
        for img_p in images:
            base = os.path.splitext(os.path.basename(img_p))[0]
            lbl_p = os.path.join(os.path.dirname(os.path.dirname(img_p)), "labels", base + ".txt")
            if os.path.exists(lbl_p) and os.path.getsize(lbl_p) > 0:
                labeled_images.append(img_p)
                
        test_queue = labeled_images if labeled_images else images
        sample_images = test_queue[:20]
        print(f"🎯 Running inference on {len(sample_images)} test images with annotations...")
        
        violation_count = 0
        tested_count = 0
        
        for idx, img_path in enumerate(sample_images, 1):
            results = model.predict(source=img_path, conf=conf, verbose=False)
            res = results[0]
            
            # Annotated image
            annotated_frame = res.plot()
            out_filename = f"pred_{os.path.basename(img_path)}"
            out_path = os.path.join(save_dir, out_filename)
            cv2.imwrite(out_path, annotated_frame)
            
            # Detected classes
            if res.boxes is not None and len(res.boxes) > 0:
                detected_info = [f"{model.names[int(c)]} ({float(score):.2f})" for c, score in zip(res.boxes.cls, res.boxes.conf)]
                has_violation = any(int(c) == 6 for c in res.boxes.cls) # class 6 = no_helmet
                if has_violation:
                    violation_count += 1
                    status_tag = "🚨 [NO HELMET VIOLATION]"
                else:
                    status_tag = "✅ [NORMAL]"
                print(f"[{idx}/{len(sample_images)}] {os.path.basename(img_path)} {status_tag}")
                print(f"      -> Detections: {', '.join(detected_info[:6])}")
            else:
                print(f"[{idx}/{len(sample_images)}] {os.path.basename(img_path)} -> No detections above conf {conf}")
            tested_count += 1
            
        print("\n" + "=" * 60)
        print(f"📊 Evaluation Summary:")
        print(f"   Tested: {tested_count} sample images")
        print(f"   No-Helmet Violations Detected: {violation_count}")
        print(f"   Output folder: {os.path.abspath(save_dir)}")
        print("=" * 60)

    elif os.path.isfile(source):
        # Single image or video file
        print(f"Running inference on file: {source}")
        results = model.predict(source=source, conf=conf, save=True, project=save_dir, name="inference")
        print(f"✅ Prediction saved in: {save_dir}")

    else:
        print(f"❌ Source path does not exist: {source}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test Helmet Detection Model")
    parser.add_argument("--weights", type=str, default="models/helmet_best.pt", help="Path to best.pt weights")
    parser.add_argument("--source", type=str, default="Helmet_Dataset/test/images", help="Image/video or folder path")
    parser.add_argument("--conf", type=float, default=0.25, help="Confidence threshold")
    parser.add_argument("--output", type=str, default="runs/helmet_test_results", help="Output directory")
    args = parser.parse_args()

    test_helmet_model(args.weights, args.source, args.conf, args.output)
