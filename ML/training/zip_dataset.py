import os
import zipfile
import sys
import time

def zip_folder(folder_path, output_zip):
    print(f"Creating zip file: {output_zip} ...")
    start_time = time.time()
    
    total_files = sum(len(files) for _, _, files in os.walk(folder_path))
    processed = 0
    
    with zipfile.ZipFile(output_zip, 'w', zipfile.ZIP_DEFLATED) as zipf:
        for root, dirs, files in os.walk(folder_path):
            for file in files:
                file_path = os.path.join(root, file)
                # create relative path inside zip
                arcname = os.path.relpath(file_path, os.path.dirname(folder_path))
                zipf.write(file_path, arcname)
                processed += 1
                if processed % 500 == 0 or processed == total_files:
                    percent = (processed / total_files) * 100
                    print(f"Progress: {processed}/{total_files} files ({percent:.1f}%)")
                    
    elapsed = time.time() - start_time
    zip_size = os.path.getsize(output_zip) / (1024 * 1024)
    print(f"\n[SUCCESS] Zipping completed in {elapsed:.1f}s!")
    print(f"[SUCCESS] Archive Created: {output_zip} ({zip_size:.2f} MB)")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Zip dataset folder for Colab")
    parser.add_argument("--target", type=str, default="Tripple_riding_dataset", help="Target directory to zip")
    parser.add_argument("--output", type=str, default="Tripple_riding_dataset.zip", help="Output zip filename")
    args = parser.parse_args()
    
    if os.path.exists(args.target):
        zip_folder(args.target, args.output)
    else:
        print(f"Error: {args.target} folder not found!")
