# FGO 风格网页版抽卡器（可配置概率/图片）

## 启动

```bash
npm i
npm run dev
```

然后访问：

- 抽卡页：`http://localhost:5173/`
- 后台配置：`http://localhost:5173/admin`

## 放卡图

把图片文件放到：

- `public/cards/`

后台配置里的 `image` 填**文件名**即可（例如 `okita.png` / `my_card.webp` / `foo.svg`）。

## 概率与抽取规则

- `rarities[].probability`：稀有度概率，**总和必须为 1**
- `cards[].weight`：同稀有度内的相对权重
- 十连保底（可选）：`guarantee.enabled=true` 且设置 `tenPullAtLeastRarityId`

配置存储在 `data/config.json`，后台保存后会直接写回该文件。
