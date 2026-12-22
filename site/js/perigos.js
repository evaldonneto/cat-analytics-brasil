// Perigos e segmentos: composição do sinistro (atritional × cat por perigo), mapas de calor, distribuições
// (boxplot) e a série mensal da contribuição de cada perigo.
(() => {
  const fmt = CA.fmt;
  const ORD = CA.GRUPOS.map((x) => x.g);         // G4, G1, G3, G2, G5, G6, G7, G8
  const COMP = ['AT', ...ORD];                    // composição completa do sinistro
  const SEGS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'];
  const txt = (el, s) => { el.classList.remove('dash-skeleton'); el.textContent = s; };
  const per = () => { const q = CA.f(); return { ...q, a1c: Math.min(q.a1, CA.ANO_FIM_ATRIB) }; };
  const nomeSeg = () => new Map((CA.get('segmentos') || []).map((s) => [s.seg, s.nome]));
  const grupoFiltro = (q) => (q.perigo ? CA.GRUPO_DO_PERIGO[q.perigo] : null);
  // nomes curtos para o cabeçalho dos mapas de calor (o nome completo fica no tooltip e na legenda)
  const CURTO = { G4: 'Chuva e inundação', G1: 'Seca', G3: 'Vendaval', G2: 'Granizo', G5: 'Mov. de massa', G6: 'Geada e frio', G7: 'Outros naturais', G8: 'Sem evento' };

  // linhas de atribuição no filtro: com seguradora usa a base por seguradora (sem UF)
  function atrib(q, o = {}) {
    if (q.cia && !o.semCia) {
      const r = CA.get('atrib_cia_ano');
      return r ? r.filter((x) => x.cia === q.cia && x.ano >= q.a0 && x.ano <= q.a1c && (o.todosSeg || !q.seg || x.seg === q.seg)) : null;
    }
    const r = CA.get('atrib_seg_uf_ano');
    return r ? r.filter((x) => x.ano >= q.a0 && x.ano <= q.a1c && (o.semUF || !q.uf || x.UF === q.uf) && (o.todosSeg || !q.seg || x.seg === q.seg)) : null;
  }
  const ids = (q) => (q.cia ? ['atrib_cia_ano', 'segmentos'] : ['atrib_seg_uf_ano', 'segmentos']);
  const soma = (rows, pred) => d3.sum(rows, (r) => (pred(r) ? r.v : 0));

  // ------------------------------------------------------------ indicadores
  const ind = (fn) => (el) => {
    const q = per();
    const st = CA.status(ids(q));
    if (st !== 'ok') { el.textContent = '—'; return; }
    const rows = atrib(q);
    const tot = d3.sum(rows, (r) => r.v);
    txt(el, rows.length && tot ? fn(rows, tot) : '—');
  };
  dash.draw('p_sin', ind((r, tot) => fmt.brl(tot)));
  dash.draw('p_cat', ind((r) => fmt.brl(soma(r, (x) => CA.CAT.has(x.g)))));
  dash.draw('p_catpct', ind((r, tot) => fmt.pct(soma(r, (x) => CA.CAT.has(x.g)) / tot)));
  dash.draw('p_at', ind((r, tot) => fmt.pct(soma(r, (x) => x.g === 'AT') / tot)));
  dash.draw('p_g8', ind((r, tot) => fmt.pct(soma(r, (x) => x.g === 'G8') / tot)));
  dash.draw('p_top', ind((r) => {
    const g = Array.from(d3.rollup(r.filter((x) => CA.CAT.has(x.g)), (v) => d3.sum(v, (x) => x.v), (x) => x.g)).sort((a, b) => b[1] - a[1])[0];
    return g ? CA.NOME_GRUPO[g[0]] : '—';
  }));
  dash.draw('p_periodo', (el) => { const q = per(); txt(el, `${q.a0}–${q.a1c}`); });
  dash.draw('p_escopo', (el) => {
    const q = per();
    const sg = nomeSeg().get(q.seg);
    const partes = [q.cia ? 'seguradora escolhida (todas as UFs)' : q.uf ? q.uf : 'Brasil', sg || 'todos os segmentos'];
    txt(el, partes.join(', '));
  });

  // legenda dos grupos (desenhada uma vez por chamada)
  function legenda(el, grupos) {
    const leg = document.createElement('div');
    leg.className = 'ca-legend';
    for (const g of grupos) {
      const sp = document.createElement('span');
      const i = document.createElement('i');
      i.style.background = CA.corGrupo(g, el);
      sp.append(i, document.createTextNode(CA.NOME_GRUPO[g]));
      leg.appendChild(sp);
    }
    return leg;
  }

  // ------------------------------------------------------------ composição por segmento (barras empilhadas)
  document.querySelectorAll('[data-pmodo]').forEach((b) => b.addEventListener('click', () => dash.setParams({ p_modo: b.dataset.pmodo })));
  dash.onData(() => {
    const m = dash.params().p_modo || 'pct';
    document.querySelectorAll('[data-pmodo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pmodo === m)));
    const u = dash.params().p_uf_met || 'seguro';
    document.querySelectorAll('[data-pufmet]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pufmet === u)));
  });

  dash.draw('p_seg_bars', (el) => {
    const q = per();
    const st = CA.status(ids(q));
    if (st !== 'ok') return CA.placeholder(el, st);
    const rows = atrib(q, { todosSeg: true });
    const nomes = nomeSeg();
    const g = d3.rollup(rows, (v) => d3.rollup(v, (w) => d3.sum(w, (x) => x.v), (x) => x.g), (x) => x.seg);
    const dados = SEGS.filter((s) => g.has(s)).map((s) => {
      const m = g.get(s);
      const tot = d3.sum(COMP, (k) => Math.max(0, m.get(k) || 0));
      return { s, nome: nomes.get(s) || s, m, tot, cat: d3.sum(ORD.filter((k) => CA.CAT.has(k)), (k) => m.get(k) || 0) };
    }).filter((d) => d.tot > 0).sort((a, b) => b.tot - a.tot);
    if (!dados.length) return CA.msg(el, 'Sem sinistro no período e nos filtros escolhidos.');
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const modo = dash.params().p_modo || 'pct';
    const W = el.clientWidth || 600, barH = 22, gap = 10;
    const Ht = dados.length * (barH + gap) + 4;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${Ht}`).attr('height', Ht);
    const rot = (d) => `${fmt.brl(d.tot)} · ${fmt.pct(d.cat / d.tot)} cat`;
    const ml = Math.ceil(CA.textWidth(svg, dados.map((d) => d.nome))) + 10;
    const mr = Math.ceil(CA.textWidth(svg, dados.map(rot))) + 10;
    const larg = Math.max(20, W - ml - mr);
    const maxTot = d3.max(dados, (d) => d.tot);
    const t = CA.tip(el);
    const linha = svg.selectAll('g.l').data(dados).join('g').attr('class', 'l').attr('transform', (d, i) => `translate(0,${i * (barH + gap)})`).style('cursor', 'pointer');
    linha.append('text').attr('x', ml - 8).attr('y', barH / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
      .attr('font-weight', (d) => (q.seg === d.s ? 600 : null)).text((d) => d.nome);
    linha.each(function (d) {
      const esc = (modo === 'pct' ? larg / d.tot : larg / maxTot);
      let x0 = ml;
      const seg = d3.select(this);
      for (const k of COMP) {
        const v = Math.max(0, d.m.get(k) || 0);
        if (!v) continue;
        const w = v * esc;
        seg.append('rect').attr('x', x0).attr('y', 0).attr('width', Math.max(0, w - (w > 3 ? 2 : 0))).attr('height', barH)
          .attr('fill', CA.corGrupo(k, el)).attr('stroke', k === 'AT' ? CA.cssVar(el, '--cds-chart-muted', '#999') : 'none').attr('stroke-width', k === 'AT' ? 0.6 : 0);
        x0 += w;
      }
      seg.append('text').attr('x', x0 + 6).attr('y', barH / 2).attr('dy', '0.35em').text(rot(d));
    });
    linha.append('rect').attr('x', 0).attr('y', -gap / 2).attr('width', W).attr('height', barH + gap).attr('fill', 'transparent').attr('stroke', 'none')
      .on('pointermove', (ev, d) => t.show(ev, d.nome, [{ v: `sinistro direto: ${fmt.brl(d.tot)}` },
        ...COMP.filter((k) => (d.m.get(k) || 0) > 0).map((k) => ({ sw: CA.corGrupo(k, el), v: `${CA.NOME_GRUPO[k]}: ${fmt.brl(d.m.get(k))} (${fmt.pct(d.m.get(k) / d.tot)})` }))]))
      .on('pointerleave', () => t.hide())
      .on('click', (ev, d) => CA.toggle('seg', d.s));
    el.appendChild(legenda(el, COMP));
  });

  // ------------------------------------------------------------ mapa de calor genérico (linhas × colunas)
  function heat(el, linhas, cols, val, opts) {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const W = el.clientWidth || 600, rowH = opts.rowH || 30;
    const svg = d3.select(el).append('svg').attr('width', '100%');
    const ml = Math.ceil(CA.textWidth(svg, linhas.map((l) => l.nome))) + 10;
    const mr = Math.ceil(CA.textWidth(svg, linhas.map((l) => fmt.brl(l.tot)))) + 10;
    // cabeçalho inclinado: a altura e a folga à direita saem da largura do maior nome de coluna
    // em telas estreitas as colunas ficam finas: inclina mais até os rótulos não se encostarem
    const largCab = CA.textWidth(svg, cols.map((c) => c.curto || c.nome));
    const n = cols.length;
    let GRAUS = 40, ANG = 0, cw = 0;
    for (const gr of [40, 55, 70, 90]) {
      GRAUS = gr; ANG = gr * Math.PI / 180;
      cw = Math.max(14, Math.min((W - ml - mr) / n, (W - ml - 4 - largCab * Math.cos(ANG)) / (n - 0.5)));
      if (cw * Math.sin(ANG) >= 15) break;
    }
    const topo = Math.ceil(largCab * Math.sin(ANG)) + 18;
    const Ht = linhas.length * rowH + topo + 4;
    svg.attr('viewBox', `0 0 ${W} ${Ht}`).attr('height', Ht);
    const vals = [];
    for (const l of linhas) for (const c of cols) { const v = val(l, c); if (v > 0) vals.push(v); }
    const vmax = d3.max(vals) || 1;
    const esc = d3.scaleSqrt([0, vmax], [0.04, 1]);
    const vazio = CA.cssVar(el, '--cds-chart-grid', '#e1e0d9');
    const t = CA.tip(el);
    const cab = svg.append('g');
    cols.forEach((c, i) => {
      const cx = ml + i * cw + cw / 2;
      cab.append('text').attr('transform', `translate(${cx + 2},${topo - 10}) rotate(-${GRAUS})`).attr('text-anchor', 'start').text(c.curto || c.nome)
        .style('fill', CA.cssVar(el, '--color-fg', '#0b0b0b'));
      if (c.cor) cab.append('rect').attr('x', ml + i * cw + 3).attr('y', topo - 6).attr('width', Math.max(2, cw - 6)).attr('height', 3).attr('rx', 1.5).attr('fill', c.cor);
    });
    const g = svg.append('g').selectAll('g').data(linhas).join('g').attr('transform', (d, i) => `translate(0,${topo + i * rowH})`);
    g.append('text').attr('x', ml - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
      .attr('font-weight', (d) => (d.sel ? 600 : null)).text((d) => d.nome).style('cursor', opts.clickLinha ? 'pointer' : null)
      .on('click', (ev, d) => opts.clickLinha && opts.clickLinha(d));
    g.append('text').attr('x', ml + n * cw + 8).attr('y', rowH / 2).attr('dy', '0.35em').text((d) => fmt.brl(d.tot));
    const cel = g.selectAll('g.c').data((d) => cols.map((c) => ({ l: d, c, v: val(d, c) }))).join('g').attr('class', 'c')
      .attr('transform', (d, i) => `translate(${ml + i * cw},0)`);
    cel.append('rect').attr('x', 1).attr('y', 1).attr('width', Math.max(1, cw - 2)).attr('height', rowH - 2).attr('rx', 3)
      .attr('fill', (d) => (d.v > 0 ? CA.seq(esc(d.v)) : vazio));
    const mostra = cw >= (opts.minCw || 36);
    cel.filter((d) => mostra && d.v > 0).append('text').attr('x', cw / 2).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'middle')
      .style('fill', (d) => CA.tintaSobre(esc(d.v))).style('font-variant-numeric', 'tabular-nums')
      .text((d) => (opts.rotulo ? opts.rotulo(d) : fmt.pct(d.v / d.l.tot)));
    cel.append('rect').attr('width', cw).attr('height', rowH).attr('fill', 'transparent')
      .on('pointermove', (ev, d) => t.show(ev, `${d.l.nome} · ${d.c.nome}`, [{ v: `${opts.metrica}: ${fmt.brl(d.v)}` }, { v: `${fmt.pct(d.l.tot ? d.v / d.l.tot : NaN)} da linha` }, { v: `${fmt.pct(d.v / opts.total)} do total da tabela` }]))
      .on('pointerleave', () => t.hide());
  }

  // segmento × perigo
  dash.draw('p_heat_seg', (el) => {
    const q = per();
    const st = CA.status(ids(q));
    if (st !== 'ok') return CA.placeholder(el, st);
    const rows = atrib(q, { todosSeg: true }).filter((r) => r.g !== 'AT');
    if (!rows.length) return CA.msg(el, 'Sem perdas acima do normal no período e nos filtros.');
    const nomes = nomeSeg();
    const m = d3.rollup(rows, (v) => d3.sum(v, (x) => x.v), (x) => x.seg, (x) => x.g);
    const linhas = SEGS.filter((s) => m.has(s)).map((s) => ({ id: s, nome: nomes.get(s) || s, mm: m.get(s), tot: d3.sum(m.get(s).values()), sel: q.seg === s }))
      .sort((a, b) => b.tot - a.tot);
    const cols = ORD.map((g) => ({ g, nome: CA.NOME_GRUPO[g], curto: CURTO[g], cor: CA.corGrupo(g, el) }));
    heat(el, linhas, cols, (l, c) => l.mm.get(c.g) || 0, { metrica: 'perda estimada acima do normal', total: d3.sum(linhas, (l) => l.tot), clickLinha: (d) => CA.toggle('seg', d.id) });
  });

  // UF × perigo (perda estimada no seguro ou prejuízo reportado no S2iD)
  document.querySelectorAll('[data-pufmet]').forEach((b) => b.addEventListener('click', () => dash.setParams({ p_uf_met: b.dataset.pufmet })));
  dash.draw('p_heat_uf', (el) => {
    const q = per();
    const met = dash.params().p_uf_met || 'seguro';
    const fonte = met === 'seguro' ? ['atrib_seg_uf_ano'] : ['desastres_uf_mes'];
    const st = CA.status(fonte);
    if (st !== 'ok') return CA.placeholder(el, st);
    let m;
    if (met === 'seguro') {
      const rows = atrib({ ...q, cia: null }, { semUF: true }).filter((r) => r.g !== 'AT');
      m = d3.rollup(rows, (v) => d3.sum(v, (x) => x.v), (x) => x.UF, (x) => x.g);
    } else {
      const rows = CA.get('desastres_uf_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1c);
      m = d3.rollup(rows, (v) => d3.sum(v, (x) => x.prej), (x) => x.UF, (x) => CA.GRUPO_DO_PERIGO[x.perigo] || 'G7');
    }
    if (!m.size) return CA.msg(el, 'Sem dados no período e nos filtros.');
    const linhas = Array.from(m, ([UF, mm]) => ({ id: UF, nome: UF, mm, tot: d3.sum(mm.values()), sel: q.uf === UF })).sort((a, b) => b.tot - a.tot);
    const grupos = met === 'seguro' ? ORD : ORD.filter((g) => g !== 'G8');
    const cols = grupos.map((g) => ({ g, nome: CA.NOME_GRUPO[g], curto: CURTO[g], cor: CA.corGrupo(g, el) }));
    heat(el, linhas, cols, (l, c) => l.mm.get(c.g) || 0, {
      rowH: 26, metrica: met === 'seguro' ? 'perda estimada no seguro' : 'prejuízo reportado', total: d3.sum(linhas, (l) => l.tot),
      clickLinha: (d) => CA.toggle('uf', d.id),
    });
  });

  // perigo × UF: em que UFs cada perigo pesa (soma 100% por linha)
  dash.draw('p_heat_per', (el) => {
    const q = per();
    const met = dash.params().p_uf_met || 'seguro';
    const fonte = met === 'seguro' ? ['atrib_seg_uf_ano'] : ['desastres_uf_mes'];
    const st = CA.status(fonte);
    if (st !== 'ok') return CA.placeholder(el, st);
    let m;
    if (met === 'seguro') {
      const rows = atrib({ ...q, cia: null }, { semUF: true }).filter((r) => r.g !== 'AT');
      m = d3.rollup(rows, (v) => d3.sum(v, (x) => x.v), (x) => x.g, (x) => x.UF);
    } else {
      const rows = CA.get('desastres_uf_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1c);
      m = d3.rollup(rows, (v) => d3.sum(v, (x) => x.prej), (x) => CA.GRUPO_DO_PERIGO[x.perigo] || 'G7', (x) => x.UF);
    }
    if (!m.size) return CA.msg(el, 'Sem dados no período e nos filtros.');
    const totUF = new Map();
    for (const mm of m.values()) for (const [uf, v] of mm) totUF.set(uf, (totUF.get(uf) || 0) + v);
    const cols = Array.from(totUF).sort((a, b) => b[1] - a[1]).map(([uf]) => ({ g: uf, nome: uf }));
    const grupos = met === 'seguro' ? ORD : ORD.filter((g) => g !== 'G8');
    const linhas = grupos.filter((g) => m.has(g)).map((g) => ({ id: g, nome: CA.NOME_GRUPO[g], mm: m.get(g), tot: d3.sum(m.get(g).values()) }))
      .filter((l) => l.tot > 0);
    heat(el, linhas, cols, (l, c) => l.mm.get(c.g) || 0, {
      rowH: 30, minCw: 26, metrica: met === 'seguro' ? 'perda estimada no seguro' : 'prejuízo reportado', total: d3.sum(linhas, (l) => l.tot),
      rotulo: (d) => Math.round(100 * d.v / d.l.tot) + '%',
    });
  });

  // ------------------------------------------------------------ boxplot horizontal genérico
  function box(el, grupos, opts) {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const W = el.clientWidth || 600, rowH = 30;
    const Ht = grupos.length * rowH + 30;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${Ht}`).attr('height', Ht);
    const ml = Math.ceil(CA.textWidth(svg, grupos.map((d) => d.nome))) + 10;
    const mr = Math.ceil(CA.textWidth(svg, grupos.map((d) => `n = ${fmt.n(d.n)}`))) + 12;
    const todos = grupos.flatMap((d) => [d.p10, d.max]).filter((v) => v > 0);
    const x = d3.scaleLog([Math.max(1, d3.min(todos)), d3.max(todos)], [ml, W - mr]).nice();
    // só potências de dez, e só as que cabem sem encostar no rótulo vizinho
    const ticks = [];
    let ultimo = -Infinity;
    for (const v of x.ticks(6).filter((z) => Math.log10(z) % 1 === 0)) {
      const w = CA.textWidth(svg, [fmt.brl(v)]);
      if (x(v) - w / 2 >= ultimo + 8 && x(v) + w / 2 <= W) { ticks.push(v); ultimo = x(v) + w / 2; }
    }
    const grid = CA.cssVar(el, '--cds-chart-grid', '#eee');
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', (d) => x(d)).attr('x2', (d) => x(d)).attr('y1', 0).attr('y2', Ht - 24).attr('stroke', grid);
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', (d) => x(d)).attr('y', Ht - 8).attr('text-anchor', 'middle').text((d) => fmt.brl(d));
    const t = CA.tip(el);
    const tinta = CA.cssVar(el, '--color-fg', '#0b0b0b');
    const g = svg.append('g').selectAll('g').data(grupos).join('g').attr('transform', (d, i) => `translate(0,${i * rowH})`);
    g.append('text').attr('x', ml - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => d.nome);
    g.append('line').attr('x1', (d) => x(d.p10)).attr('x2', (d) => x(d.p90)).attr('y1', rowH / 2).attr('y2', rowH / 2).attr('stroke', (d) => d.cor).attr('stroke-width', 2);
    g.append('rect').attr('x', (d) => x(d.p25)).attr('width', (d) => Math.max(2, x(d.p75) - x(d.p25))).attr('y', 6).attr('height', rowH - 12).attr('rx', 3)
      .attr('fill', (d) => d.cor).attr('fill-opacity', 0.35).attr('stroke', (d) => d.cor).attr('stroke-width', 1.5);
    g.append('line').attr('x1', (d) => x(d.p50)).attr('x2', (d) => x(d.p50)).attr('y1', 5).attr('y2', rowH - 5).attr('stroke', tinta).attr('stroke-width', 2.5);
    g.append('circle').attr('cx', (d) => x(d.max)).attr('cy', rowH / 2).attr('r', 4).attr('fill', 'none').attr('stroke', (d) => d.cor).attr('stroke-width', 2);
    g.append('text').attr('x', W - mr + 8).attr('y', rowH / 2).attr('dy', '0.35em').text((d) => `n = ${fmt.n(d.n)}`);
    g.append('rect').attr('width', W).attr('height', rowH).attr('fill', 'transparent')
      .on('pointermove', (ev, d) => t.show(ev, d.nome, [
        { v: `mediana: ${fmt.brl(d.p50)}` }, { v: `metade central (P25–P75): ${fmt.brl(d.p25)} a ${fmt.brl(d.p75)}` },
        { v: `P10–P90: ${fmt.brl(d.p10)} a ${fmt.brl(d.p90)}` }, { v: `maior: ${fmt.brl(d.max)}${d.maxRot ? ' (' + d.maxRot + ')' : ''}` },
        { v: `${opts.unidade}: ${fmt.n(d.n)}` }]))
      .on('pointerleave', () => t.hide())
      .on('click', (ev, d) => opts.click && opts.click(d));
  }
  const quart = (vals) => {
    const v = vals.slice().sort(d3.ascending);
    const q = (p) => d3.quantileSorted(v, p);
    return { n: v.length, p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), max: v[v.length - 1] };
  };

  // tamanho das perdas cat por evento-mês, por segmento
  dash.draw('p_box_seg', (el) => {
    const q = per();
    const st = CA.status(['atrib_mes', 'segmentos']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const gf = grupoFiltro(q);
    const rows = CA.get('atrib_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1c && (!q.uf || r.UF === q.uf) && (gf ? r.g === gf : CA.CAT.has(r.g)));
    const cel = d3.rollup(rows, (v) => d3.sum(v, (x) => x.v), (x) => x.seg, (x) => x.UF + '|' + x.mes);
    const nomes = nomeSeg();
    const grupos = SEGS.filter((s) => cel.has(s)).map((s) => {
      const arr = Array.from(cel.get(s)).filter(([, v]) => v > 0);
      if (arr.length < 3) return null;
      const top = arr.reduce((a, b) => (b[1] > a[1] ? b : a));
      return { s, nome: nomes.get(s) || s, cor: dash.colors[0], ...quart(arr.map((a) => a[1])), maxRot: top[0].replace('|', ' ') };
    }).filter(Boolean).sort((a, b) => b.p50 - a.p50);
    if (!grupos.length) return CA.msg(el, 'Poucas perdas cat estimadas para montar a distribuição com esses filtros.');
    box(el, grupos, { unidade: 'eventos UF × mês', click: (d) => CA.toggle('seg', d.s) });
  });

  // prejuízo reportado por registro do S2iD, por perigo
  dash.draw('p_box_per', (el) => {
    const q = per();
    const st = CA.status(['desastres_registros']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const rows = CA.get('desastres_registros').filter((r) => r.ano >= q.a0 && r.ano <= q.a1c && (!q.uf || r.UF === q.uf));
    const g = d3.group(rows, (r) => r.perigo);
    const grupos = Array.from(g, ([p, v]) => (v.length >= 5 ? { p, nome: p, cor: CA.corGrupo(CA.GRUPO_DO_PERIGO[p] || 'G7', el), ...quart(v.map((r) => r.prej)) } : null))
      .filter(Boolean).sort((a, b) => b.p50 - a.p50);
    if (!grupos.length) return CA.msg(el, 'Poucos registros com prejuízo para montar a distribuição.');
    box(el, grupos, { unidade: 'registros com prejuízo', click: (d) => CA.toggle('perigo', d.p) });
  });

  // ------------------------------------------------------------ série mensal empilhada por perigo
  dash.draw('s_comp', (el) => {
    const q = per();
    const st = CA.status(['atrib_mes']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const rows = CA.get('atrib_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1c && (!q.uf || r.UF === q.uf) && (!q.seg || r.seg === q.seg) && r.g !== 'AT');
    if (!rows.length) return CA.msg(el, 'Sem perdas acima do normal no período e nos filtros (a atribuição vai até 2024).');
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const porMes = d3.rollup(rows, (v) => d3.rollup(v, (w) => d3.sum(w, (x) => x.v), (x) => x.g), (x) => x.mes);
    const meses = d3.utcMonth.range(new Date(Date.UTC(q.a0, 0, 1)), new Date(Date.UTC(q.a1c + 1, 0, 1)));
    const chave = (d) => d.toISOString().slice(0, 7);
    const pilha = meses.map((m) => {
      const mm = porMes.get(chave(m)) || new Map();
      let y0 = 0;
      const partes = ORD.map((g) => { const v = mm.get(g) || 0; const p = { g, y0, y1: y0 + v, v }; y0 += v; return p; });
      return { m, tot: y0, partes };
    });
    const HGT = 240;
    const W = el.clientWidth || 600;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${HGT}`).attr('height', HGT);
    const y = d3.scaleLinear([0, d3.max(pilha, (p) => p.tot) || 1], [HGT - 24, 8]).nice(5);
    const ticks = y.ticks(5);
    const ml = Math.ceil(CA.textWidth(svg, ticks.map(fmt.brl))) + 10;
    const x = d3.scaleUtc([meses[0], new Date(Date.UTC(q.a1c + 1, 0, 1))], [ml, W - 8]);
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', ml).attr('x2', W - 8).attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).attr('stroke', CA.cssVar(el, '--cds-chart-grid', '#eee'));
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', ml - 6).attr('y', (d) => y(d)).attr('dy', '0.35em').attr('text-anchor', 'end').text(fmt.brl);
    const anos = q.a1c - q.a0 + 1;
    const passo = Math.max(1, Math.ceil(anos / Math.max(1, Math.floor((W - ml) / 48))));
    const gx = svg.append('g').attr('transform', `translate(0,${HGT - 24})`).call(d3.axisBottom(x).ticks(d3.utcYear.every(passo)).tickFormat(d3.utcFormat('%Y')).tickSizeOuter(0)).attr('font-size', null).attr('font-family', null);
    gx.selectAll('.domain, .tick line').attr('stroke', CA.cssVar(el, '--cds-chart-axis', '#999'));
    const bw = Math.max(1, (W - 8 - ml) / meses.length - 1);
    const col = svg.append('g').selectAll('g').data(pilha).join('g').attr('transform', (d) => `translate(${x(d.m)},0)`);
    col.selectAll('rect').data((d) => d.partes.filter((p) => p.v > 0)).join('rect')
      .attr('x', 0).attr('width', bw).attr('y', (p) => y(p.y1)).attr('height', (p) => Math.max(0, y(p.y0) - y(p.y1)))
      .attr('fill', (p) => CA.corGrupo(p.g, el));
    const t = CA.tip(el);
    const regra = svg.append('line').attr('y1', 8).attr('y2', HGT - 24).attr('stroke', CA.cssVar(el, '--cds-chart-reference', '#888')).attr('display', 'none');
    svg.append('rect').attr('x', ml).attr('width', Math.max(0, W - 8 - ml)).attr('height', HGT - 24).attr('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [mx] = d3.pointer(ev);
        const i = Math.max(0, Math.min(pilha.length - 1, d3.bisector((p) => p.m).right(pilha, x.invert(mx)) - 1));
        const p = pilha[i];
        regra.attr('display', null).attr('x1', x(p.m) + bw / 2).attr('x2', x(p.m) + bw / 2);
        const linhas = p.partes.filter((z) => z.v > 0).sort((a, b) => b.v - a.v).map((z) => ({ sw: CA.corGrupo(z.g, el), v: `${CA.NOME_GRUPO[z.g]}: ${fmt.brl(z.v)} (${fmt.pct(z.v / p.tot)})` }));
        t.show(ev, fmt.mes(chave(p.m)), [{ v: `acima do normal: ${fmt.brl(p.tot)}` }, ...linhas]);
      })
      .on('pointerleave', () => { regra.attr('display', 'none'); t.hide(); });
    el.appendChild(legenda(el, ORD));
  });

  // participação de cada perigo no período (barras), ao lado da série
  dash.draw('s_comp_tot', (el) => {
    const q = per();
    const st = CA.status(['atrib_mes']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const rows = CA.get('atrib_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1c && (!q.uf || r.UF === q.uf) && (!q.seg || r.seg === q.seg));
    const g = d3.rollup(rows, (v) => d3.sum(v, (x) => x.v), (x) => x.g);
    const tot = d3.sum(g.values());
    if (!tot) return CA.msg(el, 'Sem sinistro no período e nos filtros.');
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const dados = COMP.map((k) => ({ k, v: g.get(k) || 0 })).filter((d) => d.v > 0);
    const W = el.clientWidth || 360, barH = 18, gap = 7;
    const Ht = dados.length * (barH + gap);
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${Ht}`).attr('height', Ht);
    // em cartão estreito usa nomes curtos e só o percentual, para nada ser cortado
    const nomeL = (k) => CA.NOME_GRUPO[k];
    const nomeC = (k) => (k === 'AT' ? 'Atritional' : CURTO[k]);
    const rotL = (d) => `${fmt.pct(d.v / tot)} · ${fmt.brl(d.v)}`;
    const rotC = (d) => fmt.pct(d.v / tot);
    const medir = (fn) => Math.ceil(CA.textWidth(svg, dados.map(fn))) + 10;
    let nome = nomeL, rot = rotL, ml = medir((d) => nomeL(d.k)), mr = medir(rotL);
    if (W - ml - mr < 60) { nome = nomeC; ml = medir((d) => nomeC(d.k)); }
    if (W - ml - mr < 60) { rot = rotC; mr = medir(rotC); }
    const x = d3.scaleLinear([0, d3.max(dados, (d) => d.v)], [0, Math.max(10, W - ml - mr)]);
    const l = svg.selectAll('g').data(dados).join('g').attr('transform', (d, i) => `translate(0,${i * (barH + gap)})`);
    l.append('text').attr('x', ml - 8).attr('y', barH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => nome(d.k));
    l.append('rect').attr('x', ml).attr('height', barH).attr('rx', 3).attr('width', (d) => Math.max(1, x(d.v))).attr('fill', (d) => CA.corGrupo(d.k, el))
      .attr('stroke', (d) => (d.k === 'AT' ? CA.cssVar(el, '--cds-chart-muted', '#999') : 'none'));
    l.append('text').attr('x', (d) => ml + x(d.v) + 6).attr('y', barH / 2).attr('dy', '0.35em').text(rot);
    const t = CA.tip(el);
    l.append('rect').attr('width', W).attr('height', barH + gap).attr('y', -gap / 2).attr('fill', 'transparent')
      .on('pointermove', (ev, d) => t.show(ev, nomeL(d.k), [{ v: rotL(d) }]))
      .on('pointerleave', () => t.hide());
  });
})();
