// Tabelas: mercado por segmento, ranking e comparação de seguradoras, maiores eventos (UF × perigo × mês).
(() => {
  const fmt = CA.fmt;
  const td = (txt, n) => { const c = document.createElement('td'); if (n) c.className = 'n'; c.textContent = txt; return c; };
  const vazio = (tb, cols, texto) => {
    const tr = document.createElement('tr');
    const c = td(texto); c.colSpan = cols; tr.appendChild(c);
    tb.replaceChildren(tr);
  };
  const ORD = CA.GRUPOS.map((x) => x.g);
  const COMP = ['AT', ...ORD];
  const MAX_CMP = 5;
  const cmp = () => (Array.isArray(dash.params().cmp) ? dash.params().cmp.map(String) : []);
  const a1c = (q) => Math.min(q.a1, CA.ANO_FIM_ATRIB);

  // barra de composição (atritional + perigos) desenhada em HTML
  function barraComp(mm, el, larg) {
    const tot = d3.sum(COMP, (k) => Math.max(0, mm.get(k) || 0));
    const box = document.createElement('span');
    box.className = 'ca-comp';
    box.style.width = larg;
    if (!tot) return box;
    for (const k of COMP) {
      const v = Math.max(0, mm.get(k) || 0);
      if (!v) continue;
      const s = document.createElement('i');
      s.style.width = (100 * v / tot) + '%';
      s.style.background = CA.corGrupo(k, el);
      s.title = `${CA.NOME_GRUPO[k]}: ${fmt.pct(v / tot)}`;
      box.appendChild(s);
    }
    return box;
  }

  // legenda da composição (atritional, perigos e choque sem evento)
  dash.draw('leg_comp', (el) => {
    el.className = 'ca-legend';
    el.replaceChildren(...COMP.map((k) => {
      const sp = document.createElement('span');
      const i = document.createElement('i');
      i.style.background = CA.corGrupo(k, el);
      sp.append(i, document.createTextNode(CA.NOME_GRUPO[k]));
      return sp;
    }));
  });

  // ---------------------------------------------------- mercado por segmento (categorias)
  dash.draw('t_segs', (tb) => {
    const st = CA.status(['susep_ano', 'segmentos', 'atrib_seg_uf_ano']);
    if (st !== 'ok') return vazio(tb, 9, st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const q = CA.f();
    const rows = CA.get('susep_ano').filter((r) => r.ano >= q.a0 && r.ano <= q.a1 && (!q.uf || r.UF === q.uf));
    const at = CA.get('atrib_seg_uf_ano').filter((r) => r.ano >= q.a0 && r.ano <= a1c(q) && (!q.uf || r.UF === q.uf));
    const catSeg = d3.rollup(at, (v) => { const t = d3.sum(v, (x) => x.v); return t ? d3.sum(v.filter((x) => CA.CAT.has(x.g)), (x) => x.v) / t : NaN; }, (x) => x.seg);
    const totP = d3.sum(rows, (r) => r.premio);
    const dados = CA.get('segmentos').map((s) => {
      const v = rows.filter((r) => r.seg === s.seg);
      const porCia = Array.from(d3.rollup(v, (w) => d3.sum(w, (r) => r.premio), (r) => r.cia).values()).filter((p) => p > 0).sort(d3.descending);
      const p = d3.sum(v, (r) => r.premio), sn = d3.sum(v, (r) => r.sin);
      return { ...s, p, sn, share: totP ? p / totP : NaN, lr: p > 0 ? sn / p : NaN, n: porCia.length, top3: p > 0 ? d3.sum(porCia.slice(0, 3)) / p : NaN, cat: catSeg.get(s.seg) };
    }).filter((d) => d.p !== 0 || d.sn !== 0).sort((a, b) => b.p - a.p);
    tb.replaceChildren(...dados.map((d) => {
      const tr = document.createElement('tr');
      tr.dataset.key = d.seg;
      if (q.seg === d.seg) tr.className = 'ca-sel';
      tr.append(td(d.nome), td(fmt.brl(d.p), true), td(fmt.pct(d.share), true), td(fmt.brl(d.sn), true), td(fmt.pct(d.lr), true),
        td(fmt.n(d.n), true), td(fmt.pct(d.top3), true), td(fmt.pct(d.cat), true));
      tr.onclick = () => CA.toggle('seg', d.seg);
      return tr;
    }));
  });

  // ---------------------------------------------------- seguradoras
  let ordem = { k: 'premio', asc: false };
  let busca = '';
  document.querySelectorAll('.ca-busca-cia').forEach((inp) => inp.addEventListener('input', () => { busca = inp.value.trim().toLowerCase(); dash.draw('t_cias'); }));
  document.querySelectorAll('.ca-t-cias th button[data-sort]').forEach((bt) => bt.addEventListener('click', () => {
    const k = bt.dataset.sort;
    ordem = { k, asc: ordem.k === k ? !ordem.asc : k === 'nome' };
    document.querySelectorAll('.ca-t-cias th').forEach((th) => th.removeAttribute('aria-sort'));
    bt.closest('th').setAttribute('aria-sort', ordem.asc ? 'ascending' : 'descending');
    dash.draw('t_cias');
  }));
  document.querySelectorAll('.ca-cmp-limpa').forEach((b) => b.addEventListener('click', () => dash.setParams({ cmp: [] })));

  function resumoCias(q) {
    const nomes = new Map(CA.get('seguradoras').map((r) => [r.cia, r.nome]));
    const rows = CA.filtSusep(CA.get('susep_ano'), q, { semCia: true });
    const tot = d3.sum(rows, (r) => r.premio);
    const at = CA.get('atrib_cia_ano').filter((r) => r.ano >= q.a0 && r.ano <= a1c(q) && (!q.seg || r.seg === q.seg));
    const comp = d3.rollup(at, (v) => d3.rollup(v, (w) => d3.sum(w, (x) => x.v), (x) => x.g), (x) => x.cia);
    const g = d3.rollup(rows, (v) => ({ premio: d3.sum(v, (r) => r.premio), sin: d3.sum(v, (r) => r.sin) }), (r) => r.cia);
    return Array.from(g, ([cia, o]) => {
      const mm = comp.get(cia) || new Map();
      const tc = d3.sum(COMP, (k) => Math.max(0, mm.get(k) || 0));
      const cat = d3.sum(ORD.filter((k) => CA.CAT.has(k)), (k) => Math.max(0, mm.get(k) || 0));
      return { cia, nome: nomes.get(cia) || cia, ...o, share: tot ? o.premio / tot : NaN, lr: o.premio > 0 ? o.sin / o.premio : NaN, mm, catpct: tc ? cat / tc : NaN };
    }).filter((d) => d.premio !== 0 || d.sin !== 0);
  }

  dash.draw('t_cias', (tb) => {
    const st = CA.status(['susep_ano', 'seguradoras', 'atrib_cia_ano']);
    if (st !== 'ok') return vazio(tb, 8, st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const q = CA.f();
    let dados = resumoCias(q);
    if (busca) dados = dados.filter((d) => d.nome.toLowerCase().includes(busca));
    const s = ordem.asc ? 1 : -1;
    dados.sort((a, b) => (ordem.k === 'nome' ? s * a.nome.localeCompare(b.nome, 'pt-BR')
      : s * ((isFinite(a[ordem.k]) ? a[ordem.k] : -Infinity) - (isFinite(b[ordem.k]) ? b[ordem.k] : -Infinity))));
    if (!dados.length) return vazio(tb, 8, 'Nenhuma seguradora com esses filtros.');
    const escolhidas = cmp();
    tb.replaceChildren(...dados.map((d) => {
      const tr = document.createElement('tr');
      tr.dataset.key = d.cia;
      if (q.cia === d.cia) tr.className = 'ca-sel';
      const c0 = document.createElement('td');
      const ck = document.createElement('input');
      ck.type = 'checkbox';
      ck.checked = escolhidas.includes(d.cia);
      ck.disabled = !ck.checked && escolhidas.length >= MAX_CMP;
      ck.setAttribute('aria-label', 'Comparar ' + d.nome);
      ck.onclick = (ev) => {
        ev.stopPropagation();
        const atual = cmp();
        dash.setParams({ cmp: atual.includes(d.cia) ? atual.filter((x) => x !== d.cia) : [...atual, d.cia].slice(0, MAX_CMP) });
      };
      c0.appendChild(ck);
      const cc = document.createElement('td');
      cc.appendChild(barraComp(d.mm, tb, '100%'));
      tr.append(c0, td(d.nome), td(fmt.brl(d.premio), true), td(fmt.pct(d.share), true), td(fmt.brl(d.sin), true), td(fmt.pct(d.lr), true), td(fmt.pct(d.catpct), true), cc);
      tr.onclick = () => CA.toggle('cia', d.cia);
      return tr;
    }));
  });

  // ---------------------------------------------------- comparação lado a lado
  dash.draw('cmp_card', (el) => {
    const lista = cmp();
    if (!lista.length) return CA.msg(el, 'Marque até cinco seguradoras na coluna "Comparar" da tabela abaixo.');
    const st = CA.status(['susep_ano', 'seguradoras', 'atrib_cia_ano', 'cedente_resseguro', 'cedente_capital', 'segmentos']);
    if (st !== 'ok') return CA.placeholder(el, st);
    el.classList.remove('dash-skeleton');
    const q = { ...CA.f(), cia: null };
    const res = new Map(resumoCias(q).map((d) => [d.cia, d]));
    const nomes = new Map(CA.get('seguradoras').map((r) => [r.cia, r.nome]));
    const segNome = new Map(CA.get('segmentos').map((s) => [s.seg, s.nome]));
    const sus = CA.filtSusep(CA.get('susep_ano'), q, { semCia: true });
    const ress = (dash.data('cedente_resseguro').data || []).map((r) => ({ ano: +r.ano, cia: String(r.coenti).padStart(5, '0'), seg: r.seg, premio: +r.premio || 0, custo: +r.custo_ress || 0 }));
    const capR = (dash.data('cedente_capital').data || []);
    const cols = lista.map((cia) => {
      const d = res.get(cia) || { premio: 0, sin: 0, share: NaN, lr: NaN, mm: new Map(), catpct: NaN };
      const v = sus.filter((r) => r.cia === cia);
      const porSeg = Array.from(d3.rollup(v, (w) => d3.sum(w, (r) => r.premio), (r) => r.seg)).sort((a, b) => b[1] - a[1]);
      const porUF = Array.from(d3.rollup(v, (w) => d3.sum(w, (r) => r.premio), (r) => r.UF)).sort((a, b) => b[1] - a[1]);
      const p = d3.sum(v, (r) => r.premio);
      const rr = ress.filter((r) => r.cia === cia && (!q.seg || r.seg === q.seg) && r.ano >= q.a0 && r.ano <= Math.min(q.a1, 2025));
      const aR = d3.max(rr, (r) => r.ano);
      const rrA = rr.filter((r) => r.ano === aR);
      const cap = capR.filter((r) => String(r.tipo) === 'cap' && String(r.coenti).padStart(5, '0') === cia).sort((a, b) => String(a.mes).localeCompare(String(b.mes)));
      const u = cap[cap.length - 1];
      const topG = Array.from(d.mm).filter(([k]) => CA.CAT.has(k)).sort((a, b) => b[1] - a[1])[0];
      return {
        cia, nome: nomes.get(cia) || cia, d,
        linhas: [
          fmt.brl(d.premio), fmt.pct(d.share), fmt.brl(d.sin), fmt.pct(d.lr),
          porSeg.length ? `${segNome.get(porSeg[0][0]) || porSeg[0][0]} (${fmt.pct(porSeg[0][1] / p)})` : '—',
          porUF.length ? `${porUF.slice(0, 3).map((x) => x[0]).join(', ')} (${fmt.pct(d3.sum(porUF.slice(0, 3), (x) => x[1]) / p)})` : '—',
          rrA.length ? `${fmt.pct(d3.sum(rrA, (r) => r.custo) / d3.sum(rrA, (r) => r.premio))} em ${aR}` : '—',
          u && +u.cmr > 0 ? (+u.pla / +u.cmr).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '×' : '—',
          fmt.pct(d.catpct),
          topG ? CA.NOME_GRUPO[topG[0]] : '—',
        ],
      };
    });
    const rot = ['Prêmio direto', 'Participação no prêmio do mercado', 'Sinistro direto', 'Sinistralidade', 'Segmento principal (% do prêmio)',
      'Três maiores UFs (% do prêmio)', 'Taxa de cessão', 'Índice de solvência', 'Perda cat estimada (% do sinistro)', 'Perigo que mais pesou'];
    const tab = document.createElement('table');
    const th = document.createElement('thead');
    const trh = document.createElement('tr');
    const h0 = document.createElement('th'); h0.textContent = 'Métrica'; trh.appendChild(h0);
    for (const c of cols) {
      const h = document.createElement('th'); h.className = 'n';
      const b = document.createElement('button'); b.type = 'button'; b.textContent = c.nome + ' ×'; b.title = 'Tirar da comparação';
      b.onclick = () => dash.setParams({ cmp: cmp().filter((x) => x !== c.cia) });
      h.appendChild(b); trh.appendChild(h);
    }
    th.appendChild(trh);
    const tb = document.createElement('tbody');
    rot.forEach((r, i) => {
      const tr = document.createElement('tr');
      tr.appendChild(td(r));
      for (const c of cols) tr.appendChild(td(c.linhas[i], true));
      tb.appendChild(tr);
    });
    const trc = document.createElement('tr');
    trc.appendChild(td('Composição do sinistro'));
    for (const c of cols) { const x = document.createElement('td'); x.appendChild(barraComp(c.d.mm, el, '100%')); trc.appendChild(x); }
    tb.appendChild(trc);
    tab.append(th, tb);
    const box = document.createElement('div');
    box.className = 'ca-tablebox';
    box.appendChild(tab);
    el.replaceChildren(box);
  });

  // ---------------------------------------------------- maiores eventos
  const LIM_LR = 1.5; // destaque: sinistralidade do mês acima de LIM_LR × média da UF
  dash.draw('lim_lr', (el) => { el.textContent = LIM_LR.toLocaleString('pt-BR') + ' vez'; });
  document.querySelectorAll('[data-evord]').forEach((b) => b.addEventListener('click', () => dash.setParams({ ev_ord: b.dataset.evord })));
  dash.onData(() => {
    const o = dash.params().ev_ord || 'prej';
    document.querySelectorAll('[data-evord]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.evord === o)));
  });
  const proximo = (m) => { const d = CA.parseMes(m); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); };

  dash.draw('t_eventos', (tb) => {
    const st = CA.status(['desastres_uf_mes', 'susep_mes', 'clima_uf_mes', 'atrib_mes']);
    if (st !== 'ok') return vazio(tb, 11, st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const q = CA.f();
    const ordemEv = dash.params().ev_ord || 'prej';
    const at = CA.get('atrib_mes').filter((r) => r.ano >= q.a0 && r.ano <= a1c(q) + 1 && (!q.uf || r.UF === q.uf) && (!q.seg || r.seg === q.seg) && r.g !== 'AT');
    const idxAt = d3.rollup(at, (v) => d3.sum(v, (x) => x.v), (x) => x.UF + '|' + x.mes + '|' + x.g);
    let ev = CA.filtDes(CA.get('desastres_uf_mes'), q).filter((r) => r.prej > 0).map((e) => {
      const g = CA.GRUPO_DO_PERIGO[e.perigo] || 'G7';
      const seguro = (idxAt.get(e.UF + '|' + e.mes + '|' + g) || 0) + (idxAt.get(e.UF + '|' + proximo(e.mes) + '|' + g) || 0);
      return { ...e, g, seguro };
    });
    ev = ev.sort((a, b) => (ordemEv === 'seguro' ? b.seguro - a.seguro : b.prej - a.prej)).slice(0, 150);
    if (!ev.length) return vazio(tb, 11, 'Nenhum evento com prejuízo reportado nesses filtros.');
    const sus = CA.get('susep_mes').filter((r) => r.ano >= q.a0 && r.ano <= q.a1 && (!q.seg || r.seg === q.seg));
    const mesUF = d3.rollup(sus, (v) => ({ p: d3.sum(v, (r) => r.premio), s: d3.sum(v, (r) => r.sin) }), (r) => r.UF, (r) => r.mes);
    const mediaUF = d3.rollup(sus, (v) => { const p = d3.sum(v, (r) => r.premio); return p > 0 ? d3.sum(v, (r) => r.sin) / p : NaN; }, (r) => r.UF);
    const clima = new Map(CA.get('clima_uf_mes').map((r) => [r.UF + '|' + r.mes, r]));
    tb.replaceChildren(...ev.map((e) => {
      const o = mesUF.get(e.UF)?.get(e.mes);
      const lr = o && o.p > 0 ? o.s / o.p : NaN;
      const c = clima.get(e.UF + '|' + e.mes);
      const tr = document.createElement('tr');
      tr.dataset.key = `${e.UF}|${e.mes}|${e.perigo}`;
      const cLr = td(fmt.pct(lr), true);
      const med = mediaUF.get(e.UF);
      if (isFinite(lr) && isFinite(med) && lr > LIM_LR * med) cLr.className = 'n ca-alerta';
      const cS = td(e.ano > CA.ANO_FIM_ATRIB ? '—' : fmt.brl(e.seguro), true);
      tr.append(td(fmt.mes(e.mes)), td(e.UF), td(e.perigo), td(fmt.n(e.muns), true), td(fmt.brl(e.prej), true), cS,
        td(fmt.n(e.mortos), true), cLr, td(fmt.pct(med), true), td(c ? fmt.z(c.zp) : '—', true), td(c ? fmt.z(c.zv) : '—', true));
      tr.onclick = () => dash.setParams({ uf: e.UF, perigo: e.perigo });
      return tr;
    }));
  });
})();
