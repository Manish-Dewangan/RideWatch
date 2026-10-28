# 🛡️ RideWatch: Enterprise AI Traffic Enforcement & ANPR Platform

[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19.0+-blue.svg)](https://react.dev/)
[![Python](https://img.shields.io/badge/Python-3.10+-3776ab.svg)](https://www.python.org/)
[![PyTorch](https://img.shields.io/badge/PyTorch-2.0+-ee4c2c.svg)](https://pytorch.org/)
[![YOLOv8](https://img.shields.io/badge/YOLOv8-Ultralytics-00ffff.svg)](https://ultralytics.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**RideWatch** is an enterprise-grade, microservice-based Intelligent Traffic Surveillance and Automated Challan Enforcement System developed as a B.Tech final-year major project. It seamlessly bridges real-time Deep Learning computer vision pipelines with a government-style traffic management dashboard, role-based review queues, audit trails, and resilient database persistence.

---

## 🏗️ System Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                        RIDEWATCH ARCHITECTURE                          │
└────────────────────────────────────────────────────────────────────────┘

  [ Traffic Camera / Video Stream ]
                 │
                 ▼
  ┌─────────────────────────────────────────────────────────┐
  │         Python ML Inference Microservice (Port 5001)    │
  │  - YOLOv8 Helmet Violation Detection (helmet_best.pt)   │
  │  - YOLOv8 Triple Riding Detection (triple_riding_best) │
  │  - CRNN + EasyOCR Dual-Engine Number Plate Recognition   │
  │  - Stateful MOT Tracker & Frame Deduplication           │
  │  - Evidence Snapshot & Plate Crop Extractor             │
  └────────────────────────┬────────────────────────────────┘
                           │ Async REST / Webhook
                           ▼
  ┌─────────────────────────────────────────────────────────┐
  │           Node.js / Express Core API (Port 5000)        │
  │  - JWT Bearer Authentication & Strict RBAC              │
  │  - Formal Challan Lifecycle State Machine               │
  │  - Low-Confidence OCR Manual Queue Routing              │
  │  - Audit Logging (Non-repudiation) & Daily Analytics    │
  │  - CSV Export of Approved Register                      │
  │  - Evidence Management (Local & Cloudinary Storage)     │
  └─────────────┬───────────────────────────┬───────────────┘
                │                           │
                ▼                           ▼
  ┌───────────────────────────┐   ┌─────────────────────────┐
  │   Persistence Layer       │   │   React Admin Dashboard │
  │ - MongoDB Atlas / Local   │   │   (Port 3000)           │
  │ - Resilient File Fallback │   │ - Vite + Tailwind CSS   │
  │   Store (data/*.json)     │   │ - 10 Operational Views  │
  └───────────────────────────┘   │ - Human-in-the-Loop OCR │
                                  │ - Interactive Modals    │
                                  └─────────────────────────┘
```

---

## 🌟 Key Functional Capabilities

1. **AI Traffic Violation Detection**:
   - **No Helmet Violation**: Detects motorcycle drivers and pillion riders operating without safety helmets.
   - **Triple Riding Violation**: Detects over-capacity motorcycles carrying three or more riders.
   - **Automated Number Plate Recognition (ANPR)**: Dual-engine CRNN and EasyOCR system with Indian State Code syntax enforcement (`^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$`) and optical confusion resolution (`0 <-> D/O`, `8 <-> B`, `1 <-> I`).
2. **Human-in-the-Loop Review Workflow**:
   - **Low-Confidence Routing**: Automatically routes OCR extractions below threshold (<40%) or unreadable formats into the **Manual Verification Queue**.
   - **Plate Number Correction**: Reviewers can edit misread plates while preserving original OCR reads and audit rationale.
   - **Mandatory Justification**: Rejection, voiding, and plate modifications require substantive documented reasons (minimum 5 characters).
3. **Role-Based Access Control (RBAC)**:
   - **Super Admin (`super_admin`)**: Full system control, user management, system settings, and exclusive authority to void approved challans.
   - **Reviewing Admin (`reviewing_admin`)**: Case review, evidence inspection, plate correction, approval, and rejection.
   - **Read-Only Auditor (`auditor`)**: Read-only oversight of challan queues, audit logs, and analytics; restricted from write or approval actions.
4. **Resilient Persistence**:
   - Seamless dual-mode storage: Connects to **MongoDB** (`mongodb://localhost:27017/ridewatch_db` or Atlas) when available, and automatically falls back to an **offline durable disk store** (`backend/data/*.json`) when MongoDB is offline, guaranteeing zero data loss.
5. **No Docker Requirement**:
   - All components run natively on Windows using native Node.js and Python development processes.

---

## 📁 Repository Directory Structure

```
Traffic-Voilaton-Detection_ML/
├── Backend/                         # Node.js Express REST API (Port 5000)
│   ├── config/                     # Configuration and database connectors
│   ├── controllers/                # Business logic controllers
│   ├── middleware/                 # JWT authentication, RBAC, and input validation
│   ├── models/                     # Mongoose models & storage adapters
│   ├── routes/                     # Express REST route definitions
│   ├── scripts/                    # Database seeding scripts
│   ├── services/                   # State machine & offline storage engine
│   ├── tests/                      # Automated test suites (workflow & regression)
│   ├── .env.example                # Sample environment configuration
│   └── package.json                # Backend dependencies and test scripts
├── Frontend/                        # React 19 + Vite + Tailwind CSS Dashboard (Port 3000)
│   ├── src/
│   │   ├── components/             # Reusable UI widgets and navigation
│   │   ├── context/                # Authentication & Theme state
│   │   ├── pages/                  # 10 dedicated management views
│   │   └── services/               # API client
│   ├── package.json                # Frontend dependencies
│   └── vite.config.js              # Vite bundler configuration
├── ML/                              # Machine Learning Pipeline & Microservice (Port 5001)
│   ├── models/                     # Model weights (helmet_best.pt, triple_riding_best.pt, plate_ocr_crnn.pth)
│   ├── src/                        # Core ML modules (camera_stream, tracker, plate_ocr, etc.)
│   ├── uploads/                    # Test surveillance video inputs
│   ├── runs/                       # Generated snapshots, crops, and logs
│   ├── app.py                      # Headless Python ML microservice (Inference & MJPEG Stream)
│   ├── bridge_client.py            # Async REST webhook emitter to Backend
│   ├── tests/                      # Real video inference integration tests
│   └── requirements.txt            # Python dependencies
├── scripts/                        # Multi-service Windows launchers (.bat & .ps1)
├── .gitignore                      # Git exclusion rules
├── architecture_report.md          # Architectural audit document
├── target_design_spec.md           # Engineering specifications
├── PROGRESS.md                     # Verification progress log
└── README.md                       # Main documentation
```

---

## 🚀 Windows Quick Start Guide

### Prerequisites
- **Node.js**: v18.0.0 or higher (`node -v`)
- **Python**: 3.10 to 3.13 (`python --version`) with PyTorch, Ultralytics, and OpenCV installed.
- **MongoDB** *(Optional)*: Running on `localhost:27017` or MongoDB Atlas URI (offline fallback active if omitted).

---

### Option 1: One-Click Windows Launcher

Double-click `run_all_windows.bat` in the repository root or run via PowerShell:

```powershell
.\scripts\run_all_windows.ps1
```

This launches all three microservices in independent, labeled terminal windows.

---

### Option 2: Individual Service Execution

#### 1. Backend Service (Port 5000)
```powershell
cd Backend
npm install
npm run seed     # Seeds demo users, configuration, and sample cases
npm start
```
*Health check:* `http://localhost:5000/api/health`

#### 2. Python ML Inference Microservice (Port 5001)
```powershell
cd ML
pip install -r requirements.txt
python app.py
```
*Health check:* `http://localhost:5001/api/health`

#### 3. React Admin Dashboard (Port 3000)
```powershell
cd Frontend
npm install
npm run dev
```
*Access application:* `http://localhost:3000`

---

## 🔑 Default Demo Accounts

| Role | Username | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `admin` | `Admin@123` | Full administrative control, system settings, voiding |
| **Reviewing Admin** | `reviewer` | `Review@123` | Approve/reject cases, manual OCR plate corrections |
| **Read-Only Auditor** | `auditor` | `Audit@123` | Read-only audit logs, analytics, export registers |

> *Note: Passwords can be overridden via `ADMIN_SEED_PASSWORD`, `REVIEWER_SEED_PASSWORD`, and `AUDITOR_SEED_PASSWORD` in `backend/.env`.*

---

## 🧪 Verification and Test Results

### 1. Backend Automated Test Suite
Run from `Backend/`:
```bash
cd Backend
npm test
```
**Results:** **16 passed, 0 failed** across 2 suites:
- `workflow.test.js`: Health checks, authentication, RBAC, low-confidence queue routing, plate correction, approval, rejection reasons, audit trail, analytics, CSV export.
- `regression.test.js`: Missing request validation, JWT expiration/forgery rejection, auditor security boundaries, invalid state transitions, 60s duplicate event suppression, unreadable plate approval prevention, and evidence fallback.

### 2. Frontend Production Build
Run from `Frontend/`:
```bash
cd Frontend
npm run build
```
**Results:** **✓ 2011 modules transformed**, 0 errors, compiled in 2.14s into `dist/`.

### 3. Real ML Video Inference Verification
Run from `ML/`:
```bash
cd ML
python tests/test_real_video_pipeline.py
```
**Results:**
- Model initialization: `models/triple_riding_best.pt`, `models/helmet_best.pt`, `models/plate_ocr_crnn.pth` all loaded cleanly on CPU.
- Video input: `uploads/dekh_second_ka_video_banana.mp4` (240 frames, 24 FPS).
- Real detection: Captured `NO_HELMET` violation, extracted plate `MH01PP1231` (71% OCR confidence), and deduplicated across 50 frames with 0 duplicate challans.

---

## 🌐 API Reference Summary

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | System status, database health, environment |
| `POST` | `/api/auth/login` | Public | Authenticate user and issue JWT Bearer token |
| `GET` | `/api/auth/profile` | Authenticated | Retrieve current user profile and role |
| `GET` | `/api/auth/users` | Super Admin | Manage system administrative users |
| `POST` | `/api/challans/ingest` | ML Service | Ingest detection event from Python microservice |
| `GET` | `/api/challans` | Authenticated | Paginated challans with search and status filters |
| `GET` | `/api/challans/manual-queue` | Authenticated | Low-confidence / unreadable OCR review queue |
| `GET` | `/api/challans/approved` | Authenticated | Final approved official challan register |
| `GET` | `/api/challans/rejected` | Authenticated | Rejected and voided challan archive |
| `GET` | `/api/challans/:id` | Authenticated | Detailed case file with evidence URLs and history |
| `POST` | `/api/challans/:id/approve` | Reviewer/Admin | Approve verified challan and update register |
| `POST` | `/api/challans/:id/reject` | Reviewer/Admin | Reject challan with mandatory documented reason |
| `POST` | `/api/challans/:id/correct-plate`| Reviewer/Admin | Correct OCR misread with audit history |
| `POST` | `/api/challans/:id/void` | Super Admin | Void previously approved challan record |
| `GET` | `/api/challans/export/csv` | Authenticated | Export approved register as CSV |
| `GET` | `/api/analytics/dashboard-summary`| Authenticated | Real-time statistics, violation counts, daily trends |
| `GET` | `/api/audit` | Authenticated | Immutable tamper-evident audit logs |
| `GET` | `/api/settings` | Authenticated | Retrieve configurable system thresholds |
| `PUT` | `/api/settings` | Super Admin | Update OCR and model confidence thresholds |
| `GET` | `/api/evidence/file/:filename` | Public | Stream local evidence asset or SVG placeholder |

---

## ⚙️ External Integration & Fallback Behavior

### Database
- Configured in `backend/.env` via `MONGODB_URI`.
- If MongoDB is available, records persist in `mongodb://localhost:27017/ridewatch_db`.
- If MongoDB is offline, the system automatically activates `services/dbFallbackStore.js` and persists records to `backend/data/*.json`. Data is fully durable across restarts.

### Evidence Storage (Cloudinary)
- Configured in `backend/.env` (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`).
- While credentials are empty or placeholders, evidence is saved to `runs/realtime_violations/` and served via `/api/evidence/file/`.
- Once valid Cloudinary credentials are provided, new uploads automatically stream to the configured cloud bucket.

---

## 📄 License
MIT License — Final Year B.Tech Computer Science & Engineering Major Project.
