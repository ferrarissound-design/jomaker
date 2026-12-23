# Runtime sprites

The source PNGs are in the repository root. File stems match the originals.
The dinosaur and spike frames retain the original transparent padding and aspect
ratio. Enemy sheets keep their original dimensions for frame extraction.
The three human characters use their original PNG sheets directly.

To regenerate these WebPs from the repository root with ImageMagick 6, run

```bash
for file in {029A,7B1D,594F,9028,B100,70FE,9914,51CF}*.png; do
  convert "$file" -resize 384x384 -strip -quality 92 "src/assets/sprites/${file%.png}.webp"
done
for file in {9475,F0D6,BC07}*.png; do
  convert "$file" -strip -quality 92 "src/assets/sprites/${file%.png}.webp"
done
```

The spike bounds in `src/tile-art.js` are measured in the 384px WebP.
The dinosaur foot anchors in both renderers use normalized coordinates from
the 1254px PNGs.
