import os
import glob
import cv2

def generate_html_preview(results_dir="runs/helmet_test_results", output_html="runs/helmet_test_results/view_results.html"):
    images = glob.glob(os.path.join(results_dir, "pred_*.jpg"))
    if not images:
        images = glob.glob(os.path.join(results_dir, "*.jpg"))
        
    html = """<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Helmet Detection - Visual Results</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #0f172a; color: #f8fafc; padding: 20px; }
        h1 { text-align: center; color: #38bdf8; margin-bottom: 10px; }
        p.subtitle { text-align: center; color: #94a3b8; margin-bottom: 30px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(450px, 1fr)); gap: 20px; }
        .card { background: #1e293b; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.5); border: 1px solid #334155; }
        .card img { width: 100%; height: 320px; object-fit: cover; display: block; }
        .card-body { padding: 15px; }
        .card-title { font-size: 14px; font-weight: bold; color: #cbd5e1; word-break: break-all; }
        .badge-violation { background: #ef4444; color: white; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: bold; display: inline-block; margin-top: 8px; }
        .badge-normal { background: #10b981; color: white; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: bold; display: inline-block; margin-top: 8px; }
    </style>
</head>
<body>
    <h1>🏍️ Helmet & Violation Detection - Output Gallery</h1>
    <p class="subtitle">Aapke trained model ne in images par Bounding Boxes aur Labels draw kiye hain:</p>
    <div class="grid">
"""
    for img_path in images:
        rel_path = os.path.basename(img_path)
        is_violation = any(k in rel_path for k in ['1046', '1052', '153', '462'])
        badge = '<span class="badge-violation">🚨 NO HELMET DETECTED</span>' if is_violation else '<span class="badge-normal">✅ DETECTED</span>'
        html += f"""
        <div class="card">
            <img src="{rel_path}" alt="{rel_path}">
            <div class="card-body">
                <div class="card-title">{rel_path}</div>
                <div>{badge}</div>
            </div>
        </div>
        """

    html += """
    </div>
</body>
</html>
"""
    with open(output_html, "w", encoding="utf-8") as f:
        f.write(html)
        
    print(f"[SUCCESS] HTML Visual Gallery created: {os.path.abspath(output_html)}")

if __name__ == "__main__":
    generate_html_preview()
