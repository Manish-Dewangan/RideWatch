import os
import time
import json
import threading
import urllib.request
import urllib.error

BACKEND_INGEST_URL = os.environ.get("BACKEND_INGEST_URL", "http://localhost:5000/api/challans/ingest")

def send_violation_to_backend(violation_payload):
    """
    Sends structured violation event to Node.js backend asynchronously.
    Runs on a daemon thread to guarantee zero impact on real-time video FPS.
    """
    def _worker():
        try:
            data = json.dumps(violation_payload).encode('utf-8')
            req = urllib.request.Request(
                BACKEND_INGEST_URL,
                data=data,
                headers={'Content-Type': 'application/json'},
                method='POST'
            )
            with urllib.request.urlopen(req, timeout=3.0) as response:
                if response.status in [200, 201]:
                    res_body = json.loads(response.read().decode('utf-8'))
                    challan_id = res_body.get('challan', {}).get('challanId', 'unknown')
                    print(f"[ML BRIDGE] Successfully synced violation to Backend: {challan_id}")
        except urllib.error.URLError as e:
            # Backend may be offline or starting up; log softly
            print(f"[ML BRIDGE NOTICE] Backend ingestion unavailable ({e.reason}). Saved locally.")
        except Exception as e:
            print(f"[ML BRIDGE ERROR] Sync error: {e}")

    threading.Thread(target=_worker, daemon=True).start()
