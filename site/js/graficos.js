// Séries mensais: sinistralidade (SUSEP), prejuízo de desastres (S2iD) e anomalia climática (NASA POWER).
(() => {
  const HGT = 220;
  const mesesDoPeriodo = (q) => d3.utcMonth.range(new Date(Date.UTC(q.a0, 0, 1)), new Date(Date.UTC(q.a1 + 1, 0, 1)));
  const chave = (d) => d.toISOString().slice(0, 7);

  // eixo e grade comuns; devolve {svg, x, y, ml, W}
  function base(el, q, yDom, yFmt) {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const W = el.clientWidth || 600;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${HGT}`).attr('height', HGT);
    const y0 = d3.scaleLinear(yDom, [HGT - 24, 8]).nice(5);
    const ticks = y0.ticks(5);
    const ml = Math.ceil(CA.textWidth(svg, ticks.map(yFmt))) + 10;
    const x = d3.scaleUtc([new Date(Date.UTC(q.a0, 0, 1)), new Date(Date.UTC(q.a1 + 1, 0, 1))], [ml, W - 8]);
    const grid = CA.cssVar(el, '--cds-chart-grid', '#eee');
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', ml).attr('x2', W - 8)
      .attr('y1', (d) => y0(d)).attr('y2', (d) => y0(d)).attr('stroke', grid);
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', ml - 6).attr('y', (d) => y0(d))
      .attr('dy', '0.35em').attr('text-anchor', 'end').text(yFmt);
    const anos = q.a1 - q.a0 + 1;
    const passo = Math.max(1, Math.ceil(anos / Math.max(1, Math.floor((W - ml) / 48))));
    const ax = d3.axisBottom(x).ticks(d3.utcYear.every(passo)).tickFormat(d3.utcFormat('%Y')).tickSizeOuter(0);
    const gx = svg.append('g').attr('transform', `translate(0,${HGT - 24})`).call(ax).attr('font-size', null).attr('font-family', null);
    gx.select('.domain').attr('stroke', CA.cssVar(el, '--cds-chart-axis', '#999'));
    gx.selectAll('.tick line').attr('stroke', CA.cssVar(el, '--cds-chart-axis', '#999'));
    return { svg, x, y: y0, ml, W };
  }

  // camada de hover: regra vertical + tooltip no mês mais próximo
  function hover(el, b, meses, linhasDoMes) {
    const t = CA.tip(el);
    const regra = b.svg.append('line').attr('y1', 8).attr('y2', HGT - 24).attr('stroke', CA.cssVar(el, '--cds-chart-reference', '#888')).attr('display', 'none');
    b.svg.append('rect').attr('x', b.ml).attr('y', 0).attr('width', Math.max(0, b.W - 8 - b.ml)).attr('height', HGT - 24).attr('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [mx] = d3.pointer(ev);
        const dt = b.x.invert(mx);
        const i = d3.bisector((d) => d).center(meses, dt);
        const m = meses[i];
        if (!m) return;
        regra.attr('display', null).attr('x1', b.x(m)).attr('x2', b.x(m));
        t.show(ev, CA.fmt.mes(chave(m)), linhasDoMes(chave(m)));
      })
      .on('pointerleave', () => { regra.attr('display', 'none'); t.hide(); });
  }

  // 1) sinistralidade direta mensal
  dash.draw('s_lr', (el) => {
    const st = CA.status(['susep_mes']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const q = CA.f();
    const rows = CA.get('susep_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1 && (!q.uf || r.UF === q.uf) && (!q.seg || r.seg === q.seg));
    const g = d3.rollup(rows, (v) => ({ p: d3.sum(v, (r) => r.premio), s: d3.sum(v, (r) => r.sin) }), (r) => r.mes);
    const meses = mesesDoPeriodo(q).filter((m) => g.has(chave(m)));
    if (!meses.length) return CA.msg(el, 'Sem prêmio no período e nos filtros escolhidos.');
    const pts = meses.map((m) => { const o = g.get(chave(m)); return { m, v: o.p > 0 ? o.s / o.p : NaN, o }; }).filter((d) => isFinite(d.v));
    const ext = d3.extent(pts, (d) => d.v);
    const b = base(el, q, [Math.min(0, ext[0]), Math.max(1, ext[1])], (v) => CA.fmt.pct(v));
    b.svg.append('path').datum(pts).attr('fill', 'none').attr('stroke', dash.colors[0]).attr('stroke-width', 2)
      .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round')
      .attr('d', d3.line().x((d) => b.x(d.m)).y((d) => b.y(d.v)));
    hover(el, b, meses, (k) => {
      const o = g.get(k);
      return o ? [{ v: `sinistralidade: ${CA.fmt.pct(o.p > 0 ? o.s / o.p : NaN)}` }, { v: `sinistro direto: ${CA.fmt.brl(o.s)}` }, { v: `prêmio direto: ${CA.fmt.brl(o.p)}` }] : [];
    });
  });

  // 2) prejuízo reportado de desastres por mês (barras)
  dash.draw('s_desastre', (el) => {
    const st = CA.status(['desastres_uf_mes']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const q = CA.f();
    const rows = CA.filtDes(CA.get('desastres_uf_mes'), q);
    const g = d3.rollup(rows, (v) => ({ prej: d3.sum(v, (r) => r.prej), reg: d3.sum(v, (r) => r.reg) }), (r) => r.mes);
    if (!g.size) return CA.msg(el, 'Nenhum registro de desastre no período e nos filtros escolhidos.');
    const meses = mesesDoPeriodo(q);
    const b = base(el, q, [0, d3.max(Array.from(g.values()), (o) => o.prej) || 1], (v) => CA.fmt.brl(v));
    const bw = Math.max(1, Math.min(32, (b.W - 8 - b.ml) / meses.length - 1));
    const dados = meses.filter((m) => g.has(chave(m))).map((m) => ({ m, ...g.get(chave(m)) }));
    b.svg.append('g').selectAll('rect').data(dados).join('rect')
      .attr('x', (d) => b.x(d.m)).attr('width', bw)
      .attr('y', (d) => b.y(d.prej)).attr('height', (d) => Math.max(0, b.y(0) - b.y(d.prej)))
      .attr('rx', Math.min(2, bw / 2)).attr('fill', dash.colors[1]);
    hover(el, b, meses, (k) => {
      const o = g.get(k);
      return o ? [{ v: `prejuízo reportado: ${CA.fmt.brl(o.prej)}` }, { v: `registros: ${CA.fmt.n(o.reg)}` }] : [{ v: 'sem registros' }];
    });
  });

  // 3) anomalia climática (z) de precipitação e vento — exige UF
  dash.draw('s_clima', (el) => {
    const q = CA.f();
    if (!q.uf) return CA.msg(el, 'Escolha uma UF (no filtro ou clicando no mapa) para ver a anomalia climática.');
    const st = CA.status(['clima_uf_mes']);
    if (st !== 'ok') return CA.placeholder(el, st);
    const rows = CA.get('clima_uf_mes').filter((r) => r.UF === q.uf && r.ano >= q.a0 && r.ano <= q.a1);
    if (!rows.length) return CA.msg(el, 'Sem dados climáticos para esse período (série de 2001 a 2025).');
    const porMes = new Map(rows.map((r) => [r.mes, r]));
    const series = [
      { nome: 'Precipitação', k: 'zp', cor: dash.colors[0] },
      { nome: 'Rajada de vento', k: 'zv', cor: dash.colors[2] },
    ];
    const lim = Math.max(3, d3.max(rows, (r) => Math.max(Math.abs(r.zp), Math.abs(r.zv))));
    const b = base(el, q, [-lim, lim], (v) => CA.fmt.z(v));
    b.svg.append('line').attr('x1', b.ml).attr('x2', b.W - 8).attr('y1', b.y(0)).attr('y2', b.y(0))
      .attr('stroke', CA.cssVar(el, '--cds-chart-axis', '#999'));
    const meses = mesesDoPeriodo(q).filter((m) => porMes.has(chave(m)));
    for (const s of series) {
      b.svg.append('path').datum(meses).attr('fill', 'none').attr('stroke', s.cor).attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round')
        .attr('d', d3.line().x((m) => b.x(m)).y((m) => b.y(porMes.get(chave(m))[s.k])));
    }
    hover(el, b, meses, (k) => {
      const r = porMes.get(k);
      return r ? [
        { sw: series[0].cor, v: `precipitação: ${CA.fmt.z(r.zp)} (${CA.fmt.n(r.precip)} mm no mês)` },
        { sw: series[1].cor, v: `rajada: ${CA.fmt.z(r.zv)} (${r.vento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m/s)` },
      ] : [];
    });
    const leg = document.createElement('div');
    leg.className = 'ca-legend';
    for (const s of series) {
      const sp = document.createElement('span');
      const i = document.createElement('i');
      i.style.background = s.cor;
      sp.append(i, document.createTextNode(`${s.nome} (z)`));
      leg.appendChild(sp);
    }
    el.appendChild(leg);
  });
})();
