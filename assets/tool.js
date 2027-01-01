(function(){
  const L = CFG.labels || {};
  const m = boot();
  m.innerHTML = `<div class="card">
    <div class="drop" id="drop"><b>📄 ${esc(L.pick||'')}</b>${esc(L.pickHint||'')}</div>
    <div class="note" id="info"></div>
    <div class="field" style="margin-top:12px"><label>${esc(L.modeLabel||'')}</label>
      <div class="seg" id="mode">
        <button data-v="one" class="on">${esc(L.modeCombine||'')}</button>
        <button data-v="seg">${esc(L.modeSeparate||'')}</button>
      </div>
    </div>
    <div class="field"><label>${esc(L.rangeLabel||'')}</label>
      <input type="text" id="range" value="1-3, 5" inputmode="numeric" autocomplete="off">
      <div class="note">${esc(L.rangeHint||'')}</div>
    </div>
    <button class="btn grad" id="run">${esc(L.run||'')}</button>
    <div class="err" id="err"></div>
  </div>
  <div class="card">
    <div class="result"><div class="lbl">${esc(L.result||'')}</div><div class="big" id="big">—</div><div class="sub" id="sub"></div></div>
    <div class="filelist" id="outs" style="margin-top:10px"></div>
    <button class="btn ghost" id="all" style="display:none">${esc(L.saveAll||'')}</button>
  </div>`;
  let state = null, mode = 'one', outs = [];
  function err(msg){ const e = $('#err'); if(!msg){ e.style.display='none'; e.textContent=''; } else { e.style.display='block'; e.textContent = msg; } }
  function parseSegments(str, max){
    str = String(str == null ? '' : str).trim();
    if(!str) throw new Error(L.badRange||'');
    const segs = [], seen = {};
    for(const raw of str.split(/[,;\s]+/)){
      if(!raw) continue;
      const m = raw.match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
      if(!m) throw new Error((L.badRange||'') + ' “' + raw + '”');
      let a = +m[1], b = m[2] ? +m[2] : a;
      if(a > b){ const t = a; a = b; b = t; }
      if(a < 1 || b > max) throw new Error((L.badRange||'') + ' ' + a + '–' + b + ' / ' + max);
      const idxs = [];
      for(let p = a; p <= b; p++){ if(!seen[p-1]){ seen[p-1] = 1; idxs.push(p-1); } }
      if(idxs.length) segs.push({label: raw, idxs: idxs});
    }
    if(!segs.length) throw new Error(L.badRange||'');
    return segs;
  }
  function renderOuts(){
    const box = $('#outs'); box.innerHTML = '';
    outs.forEach(function(o){
      const row = document.createElement('div'); row.className = 'fileitem';
      row.innerHTML = '<span style="font-size:18px">📄</span><span class="n">' + esc(o.name) + '</span><span class="badge">' + o.pages + ' ' + esc(L.pagesShort||'') + '</span><span class="badge">' + bytes(o.bytes.length) + '</span>';
      const btn = document.createElement('button'); btn.className = 'btn mini'; btn.textContent = L.save || T('save');
      btn.onclick = function(){ saveBlob(new Blob([o.bytes], {type:'application/pdf'}), o.name); };
      row.appendChild(btn); box.appendChild(row);
    });
    $('#all').style.display = outs.length > 1 ? 'flex' : 'none';
  }
  async function loadFile(f){
    err('');
    try{
      const buf = await f.arrayBuffer();
      const { PDFDocument } = PDFLib;
      const doc = await PDFDocument.load(buf, {ignoreEncryption:true});
      if(doc.isEncrypted) throw new Error(L.encrypted||'');
      state = {name: f.name || 'documento.pdf', bytes: buf, pages: doc.getPageCount()};
      $('#info').textContent = state.name + ' · ' + state.pages + ' ' + (L.pagesShort||'') + ' · ' + bytes(buf.byteLength);
      outs = []; renderOuts(); $('#big').textContent = '—'; $('#sub').textContent = ''; $('#all').style.display='none';
      return true;
    }catch(e){ state = null; $('#info').textContent = ''; err((L.badPdf||'') + ' ' + (e.message||e)); return false; }
  }
  async function extract(){
    if(!state){ err(L.noFile||''); return; }
    err(''); $('#run').disabled = true;
    try{
      const { PDFDocument } = PDFLib;
      const src = await PDFDocument.load(state.bytes, {ignoreEncryption:true});
      if(src.isEncrypted) throw new Error(L.encrypted||'');
      const max = src.getPageCount();
      const segs = parseSegments($('#range').value, max);
      const base = (state.name || 'documento').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-');
      const list = [];
      if(mode === 'one'){
        const idxs = [];
        segs.forEach(function(s){ s.idxs.forEach(function(i){ idxs.push(i); }); });
        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, idxs);
        copied.forEach(function(p){ out.addPage(p); });
        const b = await out.save();
        list.push({name: base + '-' + (idxs[0]+1) + (idxs.length > 1 ? '-' + (idxs[idxs.length-1]+1) : '') + '.pdf', bytes: b, pages: idxs.length});
      } else {
        let n = 0;
        for(const s of segs){
          n++;
          const out = await PDFDocument.create();
          const copied = await out.copyPages(src, s.idxs);
          copied.forEach(function(p){ out.addPage(p); });
          const b = await out.save();
          list.push({name: base + '-' + n + '-' + (s.idxs[0]+1) + (s.idxs.length > 1 ? '-' + (s.idxs[s.idxs.length-1]+1) : '') + '.pdf', bytes: b, pages: s.idxs.length});
        }
      }
      outs = list; renderOuts();
      const totalPages = outs.reduce(function(a,o){ return a + o.pages; }, 0);
      const totalBytes = outs.reduce(function(a,o){ return a + o.bytes.length; }, 0);
      if(mode === 'one') $('#big').innerHTML = totalPages + '<small> ' + esc(L.pagesShort||'') + '</small>';
      else $('#big').innerHTML = outs.length + '<small> PDF</small>';
      $('#sub').textContent = $('#range').value.trim() + ' · ' + totalPages + ' ' + (L.pagesShort||'') + ' · ' + bytes(totalBytes);
    }catch(e){ outs = []; renderOuts(); $('#big').textContent = '—'; $('#sub').textContent = ''; err((e.message||e)); }
    finally{ $('#run').disabled = false; }
  }
  $$('#mode button').forEach(function(b){
    b.onclick = function(){
      $$('#mode button').forEach(function(x){ x.classList.remove('on'); });
      b.classList.add('on'); mode = b.dataset.v;
      $('#range').placeholder = mode === 'seg' ? (L.rangeSegHint || '') : '';
    };
  });
  $('#drop').onclick = function(){ pickFiles('application/pdf', false).then(function(fs){ if(fs.length) loadFile(fs[0]); }); };
  $('#run').onclick = extract;
  $('#all').onclick = async function(){
    for(const o of outs){
      saveBlob(new Blob([o.bytes], {type:'application/pdf'}), o.name);
      await new Promise(function(r){ setTimeout(r, 700); });
    }
  };
  if(isDemo()){
    (async function(){
      try{
        const { PDFDocument, StandardFonts, rgb } = PDFLib;
        const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.HelveticaBold); const fr = await d.embedFont(StandardFonts.Helvetica);
        for(let i = 1; i <= 12; i++){
          const p = d.addPage([595, 842]);
          p.drawText('Contoh dokumen - halaman ' + i, {x: 46, y: 760, size: 20, font: f, color: rgb(.12,.2,.38)});
          p.drawText('Halaman ini bisa diambil satu per satu atau per rentang.', {x: 46, y: 730, size: 11, font: fr, color: rgb(.35,.4,.5)});
          p.drawRectangle({x: 46, y: 300, width: 500, height: 240, borderColor: rgb(.78,.83,.92), borderWidth: 1, color: rgb(.96,.97,1)});
          for(let k = 0; k < 7; k++) p.drawText('Baris isi ' + (k + 1) + ' - halaman ' + i, {x: 64, y: 508 - k * 26, size: 11, font: fr, color: rgb(.3,.35,.45)});
        }
        const b = await d.save();
        const ok = await loadFile(new File([b], 'laporan-contoh.pdf', {type:'application/pdf'}));
        if(ok){ $('#range').value = '1-3, 5, 8-10'; await extract(); }
      }catch(e){ err(String(e.message||e)); }
    })();
  }
})();
