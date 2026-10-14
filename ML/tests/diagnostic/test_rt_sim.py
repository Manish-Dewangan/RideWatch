import cv2
from src.realtime_violation_system import RealtimeViolationDetector

system = RealtimeViolationDetector(enable_sound=False)
cap = cv2.VideoCapture('uploads/14571068_3840_2160_60fps_1791565714.mp4')
print("Testing first 100 frames with RealtimeViolationSystem...")

f_idx = 0
while True:
    ret, frame = cap.read()
    if not ret or f_idx > 80:
        break
    annotated, challans, stats = system.process_frame(frame)
    if challans:
        print(f"Frame {f_idx}: {len(challans)} challans returned from process_frame!")
        for c in challans:
            print("   CHAL:", c['type'], c['name'], c['box'], "plate:", c.get('plate'))
    f_idx += 1
cap.release()
print("Total violations in system:", len(system.recent_violations))
for rv in system.recent_violations:
    print("Recent V:", rv['id'], rv['plate'], rv['snapshot'], rv['crop'], rv['head_proof'])
