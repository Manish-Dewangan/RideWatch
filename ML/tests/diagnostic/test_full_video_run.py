import cv2
import time
import os
from src.realtime_violation_system import RealtimeViolationDetector

def test():
    print("Testing video through RealtimeViolationDetector...")
    detector = RealtimeViolationDetector(enable_sound=False)
    # Clear in-memory history
    detector.recent_violations = []

    cap = cv2.VideoCapture('uploads/14571068_3840_2160_60fps_1791565714.mp4')
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    print(f"Total video frames: {total_frames}")

    frame_idx = 0
    # Use stride 3 to simulate ~20 FPS processing
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret or frame is None:
            break
        frame_idx += 1
        if frame_idx % 3 != 0:
            continue
        detector.process_frame(frame)

    cap.release()
    print("Flushing final tracks...")
    detector.flush_remaining_challans()
    detector.async_queue.join()

    print(f"\n================ SUMMARY ================")
    print(f"Total Violations Recorded: {len(detector.recent_violations)}")
    for v in detector.recent_violations:
        print(f"--- ID {v['id']} ---")
        print(f"Type:       {v['type']}")
        print(f"Plate:      {v['plate']} (OCR Conf: {v['ocr_conf']})")
        print(f"Snapshot:   {v['snapshot']}")
        print(f"Plate Crop: {v['crop']}")
        print(f"Head Proof: {v['head_proof']}")

    detector.close()

if __name__ == '__main__':
    test()
