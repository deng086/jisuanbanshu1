/**
 * 托盘装载计算器 - 界面逻辑
 */

const $ = (sel) => document.querySelector(sel);

function fmtNum(n, digits = 3) {
  if (n >= 1) return n.toFixed(2);
  return n.toFixed(digits);
}

function renderSummary(stats, cargoTypes) {
  const totalQty = cargoTypes.reduce((s, c) => s + c.qty, 0);

  $('#summaryCards').innerHTML = `
    <div class="summary-card highlight">
      <div class="label">所需托盘板总数</div>
      <div class="value">${stats.totalBoards}</div>
      <div class="sub">${stats.palletCount} 组装载方案</div>
    </div>
    <div class="summary-card">
      <div class="label">货物总件数</div>
      <div class="value">${totalQty}</div>
      <div class="sub">${cargoTypes.length} 种规格</div>
    </div>
    <div class="summary-card">
      <div class="label">货物总体积</div>
      <div class="value">${fmtNum(stats.totalCargoVolume)}</div>
      <div class="sub">m³</div>
    </div>
    <div class="summary-card">
      <div class="label">空间利用率</div>
      <div class="value">${(stats.volumeUtilization * 100).toFixed(1)}%</div>
      <div class="sub">货物体积 / 托盘容积</div>
    </div>
    ${stats.totalWeight > 0 ? `
    <div class="summary-card">
      <div class="label">总重量</div>
      <div class="value">${fmtNum(stats.totalWeight, 1)}</div>
      <div class="sub">kg</div>
    </div>` : ''}
  `;
}

function renderCargoTable(cargoTypes) {
  const tbody = $('#cargoTable tbody');
  tbody.innerHTML = cargoTypes.map((c, i) => {
    const unitVol = c.l * c.w * c.h;
    const totalVol = unitVol * c.qty;
    const totalWeight = c.weight * c.qty;
    return `<tr>
      <td><span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${CARGO_COLORS[i % CARGO_COLORS.length]};margin-right:6px;vertical-align:middle"></span>${i + 1}</td>
      <td>${c.name || `货物${i + 1}`}</td>
      <td>${c.qty}</td>
      <td>${fmtDim(c.l, c.w, c.h)}</td>
      <td>${fmtNum(unitVol)}</td>
      <td>${fmtNum(totalVol)}</td>
      <td>${c.weight > 0 ? fmtNum(c.weight, 1) : '—'}</td>
      <td>${totalWeight > 0 ? fmtNum(totalWeight, 1) : '—'}</td>
    </tr>`;
  }).join('');
}

