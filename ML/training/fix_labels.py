import os
import glob

def polygon_to_bbox(coords):
    xs = coords[0::2]
    ys = coords[1::2]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    x_center = (min_x + max_x) / 2.0
    y_center = (min_y + max_y) / 2.0
    width = max_x - min_x
    height = max_y - min_y
    return x_center, y_center, width, height

def clean_dataset_labels(base_dir="Helmet_Dataset"):
    fixed_files = 0
    total_files = 0
    
    for txt_path in glob.glob(f"{base_dir}/**/*.txt", recursive=True):
        if "README" in txt_path or "LICENSE" in txt_path:
            continue
        total_files += 1
        new_lines = []
        modified = False
        
        with open(txt_path, "r") as f:
            lines = f.readlines()
            
        for line in lines:
            parts = line.strip().split()
            if not parts:
                continue
            cls_id = parts[0]
            values = [float(v) for v in parts[1:]]
            
            if len(values) == 4:
                # Standard bbox (class, x, y, w, h)
                new_lines.append(f"{cls_id} {values[0]:.6f} {values[1]:.6f} {values[2]:.6f} {values[3]:.6f}\n")
            elif len(values) > 4:
                # Polygon coordinates -> convert to standard bbox
                xc, yc, w, h = polygon_to_bbox(values)
                new_lines.append(f"{cls_id} {xc:.6f} {yc:.6f} {w:.6f} {h:.6f}\n")
                modified = True
                
        if modified:
            with open(txt_path, "w") as f:
                f.writelines(new_lines)
            fixed_files += 1
            
    print(f"[SUCCESS] Scanned {total_files} label files in {base_dir}. Fixed {fixed_files} polygon segmentation files into clean bounding boxes!")

if __name__ == "__main__":
    clean_dataset_labels("Helmet_Dataset")
