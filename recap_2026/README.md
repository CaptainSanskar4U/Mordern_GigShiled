# `recap_2026` — Spider-Verse × Nolan 2.5D Recap Pipeline

This folder contains the storyboard, procedural audio synthesizer, and 2.5D halftone compositor for the **2026 personal recap short**.

## Structure

| Path | Description |
| :--- | :--- |
| `04_storyboard/master_shot_bible.md` | 18-shot Spider-Verse × Nolan master shot bible (timing, framing, camera intent, transitions). |
| `scripts/build_audio.py` | Procedural 48 kHz score and SFX synthesis pipeline. |
| `scripts/build_film.py` | 2.5D motion and halftone compositor that assembles keyframes and audio into the final film. |

> Note: Large binary outputs (`01_refs/`, `02_keyframes/`, `03_audio/`, `05_qc/`, `output/`) are git-ignored.

## Usage

```bash
# 1. Synthesize the 48 kHz audio track
python recap_2026/scripts/build_audio.py

# 2. Composite the final video
python recap_2026/scripts/build_film.py
```

## Story Brief

See [`../2026.md`](../2026.md) at the repository root for the narrative brief.