function drawPalletBase(ctx, ox, oy, cw, ch, pallet) {
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(ox, oy, cw, ch);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox, oy, cw, ch);

  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  for (let u = 1; u < pallet.unitsL; u++) {
    const x = ox + u * PALLET_UNIT.l * (cw / pallet.l);
    ctx.beginPath(); ctx.moveTo(x, oy); ctx.lineTo(x, oy + ch); ctx.stroke();
  }
  for (let u = 1; u < pallet.unitsW; u++) {
    const y = oy + u * PALLET_UNIT.w * (ch / pallet.w);
    ctx.beginPath(); ctx.moveTo(ox, y); ctx.lineTo(ox + cw, y); ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawAxisLabels(ctx, ox, oy, cw, ch, pallet, xLabel, yLabel) {
  ctx.fillStyle = '#64748b';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${xLabel} ${fmtNum(pallet.l)}m →`, ox + cw / 2, oy + ch + 18);
  ctx.save();
  ctx.translate(ox - 8, oy + ch / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`↑ ${yLabel} ${fmtNum(pallet.w)}m`, 0, 0);
  ctx.restore();
}

function renderVisualization(pallets) {
  const container = $('#vizContainer');
  container.innerHTML = '';

  pallets.forEach((pallet, pIdx) => {
    const desc = describeCompound(pallet);
    const wrap = document.createElement('div');
    wrap.className = 'viz-pallet';

    const maxStack = Math.max(...pallet.placements.map(p => p.z + p.h), 0);

    wrap.innerHTML = `
      <div class="viz-pallet-title">
        装载组 ${pIdx + 1} · ${desc.size} · ${desc.boards} 块托盘板
        · 共 ${pallet.placements.length} 件 · 堆叠高度 ${fmtNum(maxStack)}m
      </div>
      <div class="viz-legend" id="legend-${pIdx}"></div>
      <div class="viz-views">
        <div class="viz-view">
          <div class="viz-view-title">① 俯视图（从上往下看）</div>
          <div class="viz-view-desc">每个色块 = 一件货物占地面位置，标签显示编号和高度</div>
          <div class="viz-canvas-wrap" id="top-${pIdx}"></div>
        </div>
        <div class="viz-view">
          <div class="viz-view-title">② 侧视图（从正面看高度叠加）</div>
          <div class="viz-view-desc">清楚看到货物如何在高度方向上堆叠</div>
          <div class="viz-canvas-wrap" id="side-${pIdx}"></div>
        </div>
      </div>
    `;
    container.appendChild(wrap);

    // 图例
    const legendEl = wrap.querySelector(`#legend-${pIdx}`);
    const types = new Map();
    for (const p of pallet.placements) {
      if (!types.has(p.typeIndex)) types.set(p.typeIndex, p);
    }
    legendEl.innerHTML = [...types.values()].map(p =>
      `<span class="viz-legend-item">
        <span class="viz-legend-color" style="background:${p.color}"></span>
        #${p.typeIndex + 1} ${p.typeName}
      </span>`
    ).join('');

    const scaleTop = Math.min(280 / pallet.l, 220 / pallet.w);
    const topPad = { l: 36, t: 16, r: 12, b: 28 };
    const topCw = Math.round(pallet.l * scaleTop);
    const topCh = Math.round(pallet.w * scaleTop);

    const topCanvas = document.createElement('canvas');
    topCanvas.width = topCw + topPad.l + topPad.r;
    topCanvas.height = topCh + topPad.t + topPad.b;
    const tctx = topCanvas.getContext('2d');
    const tox = topPad.l, toy = topPad.t;

    drawPalletBase(tctx, tox, toy, topCw, topCh, pallet);

    for (const p of pallet.placements) {
      const px = tox + p.x * scaleTop;
      const py = toy + p.y * scaleTop;
      const pw = p.l * scaleTop;
      const ph = p.w * scaleTop;

      tctx.fillStyle = p.color + 'cc';
      tctx.fillRect(px, py, pw, ph);
      tctx.strokeStyle = p.color;
      tctx.lineWidth = 2;
      tctx.strokeRect(px, py, pw, ph);

      if (p.z > 0.001) {
        tctx.setLineDash([3, 2]);
        tctx.strokeStyle = '#64748b';
        tctx.lineWidth = 1;
        tctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
        tctx.setLineDash([]);
      }

      tctx.fillStyle = '#fff';
      tctx.font = 'bold 12px sans-serif';
      tctx.textAlign = 'center';
      tctx.textBaseline = 'middle';
      const label = `#${p.typeIndex + 1}`;
      const sub = p.z > 0.001 ? `↗${fmtNum(p.z + p.h)}m` : `${fmtNum(p.h)}m`;
      if (pw > 28 && ph > 20) {
        tctx.fillText(label, px + pw / 2, py + ph / 2 - 6);
        tctx.font = '10px sans-serif';
        tctx.fillText(sub, px + pw / 2, py + ph / 2 + 8);
      }
    }

    drawAxisLabels(tctx, tox, toy, topCw, topCh, pallet, '长', '宽');
    wrap.querySelector(`#top-${pIdx}`).appendChild(topCanvas);

    // 侧视图 x-z（沿宽度中线切面）
    const midY = pallet.w / 2;
    const sideItems = pallet.placements.filter(p => p.y < midY && p.y + p.w > midY)
      .length ? pallet.placements.filter(p => p.y < midY && p.y + p.w > midY)
      : pallet.placements;

    const viewH = Math.max(pallet.h, maxStack);
    const scaleSide = Math.min(280 / pallet.l, 200 / viewH);
    const sidePad = { l: 36, t: 16, r: 12, b: 28 };
    const sideCw = Math.round(pallet.l * scaleSide);
    const sideCh = Math.round(viewH * scaleSide);

    const sideCanvas = document.createElement('canvas');
    sideCanvas.width = sideCw + sidePad.l + sidePad.r;
    sideCanvas.height = sideCh + sidePad.t + sidePad.b;
    const sctx = sideCanvas.getContext('2d');
    const sox = sidePad.l;
    const groundY = sidePad.t + sideCh;

    sctx.fillStyle = '#e2e8f0';
    sctx.fillRect(sox, groundY - sideCh, sideCw, sideCh);
    sctx.strokeStyle = '#94a3b8';
    sctx.lineWidth = 2;
    sctx.strokeRect(sox, groundY - sideCh, sideCw, sideCh);

    sctx.strokeStyle = '#cbd5e1';
    sctx.setLineDash([5, 4]);
    for (let u = 1; u < pallet.unitsL; u++) {
      const x = sox + u * PALLET_UNIT.l * scaleSide;
      sctx.beginPath(); sctx.moveTo(x, groundY - sideCh); sctx.lineTo(x, groundY); sctx.stroke();
    }
    for (let u = 1; u <= Math.ceil(viewH / PALLET_UNIT.h); u++) {
      const y = groundY - u * PALLET_UNIT.h * scaleSide;
      if (y >= groundY - sideCh) {
        sctx.beginPath(); sctx.moveTo(sox, y); sctx.lineTo(sox + sideCw, y); sctx.stroke();
      }
    }
    sctx.setLineDash([]);

    const sorted = [...sideItems].sort((a, b) => a.z - b.z || a.x - b.x);
    for (const p of sorted) {
      const px = sox + p.x * scaleSide;
      const pw = p.l * scaleSide;
      const ph = p.h * scaleSide;
      const py = groundY - (p.z + p.h) * scaleSide;

      sctx.fillStyle = p.color + 'dd';
      sctx.fillRect(px, py, pw, ph);
      sctx.strokeStyle = p.color;
      sctx.lineWidth = 2;
      sctx.strokeRect(px, py, pw, ph);

      sctx.fillStyle = '#fff';
      sctx.font = 'bold 11px sans-serif';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      if (pw > 24 && ph > 16) {
        sctx.fillText(`#${p.typeIndex + 1}`, px + pw / 2, py + ph / 2);
      }

      if (p.z > 0.001) {
        sctx.strokeStyle = '#475569';
        sctx.lineWidth = 1;
        sctx.setLineDash([2, 2]);
        sctx.beginPath();
        sctx.moveTo(px, groundY - p.z * scaleSide);
        sctx.lineTo(px + pw, groundY - p.z * scaleSide);
        sctx.stroke();
        sctx.setLineDash([]);
      }
    }

    sctx.fillStyle = '#64748b';
    sctx.font = '11px sans-serif';
    sctx.textAlign = 'center';
    sctx.fillText(`长 ${fmtNum(pallet.l)}m →`, sox + sideCw / 2, groundY + 18);
    sctx.save();
    sctx.translate(sox - 8, groundY - sideCh / 2);
    sctx.rotate(-Math.PI / 2);
    sctx.fillText(`↑ 高 ${fmtNum(viewH)}m`, 0, 0);
    sctx.restore();

    sctx.fillStyle = '#94a3b8';
    sctx.font = '10px sans-serif';
    sctx.textAlign = 'left';
    sctx.fillText('地面', sox + 4, groundY - 2);

    wrap.querySelector(`#side-${pIdx}`).appendChild(sideCanvas);
  });
}

