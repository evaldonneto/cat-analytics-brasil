// Cedente por segmento, exemplo explicado do layer e a tabela de ramos escolhidos.
(() => {
  const fmt = CA.fmt;
  const N = (x) => (x === '' || x == null ? NaN : Number(x));
  const pad = (c) => String(c).padStart(5, '0');
  const txt = (el, s) => { el.classList.remove('dash-skeleton'); el.textContent = s; };
  const td = (t, n) => { const e = document.createElement('td'); if (n) e.className = 'n'; e.textContent = t; return e; };
  const vazio = (tb, cols, t) => { const tr = document.createElement('tr'); const c = td(t); c.colSpan = cols; tr.appendChild(c); tb.replaceChildren(tr); };

  // ---------------------------------------------------- resseguro da cedente por segmento
  dash.draw('t_ced_seg', (tb) => {
    const st = CA.status(['cedente_resseguro', 'cedente_capital', 'segmentos']);
    if (st !== 'ok') return vazio(tb, 8, st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const q = CA.f();
    const rr = (dash.data('cedente_resseguro').data || []).filter((r) => (!q.cia || pad(r.coenti) === q.cia) && +r.ano >= q.a0 && +r.ano <= q.a1);
    const lim = (dash.data('cedente_capital').data || []).filter((r) => r.tipo === 'lim' && q.cia && pad(r.coenti) === q.cia);
    const limSeg = d3.rollup(lim, (v) => d3.max(v, (r) => N(r.limite_ret)), (r) => r.seg);
    const g = d3.rollup(rr, (v) => ({
      premio: d3.sum(v, (r) => N(r.premio)), custo: d3.sum(v, (r) => N(r.custo_ress)), recup: d3.sum(v, (r) => N(r.recup_ress)), sin: d3.sum(v, (r) => N(r.sin_ocorrido)),
    }), (r) => r.seg);
    const dados = CA.get('segmentos').map((s) => ({ ...s, ...(g.get(s.seg) || {}) })).filter((d) => d.premio || d.custo).sort((a, b) => b.premio - a.premio);
    if (!dados.length) return vazio(tb, 8, 'Sem dados de resseguro no período (a série começa em 2014).');
    tb.replaceChildren(...dados.map((d) => {
      const tr = document.createElement('tr');
      tr.dataset.key = d.seg;
      if (q.seg === d.seg) tr.className = 'ca-sel';
      const l = limSeg.get(d.seg);
      tr.append(td(d.nome), td(fmt.brl(d.premio), true), td(fmt.brl(d.custo), true), td(fmt.pct(d.custo / d.premio), true),
        td(fmt.brl(d.recup), true), td(fmt.pct(d.recup / d.custo), true), td(fmt.pct(d.sin / d.premio), true),
        td(!q.cia ? 'escolha uma seguradora' : isFinite(l) ? fmt.brl(l) : 'não informado', true));
      tr.onclick = () => CA.toggle('seg', d.seg);
      return tr;
    }));
  });

  // ---------------------------------------------------- exemplo explicado do layer
  const ex = (fn) => (el) => {
    const st = CA.status(['perda_cat_cedente']);
    if (st !== 'ok' || !window.CAP) { el.textContent = '—'; return; }
    const o = window.CAP.perdasMemo(CA.f());
    if (!o || o.vazio || !o.ev.length) return txt(el, '—');
    const maior = o.ev.reduce((a, b) => (b.x > a.x ? b : a));
    txt(el, fn(o, maior, window.CAP.P()));
  };
  dash.draw('ex_p12', ex((o) => fmt.brl(o.pAtual)));
  dash.draw('ex_retpct', ex((o, m, p) => fmt.pct(p.ret)));
  dash.draw('ex_limpct', ex((o, m, p) => fmt.pct(p.lim)));
  dash.draw('ex_ret', ex((o) => fmt.brl(o.R)));
  dash.draw('ex_ret2', ex((o) => fmt.brl(o.R)));
  dash.draw('ex_lim', ex((o) => fmt.brl(o.L)));
  dash.draw('ex_topo', ex((o) => fmt.brl(o.R + o.L)));
  dash.draw('ex_mes', ex((o, m) => fmt.mes(m.mes)));
  dash.draw('ex_x', ex((o, m) => fmt.brl(m.x)));
  dash.draw('ex_retido', ex((o, m) => fmt.brl(Math.min(m.x, o.R))));
  dash.draw('ex_layer', ex((o, m) => fmt.brl(m.layer)));
  dash.draw('ex_acima', ex((o, m) => fmt.brl(Math.max(0, m.x - o.R - o.L))));
  dash.draw('ex_anos', ex((o) => fmt.n(o.anos.length)));
  dash.draw('ex_soma', ex((o) => fmt.brl(d3.sum(o.porAno, (d) => d.layer))));
  dash.draw('ex_bc', ex((o) => fmt.brl(o.bc)));
  dash.draw('ex_bc2', ex((o) => fmt.brl(o.bc)));
  dash.draw('ex_lim2', ex((o) => fmt.brl(o.L)));
  dash.draw('ex_rol', ex((o) => fmt.pct(o.bc / o.L)));
  dash.draw('ex_fator', ex((o, m) => (m.p12 > 0 ? (o.pAtual / m.p12).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '×' : '—')));

  // diagrama: a maior perda do período fatiada em retenção, layer e acima do limite
  dash.draw('ex_diag', (el) => {
    const st = CA.status(['perda_cat_cedente']);
    if (st !== 'ok' || !window.CAP) return CA.placeholder(el, st === 'ok' ? 'loading' : st);
    const o = window.CAP.perdasMemo(CA.f());
    if (!o || o.vazio || !o.ev.length) return CA.msg(el, 'Sem perdas no período para montar o exemplo.');
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const m = o.ev.reduce((a, b) => (b.x > a.x ? b : a));
    const W = el.clientWidth || 360, HG = 260, topo = Math.max(m.x, o.R + o.L) * 1.08;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${HG}`).attr('height', HG);
    const y = d3.scaleLinear([0, topo], [HG - 10, 10]);
    const xb = 16, bw = Math.min(90, W * 0.22);
    const ref = CA.cssVar(el, '--cds-chart-reference', '#888');
    const faixas = [
      { a: 0, b: Math.min(m.x, o.R), cor: CA.cssVar(el, '--cds-chart-muted', '#9a9890'), nome: 'Retida pela seguradora', v: Math.min(m.x, o.R) },
      { a: o.R, b: Math.min(m.x, o.R + o.L), cor: dash.colors[0], nome: 'Paga pelo layer', v: m.layer },
      { a: o.R + o.L, b: m.x, cor: dash.colors[1], nome: 'Acima do limite (volta à seguradora)', v: Math.max(0, m.x - o.R - o.L) },
    ].filter((f) => f.b > f.a);
    svg.append('g').selectAll('rect').data(faixas).join('rect').attr('x', xb).attr('width', bw)
      .attr('y', (f) => y(f.b)).attr('height', (f) => Math.max(1, y(f.a) - y(f.b) - 2)).attr('rx', 3).attr('fill', (f) => f.cor);
    // contorno do layer contratado (mesmo onde a perda não chega)
    svg.append('rect').attr('x', xb + bw + 22).attr('width', 18).attr('y', y(o.R + o.L)).attr('height', y(o.R) - y(o.R + o.L))
      .attr('fill', 'none').attr('stroke', dash.colors[0]).attr('stroke-width', 2).attr('stroke-dasharray', '4 3');
    for (const [v, nome] of [[o.R, `retenção ${fmt.brl(o.R)}`], [o.R + o.L, `retenção + limite ${fmt.brl(o.R + o.L)}`]]) {
      svg.append('line').attr('x1', xb).attr('x2', xb + bw + 50).attr('y1', y(v)).attr('y2', y(v)).attr('stroke', ref).attr('stroke-dasharray', '4 3');
      svg.append('text').attr('x', xb + bw + 50).attr('y', y(v)).attr('dy', '0.35em').text(nome);
    }
    svg.append('text').attr('x', xb).attr('y', y(m.x) - 4).text(`perda de ${fmt.mes(m.mes)}: ${fmt.brl(m.x)}`);
    const leg = document.createElement('div');
    leg.className = 'ca-legend';
    for (const f of faixas) {
      const sp = document.createElement('span');
      const i = document.createElement('i');
      i.style.background = f.cor;
      sp.append(i, document.createTextNode(`${f.nome}: ${fmt.brl(f.v)}`));
      leg.appendChild(sp);
    }
    el.appendChild(leg);
  });

  // ---------------------------------------------------- ramos escolhidos (Método)
  dash.draw('t_ramos', (tb) => {
    const st = CA.status(['ramos']);
    if (st !== 'ok') return vazio(tb, 4, st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const rows = CA.get('ramos');
    tb.replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      tr.dataset.key = r.ramo;
      tr.append(td(r.ramo), td(String(r.nome || '').replace(/^\d{4}\s*-\s*/, '')), td(r.segmento), td(r.p24 > 0 ? fmt.brl(r.p24) : 'sem prêmio', true));
      return tr;
    }));
  });
})();
