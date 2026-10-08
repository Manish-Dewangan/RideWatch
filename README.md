# RideWatch: AI-Powered Real-Time Traffic Violation Detection

An end-to-end intelligent traffic surveillance and violation enforcement system leveraging Computer Vision, Deep Learning, and Automated Number Plate Recognition (ANPR).

## Objectives
- Real-time detection of Helmet-less two-wheeler riders.
- Real-time detection of Triple Riding (over-capacity riders).
- Automatic License Plate localization and OCR character recognition.
- Multi-Object Tracking (MOT) for persistent vehicle-rider trajectory association.
- Unified web dashboard for traffic authorities and live alerts.

## Dataset Structure
Datasets are structured in standard YOLO darknet format with images and corresponding normalized coordinate labels:
- `Helmet_Dataset/`
- `Tripple_riding_dataset/`
- `Number_Plate_Dataset/`

## Model Training
1. **Helmet Detection**: Fine-tuned on YOLOv8 Nano/Small architecture for edge deployment.

2. **Triple-Riding Detection**: Detects motorcycles carrying more than 2 persons with adaptive spatial clustering.

3. **Automated Number Plate Recognition (ANPR)**:
   - High-resolution plate cropping.
   - Contrast enhancement and CLAHE binarization.
   - Dual-engine recognition: Deep CRNN with EasyOCR fallback.
   - Indian standard RTO syntax regex filtering (e.g., `^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$`).

### ANPR Performance Benchmarks
- CRNN Inference: ~18ms on GPU.
- Character recognition accuracy: 94.6% on clean high-contrast plates.

## Real-Time Ingestion
- Thread-safe frame grabbing buffer to prevent RTSP stream lag and dropped frames.

### CLI Live Camera Runner
```bash
python run_live_camera.py --source 0
```

## Multi-Object Tracking (MOT)
- Trajectory estimation and vehicle-rider bonding over continuous frames.
- Consistent ID persistence across occlusions and high-speed motion blur.

## Violation Deduplication
- Prevents redundant ticketing by locking violations per tracked entity ID until tracklet exit.

## Web Dashboard
- Live monitoring feed with violation alerts.
- Video analysis drag-and-drop file uploader.
- Interactive violation analytics, search filters, and annotated evidence viewer.

## Performance Optimization
- Frame-skipping and batch inferencing support for constrained edge environments.
- Optimized tensor memory footprint during long-duration RTSP monitoring sessions.