function buildVehicleMap(vehicle) {
  const map = new Map();
  for (const g of [...vehicle.smallGroups, ...vehicle.largeGroups, ...vehicle.overLimit]) {
    map.set(g.idx, g);
  }
  return map;
}

function getExceedDims(bounds, vehicle) {
  const pkg = [bounds.l, bounds.w, bounds.h].sort((a, b) => b - a);
  const lim = [vehicle.l, vehicle.w, vehicle.h].sort((a, b) => b - a);
  const labels = ['最长边', '中间边', '最短边'];
  const reasons = [];
  for (let i = 0; i < 3; i++) {
    if (pkg[i] > lim[i] + 1e-6) {
      reasons.push(`${labels[i]} ${fmtNum(pkg[i])}m ＞ 限 ${fmtNum(lim[i])}m`);
    }
  }
  return reasons;
}

function renderVehicleGroupItem(g, showReason, compareVehicle) {
  const desc = describeCompound(g.pallet);
  const dims = fmtDim(g.bounds.l, g.bounds.w, g.bounds.h);
  const reason = showReason && compareVehicle
    ? getExceedDims(g.bounds, compareVehicle).join(' · ')
    : '';
  return `<div class="vehicle-group-item">
    <span class="group-idx">装载组 ${g.idx + 1}</span>
    <span class="group-dims">外廓 ${dims}</span>
    <span>${desc.boards} 块板 · ${g.pallet.placements.length} 件</span>
    ${g.pallet.totalWeight > 0 ? `<span>${fmtNum(g.pallet.totalWeight, 1)} kg</span>` : ''}
    ${reason ? `<span class="group-reason">超小车：${reason}</span>` : ''}
  </div>`;
}

