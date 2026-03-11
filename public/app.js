const $ = (sel) => document.querySelector(sel);

const btn1 = $("#btn1");
const btn10 = $("#btn10");
const poolNameEl = $("#poolName");
const fx = $("#summonFx");
const grid = $("#resultGrid");

const modal = $("#modal");
const flipInner = $("#flipInner");
const bigCard = $("#bigCard");
const bigImg = $("#bigImg");
const bigName = $("#bigName");
const bigRarity = $("#bigRarity");

function setBusy(busy) {
  btn1.disabled = busy;
  btn10.disabled = busy;
}

function pulseFx() {
  fx.classList.remove("is-active");
  void fx.offsetWidth;
  fx.classList.add("is-active");
}

async function api(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {})
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(json.error || "请求失败");
  return json;
}

async function loadConfigName() {
  const res = await fetch("/api/config");
  const json = await res.json();
  if (json.ok) poolNameEl.textContent = json.config?.poolName ?? "未命名卡池";
  else poolNameEl.textContent = "卡池加载失败";
}

function cardEl(r) {
  const el = document.createElement("div");
  el.className = "card";
  el.dataset.frame = r.frame || "bronze";
  el.innerHTML = `
    <div class="card__frame"></div>
    <img class="card__img" alt="">
    <div class="card__meta">
      <div class="card__rarity"></div>
      <div class="card__name"></div>
    </div>
  `;
  const img = el.querySelector(".card__img");
  const rarity = el.querySelector(".card__rarity");
  const name = el.querySelector(".card__name");
  img.src = r.imageUrl;
  img.alt = r.name;
  rarity.textContent = r.rarityLabel;
  name.textContent = r.name;
  el.addEventListener("click", () => openModal(r));
  img.addEventListener("error", () => {
    img.removeAttribute("src");
    img.style.background = "linear-gradient(180deg, rgba(90,211,255,.12), rgba(0,0,0,.25))";
  });
  return el;
}

function openModal(r) {
  modal.setAttribute("aria-hidden", "false");
  flipInner.classList.remove("is-revealed");
  bigCard.dataset.frame = r.frame || "bronze";
  bigImg.src = r.imageUrl;
  bigImg.alt = r.name;
  bigName.textContent = r.name;
  bigRarity.textContent = r.rarityLabel;
  setTimeout(() => flipInner.classList.add("is-revealed"), 80);
}

function closeModal() {
  modal.setAttribute("aria-hidden", "true");
}

modal.addEventListener("click", (e) => {
  const t = e.target;
  if (t && t.dataset && t.dataset.close) closeModal();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modal.getAttribute("aria-hidden") === "false") closeModal();
});

async function roll(count) {
  try {
    setBusy(true);
    pulseFx();
    grid.innerHTML = "";
    const json = await api("/api/roll", { count });
    const results = json.results || [];
    let i = 0;
    const timer = setInterval(() => {
      const r = results[i++];
      if (!r) return clearInterval(timer);
      grid.appendChild(cardEl(r));
      if (i === 1 && count === 1) openModal(r);
    }, count === 1 ? 40 : 90);
  } catch (e) {
    alert(String(e?.message ?? e));
  } finally {
    setTimeout(() => setBusy(false), 220);
  }
}

btn1.addEventListener("click", () => roll(1));
btn10.addEventListener("click", () => roll(10));

loadConfigName();

