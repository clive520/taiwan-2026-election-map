const PARTY_COLORS = {
  "中國國民黨": "#1D4ED8",
  "民主進步黨": "#16A34A",
  "台灣民眾黨": "#06B6D4",
  "時代力量": "#EAB308",
  "無黨籍及未經政黨推薦": "#64748B",
  "同意": "#16A34A",
  "不同意": "#DC2626",
};

function getPartyColor(party) {
  if (!party) return "#CBD5E1";
  return PARTY_COLORS[party] || "#D97706";
}

function normName(s) {
  return (s || "").replace(/台/g, "臺").trim();
}

const state = {
  tab: "mayors",
  meta: null,
  mayors: null,
  councilors: null,
  referendum: null,
  countiesTopo: null,
  townsTopo: null,
  villagesTopo: null,
  villageDataCache: {},
  selectedCity: "63000",
  selectedDistrict: "",
};

const svg = d3.select("#map-svg");
const tooltip = document.getElementById("tooltip");
const detailEmpty = document.getElementById("detail-empty");
const detailContent = document.getElementById("detail-content");
const sideList = document.getElementById("side-list");
const controlsEl = document.getElementById("controls");
const mapTitleEl = document.getElementById("map-title");
const mapHintEl = document.getElementById("map-hint");
const loadingEl = document.getElementById("map-loading");

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function shadeHex(hex, amount) {
  const num = parseInt(hex.replace("#", ""), 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}

function build3DBarChartSvg(candidates) {
  const top = (candidates || []).slice(0, 5);
  if (top.length === 0) return "<div>尚無候選人資料</div>";

  const count = top.length;
  const colW = count <= 3 ? 44 : 34;
  const gap = count <= 3 ? 28 : 18;
  const dx = 9;
  const dy = -7;
  const padL = 16;
  const padR = 22;
  const baseY = 122;
  const maxBarH = 82;
  const svgW = Math.max(230, padL + count * colW + (count - 1) * gap + padR);
  const svgH = 158;
  const maxVotes = Math.max(...top.map((c) => c.votes), 1);

  // 3D floor & back grid
  const floorX0 = 8;
  const floorX1 = svgW - 14;
  let gridSvg = `
    <polygon points="${floorX0},${baseY} ${floorX1},${baseY} ${floorX1 + dx},${baseY + dy} ${floorX0 + dx},${baseY + dy}"
             fill="rgba(148, 163, 184, 0.16)" stroke="rgba(148, 163, 184, 0.35)" stroke-width="0.8" />
  `;
  [0.5, 1.0].forEach((ratio) => {
    const gy = baseY - maxBarH * ratio;
    gridSvg += `<line x1="${floorX0 + dx}" y1="${gy + dy}" x2="${floorX1 + dx}" y2="${gy + dy}" stroke="rgba(148, 163, 184, 0.18)" stroke-dasharray="3,3" stroke-width="0.8" />`;
  });

  const barsSvg = top
    .map((c, i) => {
      const color = getPartyColor(c.party);
      const topColor = shadeHex(color, 45);
      const sideColor = shadeHex(color, -45);
      const h = Math.max(6, Math.round((c.votes / maxVotes) * maxBarH));
      const x = padL + i * (colW + gap);
      const y = baseY - h;
      const shortName = c.name.length > 4 ? c.name.slice(0, 4) + "…" : c.name;
      const votesLabel = c.votes >= 10000 ? `${(c.votes / 10000).toFixed(1)}萬` : c.votes.toLocaleString();

      return `
        <g>
          <!-- Front face -->
          <rect x="${x}" y="${y}" width="${colW}" height="${h}" fill="${color}" stroke="rgba(255,255,255,0.22)" stroke-width="0.6" />
          <!-- Top 3D face -->
          <polygon points="${x},${y} ${x + dx},${y + dy} ${x + colW + dx},${y + dy} ${x + colW},${y}"
                   fill="${topColor}" stroke="rgba(255,255,255,0.28)" stroke-width="0.6" />
          <!-- Right 3D face -->
          <polygon points="${x + colW},${y} ${x + colW + dx},${y + dy} ${x + colW + dx},${baseY + dy} ${x + colW},${baseY}"
                   fill="${sideColor}" stroke="rgba(15,23,42,0.35)" stroke-width="0.6" />
          <!-- Rate & votes above bar -->
          <text x="${x + colW / 2 + dx / 2}" y="${y + dy - 14}" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="700">${c.rate}%</text>
          <text x="${x + colW / 2 + dx / 2}" y="${y + dy - 3}" text-anchor="middle" fill="#cbd5e1" font-size="9.5">${votesLabel}</text>
          <!-- Candidate name below base -->
          <text x="${x + colW / 2}" y="${baseY + 14}" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="600">${shortName}</text>
          <circle cx="${x + colW / 2}" cy="${baseY + 24}" r="3.2" fill="${color}" />
        </g>
      `;
    })
    .join("");

  const extra = candidates.length > 5 ? `<div class="tooltip-more">共 ${candidates.length} 位候選人（顯示前 5 名）</div>` : "";
  return `
    <svg class="tooltip-3d-chart" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">
      ${gridSvg}
      ${barsSvg}
    </svg>
    ${extra}
  `;
}

function showTooltip(event, title, meta, candidates) {
  tooltip.innerHTML = `
    <div class="tooltip-title">${title}</div>
    <div class="tooltip-meta">${meta}</div>
    ${build3DBarChartSvg(candidates)}
  `;
  tooltip.classList.remove("hidden");
  moveTooltip(event);
}

function moveTooltip(event) {
  const pad = 14;
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  const rect = tooltip.getBoundingClientRect();
  if (x + rect.width > window.innerWidth - 10) x = event.clientX - rect.width - pad;
  if (y + rect.height > window.innerHeight - 10) y = event.clientY - rect.height - pad;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${y}px`;
}

function hideTooltip() {
  tooltip.classList.add("hidden");
}

const BALLOT_STAMP_SVG = `
  <span class="elected-stamp" title="當選" aria-label="當選">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9.5" stroke="#DC2626" stroke-width="2.2" fill="rgba(220, 38, 38, 0.08)" />
      <line x1="10.2" y1="6.2" x2="10.2" y2="17.8" stroke="#DC2626" stroke-width="2.3" stroke-linecap="round" />
      <line x1="10.2" y1="11.2" x2="15.8" y2="14.0" stroke="#DC2626" stroke-width="2.3" stroke-linecap="round" />
    </svg>
  </span>
`;

function renderDetail(title, meta, candidates, seats = 1) {
  detailEmpty.classList.add("hidden");
  detailContent.classList.remove("hidden");
  const hasOfficialNotes = (candidates || []).some((c) => c.note && c.note.trim());
  const rows = (candidates || [])
    .map((c, idx) => {
      const color = getPartyColor(c.party);
      const isWinner = hasOfficialNotes ? Boolean(c.note && c.note.trim()) : idx < seats && c.votes > 0;
      const stampHtml = isWinner ? BALLOT_STAMP_SVG : "";
      return `
      <div class="cand-row ${isWinner ? "winner" : ""}">
        <div class="cand-top">
          <span class="cand-name">
            ${stampHtml}
            <i class="dot" style="background:${color}"></i>
            <span>${c.no} ${c.name}</span>
            <span class="cand-party">${c.party}</span>
          </span>
          <span class="cand-votes">${c.votes.toLocaleString()} 票 (${c.rate}%)</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${Math.min(100, c.rate)}%;background:${color}"></div>
        </div>
      </div>`;
    })
    .join("");
  detailContent.innerHTML = `
    <h3 class="detail-title">${title}</h3>
    <div class="detail-meta">${meta}</div>
    <div class="cand-list">${rows}</div>
  `;
}

function getStageSize() {
  const stage = document.getElementById("map-stage");
  return {
    width: stage.clientWidth || 760,
    height: stage.clientHeight || 700,
  };
}

function renderMayorsMap() {
  mapTitleEl.textContent = "全國直轄市長及縣市長選舉地圖（含澎湖、金門、連江）";
  mapHintEl.textContent = "滑鼠移至縣市查看得票數；點擊可切換檢視該縣市議員結果";
  controlsEl.innerHTML = "";
  sideList.innerHTML = "";

  const { width, height } = getStageSize();
  svg.selectAll("*").remove();

  const allFeatures = topojson.feature(state.countiesTopo, state.countiesTopo.objects.counties).features;
  const kinmen = allFeatures.filter((f) => f.properties.COUNTYCODE === "09020");
  const lienchiang = allFeatures.filter((f) => f.properties.COUNTYCODE === "09007");
  const mainFeatures = allFeatures.filter((f) => !["09020", "09007"].includes(f.properties.COUNTYCODE));

  const mainProj = d3.geoMercator().fitExtent([[180, 20], [width - 20, height - 20]], {
    type: "FeatureCollection",
    features: mainFeatures,
  });
  const mainPath = d3.geoPath().projection(mainProj);

  const kinmenProj = d3.geoMercator().fitExtent([[24, 38], [160, 155]], {
    type: "FeatureCollection",
    features: kinmen,
  });
  const kinmenPath = d3.geoPath().projection(kinmenProj);

  const lienchiangProj = d3.geoMercator().fitExtent([[24, 198], [160, 315]], {
    type: "FeatureCollection",
    features: lienchiang,
  });
  const lienchiangPath = d3.geoPath().projection(lienchiangProj);

  // Inset frames for Kinmen & Lienchiang
  svg.append("rect").attr("class", "inset-box").attr("x", 16).attr("y", 16).attr("width", 152).attr("height", 148);
  svg.append("text").attr("class", "inset-label").attr("x", 26).attr("y", 34).text("金門縣");
  svg.append("rect").attr("class", "inset-box").attr("x", 16).attr("y", 176).attr("width", 152).attr("height", 148);
  svg.append("text").attr("class", "inset-label").attr("x", 26).attr("y", 194).text("連江縣（馬祖）");

  const drawGroup = (features, pathGen) => {
    svg
      .append("g")
      .selectAll("path")
      .data(features)
      .join("path")
      .attr("class", "region")
      .attr("d", pathGen)
      .attr("fill", (d) => {
        const info = state.mayors[d.properties.COUNTYCODE];
        const leader = info?.candidates?.[0];
        return getPartyColor(leader?.party);
      })
      .on("mouseenter", (event, d) => {
        const info = state.mayors[d.properties.COUNTYCODE];
        if (!info) return;
        const meta = `${info.type}｜投票所 ${info.stations}｜更新 ${info.updated_at}`;
        showTooltip(event, info.city, meta, info.candidates);
        renderDetail(`${info.city}（${info.type}）`, meta, info.candidates, info.seats);
      })
      .on("mousemove", moveTooltip)
      .on("mouseleave", hideTooltip)
      .on("click", (_, d) => {
        state.selectedCity = d.properties.COUNTYCODE;
        switchTab("councilors");
      });
  };

  drawGroup(mainFeatures, mainPath);
  drawGroup(kinmen, kinmenPath);
  drawGroup(lienchiang, lienchiangPath);

  // Summary list on side
  const listHtml = state.meta.cities
    .map((c) => {
      const info = state.mayors[c.code];
      const top = info?.candidates?.[0];
      if (!top) return "";
      return `
      <button class="list-item" data-code="${c.code}">
        <span><i class="dot" style="background:${getPartyColor(top.party)}"></i> ${info.city}</span>
        <span>${top.name} (${top.rate}%)</span>
      </button>`;
    })
    .join("");
  sideList.innerHTML = `<h3>各縣市領先候選人一覽</h3><div class="pill-grid">${listHtml}</div>`;
  sideList.querySelectorAll(".list-item").forEach((btn) => {
    btn.addEventListener("mouseenter", () => {
      const info = state.mayors[btn.dataset.code];
      const meta = `${info.type}｜投票所 ${info.stations}｜更新 ${info.updated_at}`;
      renderDetail(`${info.city}（${info.type}）`, meta, info.candidates, info.seats);
    });
    btn.addEventListener("click", () => {
      state.selectedCity = btn.dataset.code;
      switchTab("councilors");
    });
  });
}

function renderCitySelector(onChange) {
  const cityName = state.councilors[state.selectedCity]?.city || "";
  const options = state.meta.cities
    .map((c) => `<option value="${c.code}" ${c.code === state.selectedCity ? "selected" : ""}>${c.city}</option>`)
    .join("");
  controlsEl.innerHTML = `
    <button type="button" class="back-btn" id="btn-back-mayors">← 返回上一層（全國地圖）</button>
    <label for="city-select">選擇縣市：</label>
    <select id="city-select">${options}</select>
    <span class="breadcrumb">
      <button type="button" class="breadcrumb-link" id="bc-taiwan">全國</button>
      <span>/</span>
      <span>${cityName}</span>
    </span>
  `;
  document.getElementById("btn-back-mayors").addEventListener("click", () => switchTab("mayors"));
  document.getElementById("bc-taiwan").addEventListener("click", () => switchTab("mayors"));
  document.getElementById("city-select").addEventListener("change", (e) => {
    state.selectedCity = e.target.value;
    onChange();
  });
}

function findConstituenciesForTown(cityData, townName) {
  const normTown = normName(townName);
  return cityData.constituencies.filter((c) => !c.is_indigenous && c.districts.some((d) => normName(d) === normTown));
}

function renderCouncilorsMap() {
  renderCitySelector(renderCouncilorsMap);
  const cityData = state.councilors[state.selectedCity];
  mapTitleEl.textContent = `${cityData.city} ${cityData.type}選舉分區地圖`;
  mapHintEl.textContent = "滑鼠移至鄉鎮市區查看該區所屬選區之議員得票結果";

  const { width, height } = getStageSize();
  svg.selectAll("*").remove();

  const allTowns = topojson.feature(state.townsTopo, state.townsTopo.objects.towns).features;
  const cityTowns = allTowns.filter((f) => f.properties.COUNTYCODE === state.selectedCity);

  const proj = d3.geoMercator().fitExtent([[28, 28], [width - 28, height - 28]], {
    type: "FeatureCollection",
    features: cityTowns,
  });
  const pathGen = d3.geoPath().projection(proj);

  const paths = svg
    .append("g")
    .selectAll("path")
    .data(cityTowns)
    .join("path")
    .attr("class", "region")
    .attr("d", pathGen)
    .attr("fill", (d) => {
      const matches = findConstituenciesForTown(cityData, d.properties.TOWNNAME);
      const leader = matches[0]?.candidates?.[0];
      return getPartyColor(leader?.party);
    })
    .on("mouseenter", (event, d) => {
      const matches = findConstituenciesForTown(cityData, d.properties.TOWNNAME);
      const c = matches[0];
      if (!c) return;
      const distSet = new Set(c.districts.map(normName));
      paths.classed("highlighted", (p) => distSet.has(normName(p.properties.TOWNNAME)));
      const womenText = c.women_quota ? `｜婦女保障 ${c.women_quota} 席` : "";
      const meta = `應選 ${c.seats} 席${womenText}｜投票所 ${c.stations}｜更新 ${c.updated_at}`;
      showTooltip(event, `${cityData.city} ${c.name}`, meta, c.candidates);
      renderDetail(`${cityData.city} ${c.name}`, meta, c.candidates, c.seats);
    })
    .on("mousemove", moveTooltip)
    .on("mouseleave", () => {
      paths.classed("highlighted", false);
      hideTooltip();
    })
    .on("click", (_, d) => {
      state.selectedDistrict = normName(d.properties.TOWNNAME);
      switchTab("villages");
    });

  // Town labels
  svg
    .append("g")
    .selectAll("text")
    .data(cityTowns)
    .join("text")
    .attr("class", "region-label")
    .attr("transform", (d) => `translate(${pathGen.centroid(d)})`)
    .text((d) => normName(d.properties.TOWNNAME));

  // Side list of all constituencies (including indigenous)
  const listHtml = cityData.constituencies
    .map((c, idx) => {
      const top = c.candidates?.[0];
      return `
      <button class="list-item" data-idx="${idx}">
        <span><i class="dot" style="background:${getPartyColor(top?.party)}"></i> ${c.name}</span>
        <span>應選 ${c.seats} 席</span>
      </button>`;
    })
    .join("");
  sideList.innerHTML = `<h3>${cityData.city} 全部議員選區（含原住民選區）</h3><div class="pill-grid">${listHtml}</div>`;
  sideList.querySelectorAll(".list-item").forEach((btn) => {
    const c = cityData.constituencies[Number(btn.dataset.idx)];
    const show = () => {
      const distSet = new Set(c.districts.map(normName));
      paths.classed("highlighted", (p) => !c.is_indigenous && distSet.has(normName(p.properties.TOWNNAME)));
      const womenText = c.women_quota ? `｜婦女保障 ${c.women_quota} 席` : "";
      const meta = `應選 ${c.seats} 席${womenText}｜投票所 ${c.stations}｜更新 ${c.updated_at}`;
      renderDetail(`${cityData.city} ${c.name}`, meta, c.candidates, c.seats);
    };
    btn.addEventListener("mouseenter", show);
    btn.addEventListener("click", show);
    btn.addEventListener("mouseleave", () => paths.classed("highlighted", false));
  });
}

async function ensureVillagesLoaded(cityCode) {
  loadingEl.classList.remove("hidden");
  try {
    const tasks = [];
    if (!state.villagesTopo) {
      tasks.push(fetchJson("./data/map/villages-10t.json").then((d) => (state.villagesTopo = d)));
    }
    if (!state.villageDataCache[cityCode]) {
      tasks.push(fetchJson(`./data/villages/${cityCode}.json`).then((d) => (state.villageDataCache[cityCode] = d)));
    }
    await Promise.all(tasks);
  } finally {
    loadingEl.classList.add("hidden");
  }
}

async function renderVillagesMap() {
  const vIndex = state.meta.village_index[state.selectedCity];
  if (!vIndex.districts.includes(state.selectedDistrict)) {
    state.selectedDistrict = vIndex.districts[0];
  }

  const cityOpts = state.meta.cities
    .map((c) => `<option value="${c.code}" ${c.code === state.selectedCity ? "selected" : ""}>${c.city}</option>`)
    .join("");
  const distOpts = vIndex.districts
    .map((d) => `<option value="${d}" ${d === state.selectedDistrict ? "selected" : ""}>${d}</option>`)
    .join("");

  controlsEl.innerHTML = `
    <button type="button" class="back-btn" id="btn-back-councilors">← 返回上一層（${vIndex.city}）</button>
    <label for="city-select">縣市：</label>
    <select id="city-select">${cityOpts}</select>
    <label for="dist-select">鄉鎮市區：</label>
    <select id="dist-select">${distOpts}</select>
    <input id="village-search" type="search" placeholder="搜尋村里名稱…" />
    <span class="breadcrumb">
      <button type="button" class="breadcrumb-link" id="bc-taiwan">全國</button>
      <span>/</span>
      <button type="button" class="breadcrumb-link" id="bc-city">${vIndex.city}</button>
      <span>/</span>
      <span>${state.selectedDistrict}</span>
    </span>
  `;

  document.getElementById("btn-back-councilors").addEventListener("click", () => switchTab("councilors"));
  document.getElementById("bc-taiwan").addEventListener("click", () => switchTab("mayors"));
  document.getElementById("bc-city").addEventListener("click", () => switchTab("councilors"));

  document.getElementById("city-select").addEventListener("change", (e) => {
    state.selectedCity = e.target.value;
    state.selectedDistrict = "";
    renderVillagesMap();
  });
  document.getElementById("dist-select").addEventListener("change", (e) => {
    state.selectedDistrict = e.target.value;
    renderVillagesMap();
  });

  await ensureVillagesLoaded(state.selectedCity);
  const cityVData = state.villageDataCache[state.selectedCity];
  const distVData = cityVData.districts[state.selectedDistrict] || {};

  mapTitleEl.textContent = `${cityVData.city} ${state.selectedDistrict} 村里長選舉地圖`;
  mapHintEl.textContent = "滑鼠移至各村里即可檢視里長候選人得票數";

  const { width, height } = getStageSize();
  svg.selectAll("*").remove();

  const allVFeatures = topojson.feature(state.villagesTopo, state.villagesTopo.objects.villages).features;
  const distFeatures = allVFeatures.filter(
    (f) => f.properties.COUNTYCODE === state.selectedCity && normName(f.properties.TOWNNAME) === normName(state.selectedDistrict)
  );

  if (distFeatures.length > 0) {
    const proj = d3.geoMercator().fitExtent([[28, 28], [width - 28, height - 28]], {
      type: "FeatureCollection",
      features: distFeatures,
    });
    const pathGen = d3.geoPath().projection(proj);

    const paths = svg
      .append("g")
      .selectAll("path")
      .data(distFeatures)
      .join("path")
      .attr("class", "region")
      .attr("d", pathGen)
      .attr("fill", (d) => {
        const vInfo = distVData[normName(d.properties.VILLNAME)] || distVData[d.properties.VILLNAME];
        return getPartyColor(vInfo?.candidates?.[0]?.party);
      })
      .on("mouseenter", (event, d) => {
        const vName = normName(d.properties.VILLNAME);
        const vInfo = distVData[vName] || distVData[d.properties.VILLNAME];
        if (!vInfo) return;
        const meta = `應選 ${vInfo.seats} 人｜投票所 ${vInfo.stations}｜更新 ${vInfo.updated_at}`;
        showTooltip(event, `${state.selectedDistrict} ${vName}`, meta, vInfo.candidates);
        renderDetail(`${cityVData.city} ${state.selectedDistrict} ${vName}`, meta, vInfo.candidates, vInfo.seats);
      })
      .on("mousemove", moveTooltip)
      .on("mouseleave", hideTooltip);

    svg
      .append("g")
      .selectAll("text")
      .data(distFeatures)
      .join("text")
      .attr("class", "region-label")
      .attr("transform", (d) => `translate(${pathGen.centroid(d)})`)
      .text((d) => normName(d.properties.VILLNAME));
  }

  const renderVillageSideList = (filter = "") => {
    const entries = Object.entries(distVData).filter(([vName]) => !filter || vName.includes(filter));
    const listHtml = entries
      .map(([vName, vInfo]) => {
        const top = vInfo.candidates?.[0];
        return `
        <button class="list-item" data-v="${vName}">
          <span><i class="dot" style="background:${getPartyColor(top?.party)}"></i> ${vName}</span>
          <span>${top ? `${top.name} (${top.votes.toLocaleString()}票)` : "無資料"}</span>
        </button>`;
      })
      .join("");
    sideList.innerHTML = `<h3>${state.selectedDistrict} 各村里一覽（共 ${entries.length} 村里）</h3><div class="pill-grid">${listHtml}</div>`;
    sideList.querySelectorAll(".list-item").forEach((btn) => {
      const vName = btn.dataset.v;
      const vInfo = distVData[vName];
      const show = () => {
        const meta = `應選 ${vInfo.seats} 人｜投票所 ${vInfo.stations}｜更新 ${vInfo.updated_at}`;
        renderDetail(`${cityVData.city} ${state.selectedDistrict} ${vName}`, meta, vInfo.candidates, vInfo.seats);
      };
      btn.addEventListener("mouseenter", show);
      btn.addEventListener("click", show);
    });
  };

  renderVillageSideList();
  document.getElementById("village-search").addEventListener("input", (e) => {
    renderVillageSideList(e.target.value.trim());
  });
}

function refToCandidates(r) {
  return [
    { no: "✓", name: "同意", votes: r.agree, rate: r.agree_rate, party: "同意", note: r.agree >= r.disagree ? "◎" : "" },
    { no: "✕", name: "不同意", votes: r.disagree, rate: r.disagree_rate, party: "不同意", note: r.disagree > r.agree ? "◎" : "" },
  ];
}

function renderReferendumMap() {
  const ref = state.referendum;
  const nat = ref.national;
  mapTitleEl.textContent = `115年全國性公民投票 ${ref.case} 地圖（含離島）`;
  mapHintEl.textContent = "綠色代表同意票領先、紅色代表不同意票領先；滑鼠移至縣市查看票數";
  controlsEl.innerHTML = `
    <span class="legend-item"><i class="dot" style="background:#16A34A"></i>同意領先</span>
    <span class="legend-item"><i class="dot" style="background:#DC2626"></i>不同意領先</span>
    <span class="map-hint">｜全國總計：同意 ${nat.agree.toLocaleString()} (${nat.agree_rate}%) vs 不同意 ${nat.disagree.toLocaleString()} (${nat.disagree_rate}%)｜投票率 ${nat.turnout}%</span>
  `;

  const natMeta = `全國總計｜投票所 ${nat.stations}｜有效票 ${nat.valid.toLocaleString()}｜無效票 ${nat.invalid.toLocaleString()}｜投票權人數 ${nat.electors.toLocaleString()}｜投票率 ${nat.turnout}%`;
  renderDetail(`全國性公民投票 ${ref.case}（全國總計）`, natMeta, refToCandidates(nat), 1);

  const { width, height } = getStageSize();
  svg.selectAll("*").remove();

  const allFeatures = topojson.feature(state.countiesTopo, state.countiesTopo.objects.counties).features;
  const kinmen = allFeatures.filter((f) => f.properties.COUNTYCODE === "09020");
  const lienchiang = allFeatures.filter((f) => f.properties.COUNTYCODE === "09007");
  const mainFeatures = allFeatures.filter((f) => !["09020", "09007"].includes(f.properties.COUNTYCODE));

  const mainProj = d3.geoMercator().fitExtent([[180, 20], [width - 20, height - 20]], {
    type: "FeatureCollection",
    features: mainFeatures,
  });
  const mainPath = d3.geoPath().projection(mainProj);
  const kinmenPath = d3.geoPath().projection(d3.geoMercator().fitExtent([[24, 38], [160, 155]], { type: "FeatureCollection", features: kinmen }));
  const lienchiangPath = d3.geoPath().projection(d3.geoMercator().fitExtent([[24, 198], [160, 315]], { type: "FeatureCollection", features: lienchiang }));

  svg.append("rect").attr("class", "inset-box").attr("x", 16).attr("y", 16).attr("width", 152).attr("height", 148);
  svg.append("text").attr("class", "inset-label").attr("x", 26).attr("y", 34).text("金門縣");
  svg.append("rect").attr("class", "inset-box").attr("x", 16).attr("y", 176).attr("width", 152).attr("height", 148);
  svg.append("text").attr("class", "inset-label").attr("x", 26).attr("y", 194).text("連江縣（馬祖）");

  const drawGroup = (features, pathGen) => {
    svg
      .append("g")
      .selectAll("path")
      .data(features)
      .join("path")
      .attr("class", "region")
      .attr("d", pathGen)
      .attr("fill", (d) => {
        const c = ref.counties[d.properties.COUNTYCODE];
        if (!c) return "#CBD5E1";
        return c.agree >= c.disagree ? "#16A34A" : "#DC2626";
      })
      .on("mouseenter", (event, d) => {
        const c = ref.counties[d.properties.COUNTYCODE];
        if (!c) return;
        const cands = refToCandidates(c);
        const meta = `${ref.case}｜投票所 ${c.stations}｜投票率 ${c.turnout}%`;
        showTooltip(event, c.city, meta, cands);
        const detailMeta = `投票所 ${c.stations}｜有效票 ${c.valid.toLocaleString()}｜無效票 ${c.invalid.toLocaleString()}｜投票權人數 ${c.electors.toLocaleString()}｜投票率 ${c.turnout}%`;
        renderDetail(`${c.city}（${ref.case}）`, detailMeta, cands, 1);
      })
      .on("mousemove", moveTooltip)
      .on("mouseleave", hideTooltip);
  };

  drawGroup(mainFeatures, mainPath);
  drawGroup(kinmen, kinmenPath);
  drawGroup(lienchiang, lienchiangPath);

  const listHtml = state.meta.cities
    .map((m) => {
      const c = ref.counties[m.code];
      if (!c) return "";
      const winColor = c.agree >= c.disagree ? "#16A34A" : "#DC2626";
      const label = c.agree >= c.disagree ? `同意 ${c.agree_rate}%` : `不同意 ${c.disagree_rate}%`;
      return `
      <button class="list-item" data-code="${m.code}">
        <span><i class="dot" style="background:${winColor}"></i> ${c.city}</span>
        <span>${label}（投票率 ${c.turnout}%）</span>
      </button>`;
    })
    .join("");
  sideList.innerHTML = `<h3>各縣市公投結果一覽</h3><div class="pill-grid">${listHtml}</div>`;
  sideList.querySelectorAll(".list-item").forEach((btn) => {
    btn.addEventListener("mouseenter", () => {
      const c = ref.counties[btn.dataset.code];
      const detailMeta = `投票所 ${c.stations}｜有效票 ${c.valid.toLocaleString()}｜無效票 ${c.invalid.toLocaleString()}｜投票權人數 ${c.electors.toLocaleString()}｜投票率 ${c.turnout}%`;
      renderDetail(`${c.city}（${ref.case}）`, detailMeta, refToCandidates(c), 1);
    });
  });
}

const mapWorkspaceEl = document.querySelector(".workspace");
const compareWorkspaceEl = document.getElementById("compare-workspace");

function buildCityPartyStats(code) {
  const mayorInfo = state.mayors[code];
  const councilInfo = state.councilors[code];
  const mayor = mayorInfo?.candidates?.find((c) => c.note && c.note.trim()) || mayorInfo?.candidates?.[0];

  const partySeats = {};
  let totalSeats = 0;
  (councilInfo?.constituencies || []).forEach((con) => {
    const hasNotes = con.candidates.some((c) => c.note && c.note.trim());
    const winners = hasNotes
      ? con.candidates.filter((c) => c.note && c.note.trim())
      : con.candidates.slice(0, con.seats);
    winners.forEach((w) => {
      const p = w.party || "其他";
      partySeats[p] = (partySeats[p] || 0) + 1;
      totalSeats += 1;
    });
  });

  const sortedParties = Object.entries(partySeats).sort((a, b) => b[1] - a[1]);
  const mayorParty = mayor?.party || "";
  const mayorPartySeats = partySeats[mayorParty] || 0;
  const topCouncilParty = sortedParties[0]?.[0] || "";

  let statusText = "朝小野大";
  let statusClass = "status-divided";
  if (mayorParty === "無黨籍及未經政黨推薦") {
    statusText = "無黨籍首長";
    statusClass = "status-indep";
  } else if (mayorPartySeats > totalSeats / 2) {
    statusText = "首長政黨議會過半";
    statusClass = "status-majority";
  } else if (mayorParty === topCouncilParty) {
    statusText = "議會第一大黨（未過半）";
    statusClass = "status-plurality";
  }

  return {
    code,
    city: mayorInfo.city,
    mayor,
    totalSeats,
    sortedParties,
    mayorPartySeats,
    statusText,
    statusClass,
    isSpecialMun: state.meta.cities.find((c) => c.code === code)?.tags?.includes("CM") || false,
  };
}

function build3DPieSvg(entries, total, width = 170, depth = 16) {
  if (!total || !entries.length) return "";
  const cx = width / 2;
  const rx = width * 0.44;
  const ry = rx * 0.56;
  const cy = ry + 10;
  const svgH = Math.ceil(cy + ry + depth + 8);

  // Build slices starting from -90deg (top) clockwise
  let curAngle = -Math.PI / 2;
  const slices = entries.map(([party, cnt]) => {
    const frac = cnt / total;
    const sweep = frac * Math.PI * 2;
    const start = curAngle;
    const end = curAngle + sweep;
    curAngle = end;
    return { party, cnt, frac, start, end, color: getPartyColor(party) };
  });

  // Helper to get point on ellipse
  const pt = (ang, yOff = 0) => [cx + rx * Math.cos(ang), cy + ry * Math.sin(ang) + yOff];

  // Draw 3D front walls for segments in the lower half (0 to PI, where sin(angle) > 0)
  const sidePaths = [];
  slices.forEach((s) => {
    const sideColor = shadeHex(s.color, -45);
    const title = `${s.party}：${s.cnt} 席 (${(s.frac * 100).toFixed(1)}%)`;
    // Split slice into intervals that intersect [0, PI] (mod 2PI)
    // Since start is in [-PI/2, 3PI/2], front arc ranges are [0, PI] and [2PI, 3PI]
    [[0, Math.PI], [2 * Math.PI, 3 * Math.PI]].forEach(([f0, f1]) => {
      const a0 = Math.max(s.start, f0);
      const a1 = Math.min(s.end, f1);
      if (a1 - a0 > 0.005) {
        const [x0, y0] = pt(a0, 0);
        const [x1, y1] = pt(a1, 0);
        const [bx1, by1] = pt(a1, depth);
        const [bx0, by0] = pt(a0, depth);
        const large = a1 - a0 > Math.PI ? 1 : 0;
        const d = `M ${x0},${y0} A ${rx},${ry} 0 ${large} 1 ${x1},${y1} L ${bx1},${by1} A ${rx},${ry} 0 ${large} 0 ${bx0},${by0} Z`;
        sidePaths.push(`<path d="${d}" fill="${sideColor}" stroke="rgba(15,23,42,0.22)" stroke-width="0.6"><title>${title}</title></path>`);
      }
    });
  });

  // Draw top faces
  const topPaths = slices.map((s) => {
    const title = `${s.party}：${s.cnt} 席 (${(s.frac * 100).toFixed(1)}%)`;
    if (s.frac >= 0.9999) {
      return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${s.color}" stroke="rgba(255,255,255,0.65)" stroke-width="1"><title>${title}</title></ellipse>`;
    }
    const [x0, y0] = pt(s.start, 0);
    const [x1, y1] = pt(s.end, 0);
    const large = s.end - s.start > Math.PI ? 1 : 0;
    const d = `M ${cx},${cy} L ${x0},${y0} A ${rx},${ry} 0 ${large} 1 ${x1},${y1} Z`;
    return `<path d="${d}" fill="${s.color}" stroke="rgba(255,255,255,0.65)" stroke-width="1"><title>${title}</title></path>`;
  });

  // Labels on slices >= 10%
  const labels = slices
    .filter((s) => s.frac >= 0.1)
    .map((s) => {
      const mid = (s.start + s.end) / 2;
      const lx = cx + rx * 0.62 * Math.cos(mid);
      const ly = cy + ry * 0.62 * Math.sin(mid) + 3.5;
      return `<text x="${lx}" y="${ly}" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700" pointer-events="none" style="text-shadow:0 1px 2px rgba(0,0,0,0.6)">${(s.frac * 100).toFixed(0)}%</text>`;
    });

  return `
    <svg class="pie-3d-svg" viewBox="0 0 ${width} ${svgH}" width="${width}" height="${svgH}">
      <ellipse cx="${cx}" cy="${cy + depth + 2}" rx="${rx * 0.98}" ry="${ry * 0.98}" fill="rgba(15,23,42,0.12)" />
      ${sidePaths.join("")}
      ${topPaths.join("")}
      ${labels.join("")}
    </svg>
  `;
}

