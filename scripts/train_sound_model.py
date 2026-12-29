"""Rebuilds src/sound-model.js from folders of songs. Needs ffmpeg, numpy and scikit-learn.

    python scripts/train_sound_model.py --ai DIR [DIR ...] --human DIR [DIR ...]

Keep some folders out of training and use them to test. The README says which songs were used.
"""
import argparse, json, pathlib, subprocess
from multiprocessing import Pool
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold, cross_val_predict

RATE, SIZE, REACH = 48000, 8192, 20  # Must match src/spectrum.js.
LOW, HIGH = int(5000 * SIZE / RATE), int(16000 * SIZE / RATE)
WINDOW = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(SIZE) / SIZE)).astype("f4")
# Songs are also saved again in other formats, so the model learns the sound and not the file type.
RESAVE = [None, ["-ar", "44100", "-c:a", "aac", "-b:a", "128k", "-f", "adts"],
          ["-ar", "44100", "-b:a", "160k", "-f", "mp3"], ["-ar", "48000", "-b:a", "192k", "-f", "mp3"]]


def ffmpeg(source, args, data=None):
    cmd = ["ffmpeg", "-loglevel", "quiet", "-i", source, "-t", "60", "-map", "0:a", *args, "-"]
    return subprocess.run(cmd, input=data, capture_output=True).stdout


def bumps(job):
    path, resave = job
    pcm = ["-ac", "1", "-ar", str(RATE), "-f", "f32le"]
    raw = ffmpeg(path, pcm) if resave is None else ffmpeg("-", pcm, ffmpeg(path, resave))
    x = np.frombuffer(raw[: len(raw) // 4 * 4], "f4")
    x = x[: len(x) // SIZE * SIZE].reshape(-1, SIZE)
    x = x[(x**2).mean(1) > 1e-7]
    if len(x) < 50:
        return None
    db = (10 * np.log10(np.abs(np.fft.rfft(x * WINDOW)) ** 2 + 1e-14)).mean(0)
    near = np.median(sliding_window_view(db[LOW - REACH : HIGH + REACH], 2 * REACH + 1), axis=1)
    return np.clip(db[LOW:HIGH] - near, 0, 5)


if __name__ == "__main__":
    ask = argparse.ArgumentParser()
    ask.add_argument("--ai", nargs="+", required=True)
    ask.add_argument("--human", nargs="+", required=True)
    args = ask.parse_args()
    jobs, labels = [], []
    for label, folders in ((1, args.ai), (0, args.human)):
        files = sorted(str(p) for d in folders for p in pathlib.Path(d).glob("*.mp3"))
        for i, path in enumerate(files):
            for resave in [None] + ([RESAVE[1 + (i // 3) % 3]] if i % 3 == 0 else []):
                jobs.append((path, resave))
                labels.append(label)
    with Pool() as pool:
        rows = pool.map(bumps, jobs, chunksize=2)
    keep = [i for i, r in enumerate(rows) if r is not None]
    x, y = np.stack([rows[i] for i in keep]), np.array([labels[i] for i in keep])
    songs = [jobs[i][0] for i in keep]
    model = LogisticRegression(C=0.01, class_weight="balanced", max_iter=3000)
    checked = cross_val_predict(model, x, y, cv=GroupKFold(5), groups=songs, method="decision_function")
    # Stay quiet unless a song scores higher than every human song did. A false alarm is the worse mistake.
    limit = float(checked[y == 0].max())
    model.fit(x, y)
    out = {"low": LOW, "limit": round(limit, 3), "start": round(float(model.intercept_[0]), 4),
           "weights": [round(float(w), 4) for w in model.coef_[0]]}
    target = pathlib.Path(__file__).resolve().parent.parent / "src" / "sound-model.js"
    target.write_text("// Made by scripts/train_sound_model.py. Don't edit by hand.\nexport default " + json.dumps(out) + ";\n")
    print(f"{len(songs)} recordings, {np.mean((checked > limit)[y == 1]):.1%} of AI ones caught in training checks")
