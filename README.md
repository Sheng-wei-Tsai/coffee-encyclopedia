# Coffee Encyclopedia App（咖啡知識百科）

一本可以「玩」的咖啡百科：從古地圖看咖啡起源、各國產地與飲品、26 種沖煮方式，最後用手機親手拉一杯花。

A playable coffee encyclopedia: ancient-map origins, world drinks, 26 brewing methods, and a phone-based latte art simulator.

- 企劃文件 / Plan: https://claude.ai/artifact/8GnCdJYfE5Qx5C3jiy8T6z
- 開發脈絡 / Dev context: [`CLAUDE.md`](CLAUDE.md)
- 路線圖 / Roadmap: [`docs/roadmap.md`](docs/roadmap.md)
- 產品規格 / Spec: [`docs/product-spec.md`](docs/product-spec.md)
- 拉花模擬設計 / Latte sim: [`docs/latte-sim-design.md`](docs/latte-sim-design.md)
- 種子資料 / Seed data: [`data/`](data)

## 第一次設定 / First-time setup

Node ≥ 22.13（專案用 `mise.toml` 釘 Node 24 LTS）。

```bash
npm ci
npx expo start      # 按 w 開網頁版，或用 Expo Go 掃 QR code
npm test            # 拉花流體核心單元測試
```

## 狀態 / Status

Phase 0 — 驗證與技術探針（拉花手感原型、古地圖互動原型）。
