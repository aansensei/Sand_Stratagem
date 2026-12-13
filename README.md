# Binh Tiên Sa Bàn (兵仙沙盤): The War Table of Han Xin

**VI:** Game chiến thuật công thành & hậu cần tự động lấy bối cảnh Hán–Sở Tranh Hùng (206–202 TCN), xây dựng bằng HTML5 Canvas 2D thuần, ES Modules và Web Audio API.  
**EN:** A Chu–Han Contention (206–202 BCE) tactical siege, logistics, and auto-battler built with pure HTML5 Canvas 2D, Vanilla JS ES Modules, and procedural Web Audio API.

---

## Quickstart / Chạy Ngay Không Cần Build

Zero npm dependencies or build tools required. Serve the folder with any static HTTP server (ES Modules require HTTP/HTTPS rather than `file://`):

```bash
# Option 1: Python 3
python3 -m http.server 8080

# Option 2: Node.js (npx)
npx serve .
```

Then open `http://localhost:8080` in your browser.  
*(Mở trình duyệt tại `http://localhost:8080`, hỗ trợ chuyển đổi ngôn ngữ **VI | EN** tức thì ngay trên thanh HUD.)*

---

## Gameplay Loop / Chu Trình Chiến Dịch (3 Giai Đoạn)

1. **Logistics & Siege Council (Điểm Binh & Cân Lương):**
   - Spend **Gold (Vàng)** and **Provisions (Lương Thảo)** on Shield Infantry (**步**), Heavy Cavalry (**騎**, 2× provisions upkeep), Crossbowmen (**弓**), and Siege Rams (**車**).
   - Choose **0–3 Days to Besiege (Vây Thành)** to weaken Chu Gates (-15% HP/day) and Chu Morale (-10/day) at the cost of extra Provisions. Negative provisions cause starvation (-20% Han Morale).
   - Optionally spend Gold on **Scouts (Thám Mã)** to unmask hidden Chu ambushers (`?`) in forests and behind walls.
2. **War-Table Deployment (Bày Binh Bố Trận):**
   - Place units on the `14×9` grid (click to place, drag to reposition, right-click to recall).
   - **Death Ground (Bối Thủy Nhất Chiến):** Deploying a Han unit with a `RIVER` tile directly at its back grants **+35% ATK**, immunity to routing, and **+15% damage taken**.
3. **Real-Time Auto-Battle & Stratagems (Khai Chiến & Tung Kế):**
   - Control battle pace (`Pause`, `1x`, `2x`, or press `Space`).
   - Trigger Han Xin’s 3 Stratagems:
     - **Feint at Chencang (Ám Độ Trần Thương):** Phantom banner & smoke that taunts nearby Chu units for 6s.
     - **Four-Sided Ambush (Phục Binh Tứ Phía):** +50% speed and guaranteed morale-shock strike for flanking/concealed Han units for 5s.
     - **Songs of Chu (Tứ Diện Sở Ca):** Area morale drain (-25 Morale, amplified on weakened or besieged defenders).

---

## Dynamic Chu AI Engine / Hệ Thống AI Quân Sở Theo Thế Trận

Every battle uses a visible **Battle Seed** (e.g., `CHU-7492`) powered by deterministic **Mulberry32 PRNG**:
- **`aiDoctrine.js`:** 5 distinct Chu doctrines (`IRON_WALL`, `HAMMER_AND_ANVIL`, `KILL_ZONE`, `XIANG_YU_VANGUARD`, `DECEPTIVE_TRAP`).
- **`aiComposer.js`:** Dynamically drafts Chu units within the stage budget with ±15% composition variance.
- **`aiDeployer.js`:** Evaluates all valid defender tiles via an Influence/Utility score (`terrain + chokepoint + elevation + doctrine + synergy - crowding`) and samples placements using **Top-K Softmax**.

---

## Project Structure / Cấu Trúc Dự Án

```text
binh-tien-sa-ban/
├── index.html
├── README.md
├── css/
│   └── style.css
└── js/
    ├── main.js
    ├── core/
    │   ├── i18n.js
    │   ├── rng.js
    │   └── constants.js
    ├── data/
    │   └── stages.js
    ├── ai/
    │   ├── aiDoctrine.js
    │   ├── aiComposer.js
    │   └── aiDeployer.js
    ├── sim/
    │   ├── battleEngine.js
    │   └── stratagems.js
    ├── render/
    │   ├── boardRenderer.js
    │   ├── unitRenderer.js
    │   └── fxPool.js
    └── audio/
        └── soundEngine.js
```
