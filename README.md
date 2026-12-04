# Interactive 3D Event Badge

An interactive 3D event badge for the web. Grab the card, throw it, swing it or spin it: the lanyard
is simulated with real physics, twists when the card spins, turns the card back as it unwinds, and
loops through the ring on the card's clip. The card and the lanyard are drawn at runtime from a few
separate images and two lines of text, so you can make the badge your own without an image editor
or any 3D software.

If you find it useful, give this repository a star ⭐

## Features

- Physics-based lanyard: drag, throw and swing the card
- 3D band with real thickness that twists with the card, and a torsion force that turns the card back
- Band loops through the ring on the card's clip
- Looks the same on phone, tablet and desktop
- Card and lanyard composed from a background, logo, photo and fabric texture: swap any of them
- Poster-style card front: big headline, black logo ribbons around the photo, name plate

## Inspiration

[Building an interactive 3D event badge with React Three Fiber](https://vercel.com/blog/building-an-interactive-3d-event-badge-with-react-three-fiber)

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router), React 19, TypeScript
- [three.js](https://threejs.org), [React Three Fiber](https://r3f.docs.pmnd.rs), [Drei](https://drei.docs.pmnd.rs)
- [react-three-rapier](https://github.com/pmndrs/react-three-rapier) (Rapier physics)
- Tailwind CSS 4
- Blender (card model)

## Getting started

Requires Node.js 20.9 or later.

```bash
git clone https://github.com/daffahaidar/interactive-3d-event-badge.git
cd interactive-3d-event-badge
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

| Command         | What it does                     |
| --------------- | -------------------------------- |
| `npm run dev`   | Start the development server     |
| `npm run build` | Build for production             |
| `npm run start` | Serve the production build       |
| `npm run lint`  | Run ESLint                       |

## Customization

The badge is set up with props on `<Band>` in `app/page.tsx`:

```tsx
<Band
  name="Daffa Haidar N. Z."
  role="Senior Software Engineer"
  title="Software Engineer"
  backText="Core Team"
  photo="/assets/images/daffa.png"
  logo="/assets/images/company-logo.png"
  cardBackground="/assets/images/card-texture.avif"
  lanyardFabric="/assets/images/lanyard-texture.jpg"
/>
```

| Prop             | What it is                                       | Where it appears                                          |
| ---------------- | ------------------------------------------------ | --------------------------------------------------------- |
| `cardBackground` | Background image, any size (portrait works best) | Both sides of the card, cropped to fill                   |
| `logo`           | Light logo on a transparent background (PNG)     | Ribbons on the card front, card back, the lanyard         |
| `photo`          | Portrait with a transparent background (PNG)     | Card front, between the two ribbons, on the bottom edge   |
| `lanyardFabric`  | Fabric texture (JPG or PNG)                      | The lanyard, under the logo                               |
| `name`           | Text                                             | Name plate on the card front                              |
| `role`           | Text                                             | Name plate on the card front                              |
| `title`          | Text, defaults to `role`                         | Big headline on the card front, one word per line         |
| `backText`       | Text, defaults to `role`                         | Card back, under the logo                                 |

Images are paths under `public/`. Every prop is optional: leave one out and that layer is skipped
(no `cardBackground` gives a plain white card). An image that fails to load is skipped too, with a
warning in the browser console. The headline uses Anton and the rest Poppins, both loaded in
`app/layout.tsx` with `next/font` and passed to the card through the `--font-anton` and
`--font-poppins` CSS variables.

The included artwork (photo and Digital Infinit branding) is only an example. Replace it with your own.

### Layout

The card and the lanyard are drawn on canvases in `cardSkin` and `lanyardPrint` in
`components/band.tsx`. Positions there are fractions of the card side or the lanyard print, so to
move or resize something, change its numbers.

- **Card:** each side is drawn at 1024 × 1430 px, the card's own ratio, so nothing is stretched. The
  hook covers the top 12 % of the middle of the card, so keep artwork below it.
- **Card front:** drawn back to front as background, halftone `dots`, `headline`, the first `ribbon`
  (behind the photo), photo, the second `ribbon` (in front of it) and `namePlate`. Each `ribbon` call
  sets its height, angle, the two colors of its gradient and where its row of logos starts.
- **Lanyard:** the print is 1024 × 256 px and repeats 3 times along the band. Its width runs along the
  band, with the left edge toward the neck. To change the count, edit the `-3` in `updateRibbon`.
  The fabric is cropped to its middle (zoom `1.4`) so dark vignette edges don't show, and mirrored in
  the right half so the repeats join without a seam.
- **Rivet:** `PRINT_GAP` is the spot across the print's width (0 = left edge, 1 = right edge) that is
  kept under the rivet. Keep the logo clear of it.

### Card model: `card.glb`

- The code expects meshes named `card`, `clip` (the ring) and `clamp` (the hook), and a material named
  `metal`. The card's own material is defined in code, so the model needs no textures.
- The card mesh's UVs set where each side is drawn: front at u 0–0.5, back at u 0.5–1, both from v 0
  (top) to v 0.757 (bottom). `CARD_V` and `SIDE_W`/`SIDE_H` in `components/band.tsx` follow them.
- The band's loop around the ring uses coordinates measured from this model (`LOOP` in
  `components/band.tsx`). If you replace the model, measure them again, or the band won't sit on the ring.

### Tuning

These constants are at the top of `components/band.tsx`:

| Constant         | Default | Effect                                              |
| ---------------- | ------- | --------------------------------------------------- |
| `HALF_WIDTH`     | `0.11`  | Half the width of the band                          |
| `HALF_THICKNESS` | `0.006` | Half the thickness of the band                      |
| `TORSION`        | `7.5`   | How strongly a twisted band turns the card back     |
| `GRIP`           | `25`    | How tightly a dragged card follows the pointer      |
| `RIVET_RUN`      | `0.05`  | Length of the riveted overlap above the ring        |

Camera, lights and gravity are set in `app/page.tsx`.

## Project structure

```text
app/page.tsx          Canvas, camera, lights and physics world
components/band.tsx   Lanyard band, card, artwork drawing, physics joints and torsion
public/assets/        Card model and images
```

## License

MIT © Daffa Haidar Nabil Zufar
