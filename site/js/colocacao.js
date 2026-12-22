// Abas de colocação: perfil da cedente, perdas e layers (burning cost), sazonalidade dos perigos e macro.
(() => {
  const N = (x) => (x === '' || x == null ? NaN : Number(x));
  const pad = (c) => String(c).padStart(5, '0');
  const conv = {
    cedente_resseguro: (r) => ({ ano: +r.ano, cia: pad(r.coenti), seg: r.seg, premio: N(r.premio) || 0, sin: N(r.sin_ocorrido) || 0, custo: N(r.custo_ress) || 0, recup: N(r.recup_ress) || 0 }),
    cedente_capital: (r) => ({ tipo: r.tipo, cia: pad(r.coenti), mes: r.mes, seg: r.seg, pla: N(r.pla), cmr: N(r.cmr), solv: N(r.solvencia), lim: N(r.limite_ret) }),
    perda_cat_cedente: (r) => ({ cia: pad(r.coenti), mes: r.mes, ano: +String(r.mes).slice(0, 4), exc: N(r.excesso) || 0, p12: N(r.premio12) || 0, UF: r.UF || null, share: N(r.share_uf) }),
    macro_mes: (r) => ({ mes: r.mes, ano: +String(r.mes).slice(0, 4), oni: N(r.oni), ptax: N(r.ptax), ipca: N(r.ipca12), incc: N(r.incc12) }),
  };
  const cache = new Map();
  const get = (id) => {
    const g = dash.data(id);
    if (g.status !== 'ok') return null;
    const c = cache.get(id);
    if (c && c.src === g.data) return c.rows;
    const rows = (g.data || []).map(conv[id]);
    cache.set(id, { src: g.data, rows });
    return rows;
  };
  const AUTO = 'S7'; // automóvel casco fica fora da visão de colocação cat
  const segOk = (q, s) => s !== AUTO && (!q.seg || s === q.seg);
  const fmt = CA.fmt;
  const txt = (el, s) => { el.classList.remove('dash-skeleton'); el.textContent = s; };
  const P = () => {
    const p = dash.params();
    return { ret: isFinite(+p.ret) ? +p.ret : 0.05, lim: isFinite(+p.lim) ? +p.lim : 0.25, asif: p.asif !== false };
  };
  const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  // ------------------------------------------------------------ controles do layer
  const mostraCtl = () => {
    const p = P();
    document.querySelectorAll('.ca-in-ret').forEach((i) => { if (i !== document.activeElement) i.value = String(Math.round(p.ret * 1000) / 10); });
    document.querySelectorAll('.ca-in-lim').forEach((i) => { if (i !== document.activeElement) i.value = String(Math.round(p.lim * 1000) / 10); });
    document.querySelectorAll('.ca-in-asif').forEach((i) => { i.checked = p.asif; });
  };
  document.querySelectorAll('.ca-in-ret').forEach((i) => i.addEventListener('change', () => { const v = parseFloat(i.value); if (isFinite(v) && v >= 0) dash.setParams({ ret: v / 100 }); }));
  document.querySelectorAll('.ca-in-lim').forEach((i) => i.addEventListener('change', () => { const v = parseFloat(i.value); if (isFinite(v) && v > 0) dash.setParams({ lim: v / 100 }); }));
  document.querySelectorAll('.ca-in-asif').forEach((i) => i.addEventListener('change', () => dash.setParams({ asif: i.checked })));
  document.querySelectorAll('.ca-in-ret, .ca-in-lim').forEach((i) => i.addEventListener('blur', mostraCtl));
  dash.onData(mostraCtl);

  // ------------------------------------------------------------ perdas mensais (proxy) da cedente ou do mercado
  function perdas(q) {
    const all = get('perda_cat_cedente');
    if (!all) return null;
    const daCia = q.cia ? all.filter((r) => r.cia === q.cia) : all;
    if (!daCia.length) return { vazio: true };
    const porMes = d3.rollup(daCia, (v) => {
      const m = v.reduce((a, b) => (b.exc > a.exc ? b : a), v[0]);
      return { exc: d3.sum(v, (r) => r.exc), p12: d3.sum(v, (r) => r.p12), UF: m.exc > 0 ? m.UF : null, share: q.cia ? m.share : NaN };
    }, (r) => r.mes);
    const meses = Array.from(porMes.keys()).sort();
    const ultimo = meses[meses.length - 1];
    const pAtual = porMes.get(ultimo).p12;
    // anos completos (12 meses com dados) dentro do período filtrado
    const nPorAno = d3.rollup(meses, (v) => v.length, (m) => +m.slice(0, 4));
    const anos = Array.from(nPorAno).filter(([a, n]) => n === 12 && a >= q.a0 && a <= q.a1).map(([a]) => a).sort();
    const setAnos = new Set(anos);
    const p = P();
    const ev = meses.filter((m) => setAnos.has(+m.slice(0, 4))).map((m) => {
      const o = porMes.get(m);
      const f = p.asif && o.p12 > 0 ? pAtual / o.p12 : 1;
      return { mes: m, ano: +m.slice(0, 4), bruto: o.exc, x: o.exc * f, p12: o.p12, UF: o.UF, share: o.share };
    });
    const R = p.ret * pAtual, L = p.lim * pAtual;
    for (const e of ev) e.layer = Math.min(Math.max(e.x - R, 0), L);
    const porAno = anos.map((a) => {
      const v = ev.filter((e) => e.ano === a);
      return { ano: a, max: d3.max(v, (e) => e.x) || 0, layer: d3.sum(v, (e) => e.layer), meses: v.filter((e) => e.layer > 0).length };
    });
    const bc = anos.length ? d3.sum(porAno, (d) => d.layer) / anos.length : NaN;
    return { ev, porAno, anos, pAtual, ultimo, R, L, bc, freq: anos.length ? porAno.filter((d) => d.layer > 0).length / anos.length : NaN };
  }
  const memo = { k: null, src: null, v: null };
  const perdasMemo = (q) => {
    const p = P();
    const k = [q.cia, q.a0, q.a1, p.ret, p.lim, p.asif].join('|');
    const src = dash.data('perda_cat_cedente').data;
    if (memo.k !== k || memo.src !== src || memo.v === null) { memo.k = k; memo.src = src; memo.v = perdas(q); }
    return memo.v;
  };

  // ------------------------------------------------------------ helpers de gráfico
  const HGT = 220;
  function eixoY(svg, el, y, ticks, yFmt, x0, x1) {
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', x0).attr('x2', x1)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).attr('stroke', CA.cssVar(el, '--cds-chart-grid', '#eee'));
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', x0 - 6).attr('y', (d) => y(d))
      .attr('dy', '0.35em').attr('text-anchor', 'end').text(yFmt);
  }
  function eixoX(svg, el, x, h) {
    const W = x.range()[1];
    const anos = x.domain()[1].getUTCFullYear() - x.domain()[0].getUTCFullYear();
    const passo = Math.max(1, Math.ceil(anos / Math.max(1, Math.floor((W - x.range()[0]) / 48))));
    const gx = svg.append('g').attr('transform', `translate(0,${h})`).call(d3.axisBottom(x).ticks(d3.utcYear.every(passo)).tickFormat(d3.utcFormat('%Y')).tickSizeOuter(0))
      .attr('font-size', null).attr('font-family', null);
    gx.selectAll('.domain, .tick line').attr('stroke', CA.cssVar(el, '--cds-chart-axis', '#999'));
  }
  function legenda(el, itens) {
    const leg = document.createElement('div');
    leg.className = 'ca-legend';
    for (const it of itens) {
      const sp = document.createElement('span');
      const i = document.createElement('i');
      i.style.background = it.cor;
      sp.append(i, document.createTextNode(it.nome));
      leg.appendChild(sp);
    }
    el.appendChild(leg);
  }
  // linhas mensais com hover; series [{nome, k, cor}]
  function linhas(el, q, rows, series, yFmt, refs) {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const W = el.clientWidth || 600;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${HGT}`).attr('height', HGT);
    const vals = rows.flatMap((r) => series.map((s) => r[s.k])).filter(isFinite).concat(refs || []);
    const y = d3.scaleLinear(d3.extent(vals), [HGT - 24, 8]).nice(5);
    const ticks = y.ticks(5);
    const ml = Math.ceil(CA.textWidth(svg, ticks.map(yFmt))) + 10;
    const x = d3.scaleUtc([new Date(Date.UTC(q.a0, 0, 1)), new Date(Date.UTC(q.a1 + 1, 0, 1))], [ml, W - 8]);
    eixoY(svg, el, y, ticks, yFmt, ml, W - 8);
    for (const r of refs || []) {
      svg.append('line').attr('x1', ml).attr('x2', W - 8).attr('y1', y(r)).attr('y2', y(r))
        .attr('stroke', CA.cssVar(el, '--cds-chart-reference', '#888')).attr('stroke-dasharray', '4 3');
    }
    eixoX(svg, el, x, HGT - 24);
    const pts = rows.map((r) => ({ ...r, d: CA.parseMes(r.mes) }));
    for (const s of series) {
      svg.append('path').datum(pts.filter((p) => isFinite(p[s.k]))).attr('fill', 'none').attr('stroke', s.cor).attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round')
        .attr('d', d3.line().x((p) => x(p.d)).y((p) => y(p[s.k])));
    }
    const t = CA.tip(el);
    const regra = svg.append('line').attr('y1', 8).attr('y2', HGT - 24).attr('stroke', CA.cssVar(el, '--cds-chart-reference', '#888')).attr('display', 'none');
    svg.append('rect').attr('x', ml).attr('width', Math.max(0, W - 8 - ml)).attr('height', HGT - 24).attr('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [mx] = d3.pointer(ev);
        const i = d3.bisector((p) => p.d).center(pts, x.invert(mx));
        const p = pts[i];
        if (!p) return;
        regra.attr('display', null).attr('x1', x(p.d)).attr('x2', x(p.d));
        t.show(ev, fmt.mes(p.mes), series.map((s) => ({ sw: series.length > 1 ? s.cor : null, v: `${s.nome}: ${yFmt(p[s.k])}` })));
      })
      .on('pointerleave', () => { regra.attr('display', 'none'); t.hide(); });
    if (series.length > 1) legenda(el, series);
  }

  // ------------------------------------------------------------ indicadores da cedente
  const precisa = (ids, el, fn) => {
    const st = CA.status(ids);
    if (st !== 'ok') { el.textContent = '—'; return; }
    txt(el, fn());
  };
  dash.draw('c_nome', (el) => {
    const q = CA.f();
    if (!q.cia) return txt(el, 'Mercado (todas as seguradoras)');
    const s = CA.get('seguradoras');
    const r = s && s.find((x) => x.cia === q.cia);
    txt(el, r ? r.nome : q.cia);
  });
  dash.draw('c_p12', (el) => precisa(['perda_cat_cedente'], el, () => { const o = perdasMemo(CA.f()); return o && !o.vazio ? fmt.brl(o.pAtual) : '—'; }));
  dash.draw('c_p12_mes', (el) => precisa(['perda_cat_cedente'], el, () => { const o = perdasMemo(CA.f()); return o && !o.vazio ? 'até ' + fmt.mes(o.ultimo) : '—'; }));
  const ress = (q) => get('cedente_resseguro').filter((r) => (!q.cia || r.cia === q.cia) && segOk(q, r.seg) && r.ano >= q.a0 && r.ano <= q.a1);
  dash.draw('c_cessao', (el) => precisa(['cedente_resseguro'], el, () => {
    const q = CA.f();
    const rows = ress(q).filter((r) => r.ano <= 2025);
    const a = d3.max(rows, (r) => r.ano);
    const v = rows.filter((r) => r.ano === a);
    return fmt.pct(d3.sum(v, (r) => r.custo) / d3.sum(v, (r) => r.premio));
  }));
  dash.draw('c_cessao_ano', (el) => precisa(['cedente_resseguro'], el, () => {
    const a = d3.max(ress(CA.f()).filter((r) => r.ano <= 2025), (r) => r.ano);
    return a ? `custo de resseguro ÷ prêmio direto em ${a}` : 'sem dados no período';
  }));
  dash.draw('c_recup', (el) => precisa(['cedente_resseguro'], el, () => {
    const v = ress(CA.f());
    return fmt.pct(d3.sum(v, (r) => r.recup) / d3.sum(v, (r) => r.custo));
  }));
  const capital = (q) => {
    const c = get('cedente_capital').filter((r) => r.tipo === 'cap' && (!q.cia || r.cia === q.cia));
    const m = d3.max(c, (r) => r.mes);
    const v = c.filter((r) => r.mes === m);
    return { m, pla: d3.sum(v, (r) => r.pla), cmr: d3.sum(v, (r) => r.cmr) };
  };
  dash.draw('c_solv', (el) => precisa(['cedente_capital'], el, () => {
    const c = capital(CA.f());
    return c.cmr > 0 ? (c.pla / c.cmr).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '×' : '—';
  }));
  dash.draw('c_solv_sub', (el) => precisa(['cedente_capital'], el, () => {
    const c = capital(CA.f());
    return c.m ? `PL ajustado ${fmt.brl(c.pla)} ÷ CMR ${fmt.brl(c.cmr)}, ${fmt.mes(c.m)}` : 'sem dados';
  }));
  dash.draw('c_lim', (el) => precisa(['cedente_capital'], el, () => {
    const q = CA.f();
    if (!q.cia) return 'escolha uma seguradora';
    const v = get('cedente_capital').filter((r) => r.tipo === 'lim' && r.cia === q.cia && segOk(q, r.seg));
    return v.length ? fmt.brl(d3.max(v, (r) => r.lim)) : 'não informado';
  }));
  const concentra = (q) => {
    const rows = CA.get('susep_ano').filter((r) => r.ano >= q.a0 && r.ano <= q.a1 && segOk(q, r.seg) && (!q.cia || r.cia === q.cia));
    const g = Array.from(d3.rollup(rows, (v) => d3.sum(v, (r) => r.premio), (r) => r.UF), ([UF, p]) => ({ UF, p })).filter((d) => d.p > 0).sort((a, b) => b.p - a.p);
    const tot = d3.sum(g, (d) => d.p);
    return { g, tot };
  };
  dash.draw('c_top3', (el) => precisa(['susep_ano'], el, () => {
    const c = concentra(CA.f());
    return c.tot > 0 ? fmt.pct(d3.sum(c.g.slice(0, 3), (d) => d.p) / c.tot) : '—';
  }));
  dash.draw('c_top3_sub', (el) => precisa(['susep_ano'], el, () => {
    const c = concentra(CA.f());
    return c.g.length ? 'do prêmio em ' + c.g.slice(0, 3).map((d) => d.UF).join(', ') : 'sem prêmio no período';
  }));

  // tabela de concentração geográfica × perigo
  dash.draw('t_conc', (tb) => {
    const vazio = (t) => { const tr = document.createElement('tr'); const c = document.createElement('td'); c.colSpan = 6; c.textContent = t; tr.appendChild(c); tb.replaceChildren(tr); };
    const st = CA.status(['susep_ano', 'desastres_uf_mes']);
    if (st !== 'ok') return vazio(st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const q = CA.f();
    const c = concentra(q);
    if (!c.g.length) return vazio('Sem prêmio nos filtros escolhidos.');
    const fimAtlas = Math.min(q.a1, 2024);
    const nAnos = Math.max(1, fimAtlas - q.a0 + 1);
    const des = CA.get('desastres_uf_mes').filter((r) => r.ano >= q.a0 && r.ano <= fimAtlas && (!q.perigo || r.perigo === q.perigo));
    const porUF = d3.rollup(des, (v) => {
      const pp = d3.rollup(v, (w) => d3.sum(w, (r) => r.reg), (r) => r.perigo);
      const topP = Array.from(pp).sort((a, b) => b[1] - a[1])[0];
      return { reg: d3.sum(v, (r) => r.reg) / nAnos, prej: d3.sum(v, (r) => r.prej) / nAnos, perigo: topP ? topP[0] : '—' };
    }, (r) => r.UF);
    const td = (t, n) => { const e = document.createElement('td'); if (n) e.className = 'n'; e.textContent = t; return e; };
    tb.replaceChildren(...c.g.map((d) => {
      const h = porUF.get(d.UF) || { reg: 0, prej: 0, perigo: '—' };
      const tr = document.createElement('tr');
      tr.dataset.key = d.UF;
      if (q.uf === d.UF) tr.style.fontWeight = '600';
      tr.append(td(d.UF), td(fmt.brl(d.p), true), td(fmt.pct(d.p / c.tot), true), td(fmt.n(h.reg), true), td(fmt.brl(h.prej), true), td(h.perigo));
      tr.onclick = () => CA.toggle('uf', d.UF);
      return tr;
    }));
  });

  // custo × recuperação de resseguro por ano
  dash.draw('c_ress', (el) => {
    const st = CA.status(['cedente_resseguro']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const q = CA.f();
    const g = Array.from(d3.rollup(ress(q), (v) => ({ custo: d3.sum(v, (r) => r.custo), recup: d3.sum(v, (r) => r.recup), premio: d3.sum(v, (r) => r.premio) }), (r) => r.ano),
      ([ano, o]) => ({ ano, ...o })).sort((a, b) => a.ano - b.ano);
    if (!g.length) return CA.msg(el, 'Sem dados de resseguro no período (a série começa em 2014).');
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const W = el.clientWidth || 500;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${HGT}`).attr('height', HGT);
    const y = d3.scaleLinear([Math.min(0, d3.min(g, (d) => Math.min(d.custo, d.recup))), d3.max(g, (d) => Math.max(d.custo, d.recup)) || 1], [HGT - 24, 8]).nice(5);
    const ticks = y.ticks(5);
    const ml = Math.ceil(CA.textWidth(svg, ticks.map(fmt.brl))) + 10;
    const x = d3.scaleBand(g.map((d) => d.ano), [ml, W - 8]).paddingInner(0.25);
    const x1 = d3.scaleBand(['custo', 'recup'], [0, x.bandwidth()]).padding(0.08);
    eixoY(svg, el, y, ticks, fmt.brl, ml, W - 8);
    const cores = { custo: dash.colors[0], recup: dash.colors[1] };
    const grp = svg.append('g').selectAll('g').data(g).join('g').attr('transform', (d) => `translate(${x(d.ano)},0)`);
    grp.selectAll('rect').data((d) => ['custo', 'recup'].map((k) => ({ k, v: d[k] }))).join('rect')
      .attr('x', (d) => x1(d.k)).attr('width', x1.bandwidth()).attr('rx', Math.min(3, x1.bandwidth() / 2))
      .attr('y', (d) => y(Math.max(0, d.v))).attr('height', (d) => Math.abs(y(d.v) - y(0))).attr('fill', (d) => cores[d.k]);
    const passo = Math.max(1, Math.ceil(g.length / Math.max(1, Math.floor((W - ml) / 40))));
    svg.append('g').selectAll('text').data(g.filter((d, i) => i % passo === 0)).join('text')
      .attr('x', (d) => x(d.ano) + x.bandwidth() / 2).attr('y', HGT - 6).attr('text-anchor', 'middle').text((d) => d.ano);
    const t = CA.tip(el);
    svg.append('g').selectAll('rect').data(g).join('rect').attr('x', (d) => x(d.ano) - x.step() * x.paddingInner() / 2).attr('width', x.step())
      .attr('height', HGT - 24).attr('fill', 'transparent')
      .on('pointermove', (ev, d) => t.show(ev, String(d.ano), [
        { sw: cores.custo, v: `custo de resseguro: ${fmt.brl(d.custo)} (${fmt.pct(d.custo / d.premio)} do prêmio)` },
        { sw: cores.recup, v: `recuperação: ${fmt.brl(d.recup)} (${fmt.pct(d.recup / d.custo)} do custo)` },
      ]))
      .on('pointerleave', () => t.hide());
    legenda(el, [{ nome: 'Custo de resseguro (prêmio cedido)', cor: cores.custo }, { nome: 'Recuperação de sinistros', cor: cores.recup }]);
  });

  // ------------------------------------------------------------ layers e burning cost
  const bc = (fn) => (el) => {
    const st = CA.status(['perda_cat_cedente']);
    if (st !== 'ok') { el.textContent = '—'; return; }
    const o = perdasMemo(CA.f());
    txt(el, o && !o.vazio && o.anos.length ? fn(o) : '—');
  };
  dash.draw('b_ret', bc((o) => fmt.brl(o.R)));
  dash.draw('b_lim', bc((o) => fmt.brl(o.L)));
  dash.draw('b_bc', bc((o) => fmt.brl(o.bc)));
  dash.draw('b_bcp', bc((o) => fmt.pct(o.bc / o.pAtual)));
  dash.draw('b_rol', bc((o) => fmt.pct(o.bc / o.L)));
  dash.draw('b_freq', bc((o) => `${o.porAno.filter((d) => d.layer > 0).length} de ${o.anos.length}`));
  dash.draw('b_anos', bc((o) => `${o.anos[0]}–${o.anos[o.anos.length - 1]}`));

  dash.draw('b_chart', (el) => {
    const st = CA.status(['perda_cat_cedente']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const o = perdasMemo(CA.f());
    if (!o || o.vazio || !o.anos.length) return CA.msg(el, 'Sem anos completos de dados no período para essa seguradora.');
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const g = o.porAno;
    const W = el.clientWidth || 500;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${HGT}`).attr('height', HGT);
    const y = d3.scaleLinear([0, Math.max(d3.max(g, (d) => d.max), o.R + o.L) * 1.05], [HGT - 24, 8]).nice(5);
    const ticks = y.ticks(5);
    const ml = Math.ceil(CA.textWidth(svg, ticks.map(fmt.brl))) + 10;
    const mr = Math.ceil(CA.textWidth(svg, ['retenção', 'retenção + limite'])) + 12;
    const x = d3.scaleBand(g.map((d) => d.ano), [ml, W - mr]).padding(0.25);
    eixoY(svg, el, y, ticks, fmt.brl, ml, W - mr);
    const muted = CA.cssVar(el, '--cds-chart-muted', '#bbb');
    svg.append('g').selectAll('rect').data(g).join('rect').attr('x', (d) => x(d.ano)).attr('width', x.bandwidth())
      .attr('y', (d) => y(d.max)).attr('height', (d) => y(0) - y(d.max)).attr('rx', Math.min(3, x.bandwidth() / 2))
      .attr('fill', (d) => (d.layer > 0 ? dash.colors[0] : muted));
    const ref = CA.cssVar(el, '--cds-chart-reference', '#888');
    for (const [v, nome] of [[o.R, 'retenção'], [o.R + o.L, 'retenção + limite']]) {
      svg.append('line').attr('x1', ml).attr('x2', W - mr).attr('y1', y(v)).attr('y2', y(v)).attr('stroke', ref).attr('stroke-dasharray', '4 3');
      svg.append('text').attr('x', W - mr + 6).attr('y', y(v)).attr('dy', '0.35em').text(nome);
    }
    const passo = Math.max(1, Math.ceil(g.length / Math.max(1, Math.floor((W - ml - mr) / 40))));
    svg.append('g').selectAll('text').data(g.filter((d, i) => i % passo === 0)).join('text')
      .attr('x', (d) => x(d.ano) + x.bandwidth() / 2).attr('y', HGT - 6).attr('text-anchor', 'middle').text((d) => d.ano);
    const t = CA.tip(el);
    svg.append('g').selectAll('rect').data(g).join('rect').attr('x', (d) => x(d.ano) - x.step() * x.padding() / 2).attr('width', x.step())
      .attr('height', HGT - 24).attr('fill', 'transparent')
      .on('pointermove', (ev, d) => t.show(ev, String(d.ano), [
        { v: `maior perda mensal: ${fmt.brl(d.max)}` },
        { v: `perda no layer no ano: ${fmt.brl(d.layer)}` },
        { v: `meses que atingiram o layer: ${d.meses}` },
      ]))
      .on('pointerleave', () => t.hide());
  });

  dash.draw('t_perdas', (tb) => {
    const vazio = (t) => { const tr = document.createElement('tr'); const c = document.createElement('td'); c.colSpan = 7; c.textContent = t; tr.appendChild(c); tb.replaceChildren(tr); };
    const st = CA.status(['perda_cat_cedente', 'desastres_uf_mes']);
    if (st !== 'ok') return vazio(st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const o = perdasMemo(CA.f());
    if (!o || o.vazio || !o.ev.length) return vazio('Sem dados no período para essa seguradora.');
    const des = CA.get('desastres_uf_mes');
    const idx = d3.group(des, (r) => r.UF + '|' + r.mes);
    const anterior = (m) => { const d = CA.parseMes(m); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
    const top = o.ev.slice().sort((a, b) => b.x - a.x).slice(0, 25);
    const td = (t, n) => { const e = document.createElement('td'); if (n) e.className = 'n'; e.textContent = t; return e; };
    tb.replaceChildren(...top.map((e) => {
      let per = '—';
      if (e.UF) {
        const v = [...(idx.get(e.UF + '|' + e.mes) || []), ...(idx.get(e.UF + '|' + anterior(e.mes)) || [])];
        const pp = Array.from(d3.rollup(v, (w) => d3.sum(w, (r) => r.reg), (r) => r.perigo)).sort((a, b) => b[1] - a[1]);
        per = pp.length ? pp.slice(0, 3).map(([p, n]) => `${p} (${n})`).join(', ') : 'nenhum registro';
      }
      const tr = document.createElement('tr');
      tr.dataset.key = e.mes;
      tr.append(td(fmt.mes(e.mes)), td(fmt.brl(e.x), true), td(fmt.pct(e.bruto / e.p12), true), td(e.UF || '—'),
        td(isFinite(e.share) ? fmt.pct(e.share) : '—', true), td(per), td(fmt.brl(e.layer), true));
      if (e.UF) tr.onclick = () => dash.setParams({ uf: e.UF });
      return tr;
    }));
  });

  // ------------------------------------------------------------ sazonalidade e frequência
  const desPer = (q) => CA.get('desastres_uf_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1 && (!q.uf || r.UF === q.uf));
  dash.draw('z_heat', (el) => {
    const st = CA.status(['desastres_uf_mes']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const q = CA.f();
    const rows = desPer(q);
    if (!rows.length) return CA.msg(el, 'Nenhum registro no período e na UF escolhidos.');
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const porP = d3.rollup(rows, (v) => d3.rollup(v, (w) => d3.sum(w, (r) => r.reg), (r) => +r.mes.slice(5, 7)), (r) => r.perigo);
    const per = Array.from(porP, ([p, m]) => ({ p, m, tot: d3.sum(m.values()) })).sort((a, b) => b.tot - a.tot);
    const W = el.clientWidth || 500, rowH = 28;
    const H = per.length * rowH + 22;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
    const ml = Math.ceil(CA.textWidth(svg, per.map((d) => d.p))) + 10;
    const cw = (W - ml - 4) / 12;
    const vazio = CA.cssVar(el, '--cds-chart-grid', '#e1e0d9');
    const t = CA.tip(el);
    svg.append('g').selectAll('text').data(NOMES_MES).join('text').attr('x', (d, i) => ml + i * cw + cw / 2).attr('y', 12).attr('text-anchor', 'middle').text((d) => d);
    const g = svg.append('g').selectAll('g').data(per).join('g').attr('transform', (d, i) => `translate(0,${18 + i * rowH})`);
    g.append('text').attr('x', ml - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
      .attr('font-weight', (d) => (q.perigo === d.p ? 600 : null)).text((d) => d.p);
    g.selectAll('rect').data((d) => d3.range(1, 13).map((m) => ({ p: d.p, m, n: d.m.get(m) || 0, tot: d.tot, max: d3.max(d.m.values()) })))
      .join('rect').attr('x', (d) => ml + (d.m - 1) * cw + 1).attr('y', 1).attr('width', Math.max(1, cw - 2)).attr('height', rowH - 2).attr('rx', 3)
      .attr('fill', (d) => (d.n > 0 ? CA.seq(d.n / d.max) : vazio));
    // percentual do ano em cada célula, com tinta que contrasta com o fundo
    if (cw >= 30) {
      g.selectAll('text.v').data((d) => d3.range(1, 13).map((m) => ({ m, n: d.m.get(m) || 0, tot: d.tot, max: d3.max(d.m.values()) })).filter((c) => c.n > 0))
        .join('text').attr('class', 'v').attr('x', (d) => ml + (d.m - 1) * cw + cw / 2).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'middle')
        .style('fill', (d) => CA.tintaSobre(d.n / d.max)).style('font-variant-numeric', 'tabular-nums')
        .text((d) => Math.round(100 * d.n / d.tot) + '%');
    }
    g.selectAll('rect.h').data((d) => d3.range(1, 13).map((m) => ({ p: d.p, m, n: d.m.get(m) || 0, tot: d.tot })))
      .join('rect').attr('class', 'h').attr('x', (d) => ml + (d.m - 1) * cw).attr('width', cw).attr('height', rowH).attr('fill', 'transparent').style('cursor', 'pointer')
      .on('pointermove', (ev, d) => t.show(ev, `${d.p} · ${NOMES_MES[d.m - 1]}`, [{ v: `registros: ${fmt.n(d.n)}` }, { v: `${fmt.pct(d.n / d.tot)} dos registros do perigo no ano` }]))
      .on('pointerleave', () => t.hide())
      .on('click', (ev, d) => CA.toggle('perigo', d.p));
  });

  dash.draw('t_freq', (tb) => {
    const vazio = (t) => { const tr = document.createElement('tr'); const c = document.createElement('td'); c.colSpan = 6; c.textContent = t; tr.appendChild(c); tb.replaceChildren(tr); };
    const st = CA.status(['desastres_uf_mes']);
    if (st !== 'ok') return vazio(st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const q = CA.f();
    const fim = Math.min(q.a1, 2024);
    const nAnos = Math.max(1, fim - q.a0 + 1);
    const rows = desPer(q).filter((r) => r.ano <= fim && r.reg > 0);
    if (!rows.length) return vazio('Nenhum registro no período e na UF escolhidos.');
    const td = (t, n) => { const e = document.createElement('td'); if (n) e.className = 'n'; e.textContent = t; return e; };
    const dados = Array.from(d3.group(rows, (r) => r.perigo), ([p, v]) => {
      const meses = new Set(v.map((r) => r.mes));
      const porAno = d3.rollup(Array.from(meses), (w) => w.length, (m) => +m.slice(0, 4));
      const porMes = d3.rollup(v, (w) => d3.sum(w, (r) => r.reg), (r) => +r.mes.slice(5, 7));
      const pico = Array.from(porMes).sort((a, b) => b[1] - a[1])[0][0];
      return { p, mesesAno: meses.size / nAnos, maxAno: d3.max(porAno.values()), anosCom: porAno.size / nAnos, pico, prej: d3.sum(v, (r) => r.prej) / nAnos };
    }).sort((a, b) => b.mesesAno - a.mesesAno);
    tb.replaceChildren(...dados.map((d) => {
      const tr = document.createElement('tr');
      tr.dataset.key = d.p;
      if (q.perigo === d.p) tr.style.fontWeight = '600';
      tr.append(td(d.p), td(d.mesesAno.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), true), td(fmt.n(d.maxAno), true),
        td(fmt.pct(d.anosCom), true), td(NOMES_MES[d.pico - 1]), td(fmt.brl(d.prej), true));
      tr.onclick = () => CA.toggle('perigo', d.p);
      return tr;
    }));
  });

  // ------------------------------------------------------------ macro
  const macro = (q) => get('macro_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1);
  const macroDraw = (series, yFmt, refs) => (el) => {
    const st = CA.status(['macro_mes']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const q = CA.f();
    const rows = macro(q);
    if (!rows.length) return CA.msg(el, 'Sem dados no período.');
    linhas(el, q, rows, series(), yFmt, refs);
  };
  const LIM_ENSO = 0.5; // limiar da NOAA para El Niño / La Niña
  dash.draw('m_oni', macroDraw(() => [{ nome: 'ONI', k: 'oni', cor: dash.colors[0] }], (v) => fmt.z(v), [LIM_ENSO, -LIM_ENSO]));
  dash.draw('m_oni_lim', (el) => txt(el, LIM_ENSO.toLocaleString('pt-BR')));
  dash.draw('m_oni_atual', (el) => {
    const st = CA.status(['macro_mes']);
    if (st !== 'ok') { el.textContent = '—'; return; }
    const r = get('macro_mes').filter((x) => isFinite(x.oni));
    const u = r[r.length - 1];
    if (!u) return txt(el, '—');
    const fase = u.oni >= LIM_ENSO ? 'El Niño' : u.oni <= -LIM_ENSO ? 'La Niña' : 'neutro';
    txt(el, `${fmt.z(u.oni)} em ${fmt.mes(u.mes)} (${fase})`);
  });
  dash.draw('m_ptax', macroDraw(() => [{ nome: 'PTAX', k: 'ptax', cor: dash.colors[0] }], (v) => (isFinite(v) ? 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—')));
  window.CAP = { perdasMemo, P };
  dash.draw('m_infl', macroDraw(() => [{ nome: 'IPCA 12 meses', k: 'ipca', cor: dash.colors[0] }, { nome: 'INCC 12 meses', k: 'incc', cor: dash.colors[2] }], (v) => fmt.pct(v)));
})();
