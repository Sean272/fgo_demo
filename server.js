import express from "express";
import fs from "node:fs/promises";
import path from "node:path";

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 5173;
const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, "data", "config.json");

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function isFiniteNumber(x) {
  return typeof x === "number" && Number.isFinite(x);
}

function normalizeId(x) {
  return String(x ?? "").trim();
}

function validateConfig(config) {
  assert(config && typeof config === "object", "config 必须是对象");
  assert(typeof config.poolName === "string", "poolName 必须是字符串");
  assert(Array.isArray(config.rarities) && config.rarities.length > 0, "rarities 不能为空");
  assert(Array.isArray(config.cards), "cards 必须是数组");

  const rarityIds = new Set();
  let sum = 0;
  for (const r of config.rarities) {
    assert(r && typeof r === "object", "rarities 元素必须是对象");
    const id = normalizeId(r.id);
    assert(id, "rarities.id 不能为空");
    assert(!rarityIds.has(id), `rarityId 重复: ${id}`);
    rarityIds.add(id);
    assert(isFiniteNumber(r.probability) && r.probability >= 0, `rarities[${id}].probability 必须是 >=0 的数字`);
    sum += r.probability;
  }
  assert(Math.abs(sum - 1) < 1e-9, `rarities 概率之和必须为 1（当前为 ${sum}）`);

  const cardIds = new Set();
  for (const c of config.cards) {
    assert(c && typeof c === "object", "cards 元素必须是对象");
    const id = normalizeId(c.id);
    assert(id, "cards.id 不能为空");
    assert(!cardIds.has(id), `card.id 重复: ${id}`);
    cardIds.add(id);
    assert(typeof c.name === "string" && c.name.trim(), `cards[${id}].name 不能为空`);
    assert(typeof c.image === "string" && c.image.trim(), `cards[${id}].image 不能为空`);
    assert(rarityIds.has(normalizeId(c.rarityId)), `cards[${id}].rarityId 不存在: ${c.rarityId}`);
    assert(isFiniteNumber(c.weight) && c.weight > 0, `cards[${id}].weight 必须是 >0 的数字`);
  }

  if (config.guarantee?.enabled) {
    const g = config.guarantee;
    assert(typeof g.tenPullAtLeastRarityId === "string" && g.tenPullAtLeastRarityId, "guarantee.tenPullAtLeastRarityId 必填");
    assert(rarityIds.has(g.tenPullAtLeastRarityId), "guarantee.tenPullAtLeastRarityId 不存在于 rarities");
  }
}

async function readConfig() {
  const raw = await fs.readFile(CONFIG_PATH, "utf8");
  const config = JSON.parse(raw);
  validateConfig(config);
  return config;
}

async function writeConfig(config) {
  validateConfig(config);
  await fs.writeFile(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n", "utf8");
}

function weightedPick(items, weightFn) {
  let total = 0;
  for (const it of items) total += weightFn(it);
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (const it of items) {
    r -= weightFn(it);
    if (r <= 0) return it;
  }
  return items[items.length - 1] ?? null;
}

function pickRarity(rarities) {
  let r = Math.random();
  for (const it of rarities) {
    r -= it.probability;
    if (r <= 0) return it;
  }
  return rarities[rarities.length - 1];
}

function compareRarityIndex(rarities, aId, bId) {
  const idx = new Map(rarities.map((r, i) => [r.id, i]));
  return (idx.get(aId) ?? 1e9) - (idx.get(bId) ?? 1e9);
}

function rollOnce(config, forceMinRarityId) {
  const rarities = config.rarities;
  const chosenRarity = pickRarity(rarities);

  const eligibleRarityId =
    forceMinRarityId && compareRarityIndex(rarities, chosenRarity.id, forceMinRarityId) > 0
      ? forceMinRarityId
      : chosenRarity.id;

  const candidates = config.cards.filter((c) => c.rarityId === eligibleRarityId);
  const card = weightedPick(candidates, (c) => c.weight) ?? candidates[0];
  assert(card, `当前 rarityId=${eligibleRarityId} 没有任何 cards`);

  const rarity = rarities.find((r) => r.id === eligibleRarityId);
  return {
    cardId: card.id,
    name: card.name,
    rarityId: card.rarityId,
    rarityLabel: rarity?.label ?? "",
    frame: rarity?.frame ?? "bronze",
    imageUrl: `/cards/${encodeURIComponent(card.image)}`
  };
}

function rollTen(config) {
  const results = [];
  const g = config.guarantee;
  for (let i = 0; i < 10; i++) results.push(rollOnce(config, null));

  if (g?.enabled) {
    const minId = g.tenPullAtLeastRarityId;
    const ok = results.some((x) => compareRarityIndex(config.rarities, x.rarityId, minId) <= 0);
    if (!ok) results[9] = rollOnce(config, minId);
  }
  return results;
}

app.get("/api/config", async (_req, res) => {
  try {
    const config = await readConfig();
    res.json({ ok: true, config });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message ?? e) });
  }
});

app.post("/api/config", async (req, res) => {
  try {
    await writeConfig(req.body);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e?.message ?? e) });
  }
});

app.post("/api/roll", async (req, res) => {
  try {
    const config = await readConfig();
    const count = req.body?.count === 1 ? 1 : 10;
    const results = count === 1 ? [rollOnce(config, null)] : rollTen(config);
    res.json({ ok: true, results, poolName: config.poolName });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message ?? e) });
  }
});

app.use(express.static(path.join(ROOT, "public")));

app.get("/", (_req, res) => res.sendFile(path.join(ROOT, "public", "index.html")));
app.get("/admin", (_req, res) => res.sendFile(path.join(ROOT, "public", "admin.html")));

app.listen(PORT, () => {
  console.log(`Gacha server listening on http://localhost:${PORT}`);
});

