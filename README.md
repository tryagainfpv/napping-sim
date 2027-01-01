# Napping Simulator

**[Play it](https://tryagainfpv.github.io/napping-sim/)** on a computer or a phone.

![A pixel art studio apartment with a ginger cat and a sleeping human](img/preview.png)

You're a fluffy cat. Your human just lay down for a midday nap, and the whole apartment has other plans: the phone rings, the kettle whistles, a pigeon has opinions. Run to each racket, win a quick minigame with your paw, and see how long you can keep them asleep.

## Controls

| | Computer | Phone |
|---|---|---|
| Move | WASD, arrows or click | Tap (zoomies are automatic) |
| Fix something | Space nearby, or click its bubble | Tap its bubble |
| Minigames | Mouse, or WASD and Space | Finger |
| Purr them back to sleep | Hold Space by the bed | Hold Paw by the bed |
| Zoomies | Shift | Automatic |
| Leave a minigame | Esc or Back out | Back out |
| Pause | P | Pause |

Pick one of five cats: Marmalade, Domino, Smokey, Snowball or Patches.

Every chore you finish wins back sleep, and more if you're quick. Trouble comes in waves of up to three at once. Clear a wave fast and they'll sleep right through it. The bar under each bubble shows how long until it's at full blast, so do the shortest one first. Each minigame is on a clock: run out or slip up and the noise gets louder, then you go again. One real second is one minute of nap.

## Files

There is no build step. Everything is plain HTML and JavaScript.

- `index.html`: page, menus and on-screen panels
- `game.js`: the apartment, the cat, the chores and the difficulty (see `EASY`)
- `mini.js`: the 16 close-up minigames
- `vendor/`, `fonts/`: three.js (MIT) and Pixelify Sans (OFL), with their licenses

To run it locally: `python3 -m http.server`, then open http://localhost:8000.
