// Camada de execução do site: carrega os CSV de data/, guarda os filtros na URL e redesenha a página.
// Expõe window.dash com a mesma interface usada pelos scripts das abas (data, draw, onData, params…).
(() => {
  const DATA_DIR = 'data/';
  const DEFAULTS = {
    ano_ini: 2010, ano_fim: 2024, uf: null, seg: null, cia: null, perigo: null, metrica: 'registros',
    ret: 0.05, lim: 0.25, asif: true, mun: null, cmp: [], p_modo: 'pct', p_uf_met: 'seguro', ev_ord: 'prej',
  };
  const NUMERICOS = new Set(['ano_ini', 'ano_fim', 'ret', 'lim', 'mun']);

  // ---------------------------------------------------------------- filtros na URL (links compartilháveis)
  function lerURL() {
    const p = { ...DEFAULTS };
    const u = new URLSearchParams(location.search);
    for (const [k, v] of u) {
      if (!(k in DEFAULTS)) continue;
      if (k === 'cmp') p.cmp = v ? v.split(',') : [];
      else if (k === 'asif') p.asif = v !== '0';
      else if (NUMERICOS.has(k)) p[k] = v === '' ? null : Number(v);
      else p[k] = v || null;
    }
    return p;
  }
  function gravarURL(p) {
    const u = new URLSearchParams();
    for (const [k, def] of Object.entries(DEFAULTS)) {
      const v = p[k];
      if (k === 'cmp') { if (v && v.length) u.set(k, v.join(',')); continue; }
      if (k === 'asif') { if (v === false) u.set(k, '0'); continue; }
      if (v != null && v !== def) u.set(k, String(v));
    }
    const q = u.toString();
    history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
  }
  let params = lerURL();

  // ---------------------------------------------------------------- dados
  const store = new Map();
  function data(id) {
    let s = store.get(id);
    if (!s) {
      s = { status: 'loading', data: [], columns: [], message: null };
      store.set(id, s);
      d3.csv(DATA_DIR + id + '.csv')
        .then((rows) => { s.status = 'ok'; s.data = rows; s.columns = rows.columns; agenda(); })
        .catch((err) => { s.status = 'error'; s.message = String(err); console.error('falha ao carregar', id, err); agenda(); });
    }
    return s;
  }

  // ---------------------------------------------------------------- desenhos
  const draws = new Map();
  const onDataFns = [];
  const visivel = (el) => !el.closest('[hidden]');
  function runDraw(name) {
    const d = draws.get(name);
    if (!d) return;
    document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => {
      if (!visivel(el)) return;
      el.classList.remove('dash-skeleton');
      try {
        if (typeof d.fn === 'function') d.fn(el);
        else {
          let made = d.made.get(el);
          if (made === undefined) { el.replaceChildren(); made = d.fn.mount(el); d.made.set(el, made); }
          d.fn.update(el, made);
        }
      } catch (e) { console.error('erro ao desenhar', name, e); }
    });
  }
  function roda() {
    for (const f of onDataFns) { try { f(); } catch (e) { console.error(e); } }
    for (const name of draws.keys()) runDraw(name);
  }
  let agendado = false;
  function agenda() {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(() => { agendado = false; roda(); });
  }

  window.dash = {
    data,
    draw(name, fn) {
      if (fn === undefined) { runDraw(name); return; }
      draws.set(name, { fn, made: new Map() });
      agenda();
    },
    onData(fn) { onDataFns.push(fn); try { fn(); } catch (e) { console.error(e); } },
    params: () => params,
    setParams(p) {
      params = { ...params, ...p };
      if (p.ano_ini != null) params.ano_ini = +p.ano_ini;
      if (p.ano_fim != null) params.ano_fim = +p.ano_fim;
      gravarURL(params);
      agenda();
    },
    resetParams() { params = { ...DEFAULTS }; gravarURL(params); agenda(); },
    setLink(id) { history.replaceState(null, '', location.pathname + location.search + '#' + id); },
    refresh() { agenda(); },
    // oito cores de série, na ordem fixa usada pelos grupos de perigo
    colors: ['#2c6fd1', '#e07b39', '#1a9c95', '#d9a400', '#c2408a', '#4b9b3e', '#7a5bd3', '#8b8a84'],
  };

  // abas mostradas/ocultadas e mudança de largura pedem redesenho
  // (só as seções das abas: tooltips também usam hidden e não devem disparar redesenho)
  const obs = new MutationObserver(agenda);
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-panel]').forEach((s) => obs.observe(s, { attributes: true, attributeFilter: ['hidden'] }));
  });
  let largura = window.innerWidth;
  let tm = null;
  window.addEventListener('resize', () => {
    clearTimeout(tm);
    tm = setTimeout(() => { if (Math.abs(window.innerWidth - largura) > 4) { largura = window.innerWidth; agenda(); } }, 150);
  });
})();
