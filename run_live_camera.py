import os
import sys
import argparse
import time
import cv2

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from src.camera_stream import CameraStream
from src.realtime_violation_system import RealtimeViolationDetector

def main():
    parser = argparse.ArgumentParser(description="Real-Time Traffic Violation Detection (CCTV & Live Camera)")
    parser.add_argument("--source", type=str, default="0", 
                        help="Camera Source: '0' for Webcam, IP Camera URL ('http://192.168.1.5:8080/video'), RTSP ('rtsp://...'), or video file path ('uploads/my_video.mp4')")
    parser.add_argument("--weights", type=str, default="models/triple_riding_best.pt", 
                        help="Path to YOLO weights (.pt)")
    parser.add_argument("--conf", type=float, default=0.30, 
                        help="Detection Confidence Threshold (0.1 - 0.9)")
    parser.add_argument("--output", type=str, default="runs/realtime_violations", 
                        help="Directory to save violation logs & snapshots")
    parser.add_argument("--sound", action="store_true", default=True,
                        help="Enable audio alert beep on violation")
    parser.add_argument("--gpu", action="store_true", default=False,
                        help="Enable GPU acceleration for OCR (if CUDA is available)")
    
    args = parser.parse_args()

    print("=" * 70)
    print("🚦 REAL-TIME TRAFFIC VIOLATION DETECTION & OCR SYSTEM 🚦")
    print("=" * 70)
    print(f"📷 Camera Source     : {args.source}")
    print(f"📦 Model Weights     : {args.weights}")
    print(f"⚡ Confidence        : {args.conf}")
    print(f"📁 Evidence Save Dir : {args.output}")
    print(f"🔔 Audio Beep Alert  : {'ENABLED' if args.sound else 'DISABLED'}")
    print("-" * 70)
    print("⌨️  KEYBOARD CONTROLS:")
    print("   [Q] : Quit Application")
    print("   [S] : Take Manual Snapshot")
    print("   [P] : Pause / Resume Feed")
    print("=" * 70)

    # Initialize Camera Stream
    print("🔄 Connecting to Camera Stream...")
    cam = CameraStream(source=args.source).start()
    time.sleep(1.0) # Warm up camera

    if not cam.is_connected:
        print(f"❌ Could not connect to camera source '{args.source}'!")
        if cam.error_msg:
            print(f"   Error: {cam.error_msg}")
        print("💡 Tips:")
        print("   - For local laptop webcam, use: --source 0")
        print("   - For recorded video file, use: --source uploads/my_video.mp4")
        print("   - For mobile phone, open 'IP Webcam' app and use: --source http://<ip>:8080/video")
        cam.stop()
        return

    print("✅ Camera Connected Successfully! Launching Live Detection Window...\n")

    # Initialize Detector
    detector = RealtimeViolationDetector(
        weights_path=args.weights,
        output_dir=args.output,
        conf_threshold=args.conf,
        enable_sound=args.sound,
        use_gpu=args.gpu
    )

    paused = False

    try:
        window_name = "Traffic Violation Real-Time CCTV Monitor (Press 'Q' to Exit)"
        cv2.namedWindow(window_name, cv2.WINDOW_NORMAL)
        cv2.resizeWindow(window_name, 1080, 640)

        while True:
            if not paused:
                ret, frame = cam.read()
                if not ret or frame is None:
                    time.sleep(0.02)
                    continue

                # Run Detection Pipeline
                annotated_frame, violations, stats = detector.process_frame(frame)
            else:
                time.sleep(0.05)

            cv2.imshow(window_name, annotated_frame)

            key = cv2.waitKey(1) & 0xFF
            if key == ord('q') or key == 27: # 'q' or ESC
                print("\n🛑 Exiting Live Monitor...")
                break
            elif key == ord('s'): # Manual snapshot
                manual_snap = f"manual_snap_{int(time.time())}.jpg"
                save_p = os.path.join(detector.snapshots_dir, manual_snap)
                cv2.imwrite(save_p, annotated_frame)
                print(f"📸 Manual snapshot saved: {save_p}")
            elif key == ord('p'): # Pause/Resume
                paused = not paused
                print(f"⏸️ Stream {'PAUSED' if paused else 'RESUMED'}")

    except KeyboardInterrupt:
        print("\n🛑 Stopped by user.")
    finally:
        detector.close()
        cam.stop()
        cv2.destroyAllWindows()
        print("\n" + "=" * 70)
        print("📊 SESSION SUMMARY:")
        print(f"   Total Frames Processed : {detector.total_frames}")
        print(f"   Total Violations Caught: {detector.total_violations}")
        print(f"   - No Helmet            : {detector.no_helmet_count}")
        print(f"   - Triple Riding        : {detector.triple_riding_count}")
        print(f"   - Plates Logged in CSV : {detector.plates_logged}")
        print(f"   Challan CSV Path       : {os.path.abspath(detector.csv_log_path)}")
        print(f"   Snapshots Directory    : {os.path.abspath(detector.snapshots_dir)}")
        print("=" * 70)

if __name__ == "__main__":
    main()
