# Character models

People and animations from the [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox),
MIT licence (see `LICENSE-rocketbox.md`; keep that file with the models).

The originals are about 60 MB per person. These copies are made for the web: duplicate vertices removed, only the
mouth and blink shapes kept, animations cut to 24 s at half the frame rate, textures resized to WebP, and the files
packed with meshopt compression.

| File | Rocketbox original |
|---|---|
| `judge.glb` | Male_Adult_03 (the robe and wig are added in `src/three/judgeOutfit.ts`) |
| `prosecutor.glb` | Business_Male_01 |
| `defense.glb` | Business_Female_01 |
| `juror-1.glb` | Business_Female_02 |
| `juror-2.glb` | Male_Adult_04 |
| `juror-3.glb` | Male_Adult_13 |
| `m-*.glb`, `f-*.glb` | Shared animations for men and women |
