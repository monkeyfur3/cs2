# Iron Range

## Game Description
一款以軍事訓練場為背景的 3D 第一人稱射擊網頁原型。
地圖布局參考戰術射擊遊戲常見的中路、A區與B區設計，使用自製幾何場景，不含原作素材。

## Assets
場景工業建築使用 Kenney 的 [City Kit Industrial 2.0](https://kenney.nl/assets/city-kit-industrial)，授權為 CC0 1.0。
主要場景模型為 `assets/scene.glb`。

## How to Play
點擊「進入戰場」並進行第一人稱瞄準。每 30 秒會在場景中的隨機安全位置刷新 6 名敵人；清空敵人不會結束遊戲，生命值歸零時任務失敗。

## Controls
- WASD：移動
- Mouse：瞄準
- Left Mouse：射擊
- R：裝填
- Shift：靜步
- 1：步槍
- 3：小刀
- G：投擲煙霧彈
- Esc：釋放滑鼠

## Run
以本機伺服器開啟專案，例如：
`python -m http.server 8000`

瀏覽器輸入 `http://localhost:8000`。

需要網際網路下載 Three.js CDN 模組。