function renderVehicleSection(vehicle) {
  const { smallGroups, largeGroups, overLimit } = vehicle;
  const small = VEHICLE_LIMITS.small;
  const large = VEHICLE_LIMITS.large;

  const limitsHtml = `
    <div class="vehicle-limits">
      <div class="vehicle-limit-card">
        <div class="vehicle-name">${small.name}</div>
        <div class="vehicle-dims">${small.l} × ${small.w} × ${small.h} m</div>
        <div class="vehicle-note">${small.note}</div>
      </div>
      <div class="vehicle-limit-card">
        <div class="vehicle-name">${large.name}</div>
        <div class="vehicle-dims">${large.l} × ${large.w} × ${large.h} m</div>
        <div class="vehicle-note">${large.note}</div>
      </div>
    </div>`;

  const smallBody = smallGroups.length
    ? `<div class="vehicle-group-list">${smallGroups.map(g => renderVehicleGroupItem(g)).join('')}</div>`
    : `<div class="vehicle-empty">无 — 全部装载组均超过小车限界</div>`;

  const largeBody = largeGroups.length
    ? `<p class="vehicle-plan-note">以下 ${largeGroups.length} 组打托外廓超过小车限界，需使用大车</p>
       <div class="vehicle-group-list">${largeGroups.map(g => renderVehicleGroupItem(g, true, small)).join('')}</div>`
    : overLimit.length
      ? `<div class="vehicle-empty">无适用组 — 当前打托外廓超过大车限界，请调整摆放或拆分</div>`
      : `<div class="vehicle-empty">无 — 全部装载组均可使用小车</div>`;

  const overBody = overLimit.length
    ? `<div class="vehicle-plan over-plan">
        <div class="vehicle-plan-header"><h4>⚠ 超出大车限界</h4></div>
        <div class="vehicle-plan-body">
          <p class="vehicle-plan-note">以下装载组即使使用大车也无法装入，请拆分或减少打托尺寸</p>
          <div class="vehicle-group-list">${overLimit.map(g => {
            const reason = getExceedDims(g.bounds, large).join(' · ');
            return `<div class="vehicle-group-item">
              <span class="group-idx">装载组 ${g.idx + 1}</span>
              <span class="group-dims">外廓 ${fmtDim(g.bounds.l, g.bounds.w, g.bounds.h)}</span>
              <span class="group-reason" style="color:var(--danger)">超大车：${reason}</span>
            </div>`;
          }).join('')}</div>
        </div>
      </div>`
    : '';

  $('#vehicleContent').innerHTML = `
    ${limitsHtml}
    <div class="vehicle-plans">
      <div class="vehicle-plan small-plan">
        <div class="vehicle-plan-header">
          <h4>小车方案（${small.label}）</h4>
          <span>${smallGroups.length} 组装载 · 限 ${small.l}×${small.w}×${small.h}m</span>
        </div>
        <div class="vehicle-plan-body">${smallBody}</div>
      </div>
      <div class="vehicle-plan large-plan">
        <div class="vehicle-plan-header">
          <h4>大车方案（${large.label}）</h4>
          <span>${largeGroups.length} 组装载 · 限 ${large.l}×${large.w}×${large.h}m</span>
        </div>
        <div class="vehicle-plan-body">${largeBody}</div>
      </div>
      ${overBody}
    </div>`;
}

