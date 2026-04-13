# AXION Platform v2.0

**AXION** is a satellite-based interactive web platform featuring a Game Store, two fully working 3D games, a voxel Builder with GLB export, and ESP32 glove input support.

---

## 🚀 Quick Start

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser.

---

## 🗂️ Project Structure

```
axion-platform/
├── server.js            ← Express server (port 3000)
├── package.json
└── public/
    ├── index.html
    ├── css/
    │   └── style.css
    └── js/
        ├── main.js      ← App state, UI, bootstrap, main loop
        ├── input.js     ← Unified INPUT layer (keyboard/mouse/ESP32)
        ├── builder.js   ← Voxel builder + GLB export
        ├── store.js     ← Game store animated background
        └── games/
            ├── space.js   ← Space Exploration (Three.js 3D)
            └── racing.js  ← Endless Car Racing (Three.js 3D)
```

---

## 🛰️ Features

### Builder Mode
- Place, Remove, Paint, Select voxel blocks
- Orbit / Pan / Zoom camera
- 16-colour palette
- Export to **GLB** (Blender-compatible) or JSON
- Camera presets: Front, Top, Right, Left, ISO, Perspective

### Game Store
- Animated star-field satellite UI
- Two launchable games

### App 01 — Space Exploration
- Three.js 3D spaceship
- 7 explorable planets with atmospheres + rings
- 60 tumbling asteroids
- Galaxy star-field (8,000 stars)
- Controls: **WASD / Arrows** move, **Mouse drag** look, **Q/E** roll, **Shift** boost
- Gyroscope support (mobile)
- ESP32 gesture hooks

### App 02 — Endless Racing
- Infinite scrolling 3-lane road
- Detailed player car with headlights
- Traffic obstacle system (pooled)
- Increasing difficulty levels
- Controls: **← →** lane change, **↑** accelerate, **↓** brake
- ESP32 gesture support

---

## ⚙️ ESP32 Integration

Send sensor data from ESP32:

```
POST http://SERVER_IP:3000/gyro
Content-Type: application/json

{
  "x": 15.5,
  "y": -8.2,
  "flex1": 80,
  "flex2": 20,
  "flex3": 10,
  "flex4": 15,
  "flex5": 5
}
```

Or use the in-browser **▶ SIMULATE INPUT** button in the ESP32 panel.

### Gesture Mapping
| Gesture | Action |
|---------|--------|
| ✊ Fist (all >58%) | Melee / Brake |
| ☝ Point (index only) | Shoot / Accelerate |
| 🖐 Open (all <42%) | Shield / Boost |
| ✌ Peace (index+middle) | Dash / Lane Right |
| 👍 Thumb only | Jump / Lane Left |

---

## 📱 Mobile Support

- Responsive layout
- Gyroscope: tap **📡 GYRO** in the toolbar then grant permission
- Controls spaceship tilt in Space Exploration

---

## 🔧 Export to Blender

1. Build something in Builder Mode
2. Click **↓ Export GLB (Blender)**
3. Open Blender → File → Import → glTF 2.0 → select `.glb`

---

## 🌐 Deployment

Fully compatible with **Vercel**, **Render**, **Railway**, or any Node.js host.

Set `PORT` environment variable if needed (defaults to 3000).
