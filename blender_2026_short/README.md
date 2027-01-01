# `blender_2026_short` — Procedural 3D Scene Generator

This folder contains the Python scene generator targeting **Blender 4.5.15** for the 2026 short film.

## Structure

| Path | Description |
| :--- | :--- |
| `src/build_scene.py` | Procedural 3D scene builder (geometry, lighting, cameras, and animation setup). |

> Note: Generated `.blend` files and render directories (`frames/`, `output/`, `qc/`) are git-ignored.

## Usage

Run headlessly with Blender 4.5.15:

```bash
blender --background --python blender_2026_short/src/build_scene.py
```
