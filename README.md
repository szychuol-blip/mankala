# Mankala MVP (Web)

Fast MVP web game with:

- Classic Mankala rules (6 pits + 1 store each side, 4 stones start)
- PvAI with 3 levels (easy, medium, hard)
- Local PvP (same device) and async PvP with Firebase Firestore (guest-only)
- Light / dark theme
- Mobile-friendly layout
- Simple animation: stones dropping from above into pits

## Publish on GitHub (public demo with GitHub Pages)

1. **Create a repository** on [GitHub](https://github.com/new) (e.g. `mankala`), **public**.
2. In this folder on your machine (**install [Git](https://git-scm.com/downloads)** if needed), run:

```bash
git init
git branch -M main
git add .
git commit -m "Mankala: web demo"
git remote add origin https://github.com/YOUR_USERNAME/mankala.git
git push -u origin main
```

3. **Enable Pages**: Repo → **Settings** → **Pages** → **Build and deployment** → **Source**: **Deploy from a branch** → Branch **`main`**, folder **`/` (root)** → Save.
4. After a minute or two, the site will be live at **`https://YOUR_USERNAME.github.io/mankala/`** (GitHub shows the exact URL under Pages).

Firebase async PvP stays optional: with `firebase-config.js` left as **`null`** (default), PvAI and local PvP work on the demo; online async only works after you add a real web config (see below).

## Run

Because this project uses browser ES modules and Firebase CDN, run it with any static server.

Option A (Python):

```bash
python -m http.server 5173
```

Then open: `http://localhost:5173`

Option B (VS Code/Cursor Live Server extension): serve workspace root.

## Firebase setup

1. Create a Firebase project.
2. Enable Firestore in test mode (for MVP).
3. Open `src/firebase-config.js` and set `window.__FIREBASE_CONFIG__` to your web config.
4. In Firestore, create rules for MVP:

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /games/{gameCode} {
      allow read, write: if true;
    }
  }
}
```

For production, lock these rules by auth and game membership.

## Gameplay rules (implemented)

- Pick stones from one of your non-empty pits.
- Distribute one by one counter-clockwise, skipping opponent store.
- If last stone lands in your store, you play again.
- If last stone lands in an empty pit on your side and opposite pit has stones, capture both to your store.
- Game ends when one side has no pit stones; remaining stones go to the other store.
- Winner is the player with more stones in store.

## AI levels

- Easy: mostly random legal moves
- Medium: one-step heuristic (best immediate score gain)
- Hard: minimax with alpha-beta pruning (depth 6)

## Files

- `index.html` UI structure
- `styles.css` mobile-first styles + animation
- `src/app.js` game controller and rendering
- `src/game.js` rules engine
- `src/ai.js` difficulty logic
- `src/firebase.js` Firestore async game operations
- `src/firebase-config.js` local Firebase config
