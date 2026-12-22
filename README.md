# Domino Draw

Draw lines of domino tiles across little 3D worlds, tip them over, and land a
falling tile (or a marble) on the button.

## Play

**Double-click `Domino Draw.html`**, then press **Play** (or Space). That's the
whole game in one file. It runs in any modern browser, with no install or
internet needed.

Next time the button says **Continue** and takes you straight back to the level
you were on. **All levels** opens the level list.

### Controls

| Action | How |
| --- | --- |
| Draw tiles | Pen tool (Tab), then drag across the ground |
| Join or fork | Start on, or let go near, any standing tile. A blue ring shows what you will join |
| Fix a line | Pull the pen back to erase, or start on the last tile to carry on |
| Straight line | Hold Shift while drawing |
| Start the wave | Space (or **Tip starter**) tips the gold tile. Keep holding Space to speed it up |
| Tip any tile | Hand tool: click it, and it falls away from the side you clicked |
| Camera | Drag to orbit, right-drag to pan, scroll to zoom, WASD to look, F to frame |
| Undo / reset | Z undoes a line · R stands every tile back up · Shift+R restarts the level |
| Pause / menu | Esc |

### How a level works

Every level has one **gold starter tile**. Only the wave that comes from it can
press buttons, throw switches or collect orbs, so your line has to connect. The
wave runs up and down ramps but stops at ledges and gaps; a red ring marks the
spot where it died.

### Puzzle types

- **Button**: carry the wave to the gold button within your tile budget.
- **Twin**: two buttons, so the wave has to fork.
- **In order**: numbered buttons that must go down 1, 2, 3.
- **In sync**: two buttons that must go down almost together.
- **Key orbs**: the button stays locked until the wave has hit all three orbs.
- **Stones**: free dark lines carry the wave across, if you pick the right ones.
- **Traps**: red pads fail the run if a tile lands on them.
- **1 stroke**: the whole route must be one continuous line.
- **Marble**: tip a tile onto the blue switch to drop the marble down a steel
  zig-zag tower. Rolling marbles carry the wave on to any tiles in their way.

There are 26 levels across five areas; three bonus orbs per level add to your score.

## Develop

Needs [Node.js](https://nodejs.org/) 20 or newer.

```
npm install
npm run dev      # play while you edit; changes show up right away
npm run build    # rebuilds "Domino Draw.html"
npm test         # rebuilds, then plays every level in Chrome (about 25 seconds)
```

Always finish with `npm run build` or `npm test`, or the file you double-click
will still be the old version.

To test one thing, name it: `npm test -- drawing`, or
`npm test -- levels garden-stones` for a single level. The parts are `puzzles`,
`levels`, `game` and `drawing`.

Code lives in `src/`:

- `puzzles.js`: level data
- `environments.js`: the five worlds
- `builder.js`: scenery, ramps, buttons and marble tracks
- `domino.js`: the tiles
- `game.js`: drawing, physics and rules
- `pace.js`: lowers sharpness on slow machines to keep play smooth
- `main.js`, `index.html`, `style.css`: menus and HUD
