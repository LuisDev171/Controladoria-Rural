/* Controladoria Rural | dados, regras e sincronização.
   Tudo é salvo primeiro no aparelho (funciona sem internet) e sincroniza com a nuvem (Supabase) quando há login e sinal. */
var Contas = (function () {
  var K = "agro-controladoria-v1", D, CFG = window.AGRO_CONFIG || {}, DIA = 86400000;
  var CAT_D = ["Insumos", "Mão de obra", "Combustível", "Manutenção", "Energia", "Arrendamento", "Financiamento", "Frete", "Impostos e taxas", "Outros"];
  var CAT_R = ["Venda de grãos", "Venda de gado", "Leite", "Serviços", "Outros"];
  var CENTROS = ["Lavoura", "Pecuária", "Leite", "Máquinas", "Administrativo", "Geral"];
  var FORMAS = ["Pix", "Boleto", "Dinheiro", "Transferência", "Cartão", "Cheque"];
  var ROLES = { dono: "Dono", gerente: "Gerente", campo: "Campo" };
  var estado = { sync: "", msg: "", rodando: false };

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });
  }
  function novo() { return { cfg: { nome: "", saldo: 0, saldoData: "" }, lancamentos: [], outbox: [], lastSync: "", sess: null, modo: "" }; }
  function carregar() { try { var x = JSON.parse(localStorage.getItem(K)); if (x && x.cfg && Array.isArray(x.lancamentos)) { x.outbox = x.outbox || []; x.cfg.saldo = x.cfg.saldo || 0; x.cfg.saldoData = x.cfg.saldoData || ""; return x; } } catch (e) {} return novo(); }
  function salvar() { try { localStorage.setItem(K, JSON.stringify(D)); return true; } catch (e) { return false; } }
  D = carregar();

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(ts) { var d = new Date(ts); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function hoje() { return iso(Date.now()); }
  function mais(data, n) { return iso(new Date(data + "T12:00:00").getTime() + n * DIA); }
  function dias(a, b) { return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / DIA); }
  function valida(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || "") && iso(new Date(s + "T12:00:00")) === s; }
  function dataBr(s) { return valida(s) ? s.slice(8) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : ""; }
  function curta(s) { return valida(s) ? s.slice(8) + "/" + s.slice(5, 7) : ""; }
  function maisMes(data, n) { var a = parseInt(data.slice(0, 4), 10), m = parseInt(data.slice(5, 7), 10) - 1 + n, d = parseInt(data.slice(8), 10), y = a + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, ult = new Date(y, mm + 1, 0).getDate(); return y + "-" + pad(mm + 1) + "-" + pad(Math.min(d, ult)); }
  function num(v) { var t = String(v == null ? "" : v).trim(); if (t.indexOf(",") >= 0) t = t.replace(/\./g, "").replace(",", "."); else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ""); var n = parseFloat(t); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; }
  function numS(v) { var t = String(v == null ? "" : v).trim(), neg = /^-/.test(t); return (neg ? -1 : 1) * num(neg ? t.slice(1) : t); }
  function r2(v) { return Math.round(v * 100) / 100; }
  function rs(v) { return (v < 0 ? "−" : "") + "R$ " + Math.abs(r2(v)).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v) { return (Math.round(v * 10) / 10).toLocaleString("pt-BR") + "%"; }
  function mesNome(ym) { var n = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]; return n[parseInt(ym.slice(5), 10) - 1] + " de " + ym.slice(0, 4); }
  // Safra: de julho a junho. 2026-12 -> "2026/27"
  function safraDe(data) { var a = parseInt(data.slice(0, 4), 10), m = parseInt(data.slice(5, 7), 10), i = m >= 7 ? a : a - 1; return i + "/" + String(i + 1).slice(2); }
  function faixaSafra(s) { var a = parseInt(s.slice(0, 4), 10); return [a + "-07-01", (a + 1) + "-06-30"]; }
  function faixaMes(ym) { var a = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5), 10); return [ym + "-01", ym + "-" + pad(new Date(a, m, 0).getDate())]; }

  /* ---------- perfil e permissões ---------- */
  function perfil() { return D.sess && D.sess.perfil ? D.sess.perfil : { role: "dono", nome: "", propriedade_id: "local" }; }
  function role() { return perfil().role; }
  function gestao() { var r = role(); return r === "dono" || r === "gerente"; }
  function pode(acao) { if (acao === "despesa") return true; return gestao(); } // receita, ver tudo, editar, baixar, relatórios
  function propId() { return perfil().propriedade_id; }
  function nuvemConfigurada() { return !!(CFG.url && CFG.anon); }
  function logado() { return !!(D.sess && D.sess.token); }
  function modo() { return D.modo; }
  function setModo(m) { D.modo = m; salvar(); }
  function marca(tabela, id) { if (!D.outbox.some(function (o) { return o.t === tabela && o.id === id; })) D.outbox.push({ t: tabela, id: id }); }
  function agora() { return new Date().toISOString(); }

  /* ---------- lançamentos ---------- */
  function status(l) { return l.pago_em ? "pago" : (l.vencimento < hoje() ? "atrasado" : "aberto"); }
  function ordemV(a, b) { return a.vencimento !== b.vencimento ? (a.vencimento < b.vencimento ? -1 : 1) : (a.id < b.id ? -1 : 1); }
  function lanc(id) { return D.lancamentos.find(function (l) { return l.id === id; }); }
  function lista(f) {
    f = f || {}; var q = (f.q || "").trim().toLowerCase();
    return D.lancamentos.filter(function (l) {
      return !l.deleted && (!f.tipo || l.tipo === f.tipo) && (!f.centro || l.centro === f.centro) && (!f.categoria || l.categoria === f.categoria) && (!f.mes || l.vencimento.slice(0, 7) === f.mes) && (!f.status || status(l) === f.status)
        && (!q || l.descricao.toLowerCase().indexOf(q) >= 0 || (l.contraparte || "").toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) { return -ordemV(a, b); });
  }
  function meses() { var s = {}; s[hoje().slice(0, 7)] = 1; D.lancamentos.forEach(function (l) { if (!l.deleted) s[l.vencimento.slice(0, 7)] = 1; }); return Object.keys(s).sort().reverse(); }
  function safras() { var s = {}; s[safraDe(hoje())] = 1; D.lancamentos.forEach(function (l) { if (!l.deleted) s[safraDe(l.vencimento)] = 1; }); return Object.keys(s).sort().reverse(); }
  function contrapartes() { var s = {}; D.lancamentos.forEach(function (l) { if (!l.deleted && l.contraparte) s[l.contraparte] = 1; }); return Object.keys(s).sort(); }

  function dados(d) {
    var tipo = d.tipo === "receita" ? "receita" : "despesa"; return { tipo: tipo, descricao: String(d.descricao || "").trim().slice(0, 80), categoria: (tipo === "receita" ? CAT_R : CAT_D).indexOf(d.categoria) >= 0 ? d.categoria : "Outros", centro: CENTROS.indexOf(d.centro) >= 0 ? d.centro : "Geral", valor: r2(num(d.valor)), vencimento: d.vencimento, pago_em: d.pago_em || null, forma: FORMAS.indexOf(d.forma) >= 0 ? d.forma : "", contraparte: String(d.contraparte || "").trim().slice(0, 60), obs: String(d.obs || "").trim().slice(0, 200) };
  }
  function checa(x) {
    if (x.tipo === "receita" && !pode("receita")) return "Seu perfil só lança despesas.";
    if (!x.descricao) return "Digite a descrição."; if (!(x.valor > 0)) return "Digite o valor."; if (x.valor > 999999999) return "Valor grande demais.";
    if (!valida(x.vencimento)) return "Escolha o vencimento."; if (x.pago_em && !pode("baixar")) return "Seu perfil não pode marcar como pago.";
    if (x.pago_em && (!valida(x.pago_em) || x.pago_em > hoje())) return "A data do pagamento não pode ser no futuro.";
    return "";
  }
  function add(d) {
    var x = dados(d), er = checa(x); if (er) return { erro: er };
    var n = Math.round(num(d.parcelas) || 1); if (n < 1) n = 1; if (n > 60) return { erro: "No máximo 60 parcelas." }; if (n > 1 && x.pago_em) x.pago_em = null;
    var grupo = n > 1 ? uuid() : null, cada = Math.floor(x.valor / n * 100) / 100, out = [];
    for (var i = 0; i < n; i++) {
      var v = i === n - 1 ? r2(x.valor - cada * (n - 1)) : cada;
      var l = { id: uuid(), propriedade_id: propId(), tipo: x.tipo, descricao: x.descricao, categoria: x.categoria, centro: x.centro, valor: v, vencimento: i ? maisMes(x.vencimento, i) : x.vencimento, pago_em: x.pago_em, forma: x.forma, contraparte: x.contraparte, grupo: grupo, parcela_n: n > 1 ? i + 1 : 0, parcela_total: n > 1 ? n : 0, obs: x.obs, deleted: false, updated_at: agora() };
      D.lancamentos.push(l); marca("lancamentos", l.id); out.push(l);
    }
    salvar(); return { lancamentos: out };
  }
  function upd(id, d) {
    if (!pode("editar")) return { erro: "Seu perfil não pode editar lançamentos." }; var l = lanc(id); if (!l) return { erro: "Lançamento não encontrado." };
    var x = dados(d); x.tipo = l.tipo; x.categoria = (l.tipo === "receita" ? CAT_R : CAT_D).indexOf(d.categoria) >= 0 ? d.categoria : "Outros"; var er = checa(x); if (er) return { erro: er };
    l.descricao = x.descricao; l.categoria = x.categoria; l.centro = x.centro; l.valor = x.valor; l.vencimento = x.vencimento; l.pago_em = x.pago_em; l.forma = x.forma; l.contraparte = x.contraparte; l.obs = x.obs; l.updated_at = agora(); marca("lancamentos", id); salvar(); return { ok: true };
  }
  function baixar(id, data, forma) {
    if (!pode("baixar")) return { erro: "Seu perfil não pode dar baixa." }; var l = lanc(id); if (!l) return { erro: "Lançamento não encontrado." };
    data = data || hoje(); if (!valida(data) || data > hoje()) return { erro: "A data não pode ser no futuro." };
    l.pago_em = data; if (forma && FORMAS.indexOf(forma) >= 0) l.forma = forma; l.updated_at = agora(); marca("lancamentos", id); salvar(); return { ok: true };
  }
  function desfazer(id) { if (!pode("baixar")) return false; var l = lanc(id); if (!l) return false; l.pago_em = null; l.updated_at = agora(); marca("lancamentos", id); salvar(); return true; }
  function del(id, grupoAberto) {
    if (!pode("editar")) return 0; var l = lanc(id); if (!l) return 0;
    var alvo = grupoAberto && l.grupo ? D.lancamentos.filter(function (x) { return !x.deleted && x.grupo === l.grupo && !x.pago_em; }) : [l], n = 0;
    alvo.forEach(function (x) { x.deleted = true; x.updated_at = agora(); marca("lancamentos", x.id); n++; }); salvar(); return n;
  }
  function setSaldo(valor, data) {
    if (!pode("editar")) return { erro: "Só dono ou gerente altera o saldo." }; var v = numS(valor); if (data && (!valida(data) || data > hoje())) return { erro: "Data inválida." };
    D.cfg.saldo = r2(v); D.cfg.saldoData = data || hoje(); D.cfg.saldoPend = true; salvar(); return { ok: true };
  }

  /* ---------- resultados ---------- */
  function soma(a) { return r2(a.reduce(function (s, l) { return s + l.valor; }, 0)); }
  function resumo(de, ate) {
    var L = D.lancamentos.filter(function (l) { return !l.deleted; }), noPer = L.filter(function (l) { return l.vencimento >= de && l.vencimento <= ate; });
    var rec = soma(noPer.filter(function (l) { return l.tipo === "receita"; })), des = soma(noPer.filter(function (l) { return l.tipo === "despesa"; }));
    var recebido = soma(L.filter(function (l) { return l.tipo === "receita" && l.pago_em && l.pago_em >= de && l.pago_em <= ate; })), pago = soma(L.filter(function (l) { return l.tipo === "despesa" && l.pago_em && l.pago_em >= de && l.pago_em <= ate; }));
    var por = {}; noPer.forEach(function (l) { var c = por[l.centro] = por[l.centro] || { centro: l.centro, receita: 0, despesa: 0 }; c[l.tipo] += l.valor; });
    var centros = Object.keys(por).map(function (k) { var c = por[k]; return { centro: k, receita: r2(c.receita), despesa: r2(c.despesa), resultado: r2(c.receita - c.despesa) }; }).sort(function (a, b) { return b.resultado - a.resultado; });
    var pc = {}; noPer.filter(function (l) { return l.tipo === "despesa"; }).forEach(function (l) { pc[l.categoria] = (pc[l.categoria] || 0) + l.valor; });
    var cats = Object.keys(pc).map(function (k) { return { categoria: k, v: r2(pc[k]) }; }).sort(function (a, b) { return b.v - a.v; });
    return { receita: rec, despesa: des, resultado: r2(rec - des), margem: rec > 0 ? (rec - des) / rec * 100 : null, recebido: recebido, pago: pago, centros: centros, cats: cats, n: noPer.length };
  }
  function abertas() {
    var h = hoje(), L = D.lancamentos.filter(function (l) { return !l.deleted && !l.pago_em; }).sort(ordemV), pagar = 0, receber = 0, atrasadas = [], semana = [], mes = [], depois = [];
    L.forEach(function (l) { if (l.tipo === "despesa") pagar += l.valor; else receber += l.valor; var d = dias(h, l.vencimento); if (d < 0) atrasadas.push(l); else if (d <= 7) semana.push(l); else if (d <= 30) mes.push(l); else depois.push(l); });
    return { pagar: r2(pagar), receber: r2(receber), atrasadas: atrasadas, semana: semana, mes: mes, depois: depois, nAtrasadas: atrasadas.length };
  }
  function saldoAtual() {
    var base = D.cfg.saldo || 0, de = D.cfg.saldoData || "0000-00-00", s = base;
    D.lancamentos.forEach(function (l) { if (!l.deleted && l.pago_em && l.pago_em > de) s += l.tipo === "receita" ? l.valor : -l.valor; });
    return r2(s);
  }
  function fluxo() {
    var h = hoje(), saldo = saldoAtual(), faixas = [["Vencidas", -99999, -1], ["Até 7 dias", 0, 7], ["8 a 30 dias", 8, 30], ["31 a 60 dias", 31, 60], ["61 a 90 dias", 61, 90]], acum = saldo, neg = null, out = [];
    faixas.forEach(function (f) {
      var L = D.lancamentos.filter(function (l) { if (l.deleted || l.pago_em) return false; var d = dias(h, l.vencimento); return d >= f[1] && d <= f[2]; });
      var e = soma(L.filter(function (l) { return l.tipo === "receita"; })), s = soma(L.filter(function (l) { return l.tipo === "despesa"; })); acum = r2(acum + e - s);
      if (acum < 0 && !neg) neg = f[0]; out.push({ faixa: f[0], entra: e, sai: s, saldo: acum });
    });
    return { saldoHoje: saldo, faixas: out, negativoEm: neg, configurado: !!D.cfg.saldoData };
  }
  function alertas() { var a = abertas(), f = fluxo(); return { atrasadas: a.nAtrasadas, caixa: f.configurado ? f.negativoEm : null, total: a.nAtrasadas + (f.configurado && f.negativoEm ? 1 : 0) }; }

  function planilha(L) { return "\ufeff" + L.map(function (r) { return r.map(function (c) { c = String(c); if (/^[=+\-@]/.test(c)) c = "'" + c; return '"' + c.replace(/"/g, '""') + '"'; }).join(";"); }).join("\r\n"); }
  function csv(f) {
    var L = [["Vencimento", "Tipo", "Descrição", "Categoria", "Centro", "Valor (R$)", "Situação", "Pago em", "Forma", "Fornecedor/Cliente", "Parcela", "Observação"]], st = { pago: "Pago", atrasado: "Atrasado", aberto: "Em aberto" };
    lista(f).slice().reverse().forEach(function (l) { L.push([dataBr(l.vencimento), l.tipo === "receita" ? "Receita" : "Despesa", l.descricao, l.categoria, l.centro, String(l.valor).replace(".", ","), st[status(l)], dataBr(l.pago_em), l.forma, l.contraparte, l.parcela_total ? l.parcela_n + "/" + l.parcela_total : "", l.obs]); });
    return planilha(L);
  }

  /* ---------- nuvem ---------- */
  function ping(m) { estado.msg = m; if (Contas.onEstado) Contas.onEstado(); }
  function http(met, caminho, corpo, extra, semAuth) {
    var h = { "apikey": CFG.anon, "Content-Type": "application/json" };
    if (!semAuth && D.sess) h.Authorization = "Bearer " + D.sess.token;
    Object.keys(extra || {}).forEach(function (k) { h[k] = extra[k]; });
    return fetch(CFG.url.replace(/\/$/, "") + caminho, { method: met, headers: h, body: corpo ? JSON.stringify(corpo) : undefined }).then(function (r) {
      return r.text().then(function (tx) { var j = null; try { j = tx ? JSON.parse(tx) : null; } catch (e) {} if (!r.ok) { var er = new Error((j && (j.msg || j.message || j.error_description || j.error)) || ("Erro " + r.status)); er.status = r.status; throw er; } return j; });
    });
  }
  function comRenovacao(f) {
    return f().catch(function (e) {
      if (e.status === 401 && D.sess && D.sess.refresh) return renovar().then(f);
      throw e;
    });
  }
  function renovar() {
    return http("POST", "/auth/v1/token?grant_type=refresh_token", { refresh_token: D.sess.refresh }, null, true).then(function (j) { D.sess.token = j.access_token; D.sess.refresh = j.refresh_token || D.sess.refresh; salvar(); }).catch(function (e) { D.sess = null; salvar(); throw e; });
  }
  function carregarPerfil() {
    return http("GET", "/rest/v1/perfis?id=eq." + encodeURIComponent(D.sess.user.id) + "&select=nome,role,propriedade_id").then(function (l) {
      if (!l || !l[0]) throw new Error("Seu usuário ainda não está ligado a uma propriedade.");
      D.sess.perfil = l[0]; salvar();
      return http("GET", "/rest/v1/propriedades?id=eq." + l[0].propriedade_id + "&select=nome,saldo_inicial,saldo_data").then(function (p) { if (p && p[0]) { D.cfg.nome = p[0].nome; if (p[0].saldo_data) { D.cfg.saldo = Number(p[0].saldo_inicial); D.cfg.saldoData = p[0].saldo_data; } salvar(); } });
    });
  }
  function entrar(email, senha) {
    if (!nuvemConfigurada()) return Promise.reject(new Error("A nuvem ainda não foi configurada."));
    return http("POST", "/auth/v1/token?grant_type=password", { email: email, password: senha }, null, true).then(function (j) {
      D.sess = { token: j.access_token, refresh: j.refresh_token, user: { id: j.user.id, email: j.user.email } }; D.modo = "nuvem"; salvar();
      return carregarPerfil();
    }).then(function () { return sincronizar(); });
  }
  function criarConta(email, senha, nome) {
    if (!nuvemConfigurada()) return Promise.reject(new Error("A nuvem ainda não foi configurada."));
    return http("POST", "/auth/v1/signup", { email: email, password: senha, data: { nome: nome || "" } }, null, true).then(function (j) {
      if (!j || !j.access_token) throw new Error("Conta criada. Confirme o e-mail e depois entre.");
      D.sess = { token: j.access_token, refresh: j.refresh_token, user: { id: j.user.id, email: j.user.email } }; D.modo = "nuvem"; salvar();
      return carregarPerfil();
    }).then(function () { return sincronizar(); });
  }
  function sair() { D.sess = null; D.modo = ""; D.lastSync = ""; D.outbox = []; D.lancamentos = []; salvar(); }
  function pendentes() { return D.outbox.length; }

  function empurrar(tabela) {
    var ids = D.outbox.filter(function (o) { return o.t === tabela; }).map(function (o) { return o.id; });
    if (!ids.length) return Promise.resolve();
    var lista = D[tabela].filter(function (r) { return ids.indexOf(r.id) >= 0; });
    var feitos = [];
    function lote(i) {
      if (i >= lista.length) return Promise.resolve();
      var parte = lista.slice(i, i + 50);
      return comRenovacao(function () { return http("POST", "/rest/v1/" + tabela + "?on_conflict=id", parte.map(function (r) { var c = {}; Object.keys(r).forEach(function (k) { if (k !== "updated_at") c[k] = r[k]; }); return c; }), { Prefer: "resolution=merge-duplicates,return=minimal" }); })
        .then(function () { parte.forEach(function (r) { feitos.push(r.id); }); return lote(i + 50); });
    }
    return lote(0).then(function () { D.outbox = D.outbox.filter(function (o) { return !(o.t === tabela && feitos.indexOf(o.id) >= 0); }); salvar(); });
  }
  function puxar(tabela) {
    var q = "/rest/v1/" + tabela + "?select=*&order=updated_at.asc&limit=1000" + (D.lastSync ? "&updated_at=gt." + encodeURIComponent(D.lastSync) : "");
    return comRenovacao(function () { return http("GET", q); }).then(function (linhas) {
      var maior = D.lastSync;
      (linhas || []).forEach(function (r) {
        if (r.updated_at > maior) maior = r.updated_at;
        if (D.outbox.some(function (o) { return o.t === tabela && o.id === r.id; })) return;
        r.valor = Number(r.valor); r.parcela_n = Number(r.parcela_n); r.parcela_total = Number(r.parcela_total);
        var i = D[tabela].findIndex(function (x) { return x.id === r.id; });
        if (i >= 0) D[tabela][i] = r; else D[tabela].push(r);
      });
      return { maior: maior, n: (linhas || []).length };
    });
  }
  function sincronizar() {
    if (!nuvemConfigurada() || !logado() || estado.rodando) return Promise.resolve(false);
    if (typeof navigator !== "undefined" && navigator.onLine === false) { estado.sync = "offline"; ping("Sem internet. Os dados ficam salvos neste aparelho."); return Promise.resolve(false); }
    estado.rodando = true; estado.sync = "sincronizando"; ping("Sincronizando...");
    return empurrar("lancamentos").then(function () { return enviaSaldo(); }).then(function () { return puxar("lancamentos"); }).then(function (a) { if (a.maior > D.lastSync) D.lastSync = a.maior; salvar(); })
      .then(function () { estado.sync = "ok"; estado.rodando = false; ping("Sincronizado"); return true; })
      .catch(function (e) { estado.rodando = false; estado.sync = "erro"; ping(e.status === 401 ? "Sessão expirada. Entre de novo." : "Não sincronizou: " + e.message); return false; });
  }
  /* o saldo inicial fica na propriedade; só o dono grava */
  function enviaSaldo() {
    if (!D.cfg.saldoPend || role() !== "dono") return Promise.resolve();
    return comRenovacao(function () { return http("PATCH", "/rest/v1/propriedades?id=eq." + perfil().propriedade_id, { saldo_inicial: D.cfg.saldo, saldo_data: D.cfg.saldoData }, { Prefer: "return=minimal" }); }).then(function () { D.cfg.saldoPend = false; salvar(); });
  }

  /* ---------- exemplos (só modo local) ---------- */
  function demo() {
    var h = hoje(); function dd(n) { return mais(h, n); }
    function L(t, desc, cat, centro, v, venc, pago, contra, forma) { var r = add({ tipo: t, descricao: desc, categoria: cat, centro: centro, valor: v, vencimento: venc, pago_em: pago, contraparte: contra, forma: forma }); return r; }
    D.cfg.saldo = 38500; D.cfg.saldoData = dd(-45); D.cfg.saldoPend = true;
    L("receita", "Venda de soja - 1.800 sc", "Venda de grãos", "Lavoura", 241200, dd(-20), dd(-18), "Cooperativa Vale", "Transferência");
    L("receita", "Venda de 12 bois", "Venda de gado", "Pecuária", 62400, dd(-6), dd(-6), "Frigorífico Vale", "Transferência");
    L("receita", "Leite - quinzena", "Leite", "Leite", 9800, dd(-3), dd(-3), "Laticínio Serra", "Pix");
    L("receita", "Venda de milho - 900 sc", "Venda de grãos", "Lavoura", 58500, dd(12), null, "Cooperativa Vale", "Transferência");
    L("receita", "Leite - quinzena", "Leite", "Leite", 10300, dd(12), null, "Laticínio Serra", "Pix");
    L("despesa", "Adubo MAP e ureia", "Insumos", "Lavoura", 78500, dd(-40), dd(-38), "Agro Sul", "Boleto");
    L("despesa", "Sementes de soja", "Insumos", "Lavoura", 36000, dd(-35), dd(-35), "Sementes Vale", "Pix");
    L("despesa", "Defensivos", "Insumos", "Lavoura", 41200, dd(-14), dd(-12), "Casa do Produtor", "Boleto");
    L("despesa", "Diesel", "Combustível", "Máquinas", 18900, dd(-9), dd(-9), "Posto Rural", "Pix");
    L("despesa", "Salários e diárias", "Mão de obra", "Geral", 21600, dd(-5), dd(-5), "Equipe", "Pix");
    L("despesa", "Conta de energia", "Energia", "Administrativo", 3400, dd(-4), null, "CPFL", "Boleto");
    L("despesa", "Peças da colheitadeira", "Manutenção", "Máquinas", 12800, dd(-2), null, "Mecânica do Zé", "Boleto");
    L("despesa", "Ração e sal mineral", "Insumos", "Pecuária", 15400, dd(6), null, "Agro Sul", "Boleto");
    L("despesa", "Arrendamento da área", "Arrendamento", "Lavoura", 27000, dd(20), null, "Sr. Almeida", "Transferência");
    add({ tipo: "despesa", descricao: "Financiamento do trator", categoria: "Financiamento", centro: "Máquinas", valor: 54000, vencimento: dd(9), contraparte: "Banco Rural", forma: "Boleto", parcelas: 6 });
    L("despesa", "Salários e diárias", "Mão de obra", "Geral", 21600, dd(25), null, "Equipe", "Pix");
    L("despesa", "Compra de insumos da próxima safra", "Insumos", "Lavoura", 130000, dd(45), null, "Agro Sul", "Boleto");
    L("receita", "Venda de milho safrinha - 1.500 sc", "Venda de grãos", "Lavoura", 150000, dd(80), null, "Cooperativa Vale", "Transferência");
    L("despesa", "Impostos (ITR e taxas)", "Impostos e taxas", "Administrativo", 6200, dd(40), null, "Receita", "Boleto");
    D.cfg.nome = D.cfg.nome || "Fazenda Santa Luzia"; salvar();
  }
  function limparTudo() { D = novo(); salvar(); }

  return { CAT_D: CAT_D, CAT_R: CAT_R, CENTROS: CENTROS, FORMAS: FORMAS, ROLES: ROLES, esc: esc, hoje: hoje, valida: valida, dataBr: dataBr, curta: curta, num: num, rs: rs, pct: pct, mesNome: mesNome, mais: mais, dias: dias, safraDe: safraDe, faixaSafra: faixaSafra, faixaMes: faixaMes,
    D: function () { return D; }, salvar: salvar, estado: estado, perfil: perfil, role: role, pode: pode, nuvemConfigurada: nuvemConfigurada, logado: logado, modo: modo, setModo: setModo,
    lanc: lanc, lista: lista, status: status, meses: meses, safras: safras, contrapartes: contrapartes, add: add, upd: upd, baixar: baixar, desfazer: desfazer, del: del, setSaldo: setSaldo,
    resumo: resumo, abertas: abertas, saldoAtual: saldoAtual, fluxo: fluxo, alertas: alertas, csv: csv,
    entrar: entrar, criarConta: criarConta, sair: sair, sincronizar: sincronizar, pendentes: pendentes, demo: demo, limparTudo: limparTudo, onEstado: null,
    exportar: function () { return JSON.stringify({ cfg: D.cfg, lancamentos: D.lancamentos }); },
    importar: function (t) { var x = JSON.parse(t); if (!x || !Array.isArray(x.lancamentos)) throw new Error("arquivo inválido"); D.lancamentos = x.lancamentos; D.cfg = x.cfg || D.cfg; D.outbox = []; D.lancamentos.forEach(function (r) { marca("lancamentos", r.id); }); salvar(); } };
})();
