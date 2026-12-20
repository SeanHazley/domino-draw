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
| Tip a line | Hand tool: click a tile. Or press Space to tip the newest line |
| Camera | Drag to orbit, right-drag to pan, scroll to zoom, WASD to look, F to frame |
| Undo / reset | Z undoes a line · R stands every tile back up · Shift+R restarts the level |
| Pause / menu | Esc |

### Puzzle types

- **Button**: get a falling tile onto the gold button within your tile budget.
- **Twin**: two buttons, so the wave has to fork.
- **Traps**: red pads fail the run if a tile lands on them.
- **1 stroke**: the whole route must be one continuous line.
- **Marble**: tip a tile onto the blue switch to drop the marble down a steel
  zig-zag tower. Rolling marbles knock over any tiles in their way.

Each area has several puzzles; three bonus orbs per level add to your score.

## Develop

Needs [Node.js](https://nodejs.org/) 20 or newer.

```
npm install
npm run dev        # dev server at http://127.0.0.1:5173/ (opens the browser)
npm run build      # rebuilds "Domino Draw.html"
```

Tests (`test:orbs` and `test:launch` need `npm run dev` running):

```
npm run test:puzzles
npm run test:standalone
npm run test:orbs
npm run test:launch
```

Code lives in `src/`: `puzzles.js` (level data), `environments.js` (the five
worlds), `builder.js` (scenery, ramps, buttons, marble tracks), `game.js`
(drawing, physics and rules) and `main.js` (menus and HUD).