function vehicleTag(entry) {
  if (!entry) return '';
  if (entry.fitsSmall) {
    return `<span class="tag vehicle-small">${VEHICLE_LIMITS.small.label}</span>`;
  }
  if (entry.fitsLarge) {
    return `<span class="tag vehicle-large">${VEHICLE_LIMITS.large.label}（超小车）</span>`;
  }
  return `<span class="tag vehicle-over">超出大车限界</span>`;
}

function renderPalletList(pallets, vehicleMap) {
  const container = $('#palletList');
  container.innerHTML = pallets.map((pallet, idx) => {
    const desc = describeCompound(pallet);
    const bounds = getPackageBounds(pallet);
    const entry = vehicleMap.get(idx);
    const util = pallet.totalVolume > 0
      ? (pallet.usedVolume / pallet.totalVolume * 100).toFixed(1)
      : '0';

    const typeCounts = {};
    for (const p of pallet.placements) {
      const key = p.typeName;
      typeCounts[key] = (typeCounts[key] || 0) + 1;
    }

    const itemsSummary = Object.entries(typeCounts)
      .map(([name, count]) => `${name} × ${count}`)
      .join('、');

    const itemRows = pallet.placements.map(p =>
      `<tr>
        <td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${p.color}"></span></td>
        <td>${p.typeName}</td>
        <td>${fmtDim(p.l, p.w, p.h)}</td>
        <td>(${fmtNum(p.x)}, ${fmtNum(p.y)}, ${fmtNum(p.z)})</td>
        <td>${p.z > 0.001 ? `堆叠 ↑${fmtNum(p.z)}m` : '底层'}</td>
      </tr>`
    ).join('');

    return `<div class="pallet-card">
      <div class="pallet-card-header">
        <strong>装载组 ${idx + 1}</strong>
        ${vehicleTag(entry)}
        <span class="tag">${desc.boards} 块托盘板</span>
        <span>打包外廓: ${fmtDim(bounds.l, bounds.w, bounds.h)}</span>
        <span>组合: ${desc.compound}</span>
        <span>空间: ${desc.size}</span>
        <span>利用率: ${util}%</span>
        ${pallet.totalWeight > 0 ? `<span>重量: ${fmtNum(pallet.totalWeight, 1)} kg</span>` : ''}
      </div>
      <div class="pallet-card-body">
        <div>装载: ${itemsSummary}（共 ${pallet.placements.length} 件）</div>
        <table class="pallet-items-table">
          <thead><tr><th></th><th>货物</th><th>放置尺寸</th><th>坐标 (x,y,z)</th><th>层级</th></tr></thead>
          <tbody>${itemRows}</tbody>
        </table>
      </div>
    </div>`;
  }).join('');
}

