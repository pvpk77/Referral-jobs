# Recolours a short clip for a dashboard theme (hue only, greens and teals). Usage:
#   python3 recolor-video.py <name> <theme> <hue>   (run in apps/web/public/video; writes t/<theme>/video/<name>.*)
import subprocess, sys, os, json
import numpy as np, cv2
name, theme, hue = sys.argv[1], sys.argv[2], float(sys.argv[3])
src = f'{name}.mp4'
info = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', src]))['streams'][0]
w, h = info['width'], info['height']; fps = info['r_frame_rate']
out = f'../t/{theme}/video'; os.makedirs(out, exist_ok=True)

def recolor(rgb):
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV_FULL)  # H 0-255
    H = hsv[..., 0].astype(np.float32) * 360 / 256; S = hsv[..., 1]; V = hsv[..., 2]
    fam = (S >= 13) & (((H >= 85) & (H <= 192)) | ((H > 192) & (H <= 226) & (V < 90)))
    nh = (hue + np.clip(H - 150, -60, 60) * 0.3) % 360
    hsv[..., 0] = np.where(fam, (nh * 256 / 360).astype(np.uint8), hsv[..., 0])
    return cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB_FULL)

dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
tmp = f'/tmp/rv-{name}-{theme}.mkv'
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', tmp], stdin=subprocess.PIPE)
n = w * h * 3; first = None
while True:
    buf = dec.stdout.read(n)
    if len(buf) < n: break
    f = recolor(np.frombuffer(buf, np.uint8).reshape(h, w, 3))
    if first is None: first = f
    enc.stdin.write(f.tobytes())
enc.stdin.close(); enc.wait(); dec.wait()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', f'{out}/{name}.mp4'], check=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:v', 'libvpx-vp9', '-crf', '40', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '5', '-an', f'{out}/{name}.webm'], check=True)
poster = cv2.imread(f'{name}.webp', cv2.IMREAD_UNCHANGED) if os.path.exists(f'{name}.webp') else None
if poster is not None:
    rgb = cv2.cvtColor(poster[..., :3], cv2.COLOR_BGR2RGB)
    cv2.imwrite(f'{out}/{name}.webp', cv2.cvtColor(recolor(rgb), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_WEBP_QUALITY, 80])
os.remove(tmp); print('done', name, theme)
