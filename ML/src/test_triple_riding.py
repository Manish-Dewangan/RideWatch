import os
import sys
import glob
import cv2
import argparse
from ultralytics import YOLO

def test_triple_riding_model(weights_path="models/triple_riding_best.pt", source="Tripple_riding_dataset/test/images", conf=0.3, save_dir="runs/triple_riding_test_results"):
    print("=" * 65)
    print("🏍️ Triple Riding & Helmet Violation Detection Testing Script")
    print("=" * 65)

    if not os.path.exists(weights_path):
        if os.path.exists("triple_riding_best.pt"):
            weights_path = "triple_riding_best.pt"
        else:
            print(f"❌ Error: Model weights '{weights_path}' not found!")
            print("💡 Please download 'triple_riding_best.pt' from Colab and place it in the 'models/' folder.")
            return

    os.makedirs(save_dir, exist_ok=True)

    print(f"📦 Loading Model: {weights_path}")
    model = YOLO(weights_path)
    print(f"🎯 Model Classes: {model.names}")
    print(f"📂 Source: {source}")
    print(f"⚡ Confidence Threshold: {conf}")

    if os.path.isdir(source):
        image_extensions = ('*.jpg', '*.jpeg', '*.png', '*.bmp')
        images = []
        for ext in image_extensions:
            images.extend(glob.glob(os.path.join(source, ext)))
        
        if not images:
            print(f"⚠️ No images found in: {source}")
            return
        
        # Prioritize test images with non-empty annotations
        labeled_images = []
        for img_p in images:
            base = os.path.splitext(os.path.basename(img_p))[0]
            lbl_p = os.path.join(os.path.dirname(os.path.dirname(img_p)), "labels", base + ".txt")
            if os.path.exists(lbl_p) and os.path.getsize(lbl_p) > 0:
                labeled_images.append(img_p)
                
        test_queue = labeled_images if labeled_images else images
        sample_images = test_queue[:25]
        print(f"🎯 Testing {len(sample_images)} images...\n")
        
        triple_count = 0
        no_helmet_count = 0
        plate_count = 0
        
        for idx, img_path in enumerate(sample_images, 1):
            results = model.predict(source=img_path, conf=conf, verbose=False)
            res = results[0]
            
            annotated_frame = res.plot()
            out_filename = f"pred_{os.path.basename(img_path)}"
            out_path = os.path.join(save_dir, out_filename)
            cv2.imwrite(out_path, annotated_frame)
            
            tags = []
            if res.boxes is not None and len(res.boxes) > 0:
                classes = [int(c) for c in res.boxes.cls.tolist()]
                # 0: Plate, 1: WithHelmet, 2: WithoutHelmet, 3: TripleRiding
                if 3 in classes:
                    triple_count += 1
                    tags.append("🚨 [TRIPLE RIDING]")
                if 2 in classes:
                    no_helmet_count += 1
                    tags.append("🚨 [NO HELMET]")
                if 0 in classes:
                    plate_count += 1
                    tags.append("🔍 [PLATE]")
                if 1 in classes and 2 not in classes:
                    tags.append("✅ [WITH HELMET]")
                    
                det_str = ", ".join([f"{model.names[int(c)]} ({float(score):.2f})" for c, score in zip(res.boxes.cls, res.boxes.conf)])
                status = " | ".join(tags) if tags else "✅ [NORMAL]"
                print(f"[{idx}/{len(sample_images)}] {os.path.basename(img_path)} -> {status}")
                print(f"      Detections: {det_str}")
            else:
                print(f"[{idx}/{len(sample_images)}] {os.path.basename(img_path)} -> No detections above conf {conf}")

        print("\n" + "=" * 65)
        print(f"📊 Evaluation Summary:")
        print(f"   Tested: {len(sample_images)} images")
        print(f"   Triple Riding Violations Detected: {triple_count}")
        print(f"   No-Helmet Violations Detected: {no_helmet_count}")
        print(f"   Number Plates Detected: {plate_count}")
        print(f"   Output saved in: {os.path.abspath(save_dir)}")
        print("=" * 65)

    elif os.path.isfile(source):
        print(f"Running inference on file: {source}")
        results = model.predict(source=source, conf=conf, save=True, project=save_dir, name="inference")
        print(f"✅ Prediction saved in: {save_dir}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test Triple Riding & Helmet Model")
    parser.add_argument("--weights", type=str, default="models/triple_riding_best.pt", help="Path to best.pt weights")
    parser.add_argument("--source", type=str, default="Tripple_riding_dataset/test/images", help="Image/video path")
    parser.add_argument("--conf", type=float, default=0.3, help="Confidence threshold")
    parser.add_argument("--output", type=str, default="runs/triple_riding_test_results", help="Output directory")
    args = parser.parse_args()

    test_triple_riding_model(args.weights, args.source, args.conf, args.output)
