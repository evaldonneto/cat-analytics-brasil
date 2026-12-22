// Cidades: ranking (top 50) com busca e a ficha da cidade escolhida, comparada com a UF e o Brasil.
(() => {
  const fmt = CA.fmt;
  let busca = '';
  document.querySelectorAll('.ca-busca-cid').forEach((inp) => inp.addEventListener('input', () => { busca = inp.value.trim().toLowerCase(); dash.draw('t_cidades'); }));
  const sem = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // métricas por município no período, UF e perigo filtrados (a UF não restringe a ficha da cidade)
  const memo = { k: null, v: null };
  function porCidade(q) {
    const src = dash.data('desastres_mun_ano').data;
    const k = [q.a0, q.a1, q.perigo].join('|');
    if (memo.k === k && memo.src === src) return memo.v;
    const fim = Math.min(q.a1, CA.ANO_FIM_ATRIB);
    const nAnos = Math.max(1, fim - q.a0 + 1);
    const rows = CA.get('desastres_mun_ano').filter((r) => r.ano >= q.a0 && r.ano <= fim && (!q.perigo || r.perigo === q.perigo));
    const nomes = new Map(CA.get('geo_municipios').map((m) => [m.cod, m]));
    const g = d3.rollup(rows, (v) => {
      const pp = Array.from(d3.rollup(v, (w) => d3.sum(w, (r) => r.reg), (r) => r.perigo)).sort((a, b) => b[1] - a[1]);
      return { reg: d3.sum(v, (r) => r.reg), prej: d3.sum(v, (r) => r.prej), mortos: d3.sum(v, (r) => r.mortos),
        anos: new Set(v.map((r) => r.ano)).size, perigos: pp };
    }, (r) => r.cod);
    // todos os municípios entram na média (os sem registro contam como zero)
    const lista = Array.from(nomes.values()).map((m) => {
      const o = g.get(m.cod) || { reg: 0, prej: 0, mortos: 0, anos: 0, perigos: [] };
      return { cod: m.cod, nome: m.nome, UF: m.UF, ...o, regAno: o.reg / nAnos, prejAno: o.prej / nAnos, freqAnos: o.anos / nAnos };
    });
    memo.k = k; memo.src = src; memo.v = { lista, nAnos };
    return memo.v;
  }
  const percentil = (arr, v) => (arr.length ? d3.bisectRight(arr, v) / arr.length : NaN);

  const td = (t, n) => { const e = document.createElement('td'); if (n) e.className = 'n'; e.textContent = t; return e; };
  const vazio = (tb, cols, t) => { const tr = document.createElement('tr'); const c = td(t); c.colSpan = cols; tr.appendChild(c); tb.replaceChildren(tr); };

  dash.draw('t_cidades', (tb) => {
    const st = CA.status(['desastres_mun_ano', 'geo_municipios']);
    if (st !== 'ok') return vazio(tb, 8, st === 'error' ? 'Falha ao carregar' : 'Carregando…');
    const q = CA.f();
    const { lista } = porCidade(q);
    const k = q.metrica === 'registros' ? 'reg' : 'prej';
    const mediaUF = d3.rollup(lista, (v) => d3.mean(v, (r) => r[k]), (r) => r.UF);
    let dados = lista.filter((r) => !q.uf || r.UF === q.uf);
    if (busca) dados = dados.filter((r) => sem(r.nome).includes(sem(busca)));
    dados = dados.sort((a, b) => b[k] - a[k] || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, 50);
    if (!dados.length) return vazio(tb, 8, 'Nenhuma cidade encontrada.');
    const sel = dash.params().mun;
    tb.replaceChildren(...dados.map((r, i) => {
      const tr = document.createElement('tr');
      tr.dataset.key = String(r.cod);
      if (+sel === r.cod) tr.className = 'ca-sel';
      const m = mediaUF.get(r.UF);
      const vs = m > 0 ? (r[k] / m).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '×' : '—';
      tr.append(td(String(i + 1), true), td(r.nome), td(r.UF), td(fmt.n(r.reg), true), td(fmt.brl(r.prej), true),
        td(fmt.n(r.mortos), true), td(r.perigos.length ? r.perigos[0][0] : '—'), td(vs, true));
      tr.onclick = () => dash.setParams({ mun: +sel === r.cod ? null : r.cod });
      return tr;
    }));
  });

  // ficha da cidade
  dash.draw('cid_card', (el) => {
    const cod = dash.params().mun;
    if (cod == null) return CA.msg(el, 'Escolha uma cidade na lista ao lado ou clicando no mapa (métrica por município).');
    const st = CA.status(['desastres_mun_ano', 'geo_municipios']);
    if (st !== 'ok') return CA.placeholder(el, st);
    el.classList.remove('dash-skeleton');
    const q = CA.f();
    const { lista, nAnos } = porCidade(q);
    const c = lista.find((r) => r.cod === +cod);
    if (!c) return CA.msg(el, 'Cidade não encontrada na malha.');
    const doUF = lista.filter((r) => r.UF === c.UF);
    const metr = [
      { nome: 'Registros de desastre por ano', k: 'regAno', f: (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) },
      { nome: 'Prejuízo reportado por ano', k: 'prejAno', f: fmt.brl },
      { nome: 'Anos com algum registro', k: 'freqAnos', f: fmt.pct },
      { nome: 'Óbitos no período', k: 'mortos', f: fmt.n },
    ];
    const h = document.createElement('h3');
    h.textContent = `${c.nome} · ${c.UF}`;
    const p = document.createElement('p');
    p.className = 'ca-note';
    p.textContent = `${nAnos} anos (${q.a0}–${Math.min(q.a1, CA.ANO_FIM_ATRIB)})${q.perigo ? ', só ' + q.perigo.toLowerCase() : ', todos os perigos'}. Médias contam todos os municípios, inclusive os sem registro. Percentil: posição da cidade entre os ${fmt.n(lista.length)} municípios do Brasil.`;
    const tab = document.createElement('table');
    const th = document.createElement('thead');
    const trh = document.createElement('tr');
    for (const [t, n] of [['Métrica', false], ['Cidade', true], [`Média ${c.UF}`, true], ['Média Brasil', true], ['Percentil Brasil', true]]) {
      const x = document.createElement('th'); x.textContent = t; if (n) x.className = 'n'; trh.appendChild(x);
    }
    th.appendChild(trh);
    const tb = document.createElement('tbody');
    for (const m of metr) {
      const ord = lista.map((r) => r[m.k]).sort(d3.ascending);
      const tr = document.createElement('tr');
      const pc = percentil(ord, c[m.k]);
      tr.append(td(m.nome), td(m.f(c[m.k]), true), td(m.f(d3.mean(doUF, (r) => r[m.k])), true), td(m.f(d3.mean(lista, (r) => r[m.k])), true),
        td(isFinite(pc) ? Math.round(pc * 100) + 'º' : '—', true));
      tb.appendChild(tr);
    }
    tab.append(th, tb);
    const h4 = document.createElement('h3');
    h4.textContent = 'Perigos registrados na cidade';
    const ul = document.createElement('div');
    ul.className = 'ca-legend';
    const tot = d3.sum(c.perigos, (x) => x[1]);
    if (!c.perigos.length) ul.textContent = 'Nenhum registro no período.';
    for (const [per, n] of c.perigos) {
      const sp = document.createElement('span');
      const i = document.createElement('i');
      i.style.background = CA.corGrupo(CA.GRUPO_DO_PERIGO[per] || 'G7', el);
      sp.append(i, document.createTextNode(`${per}: ${fmt.n(n)} (${fmt.pct(n / tot)})`));
      ul.appendChild(sp);
    }
    const bt = document.createElement('button');
    bt.type = 'button';
    bt.className = 'ca-btn';
    bt.textContent = 'Limpar cidade';
    bt.onclick = () => dash.setParams({ mun: null });
    el.replaceChildren(h, p, tab, h4, ul, bt);
  });
})();