function showError(msg) {
  const el = $('#parseError');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideError() {
  $('#parseError').classList.add('hidden');
}

function calculate() {
  hideError();

  const text = $('#cargoInput').value;
  if (!text.trim()) {
    showError('请先输入货物信息');
    return;
  }

  const unitMode = $('#unitSelect').value;
  const { items, errors } = parseCargoInput(text, unitMode);

  if (errors.length > 0 && items.length === 0) {
    showError(errors.join('\n'));
    return;
  }

  if (errors.length > 0) {
    showError(`部分行未能识别（已跳过）：\n${errors.join('\n')}`);
  }

  if (items.length === 0) {
    showError('未解析到有效货物数据');
    return;
  }

  const allowRotate = $('#allowRotate').checked;
  const allowStack = $('#allowStack').checked;

  const result = packCargo(items, { allowRotate, allowStack });

  if (result.unplaced.length > 0) {
    showError(`有 ${result.unplaced.length} 件货物无法装入（尺寸超出可组合托盘范围），请检查数据或调整选项`);
  }

  renderSummary(result.stats, items);
  renderCargoTable(items);
  const vehicleMap = buildVehicleMap(result.vehicle);
  renderVehicleSection(result.vehicle);
  renderPalletList(result.pallets, vehicleMap);
  renderVisualization(result.pallets);

  $('#resultPanel').classList.remove('hidden');
  $('#resultPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function loadExample() {
  $('#cargoInput').value = `表格示例（无列名，系统自动推断数量/重量/尺寸）：
1 19 19 40*40*25
10 23.6 236 203*16*16
4 23.6 95 203*16*16
10 30.2 302 203*18*17
1 25 25 254*18*13

装箱单示例：
12S1632305A 1600X3200X12MM 1 3 3 1 15.36 390.00 384.00
360903 1600X3200X9MM 1 14 14 1 71.68 1498.00 1470.00
321620G123 1600X3200X20MM 1 16 16 1 81.92 3900.80 3868.80 4.40CBM`;
  $('#unitSelect').value = 'auto';
}

function clearInput() {
  $('#cargoInput').value = '';
  $('#resultPanel').classList.add('hidden');
  $('#imagePreview').innerHTML = '';
  hideOcrToast();
  hideError();
}

function showOcrProgress(msg) {
  const el = $('#ocrProgress');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideOcrProgress() {
  $('#ocrProgress').classList.add('hidden');
}

function showOcrToast(msg) {
  hideOcrToast();
  const el = document.createElement('div');
  el.className = 'ocr-toast';
  el.id = 'ocrToast';
  el.textContent = msg;
  $('#imageDropZone').appendChild(el);
}

function hideOcrToast() {
  document.getElementById('ocrToast')?.remove();
}

function addImagePreview(file) {
  const wrap = $('#imagePreview');
  const item = document.createElement('div');
  item.className = 'image-preview-item';
  item.dataset.fileName = file.name;

  const img = document.createElement('img');
  img.src = URL.createObjectURL(file);
  img.alt = file.name;
  item.appendChild(img);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'remove-btn';
  btn.title = '移除';
  btn.textContent = '×';
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    URL.revokeObjectURL(img.src);
    item.remove();
  });
  item.appendChild(btn);

  wrap.appendChild(item);
}

function setupImageDropZone() {
  const zone = $('#imageDropZone');
  const input = $('#imageInput');
  const textarea = $('#cargoInput');

  zone.addEventListener('click', () => {
    if (typeof isOcrBusy === 'function' && isOcrBusy()) return;
    input.click();
  });

  input.addEventListener('change', () => {
    if (input.files?.length) handleImageFiles(input.files);
    input.value = '';
  });

  ['dragenter', 'dragover'].forEach(evt => {
    zone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach(evt => {
    zone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.remove('drag-over');
    });
  });

  zone.addEventListener('drop', (e) => {
    const files = e.dataTransfer?.files;
    if (files?.length) handleImageFiles(files);
  });

  async function handleImageFiles(files) {
    hideError();
    hideOcrToast();

    await processImageFiles(files, {
      onProgress: showOcrProgress,
      onPreview: (file) => addImagePreview(file),
      onText: (text, file) => {
        if (text.trim()) appendRecognizedText(textarea, text, file.name);
      },
      onDone: (results) => {
        hideOcrProgress();
        const ok = results.filter(r => r.text.trim()).length;
        if (ok) {
          showOcrToast(`已从 ${ok} 张图片识别文字并填入下方，可核对后点击计算`);
        } else {
          showError('未能从图片中识别到有效文字，请尝试更清晰的截图');
        }
      },
      onError: (msg) => {
        hideOcrProgress();
        showError(msg);
      },
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $('#btnCalculate').addEventListener('click', calculate);
  $('#btnExample').addEventListener('click', loadExample);
  $('#btnClear').addEventListener('click', clearInput);
  setupImageDropZone();
});
