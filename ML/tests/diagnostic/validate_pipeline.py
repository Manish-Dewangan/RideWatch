import cv2
import time
import os
from src.realtime_violation_system import RealtimeViolationDetector

print("Testing full RealtimeViolationDetector pipeline...")
detector = RealtimeViolationDetector(enable_sound=False)

cap = cv2.VideoCapture('uploads/14571068_3840_2160_60fps_1791565714.mp4')
f_idx = 0
while True:
    ret, frame = cap.read()
    if not ret or f_idx > 60:
        break
    detector.process_frame(frame)
    f_idx += 1
cap.release()

# Flush remaining
detector.flush_remaining_challans()

# Wait for async OCR worker to finish queue
print("Waiting for async OCR worker...")
detector.async_queue.join()

print(f"\nTotal Violations Recorded: {len(detector.recent_violations)}")
seen_prefixes = set()
for v in detector.recent_violations:
    print(f"ID {v['id']} | Plate: {v['plate']} ({v['ocr_conf']}) | Type: {v['type']}")
    print(f"   Snapshot: {v['snapshot']}")
    print(f"   Crop:     {v['crop']}")
    print(f"   Head:     {v['head_proof']}")
    # Verify no file prefix collision
    prefix = v['snapshot'].split('violation_')[-1].split('_')[0]
    if prefix in seen_prefixes:
        print(f"   [ERROR] PREFIX COLLISION DETECTED on {prefix}")
    seen_prefixes.add(prefix)

detector.close()
print("Done validation test.")
