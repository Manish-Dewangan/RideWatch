import cv2
import threading
import time
import os
import numpy as np

class CameraStream:
    """
    Multi-threaded, lag-free camera & video stream reader.
    Supports:
      - Local Webcam index: 0, 1, 2...
      - IP Camera / Mobile WebCam URL: 'http://192.168.1.X:8080/video'
      - CCTV RTSP Stream: 'rtsp://user:pass@ip:port/stream'
      - Uploaded Video file path: 'uploads/test.mp4' (single playback run, NO loop)
    """
    def __init__(self, source=0, width=1280, height=720):
        self.raw_source = source
        self.width = width
        self.height = height
        
        self.is_file = False
        self.video_fps = 25.0
        
        self.cap = None
        self.frame = None
        self.is_running = False
        self.lock = threading.Lock()
        self.thread = None
        
        self.fps = 0.0
        self.frame_count = 0
        self.loop_count = 0
        self.start_time = time.time()
        self.last_frame_time = time.time()
        self.is_connected = False
        self.error_msg = ""
        
        self._setup_source(source)

    def _setup_source(self, source):
        # Parse source
        if isinstance(source, str):
            source = source.strip()
            if source.isdigit():
                self.source = int(source)
                return

            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            candidates = [
                source,
                os.path.join(base_dir, source),
                os.path.join(base_dir, "uploads", source),
                os.path.join(base_dir, "uploads", os.path.basename(source))
            ]
            matched_file = None
            for cand in candidates:
                if os.path.isfile(cand):
                    matched_file = os.path.abspath(cand)
                    break

            if matched_file is not None:
                self.source = matched_file
                self.is_file = True
                print(f"[VIDEO SOURCE] Video File Mode: {self.source}")
            else:
                self.source = source
        else:
            self.source = source


    def start(self):
        if self.is_running:
            return self
            
        self.is_running = True
        self.error_msg = ""
        
        # Standard OpenCV VideoCapture
        try:
            # Optimize RTSP buffer size for low latency
            if isinstance(self.source, str) and (self.source.startswith("rtsp://") or self.source.startswith("http://")):
                os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;udp|fflags;nobuffer|max_delay;500000"
                self.cap = cv2.VideoCapture(self.source, cv2.CAP_FFMPEG)
            elif self.is_file:
                self.cap = cv2.VideoCapture(self.source)
                fps = self.cap.get(cv2.CAP_PROP_FPS)
                if fps > 0 and not np.isnan(fps):
                    self.video_fps = fps
            else:
                # Local Webcam
                self.cap = cv2.VideoCapture(self.source, cv2.CAP_DSHOW if os.name == 'nt' and isinstance(self.source, int) else cv2.CAP_ANY)
                
            if self.cap.isOpened():
                if isinstance(self.source, int):
                    self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.width)
                    self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.height)
                    self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1) # Zero buffer for live feed
                    
                self.is_connected = True
            else:
                self.is_connected = False
                self.error_msg = f"Failed to open source: {self.source}"
        except Exception as e:
            self.is_connected = False
            self.error_msg = str(e)

        # For live camera streams, run background buffer pump.
        # For video files, read frames sequentially on consumer demand (zero frame dropping & 100% deterministic).
        if not self.is_file and self.is_connected:
            self.thread = threading.Thread(target=self._capture_loop, daemon=True)
            self.thread.start()
            
        return self

    def _capture_loop(self):
        fps_counter = 0
        fps_timer = time.time()
        
        while self.is_running:
            if self.cap is not None and self.cap.isOpened():
                ret, frame = self.cap.read()
                if ret and frame is not None:
                    with self.lock:
                        self.frame = frame
                        self.is_connected = True
                        
                    fps_counter += 1
                    if time.time() - fps_timer >= 1.0:
                        self.fps = round(fps_counter / (time.time() - fps_timer), 1)
                        fps_counter = 0
                        fps_timer = time.time()
                else:
                    time.sleep(0.02)
            else:
                time.sleep(0.1)

    def read(self):
        with self.lock:
            if not self.is_running or self.cap is None or not self.cap.isOpened():
                return False, None

            if self.is_file:
                # Read sequential frames without dropping so detector sees all violators
                ret, frame = self.cap.read()
                self.frame_count += 1

                if ret and frame is not None:
                    self.frame = frame
                    self.is_connected = True
                    return True, frame.copy()
                else:
                    # Video reached end of stream - seamlessly rewind to beginning for continuous surveillance
                    self.loop_count += 1
                    print(f"[VIDEO LOOP #{self.loop_count}] Video reached end, rewinding to beginning: {self.source}")
                    self.cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    ret, frame = self.cap.read()
                    if ret and frame is not None:
                        self.frame = frame
                        self.is_connected = True
                        return True, frame.copy()
                    else:
                        print(f"[VIDEO FINISHED] Video stream stopped: {self.source}")
                        self.is_connected = False
                        self.is_running = False
                        if self.cap is not None:
                            self.cap.release()
                            self.cap = None
                        return False, None
            else:
                # Live stream latest frame
                if self.frame is not None:
                    return True, self.frame.copy()
                return False, None

    def stop(self):
        self.is_running = False
        if self.thread is not None and self.thread.is_alive():
            self.thread.join(timeout=1.0)
        with self.lock:
            if self.cap is not None:
                self.cap.release()
                self.cap = None
        self.is_connected = False
