// Mapa coroplético: municípios (desastres) ou UFs (seguro). Clique no município escolhe a cidade; na UF, filtra a UF.
(() => {
  const H = 1001; // altura do viewBox gerado no pipeline (largura 1000)
  const ROTULO = { registros: 'registros de desastre', prejuizo: 'prejuízo reportado', sinistralidade: 'sinistralidade direta', sinistro: 'sinistro direto' };
  const porUFm = (m) => m === 'sinistralidade' || m === 'sinistro';

  function classes(valores, fixos) {
    if (fixos) return fixos;
    const v = valores.filter((x) => x > 0).sort(d3.ascending);
    if (v.length < 6) return [d3.max(v) || 1];
    return Array.from(new Set([0.3, 0.55, 0.75, 0.9, 0.97].map((p) => d3.quantileSorted(v, p)))).filter((x) => x > 0);
  }

  dash.draw('mapa', {
    mount(el) {
      const svg = d3.select(el).append('svg').attr('viewBox', `0 0 1000 ${H}`).attr('width', '100%')
        .attr('role', 'img').attr('aria-label', 'Mapa do Brasil');
      const gMun = svg.append('g');
      const gUf = svg.append('g').attr('pointer-events', 'none');
      const gSel = svg.append('g').attr('pointer-events', 'none');
      const gHover = svg.append('g').attr('pointer-events', 'none');
      const leg = document.createElement('div');
      leg.className = 'ca-legend';
      el.appendChild(leg);
      const fail = document.createElement('div');
      fail.className = 'ca-fail';
      fail.textContent = 'Falha ao carregar';
      fail.hidden = true;
      el.appendChild(fail);
      return { svg, gMun, gUf, gSel, gHover, leg, fail, tip: CA.tip(el), feito: false };
    },
    update(el, s) {
      const q = CA.f();
      const porUF = porUFm(q.metrica);
      const fonte = porUF ? 'susep_ano' : 'desastres_mun_ano';
      const st = CA.status(['geo_municipios', 'geo_uf', fonte]);
      s.fail.hidden = st !== 'error';
      s.svg.attr('display', st === 'ok' ? null : 'none');
      s.leg.hidden = st !== 'ok';
      el.classList.toggle('dash-skeleton', st === 'loading');
      if (st !== 'ok') return;

      const mun = CA.get('geo_municipios');
      const ufs = CA.get('geo_uf');
      const vazio = CA.cssVar(el, '--cds-chart-grid', '#e1e0d9');
      const contorno = CA.cssVar(el, '--color-fg-muted', '#52514e');
      const tinta = CA.cssVar(el, '--color-fg', '#0b0b0b');
      if (!s.feito) {
        s.gMun.selectAll('path').data(mun).join('path').attr('d', (d) => d.d);
        s.gUf.selectAll('path').data(ufs).join('path').attr('d', (d) => d.d).attr('stroke-linejoin', 'round').attr('fill', 'none');
        s.svg.on('pointermove', (ev) => {
          const d = ev.target.__data__;
          if (!d || !d.d) { s.gHover.selectAll('*').remove(); return s.tip.hide(); }
          const uf = porUFm(CA.f().metrica);
          const v = s.valor.get(uf ? d.UF : d.cod);
          const titulo = uf ? d.UF : `${d.nome} · ${d.UF}`;
          const linhas = [{ v: `${ROTULO[CA.f().metrica]}: ${s.fmtV(v ?? 0)}` }];
          if (s.extra) linhas.push(...s.extra(d));
          linhas.push({ v: uf ? 'clique para filtrar a UF' : 'clique para ver a cidade' });
          s.gHover.selectAll('path').data([d]).join('path').attr('d', d.d).attr('fill', 'none').attr('stroke', tinta).attr('stroke-width', 1.5);
          s.tip.show(ev, titulo, linhas);
        }).on('pointerleave', () => { s.gHover.selectAll('*').remove(); s.tip.hide(); });
        s.svg.on('click', (ev) => {
          const d = ev.target.__data__;
          if (!d || !d.UF) return;
          if (porUFm(CA.f().metrica) || d.cod == null) CA.toggle('uf', d.UF);
          else dash.setParams({ mun: dash.params().mun === d.cod ? null : d.cod });
        });
        s.svg.style('cursor', 'pointer');
        s.feito = true;
      }

      let valor, fixos = null, fmtV, extra = null;
      if (porUF) {
        const rows = CA.filtSusep(CA.get('susep_ano'), q, { semUF: true });
        const g = d3.rollup(rows, (v) => ({ p: d3.sum(v, (r) => r.premio), s: d3.sum(v, (r) => r.sin) }), (r) => r.UF);
        if (q.metrica === 'sinistralidade') {
          valor = new Map(Array.from(g, ([k, o]) => [k, o.p > 0 ? o.s / o.p : NaN]));
          fixos = [0.3, 0.45, 0.6, 0.75, 1.0];
          fmtV = CA.fmt.pct;
        } else {
          valor = new Map(Array.from(g, ([k, o]) => [k, o.s]));
          fmtV = CA.fmt.brl;
        }
        extra = (d) => { const o = g.get(d.UF); return o ? [{ v: `prêmio direto: ${CA.fmt.brl(o.p)}` }, { v: `sinistro direto: ${CA.fmt.brl(o.s)}` }] : []; };
      } else {
        const rows = CA.filtDes(CA.get('desastres_mun_ano'), q, { semUF: true });
        const k = q.metrica === 'prejuizo' ? 'prej' : 'reg';
        const g = d3.rollup(rows, (v) => ({ reg: d3.sum(v, (r) => r.reg), prej: d3.sum(v, (r) => r.prej) }), (r) => r.cod);
        valor = new Map(Array.from(g, ([c, o]) => [c, o[k]]));
        fmtV = k === 'prej' ? CA.fmt.brl : CA.fmt.n;
        extra = (d) => { const o = g.get(d.cod); return o ? [{ v: k === 'prej' ? `registros: ${CA.fmt.n(o.reg)}` : `prejuízo reportado: ${CA.fmt.brl(o.prej)}` }] : []; };
      }
      s.valor = valor; s.fmtV = fmtV; s.extra = extra;

      const br = classes(Array.from(valor.values()).filter(isFinite), fixos);
      const cores = d3.range(br.length + 1).map((i) => CA.seq(br.length ? i / br.length : 1));
      const escala = d3.scaleThreshold().domain(br).range(cores);
      const pinta = (v) => (v == null || !isFinite(v) || (!fixos && v <= 0) ? vazio : escala(v));

      if (porUF) {
        s.gMun.attr('display', 'none');
        s.gUf.selectAll('path').attr('fill', (d) => pinta(valor.get(d.UF))).attr('stroke', CA.cssVar(el, '--color-panel', '#fff')).attr('stroke-width', 1.5);
        s.gUf.attr('pointer-events', null);
      } else {
        s.gMun.attr('display', null);
        s.gMun.selectAll('path').attr('fill', (d) => pinta(valor.get(d.cod))).attr('stroke', 'none');
        s.gUf.selectAll('path').attr('fill', 'none').attr('stroke', contorno).attr('stroke-width', 0.9);
        s.gUf.attr('pointer-events', 'none');
      }
      // UF filtrada e cidade escolhida em destaque
      const sel = q.uf ? ufs.filter((u) => u.UF === q.uf) : [];
      s.gSel.selectAll('path.uf').data(sel).join('path').attr('class', 'uf').attr('d', (d) => d.d)
        .attr('fill', 'none').attr('stroke', tinta).attr('stroke-width', 2.5);
      const cod = dash.params().mun;
      const alvo = !porUF && cod != null ? s.gMun.selectAll('path').filter((d) => d.cod === +cod).node() : null;
      const bb = alvo ? alvo.getBBox() : null;
      s.gSel.selectAll('circle').data(bb ? [bb] : []).join('circle')
        .attr('cx', (b) => b.x + b.width / 2).attr('cy', (b) => b.y + b.height / 2)
        .attr('r', (b) => Math.max(9, Math.max(b.width, b.height) / 2 + 4))
        .attr('fill', 'none').attr('stroke', tinta).attr('stroke-width', 2.5);

      // legenda das classes
      const itens = [{ c: vazio, t: fixos ? 'sem dados' : 'nenhum' }];
      const lim = [fixos ? -Infinity : 0, ...br, Infinity];
      for (let i = 0; i < cores.length; i++) {
        const a = lim[i], b = lim[i + 1];
        const t = !isFinite(a) ? `até ${fmtV(b)}` : !isFinite(b) ? `${fmtV(a)} ou mais` : `${fmtV(a)} a ${fmtV(b)}`;
        itens.push({ c: cores[i], t });
      }
      s.leg.replaceChildren(...itens.map((it) => {
        const sp = document.createElement('span');
        const i = document.createElement('i');
        i.style.background = it.c;
        sp.append(i, document.createTextNode(it.t));
        return sp;
      }));
    },
  });

  // barras horizontais por perigo
  dash.draw('perigos', (el) => {
    const st = CA.status(['desastres_mun_ano']);
    if (st !== 'ok') return CA.placeholder(el, st);
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const q = CA.f();
    const rows = CA.filtDes(CA.get('desastres_mun_ano'), q, { semPerigo: true });
    const dados = Array.from(d3.rollup(rows, (v) => ({ reg: d3.sum(v, (r) => r.reg), prej: d3.sum(v, (r) => r.prej) }), (r) => r.perigo),
      ([perigo, o]) => ({ perigo, ...o })).sort((a, b) => b.reg - a.reg);
    if (!dados.length) return CA.msg(el, 'Nenhum registro com esses filtros.');
    const W = el.clientWidth || 360, barH = 18, gap = 6;
    const Ht = dados.length * (barH + gap) + 4;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${Ht}`).attr('height', Ht);
    const ml = Math.ceil(CA.textWidth(svg, dados.map((d) => d.perigo))) + 8;
    const mr = Math.ceil(CA.textWidth(svg, dados.map((d) => `${CA.fmt.n(d.reg)} · ${CA.fmt.brl(d.prej)}`))) + 8;
    const x = d3.scaleLinear([0, d3.max(dados, (d) => d.reg)], [0, Math.max(10, W - ml - mr)]);
    const muted = CA.cssVar(el, '--cds-chart-muted', '#bbb');
    const t = CA.tip(el);
    const g = svg.selectAll('g').data(dados).join('g').attr('transform', (d, i) => `translate(0,${i * (barH + gap)})`).style('cursor', 'pointer');
    g.append('text').attr('x', ml - 8).attr('y', barH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => d.perigo);
    g.append('rect').attr('x', ml).attr('height', barH).attr('rx', 3).attr('width', (d) => Math.max(1, x(d.reg)))
      .attr('fill', (d) => (!q.perigo || q.perigo === d.perigo ? dash.colors[0] : muted));
    g.append('text').attr('x', (d) => ml + x(d.reg) + 6).attr('y', barH / 2).attr('dy', '0.35em')
      .text((d) => `${CA.fmt.n(d.reg)} · ${CA.fmt.brl(d.prej)}`);
    g.append('rect').attr('width', W).attr('height', barH + gap).attr('y', -gap / 2).attr('fill', 'transparent')
      .on('pointermove', (ev, d) => t.show(ev, d.perigo, [{ v: `registros: ${CA.fmt.n(d.reg)}` }, { v: `prejuízo reportado: ${CA.fmt.brl(d.prej)}` }]))
      .on('pointerleave', () => t.hide())
      .on('click', (ev, d) => CA.toggle('perigo', d.perigo));
  });
})();