function renderPartyChips(entries, total) {
  return entries
    .map(([party, cnt]) => {
      const pct = total ? ((cnt / total) * 100).toFixed(1) : 0;
      const shortP = party === "無黨籍及未經政黨推薦" ? "無黨籍" : party;
      return `<span class="party-chip"><i class="dot" style="background:${getPartyColor(party)}"></i>${shortP} <b>${cnt}</b> (${pct}%)</span>`;
    })
    .join("");
}

function renderPartyCompareView(filter = "all") {
  controlsEl.innerHTML = `
    <label for="compare-filter">篩選顯示：</label>
    <select id="compare-filter">
      <option value="all" ${filter === "all" ? "selected" : ""}>全部 22 縣市</option>
      <option value="cm" ${filter === "cm" ? "selected" : ""}>六都直轄市</option>
      <option value="noncm" ${filter === "noncm" ? "selected" : ""}>一般縣市（16 縣市）</option>
      <option value="majority" ${filter === "majority" ? "selected" : ""}>首長政黨議會過半</option>
      <option value="divided" ${filter === "divided" ? "selected" : ""}>朝小野大（非過半／不同黨）</option>
    </select>
  `;
  document.getElementById("compare-filter").addEventListener("change", (e) => {
    renderPartyCompareView(e.target.value);
  });

  const allStats = state.meta.cities.map((c) => buildCityPartyStats(c.code));

  // National aggregate
  const natMayorParties = {};
  const natCouncilParties = {};
  let natTotalSeats = 0;
  allStats.forEach((s) => {
    const mp = s.mayor?.party || "其他";
    natMayorParties[mp] = (natMayorParties[mp] || 0) + 1;
    s.sortedParties.forEach(([p, cnt]) => {
      natCouncilParties[p] = (natCouncilParties[p] || 0) + cnt;
      natTotalSeats += cnt;
    });
  });
  const natMayorEntries = Object.entries(natMayorParties).sort((a, b) => b[1] - a[1]);
  const natCouncilEntries = Object.entries(natCouncilParties).sort((a, b) => b[1] - a[1]);

  const filtered = allStats.filter((s) => {
    if (filter === "cm") return s.isSpecialMun;
    if (filter === "noncm") return !s.isSpecialMun;
    if (filter === "majority") return s.statusClass === "status-majority";
    if (filter === "divided") return s.statusClass === "status-divided" || s.statusClass === "status-plurality";
    return true;
  });

  const cardsHtml = filtered
    .map((s) => {
      const mColor = getPartyColor(s.mayor?.party);
      const mPartyShort = s.mayor?.party === "無黨籍及未經政黨推薦" ? "無黨籍" : s.mayor?.party;
      return `
      <div class="city-compare-card">
        <div class="city-compare-head">
          <h4 class="city-compare-title">${s.city}</h4>
          <span class="status-badge ${s.statusClass}">${s.statusText}</span>
        </div>
        <div class="mayor-box">
          <span class="mayor-box-left">
            ${BALLOT_STAMP_SVG}
            <i class="dot" style="background:${mColor}"></i>
            <span>縣市長：${s.mayor?.name || "-"}（${mPartyShort}）</span>
          </span>
          <span>${s.mayor ? `${s.mayor.votes.toLocaleString()} 票 (${s.mayor.rate}%)` : ""}</span>
        </div>
        <div class="compare-chart-row">
          ${build3DPieSvg(s.sortedParties, s.totalSeats, 150, 14)}
          <div class="party-chips">${renderPartyChips(s.sortedParties, s.totalSeats)}</div>
        </div>
        <div class="compare-card-foot">
          <span>議會總席次：${s.totalSeats} 席（首長同黨佔 ${s.mayorPartySeats} 席）</span>
          <button type="button" class="mini-link-btn" data-city="${s.code}">查看議員地圖 →</button>
        </div>
      </div>`;
    })
    .join("");

  compareWorkspaceEl.innerHTML = `
    <div class="compare-summary-grid">
      <div class="compare-summary-card">
        <h3>全國 22 縣市首長政黨分布</h3>
        <div class="compare-chart-row">
          ${build3DPieSvg(natMayorEntries, allStats.length, 180, 16)}
          <div class="party-chips">${renderPartyChips(natMayorEntries, allStats.length)}</div>
        </div>
      </div>
      <div class="compare-summary-card">
        <h3>全國縣市議員政黨席次總比例（共 ${natTotalSeats} 席）</h3>
        <div class="compare-chart-row">
          ${build3DPieSvg(natCouncilEntries, natTotalSeats, 180, 16)}
          <div class="party-chips">${renderPartyChips(natCouncilEntries, natTotalSeats)}</div>
        </div>
      </div>
    </div>
    <div class="compare-grid">${cardsHtml}</div>
  `;

  compareWorkspaceEl.querySelectorAll(".mini-link-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedCity = btn.dataset.city;
      switchTab("councilors");
    });
  });
}

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".tab-btn").forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });
  hideTooltip();
  detailEmpty.classList.remove("hidden");
  detailContent.classList.add("hidden");

  const isCompare = tab === "partyCompare";
  mapWorkspaceEl.classList.toggle("hidden", isCompare);
  compareWorkspaceEl.classList.toggle("hidden", !isCompare);

  if (tab === "mayors") renderMayorsMap();
  else if (tab === "councilors") renderCouncilorsMap();
  else if (tab === "villages") renderVillagesMap();
  else if (tab === "referendum") renderReferendumMap();
  else if (tab === "partyCompare") renderPartyCompareView();
}

async function init() {
  loadingEl.classList.remove("hidden");
  try {
    const [meta, mayors, councilors, referendum, countiesTopo, townsTopo] = await Promise.all([
      fetchJson("./data/meta.json"),
      fetchJson("./data/mayors.json"),
      fetchJson("./data/councilors.json"),
      fetchJson("./data/referendum.json"),
      fetchJson("./data/map/counties-10t.json"),
      fetchJson("./data/map/towns-10t.json"),
    ]);
    state.meta = meta;
    state.mayors = mayors;
    state.councilors = councilors;
    state.referendum = referendum;
    state.countiesTopo = countiesTopo;
    state.townsTopo = townsTopo;
  } finally {
    loadingEl.classList.add("hidden");
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  window.addEventListener("resize", () => switchTab(state.tab));

  renderMayorsMap();
}

init();
