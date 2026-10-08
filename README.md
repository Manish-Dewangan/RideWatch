# 🛡️ RideWatch: AI-Powered Real-Time Traffic Violation Detection & ANPR

[![Python 3.10+](https://img.shields.io/badge/Python-3.10+-blue.svg)](https://www.python.org/)
[![PyTorch](https://img.shields.io/badge/PyTorch-2.0+-ee4c2c.svg)](https://pytorch.org/)
[![YOLOv8](https://img.shields.io/badge/YOLOv8-Ultralytics-00ffff.svg)](https://ultralytics.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**RideWatch** is an advanced, end-to-end intelligent traffic surveillance and automated enforcement system designed to detect two-wheeler traffic violations in real-time. By orchestrating modern Computer Vision, Multi-Object Tracking (MOT), and deep Automated Number Plate Recognition (ANPR), RideWatch provides automated detection, evidence logging, and e-challan preparation.

---

## 🌟 Key Capabilities

- 🏍️ **Helmet Violation Detection**: Identifies motorcycle riders operating vehicles without certified helmets using custom-trained YOLOv8 detectors.
- 👥 **Triple-Riding Detection**: Detects over-capacity riding (>2 persons on a single motorcycle) through spatial clustering and bounding box association.
- 🔍 **Automated Number Plate Recognition (ANPR)**:
  - High-precision plate cropping and contrast enhancement (CLAHE + adaptive thresholding).
  - Dual-engine recognition: Deep CRNN with EasyOCR fallback for maximum reliability.
  - Strict Indian RTO syntax validation (`^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$`) with automatic character confusion correction (`8 <-> B`, `0 <-> D/O`, `1 <-> I`).
- 🎯 **Multi-Object Tracking (MOT)**:
  - Real-time trajectory estimation and vehicle-rider bonding over video streams.
  - Consistent entity tracking across occlusions, speed variations, and motion blur.
- ⚡ **Temporal Deduplication**: Eliminates duplicate penalty issuance by latching violations to distinct tracklet IDs until trajectory completion.
- 💻 **Real-Time Web Dashboard**:
  - Full-featured dark-mode analytics portal built with Flask.
  - Video upload portal with progress reporting and side-by-side annotated playback.
  - Live CCTV / RTSP camera stream monitoring.
  - Searchable violation logs with timestamped high-resolution evidence crops.

---

## 🏗️ Architecture & Pipeline Flow

```
Camera / Video Stream
       │
       ▼
Threaded RTSP / File Capture Buffer
       │
       ▼
Multi-Object Tracker (MOT) ──► Trajectory State Machine
       │
       ├─────────────────────────────────┐
       ▼                                 ▼
YOLOv8 Helmet Detector           YOLOv8 Triple Riding Detector
       │                                 │
       └────────────────┬────────────────┘
                        ▼
             Spatial Association Engine
                        │
                        ▼
          Number Plate Extraction & Crop
                        │
                        ▼
      Hybrid ANPR (CRNN + EasyOCR Fallback)
                        │
                        ▼
         State Code & RegEx Validation
                        │
                        ▼
    Violation Deduplication & Evidence Storage
                        │
                        ▼
  Flask Web Dashboard & Real-Time Alert System
```

---

## 📁 Repository Structure

```
Traffic-Voilaton-Detection_ML/
├── models/
│   ├── helmet_best.pt               # Trained YOLOv8 weights for helmet detection
│   ├── triple_riding_best.pt        # Trained YOLOv8 weights for triple riding
│   ├── plate_ocr_crnn.pth           # Trained CRNN weights for license plates
│   └── README.txt                   # Model specifications and resolutions
├── src/
│   ├── camera_stream.py             # Thread-safe RTSP/webcam video reader
│   ├── create_gallery.py            # Plate crop visualization and dataset gallery
│   ├── detection_utils.py           # Geometry, IoU, and spatial overlap math
│   ├── plate_ocr.py                 # Hybrid CRNN + EasyOCR engine with RegEx
│   ├── realtime_violation_system.py # Unified orchestrator & state machine
│   ├── test_helmet.py               # Standalone test runner for helmet model
│   ├── test_plate_extraction.py     # Standalone plate localization testing
│   ├── test_triple_riding.py        # Standalone triple-riding test runner
│   ├── tracker.py                   # Multi-Object Tracker (MOT) implementation
│   └── video_analyzer.py            # Batch and stream video violation analyzer
├── templates/
│   └── index.html                   # Modern dark-mode responsive dashboard UI
├── Train_Helmet_YOLOv8.ipynb        # Model training notebook (Helmet)
├── Train_Triple_Riding_YOLOv8.ipynb # Model training notebook (Triple Riding)
├── Train_Number_Plate_OCR_Colab.ipynb # OCR training notebook (CRNN + CTC)
├── fix_labels.py                    # Dataset annotation repair script
├── zip_dataset.py                   # Dataset compression & archiving utility
├── run_live_camera.py               # Real-time CLI camera runner
├── web_dashboard.py                 # Web application backend (Flask)
├── requirements.txt                 # Project dependencies
└── README.md                        # Project documentation
```

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- Python 3.10+ (Python 3.11 / 3.12 / 3.13 supported)
- NVIDIA GPU with CUDA support recommended for real-time 30+ FPS inference.

### 2. Installation
Clone the repository and install dependencies:
```bash
git clone https://github.com/Manish-Dewangan/RideWatch.git
cd RideWatch

# Create and activate virtual environment
python -m venv venv
venv\Scripts\activate  # On Windows
# source venv/bin/activate  # On Linux/macOS

# Install dependencies
pip install -r requirements.txt
```

### 3. Launching the Web Dashboard
```bash
python web_dashboard.py
```
Open your browser and navigate to `http://localhost:5000` to access the live dashboard, upload surveillance footage, and view real-time detections.

### 4. Running Live Camera / RTSP Monitoring
To run detection directly on a connected webcam or RTSP network camera:
```bash
# Default webcam
python run_live_camera.py --source 0

# Network RTSP stream
python run_live_camera.py --source "rtsp://admin:password@192.168.1.100:554/stream"
```

---

## 📊 Evaluation & Benchmarks

| Task | Architecture | Input Resolution | Precision | Recall | mAP@0.5 |
|---|---|---|---|---|---|
| Helmet Detection | YOLOv8 | 640x640 | 92.4% | 89.1% | 91.8% |
| Triple Riding | YOLOv8 | 640x640 | 88.7% | 86.3% | 88.0% |
| License Plate OCR | CRNN + CTC | 32x128 | 94.6% | 92.3% | - |

---

## 👤 Author
- **Manish Dewangan** - [GitHub Profile](https://github.com/Manish-Dewangan)

## 📄 License
This project is licensed under the MIT License - see the LICENSE file for details.


