const $ = (sel) => document.querySelector(sel);

const poolName = $("#poolName");
const tenPullPrice = $("#tenPullPrice");
const rarityTable = $("#rarityTable");
const cardTable = $("#cardTable");
const addRarity = $("#addRarity");
const addCard = $("#addCard");
const saveBtn = $("#save");
const reloadBtn = $("#reload");
const statusEl = $("#status");
const guaranteeEnabled = $("#guaranteeEnabled");
const guaranteeRarityId = $("#guaranteeRarityId");

let state = null;

function setStatus(text, ok) {
  statusEl.textContent = text;
  statusEl.classList.toggle("status--ok", !!ok);
  statusEl.classList.toggle("status--bad", ok === false);
}

function normalizeId(x) {
  return String(x ?? "").trim();
}

function validate(config) {
  if (!config.poolName?.trim()) return "poolName 不能为空";
  if (!Array.isArray(config.rarities) || config.rarities.length === 0) return "rarities 不能为空";
  if (!Array.isArray(config.cards)) return "cards 必须是数组";

  const ids = new Set();
  let sum = 0;
  for (const r of config.rarities) {
    const id = normalizeId(r.id);
    if (!id) return "rarities.id 不能为空";
    if (ids.has(id)) return `rarityId 重复: ${id}`;
    ids.add(id);
    const p = Number(r.probability);
    if (!Number.isFinite(p) || p < 0) return `rarities[${id}].probability 必须是 >=0 的数字`;
    sum += p;
  }
  if (Math.abs(sum - 1) > 1e-9) return `rarities 概率之和必须为 1（当前为 ${sum}）`;

  const cardIds = new Set();
  for (const c of config.cards) {
    const id = normalizeId(c.id);
    if (!id) return "cards.id 不能为空";
    if (cardIds.has(id)) return `card.id 重复: ${id}`;
    cardIds.add(id);
    if (!String(c.name ?? "").trim()) return `cards[${id}].name 不能为空`;
    if (!String(c.image ?? "").trim()) return `cards[${id}].image 不能为空`;
    if (!ids.has(normalizeId(c.rarityId))) return `cards[${id}].rarityId 不存在: ${c.rarityId}`;
    const w = Number(c.weight);
    if (!Number.isFinite(w) || w <= 0) return `cards[${id}].weight 必须是 >0 的数字`;
  }

  if (config.guarantee?.enabled) {
    const rid = normalizeId(config.guarantee.tenPullAtLeastRarityId);
    if (!rid) return "guarantee.tenPullAtLeastRarityId 必填";
    if (!ids.has(rid)) return "guarantee.tenPullAtLeastRarityId 不存在于 rarities";
  }
  return null;
}

function headerRow(labels) {
  const el = document.createElement("div");
  el.className = "row row--header";
  el.innerHTML = labels.map((x) => `<div>${x}</div>`).join("") + "<div></div>";
  return el;
}

function rowRarity(r, idx) {
  const el = document.createElement("div");
  el.className = "row";
  el.innerHTML = `
    <input class="input" data-k="id" placeholder="id" value="${escapeHtml(r.id)}">
    <input class="input" data-k="label" placeholder="显示名，例如 ★★★★★" value="${escapeHtml(r.label ?? "")}">
    <input class="input" data-k="probability" type="number" min="0" step="0.0001" value="${Number(r.probability)}">
    <input class="input" data-k="frame" placeholder="gold/silver/bronze" value="${escapeHtml(r.frame ?? "")}">
    <button class="iconbtn" title="删除">×</button>
  `;
  el.querySelector(".iconbtn").addEventListener("click", () => {
    state.rarities.splice(idx, 1);
    render();
  });
  bindInputs(el, r, ["id", "label", "probability", "frame"]);
  return el;
}

