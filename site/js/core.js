// Núcleo: leitura dos dados, filtros, formatação e helpers compartilhados (window.CA).
window.CA = (() => {
  const N = (x) => (x === '' || x == null ? 0 : Number(x));
  const pad = (c) => String(c).padStart(5, '0');
  const conv = {
    susep_ano: (r) => ({ ano: +r.ano, UF: r.UF, seg: r.seg, cia: pad(r.coenti), premio: N(r.premio), sin: N(r.sinistro) }),
    susep_mes: (r) => ({ mes: r.mes, ano: +String(r.mes).slice(0, 4), UF: r.UF, seg: r.seg, premio: N(r.premio), sin: N(r.sinistro) }),
    desastres_mun_ano: (r) => ({ cod: +r.cod_ibge, UF: r.UF, perigo: r.perigo, ano: +r.ano, reg: N(r.registros), prej: N(r.prejuizo_real), mortos: N(r.mortos) }),
    desastres_uf_mes: (r) => ({ mes: r.mes, ano: +String(r.mes).slice(0, 4), UF: r.UF, perigo: r.perigo, reg: N(r.registros), muns: N(r.municipios), prej: N(r.prejuizo_real), mortos: N(r.mortos) }),
    clima_uf_mes: (r) => ({ mes: r.mes, ano: +String(r.mes).slice(0, 4), UF: r.UF, zp: N(r.z_precip_mm), zv: N(r.z_vento_max), precip: N(r.precip_mm), vento: N(r.vento_max) }),
    geo_municipios: (r) => ({ cod: +r.cod_ibge, nome: r.municipio, UF: r.UF, d: r.d }),
    geo_uf: (r) => ({ UF: r.UF, d: r.d }),
    seguradoras: (r) => ({ cia: pad(r.coenti), nome: r.seguradora }),
    segmentos: (r) => ({ seg: r.seg, nome: r.segmento }),
    atrib_seg_uf_ano: (r) => ({ ano: +r.ano, UF: r.UF, seg: r.seg, g: r.grupo, v: N(r.valor) }),
    atrib_mes: (r) => ({ mes: r.mes, ano: +String(r.mes).slice(0, 4), UF: r.UF, seg: r.seg, g: r.grupo, v: N(r.valor) }),
    atrib_cia_ano: (r) => ({ ano: +r.ano, cia: pad(r.coenti), seg: r.seg, g: r.grupo, v: N(r.valor) }),
    desastres_registros: (r) => ({ ano: +r.ano, UF: r.UF, cod: +r.cod_ibge, perigo: r.perigo, prej: N(r.prej_real) }),
    ramos: (r) => ({ ramo: r.coramo, seg: r.seg, segmento: r.segmento, nome: r.nome_ramo, p24: N(r.premio_2024) }),
  };
  const cache = new Map();
  // linhas convertidas do dataset, ou null enquanto não está "ok"
  function get(id) {
    const g = dash.data(id);
    if (g.status !== 'ok') return null;
    const c = cache.get(id);
    if (c && c.src === g.data) return c.rows;
    const rows = (g.data || []).map(conv[id]);
    cache.set(id, { src: g.data, rows });
    return rows;
  }
  function status(ids) {
    const s = ids.map((id) => dash.data(id).status);
    if (s.some((x) => x === 'error' || x === 'missing')) return 'error';
    if (s.every((x) => x === 'ok')) return 'ok';
    return 'loading';
  }
  function f() {
    const p = dash.params();
    return { a0: +(p.ano_ini ?? 2010), a1: +(p.ano_fim ?? 2024), uf: p.uf || null, seg: p.seg || null, cia: p.cia || null, perigo: p.perigo || null, metrica: p.metrica || 'registros' };
  }
  const inAnos = (q, a) => a >= q.a0 && a <= q.a1;
  const filtSusep = (rows, q, o = {}) => rows.filter((r) => inAnos(q, r.ano) && (o.semUF || !q.uf || r.UF === q.uf) && (!q.seg || r.seg === q.seg) && (o.semCia || !q.cia || r.cia === q.cia));
  const filtDes = (rows, q, o = {}) => rows.filter((r) => inAnos(q, r.ano) && (o.semUF || !q.uf || r.UF === q.uf) && (o.semPerigo || !q.perigo || r.perigo === q.perigo));
  const soma = (rows, k) => rows.reduce((s, r) => s + r[k], 0);

  const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
  const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const pctF = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const fmt = {
    brl: (v) => (isFinite(v) ? 'R$ ' + compact.format(v) : '—'),
    n: (v) => (isFinite(v) ? (Math.abs(v) >= 10000 ? compact.format(v) : inteiro.format(v)) : '—'),
    pct: (v) => (isFinite(v) ? pctF.format(v) : '—'),
    z: (v) => (isFinite(v) ? (v > 0 ? '+' : '') + v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'),
    mes: (m) => { const [a, b] = String(m).split('-'); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+b - 1] + '/' + a; },
  };
  const parseMes = (m) => new Date(Date.UTC(+String(m).slice(0, 4), +String(m).slice(5, 7) - 1, 1));

  // estados de carregamento / falha dentro de um elemento de desenho
  function placeholder(el, st) {
    el.replaceChildren();
    if (st === 'error') {
      const d = document.createElement('div');
      d.className = 'ca-fail';
      d.textContent = 'Falha ao carregar';
      el.appendChild(d);
      el.classList.remove('dash-skeleton');
    } else el.classList.add('dash-skeleton');
  }
  function msg(el, text) {
    el.classList.remove('dash-skeleton');
    const d = document.createElement('div');
    d.className = 'ca-msg';
    d.textContent = text;
    el.replaceChildren(d);
  }
  // tooltip: linhas [{t, sw?, v}] montadas com textContent
  function tip(el) {
    const box = document.createElement('div');
    box.className = 'ca-tip';
    box.hidden = true;
    el.appendChild(box);
    return {
      show(ev, titulo, linhas) {
        box.replaceChildren();
        const h = document.createElement('div');
        h.className = 't';
        h.textContent = titulo;
        box.appendChild(h);
        for (const l of linhas) {
          const row = document.createElement('div');
          if (l.sw) { const i = document.createElement('i'); i.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px;background:${l.sw}`; row.appendChild(i); }
          row.appendChild(document.createTextNode(l.v));
          box.appendChild(row);
        }
        box.hidden = false;
        const r = el.getBoundingClientRect();
        let x = ev.clientX - r.left + 12, y = ev.clientY - r.top + 12;
        const w = box.offsetWidth, hh = box.offsetHeight;
        if (x + w > el.clientWidth) x = Math.max(0, ev.clientX - r.left - w - 12);
        if (y + hh > el.clientHeight) y = Math.max(0, ev.clientY - r.top - hh - 12);
        box.style.left = x + 'px';
        box.style.top = y + 'px';
      },
      hide() { box.hidden = true; },
    };
  }
  function cssVar(el, name, fb) {
    const v = getComputedStyle(el).getPropertyValue(name).trim();
    return v || fb;
  }
  // largura máxima de rótulos, medida no próprio svg
  function textWidth(svg, strings) {
    const t = svg.append('text').attr('visibility', 'hidden');
    let w = 0;
    for (const s of strings) { t.text(s); w = Math.max(w, t.node().getComputedTextLength()); }
    t.remove();
    return w;
  }
  const toggle = (k, v) => dash.setParams({ [k]: dash.params()[k] === v ? null : v });

  // escala sequencial azul (claro = pouco, escuro = muito) e cor de texto legível sobre ela
  const SEQ = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
  const seq = d3.interpolateRgbBasis(SEQ);
  const tintaSobre = (t) => (t > 0.42 ? '#ffffff' : '#0b0b0b');
  // grupos de perigo: ordem fixa de empilhamento e de cor (slots do tema na ordem)
  const GRUPOS = [
    { g: 'G4', nome: 'Chuva, inundação e alagamento' },
    { g: 'G1', nome: 'Seca e estiagem' },
    { g: 'G3', nome: 'Vendaval, ciclone e tornado' },
    { g: 'G2', nome: 'Granizo' },
    { g: 'G5', nome: 'Movimento de massa' },
    { g: 'G6', nome: 'Geada e onda de frio' },
    { g: 'G7', nome: 'Outros perigos naturais' },
    { g: 'G8', nome: 'Choque sem evento relevante' },
  ];
  const NOME_GRUPO = Object.fromEntries(GRUPOS.map((x) => [x.g, x.nome]).concat([['AT', 'Atritional']]));
  const GRUPO_DO_PERIGO = {
    'Seca / Estiagem': 'G1', 'Granizo': 'G2', 'Vendaval / Ciclone': 'G3', 'Tornado': 'G3',
    'Inundação': 'G4', 'Enxurrada': 'G4', 'Alagamento': 'G4', 'Chuvas Intensas': 'G4',
    'Movimento de Massa': 'G5', 'Onda de Frio / Geada': 'G6',
    'Incêndio Florestal': 'G7', 'Onda de Calor': 'G7', 'Erosão': 'G7', 'Sismo': 'G7',
  };
  const CAT = new Set(['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7']);
  function corGrupo(g, el) {
    if (g === 'AT') return cssVar(el, '--color-border-line', '#d0cfc8');
    if (g === 'G8') return cssVar(el, '--cds-chart-muted', '#9a9890');
    const i = GRUPOS.findIndex((x) => x.g === g);
    return dash.colors[i] || '#888';
  }
  const ANO_FIM_ATRIB = 2024; // atribuição a perigos vai até o último ano do Atlas
  return { get, status, f, filtSusep, filtDes, soma, fmt, parseMes, placeholder, msg, tip, cssVar, textWidth, toggle,
    SEQ, seq, tintaSobre, GRUPOS, NOME_GRUPO, GRUPO_DO_PERIGO, CAT, corGrupo, ANO_FIM_ATRIB };
})();

// ------------------------------------------------------------------ abas
(() => {
  let aba = 'mapa';
  const mostra = (id, link) => {
    aba = id;
    document.querySelectorAll('[data-panel]').forEach((s) => { s.hidden = s.dataset.panel !== id; });
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
    if (link) dash.setLink(id);
  };
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => mostra(b.dataset.tab, true)));
  const alvo = location.hash.slice(1);
  if (document.querySelector(`[data-panel="${alvo}"]`)) mostra(alvo, false);
  dash.onData(() => {
    document.querySelectorAll('[data-metrica]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.metrica === CA.f().metrica)));
  });
  document.querySelectorAll('[data-metrica]').forEach((b) => b.addEventListener('click', () => dash.setParams({ metrica: b.dataset.metrica })));
  document.querySelectorAll('.ca-reset').forEach((b) => b.addEventListener('click', () => dash.resetParams()));
})();

// ------------------------------------------------------------------ filtros
(() => {
  const anos = d3.range(2001, 2027);
  const opt = (v, t) => new Option(t, v);
  dash.draw('f_ano_ini', (sel) => {
    sel.replaceChildren(...anos.map((a) => opt(a, a)));
    sel.value = String(CA.f().a0);
    sel.onchange = () => { const v = +sel.value; dash.setParams({ ano_ini: v, ano_fim: Math.max(v, CA.f().a1) }); };
  });
  dash.draw('f_ano_fim', (sel) => {
    sel.replaceChildren(...anos.map((a) => opt(a, a)));
    sel.value = String(CA.f().a1);
    sel.onchange = () => { const v = +sel.value; dash.setParams({ ano_fim: v, ano_ini: Math.min(v, CA.f().a0) }); };
  });
  const lista = (id, todos, key, label, ordena) => (sel) => {
    const rows = CA.get(id) || [];
    let itens = rows.map((r) => [r[key], r[label]]);
    itens = Array.from(new Map(itens).entries());
    if (ordena) itens.sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'pt-BR'));
    sel.replaceChildren(opt('', todos), ...itens.map(([v, t]) => opt(v, t)));
    sel.value = dash.params()[sel.dataset.param] ?? '';
  };
  const liga = (name, param, fn) => dash.draw(name, (sel) => {
    sel.dataset.param = param;
    fn(sel);
    sel.onchange = () => dash.setParams({ [param]: sel.value || null });
  });
  liga('f_uf', 'uf', lista('geo_uf', 'Brasil (todas)', 'UF', 'UF', true));
  liga('f_perigo', 'perigo', lista('desastres_uf_mes', 'Todos os perigos', 'perigo', 'perigo', true));
  liga('f_seg', 'seg', lista('segmentos', 'Todos os segmentos', 'seg', 'nome', false));
  liga('f_cia', 'cia', lista('seguradoras', 'Todas as seguradoras', 'cia', 'nome', false));
})();

// ------------------------------------------------------------------ frase-resumo e indicadores
(() => {
  const q = () => CA.f();
  const txt = (el, s) => { el.classList.remove('dash-skeleton'); el.textContent = s; };
  dash.draw('tk_ano_ini', (el) => txt(el, String(q().a0)));
  dash.draw('tk_ano_fim', (el) => txt(el, String(q().a1)));
  dash.draw('tk_local', (el) => txt(el, q().uf ? q().uf : 'o Brasil'));
  dash.draw('tk_perigo', (el) => txt(el, q().perigo ? q().perigo.toLowerCase() : 'todos os perigos'));
  const des = (fn) => (el) => {
    const st = CA.status(['desastres_mun_ano']);
    if (st !== 'ok') { el.textContent = '—'; return; }
    txt(el, fn(CA.filtDes(CA.get('desastres_mun_ano'), q())));
  };
  const sus = (fn) => (el) => {
    const st = CA.status(['susep_ano']);
    if (st !== 'ok') { el.textContent = '—'; return; }
    txt(el, fn(CA.filtSusep(CA.get('susep_ano'), q())));
  };
  const lr = (r) => CA.fmt.pct(CA.soma(r, 'sin') / CA.soma(r, 'premio'));
  dash.draw('tk_registros', des((r) => CA.fmt.n(CA.soma(r, 'reg'))));
  dash.draw('tk_prejuizo', des((r) => CA.fmt.brl(CA.soma(r, 'prej'))));
  dash.draw('tk_lr', sus(lr));
  dash.draw('k_registros', des((r) => CA.fmt.n(CA.soma(r, 'reg'))));
  dash.draw('k_prejuizo', des((r) => CA.fmt.brl(CA.soma(r, 'prej'))));
  dash.draw('k_mortos', des((r) => CA.fmt.n(CA.soma(r, 'mortos'))));
  dash.draw('k_premio', sus((r) => CA.fmt.brl(CA.soma(r, 'premio'))));
  dash.draw('k_sinistro', sus((r) => CA.fmt.brl(CA.soma(r, 'sin'))));
  dash.draw('k_lr', sus(lr));
})();
