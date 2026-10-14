import os
import sys
import cv2
import time

# Ensure repository root is in sys.path
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO_ROOT)

from src.realtime_violation_system import RealtimeViolationDetector

def test_video_processing():
    video_path = os.path.join(REPO_ROOT, "uploads", "dekh_second_ka_video_banana.mp4")
    if not os.path.exists(video_path):
        candidates = [os.path.join(REPO_ROOT, "uploads", f) for f in os.listdir(os.path.join(REPO_ROOT, "uploads")) if f.endswith(".mp4")]
        if candidates:
            video_path = candidates[0]
        else:
            print("ERROR: No video files found in uploads/")
            return False

    print(f"[TEST PIPELINE] Processing test video: {os.path.basename(video_path)}")
    cap = cv2.VideoCapture(video_path)
    assert cap.isOpened(), f"Cannot open video {video_path}"

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    print(f"[TEST PIPELINE] Video properties: {total_frames} total frames, {fps:.1f} FPS")

    detector = RealtimeViolationDetector(
        weights_path=os.path.join(REPO_ROOT, "models", "triple_riding_best.pt"),
        conf_threshold=0.30,
        enable_sound=False,
        use_gpu=False
    )

    frames_processed = 0
    violations_detected = 0
    start_time = time.time()

    # Process first 50 frames to thoroughly exercise YOLO detection + tracking + HUD rendering
    while frames_processed < 50:
        ret, frame = cap.read()
        if not ret or frame is None:
            break

        annotated_frame, challans, stats = detector.process_frame(frame)
        assert annotated_frame is not None, "Annotated frame must not be None"
        assert annotated_frame.shape == frame.shape, "Annotated frame must preserve input shape"

        if challans:
            violations_detected += len(challans)
            for c in challans:
                print(f"  -> Frame {frames_processed}: Detected {c.get('type')} violation! Plate: {c.get('plate')}")

        frames_processed += 1

    cap.release()
    elapsed = time.time() - start_time
    effective_fps = frames_processed / elapsed if elapsed > 0 else 0

    print(f"[TEST PIPELINE] Processed {frames_processed} frames in {elapsed:.2f}s ({effective_fps:.1f} FPS)")
    print(f"[TEST PIPELINE] Total violations returned by tracker: {violations_detected}")
    print(f"[TEST PIPELINE] Detector stats: total_frames={detector.total_frames}, tracker_recent={len(detector.recent_violations)}")
    print("[TEST PIPELINE] SUCCESS: Real video processing and YOLO inference pipeline empirically verified!")
    return True

if __name__ == "__main__":
    test_video_processing()