function rowCard(c, idx) {
  const el = document.createElement("div");
  el.className = "row";
  el.innerHTML = `
    <input class="input" data-k="id" placeholder="id" value="${escapeHtml(c.id)}">
    <input class="input" data-k="name" placeholder="名称" value="${escapeHtml(c.name ?? "")}">
    <input class="input" data-k="rarityId" placeholder="rarityId" value="${escapeHtml(c.rarityId ?? "")}">
    <input class="input" data-k="image" placeholder="图片文件名" value="${escapeHtml(c.image ?? "")}">
    <button class="iconbtn" title="删除">×</button>
  `;
  const extra = document.createElement("div");
  extra.className = "row";
  extra.style.gridTemplateColumns = "1fr 1fr 1fr 1fr 44px";
  extra.innerHTML = `
    <div style="color: rgba(234,240,255,.72); font-size:12px; align-self:center;">权重/预览</div>
    <input class="input" data-k="weight" type="number" min="0.0001" step="0.0001" value="${Number(c.weight)}">
    <div style="grid-column: span 2; display:flex; gap:10px; align-items:center;">
      <div style="width:44px; height:44px; border-radius:12px; overflow:hidden; border:1px solid rgba(90,211,255,.18); background:rgba(0,0,0,.15);">
        <img data-preview="1" style="width:100%; height:100%; object-fit:cover; display:block;" alt="">
      </div>
      <div style="font-size:12px; color: rgba(234,240,255,.72);">/cards/${escapeHtml(c.image ?? "")}</div>
    </div>
    <div></div>
  `;

  el.querySelector(".iconbtn").addEventListener("click", () => {
    state.cards.splice(idx, 1);
    render();
  });

  bindInputs(el, c, ["id", "name", "rarityId", "image"]);
  bindInputs(extra, c, ["weight"]);

  const preview = extra.querySelector('img[data-preview="1"]');
  const refreshPreview = () => {
    const img = String(c.image ?? "").trim();
    preview.src = img ? `/cards/${encodeURIComponent(img)}` : "";
  };
  refreshPreview();
  extra.querySelector('input[data-k="image"]')?.addEventListener("input", refreshPreview);
  // image input is in el; also bind via render hook below

  // keep preview synced when image changes
  el.querySelector('input[data-k="image"]').addEventListener("input", refreshPreview);

  const wrap = document.createElement("div");
  wrap.style.display = "grid";
  wrap.style.gap = "10px";
  wrap.appendChild(el);
  wrap.appendChild(extra);
  return wrap;
}

function bindInputs(container, obj, keys) {
  for (const k of keys) {
    const input = container.querySelector(`[data-k="${k}"]`);
    if (!input) continue;
    input.addEventListener("input", () => {
      const v = input.value;
      if (k === "probability" || k === "weight" || k === "tenPullPrice") obj[k] = Number(v);
      else obj[k] = v;
      liveValidate();
    });
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function render() {
  poolName.value = state.poolName ?? "";
  tenPullPrice.value = Number.isFinite(state.tenPullPrice) ? String(state.tenPullPrice) : "";
  guaranteeEnabled.checked = !!state.guarantee?.enabled;
  guaranteeRarityId.value = state.guarantee?.tenPullAtLeastRarityId ?? "";

  rarityTable.innerHTML = "";
  rarityTable.appendChild(headerRow(["id", "label", "probability", "frame"]));
  state.rarities.forEach((r, i) => rarityTable.appendChild(rowRarity(r, i)));

  cardTable.innerHTML = "";
  cardTable.appendChild(headerRow(["id", "name", "rarityId", "image"]));
  state.cards.forEach((c, i) => cardTable.appendChild(rowCard(c, i)));

  liveValidate();
}

function liveValidate() {
  state.poolName = poolName.value;
  state.tenPullPrice = tenPullPrice.value === "" ? state.tenPullPrice : Number(tenPullPrice.value);
  state.guarantee = state.guarantee || { enabled: true, tenPullAtLeastRarityId: "sr" };
  state.guarantee.enabled = guaranteeEnabled.checked;
  state.guarantee.tenPullAtLeastRarityId = guaranteeRarityId.value;

  const err = validate(state);
  if (err) setStatus(err, false);
  else setStatus("配置有效，可保存。", true);
}

async function load() {
  setStatus("加载中…", null);
  const res = await fetch("/api/config");
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || "加载失败");
  state = json.config;
  state.guarantee = state.guarantee ?? { enabled: true, tenPullAtLeastRarityId: "sr" };
  render();
  setStatus("已加载。", true);
}

async function save() {
  liveValidate();
  const err = validate(state);
  if (err) return setStatus(err, false);
  setStatus("保存中…", null);
  const res = await fetch("/api/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state)
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) return setStatus(json.error || "保存失败", false);
  setStatus("保存成功。", true);
}

addRarity.addEventListener("click", () => {
  state.rarities.push({ id: "new", label: "★★★", probability: 0, frame: "bronze" });
  render();
});
addCard.addEventListener("click", () => {
  state.cards.push({ id: `card_${Date.now()}`, name: "新卡", rarityId: state.rarities?.[0]?.id ?? "r", image: "example.png", weight: 1 });
  render();
});

saveBtn.addEventListener("click", save);
reloadBtn.addEventListener("click", load);

poolName.addEventListener("input", liveValidate);
tenPullPrice.addEventListener("input", liveValidate);
guaranteeEnabled.addEventListener("change", liveValidate);
guaranteeRarityId.addEventListener("input", liveValidate);

load().catch((e) => setStatus(String(e?.message ?? e), false));

