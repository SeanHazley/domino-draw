# Domino Draw

Draw lines of domino tiles across little 3D worlds, tip them over, and land a
falling tile (or a marble) on the button.

## Play

**Double-click `Domino Draw.html`.** That's the whole game in one file. It runs
in any modern browser, with no install or internet needed.

(`index.html` is the developer page. Opened straight from disk it only shows a
note pointing you back here.)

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
npm run dev        # dev server at http://127.0.0.1:5173/ (opens the browser)
npm run build      # rebuilds "Domino Draw.html"
```

Tests (all but the first two need `npm run dev` running in another terminal):

```
npm run test:puzzles
npm run test:standalone
npm run test:levels     # solves every level with the real physics
npm run test:drawing    # plays with a real mouse and keyboard
npm run test:orbs
npm run test:launch
```

Code lives in `src/`: `puzzles.js` (level data), `environments.js` (the five
worlds), `builder.js` (scenery, ramps, buttons, marble tracks), `game.js`
(drawing, physics and rules) and `main.js` (menus and HUD).
