(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = Contas.esc, rs = Contas.rs, app = $("#app");
  var S = { tab: "contas", lid: null, form: null, fTipo: "", fCentro: "", fMes: "", fSit: "", q: "", modoPer: "safra", safra: Contas.safraDe(Contas.hoje()), mes: Contas.hoje().slice(0, 7), baixa: false, toastT: null, syncT: null, auth: "entrar" };
  var ST = { pago: ["Pago", "ok"], atrasado: ["Atrasado", "red"], aberto: ["Em aberto", "amb"] };

  function toast(m) { var t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(S.toastT); S.toastT = setTimeout(function () { t.hidden = true; }, 3500); }
  function marca(tab) { $$("#abas button").forEach(function (b) { if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }); }
  function ir(tab) { S.tab = tab; S.lid = S.form = null; S.baixa = false; marca(tab); pinta(); window.scrollTo(0, 0); }
  function precisaLogin() { return Contas.nuvemConfigurada() && !Contas.logado() && Contas.modo() !== "local"; }
  function bloqueio(t) { app.innerHTML = '<div class="topo2"><h1>' + t + '</h1></div><div class="vazio"><b>Só para dono e gerente</b><p>Seu perfil lança despesas. Os totais e as contas ficam com a gestão.</p></div>'; }

  function pinta() {
    $("#negocio").textContent = Contas.D().cfg.nome || (Contas.logado() ? "" : "Neste aparelho");
    $("#abas").classList.toggle("sem", precisaLogin());
    var n = Contas.pode("editar") ? Contas.alertas().total : 0, b = $("#abas [data-tab=contas]"); b.textContent = n ? "Contas (" + n + ")" : "Contas";
    chip();
    if (precisaLogin()) return telaLogin();
    if (S.form) return formLanc();
    if (S.lid) return telaLanc(Contas.lanc(S.lid));
    ({ contas: telaContas, lancamentos: telaLista, resultado: telaResultado, ajustes: telaAjustes })[S.tab]();
  }
  function chip() {
    var b = $("#sync"), e = Contas.estado;
    if (!Contas.logado()) { b.hidden = true; return; }
    var n = Contas.pendentes(), txt = e.sync === "sincronizando" ? "Sincronizando" : e.sync === "offline" ? "Sem internet" + (n ? " · " + n + " a enviar" : "") : e.sync === "erro" ? "Erro ao sincronizar" : n ? n + " a enviar" : "Sincronizado";
    b.hidden = false; b.className = "sync " + (e.sync || (n ? "offline" : "ok")); b.textContent = txt; b.title = e.msg || "";
  }
  Contas.onEstado = function () { chip(); if (!precisaLogin() && !S.form && !$("#app input:focus,#app select:focus,#app textarea:focus")) pinta(); };
  function agendaSync() { clearTimeout(S.syncT); if (Contas.logado()) S.syncT = setTimeout(function () { Contas.sincronizar(); }, 600); }

  /* ---------- login ---------- */
  function telaLogin() {
    var cria = S.auth === "criar";
    app.innerHTML = '<section class="bloco login"><h1>' + (cria ? "Criar conta da fazenda" : "Entrar") + '</h1><p class="sub">' + (cria ? "A primeira conta vira Dono e cria a propriedade. Funcionários são convidados depois." : "Use o e-mail e a senha que o dono cadastrou para você.") + '</p><p class="erro" id="erro" role="alert"></p>' +
      (cria ? '<label>Seu nome<input id="l-nome" autocomplete="name"></label>' : "") +
      '<label>E-mail<input id="l-email" type="email" autocomplete="username" inputmode="email"></label><label>Senha<input id="l-senha" type="password" autocomplete="' + (cria ? "new-password" : "current-password") + '"></label>' +
      '<button type="button" class="btn primary block" data-entrar>' + (cria ? "Criar conta" : "Entrar") + '</button><button type="button" class="btn leve block" data-troca>' + (cria ? "Já tenho conta" : "Primeira vez? Criar conta") + '</button><button type="button" class="btn leve block" data-local>Usar só neste aparelho</button><p class="dica">No modo "só neste aparelho" os dados não vão para a nuvem e não aparecem em outros celulares.</p></section>';
  }
  function fazLogin() {
    var em = $("#l-email").value.trim(), se = $("#l-senha").value, er = $("#erro"); er.textContent = "";
    if (!/^\S+@\S+\.\S+$/.test(em)) { er.textContent = "Digite um e-mail válido."; return; } if (se.length < 6) { er.textContent = "A senha precisa de pelo menos 6 caracteres."; return; }
    var b = $("[data-entrar]"); b.disabled = true; b.textContent = "Aguarde...";
    var p = S.auth === "criar" ? Contas.criarConta(em, se, ($("#l-nome") || {}).value) : Contas.entrar(em, se);
    p.then(function () { S.tab = Contas.pode("editar") ? "contas" : "lancamentos"; marca(S.tab); pinta(); toast("Pronto, você está dentro."); }).catch(function (e) { er.textContent = e.message === "Invalid login credentials" ? "E-mail ou senha incorretos." : e.message; b.disabled = false; b.textContent = S.auth === "criar" ? "Criar conta" : "Entrar"; });
  }

  /* ---------- listas ---------- */
  function linha(l, botao) {
    var st = Contas.status(l), rec = l.tipo === "receita";
    var bt = botao && !l.pago_em && Contas.pode("baixar") ? '<button type="button" class="mini" data-pagar="' + l.id + '" aria-label="' + (rec ? "Receber " : "Pagar ") + esc(l.descricao) + '">' + (rec ? "Receber" : "Pagar") + '</button>' : "";
    return '<div class="row"><button type="button" class="item" data-lanc="' + l.id + '"><span class="tx"><b>' + esc(l.descricao) + (l.parcela_total ? " (" + l.parcela_n + "/" + l.parcela_total + ")" : "") + '</b><small>' + Contas.curta(l.vencimento) + (l.contraparte ? " · " + esc(l.contraparte) : "") + " · " + esc(l.centro) + '</small></span><span class="tx" style="flex:none;text-align:right"><b class="' + (rec ? "pos" : "") + '">' + (rec ? "+" : "−") + rs(l.valor).replace("R$ ", "") + '</b>' + (botao ? "" : '<span class="tag ' + ST[st][1] + '">' + ST[st][0] + '</span>') + '</span></button>' + bt + '</div>';
  }
  function telaContas() {
    if (!Contas.pode("editar")) return bloqueio("Contas");
    var a = Contas.abertas(), f = Contas.fluxo(), vazio = !Contas.D().lancamentos.length;
    var bloco = function (t, l, cls) { return l.length ? '<h2 class="sec ' + (cls || "") + '">' + t + '</h2>' + l.map(function (x) { return linha(x, true); }).join("") : ""; };
    app.innerHTML = '<section class="cards"><div class="num ' + (a.pagar ? "bad" : "") + '"><b>' + rs(a.pagar) + '</b><span>a pagar</span></div><div class="num ok"><b>' + rs(a.receber) + '</b><span>a receber</span></div><div class="num ' + (f.configurado && f.saldoHoje < 0 ? "bad" : "") + '"><b>' + (f.configurado ? rs(f.saldoHoje) : "—") + '</b><span>' + (f.configurado ? "caixa estimado hoje" : "informe o saldo em Resultado") + '</span></div></section>' +
      '<div class="topo2"><h1>Contas</h1><button type="button" class="btn primary" data-novo>Novo lançamento</button></div>' +
      (f.configurado && f.negativoEm ? '<div class="faixa">Atenção: o caixa projetado fica negativo em "' + esc(f.negativoEm) + '". Veja em Resultado.</div>' : "") +
      (vazio ? '<div class="vazio"><b>Lance a primeira conta</b><p>Anote o que você tem a pagar e a receber, com vencimento. O app mostra o que vence e o caixa dos próximos 90 dias.</p><div class="bt" style="justify-content:center"><button type="button" class="btn primary" data-novo>Novo lançamento</button>' + (Contas.logado() ? "" : '<button type="button" class="btn" data-demo>Ver com exemplos</button>') + '</div></div>' :
        bloco("Atrasadas", a.atrasadas, "bad") + bloco("Próximos 7 dias", a.semana) + bloco("Próximos 30 dias", a.mes) + bloco("Depois", a.depois.slice(0, 15)) + (!a.nAtrasadas && !a.semana.length && !a.mes.length && !a.depois.length ? '<div class="vazio"><b>Tudo em dia</b><p>Nenhuma conta em aberto.</p></div>' : ""));
  }
  function listaLanc() {
    var l = Contas.lista({ tipo: S.fTipo, centro: S.fCentro, mes: S.fMes, status: S.fSit, q: S.q }).slice(0, 120);
    return l.length ? l.map(function (x) { return linha(x, false); }).join("") : '<div class="vazio"><p>Nenhum lançamento encontrado.</p></div>';
  }
  function telaLista() {
    var g = Contas.pode("editar");
    app.innerHTML = '<div class="topo2"><h1>Lançamentos</h1><button type="button" class="btn primary" data-novo>' + (g ? "Novo" : "Lançar despesa") + '</button></div>' +
      (g ? '<div class="filtros"><label>Tipo<select id="ft"><option value="">Todos</option><option value="receita"' + (S.fTipo === "receita" ? " selected" : "") + '>Receitas</option><option value="despesa"' + (S.fTipo === "despesa" ? " selected" : "") + '>Despesas</option></select></label><label>Situação<select id="fs"><option value="">Todas</option><option value="aberto"' + (S.fSit === "aberto" ? " selected" : "") + '>Em aberto</option><option value="atrasado"' + (S.fSit === "atrasado" ? " selected" : "") + '>Atrasadas</option><option value="pago"' + (S.fSit === "pago" ? " selected" : "") + '>Pagas</option></select></label><label>Centro<select id="fc"><option value="">Todos</option>' + Contas.CENTROS.map(function (c) { return '<option' + (S.fCentro === c ? " selected" : "") + '>' + c + '</option>'; }).join("") + '</select></label><label>Mês<select id="fm"><option value="">Todos</option>' + Contas.meses().map(function (m) { return '<option value="' + m + '"' + (S.fMes === m ? " selected" : "") + '>' + Contas.mesNome(m) + '</option>'; }).join("") + '</select></label></div>' : '<p class="dica" style="margin:0 0 10px">Você vê só as despesas que lançou.</p>') +
      '<div class="busca2"><input id="busca" type="search" placeholder="Buscar descrição, fornecedor ou cliente" value="' + esc(S.q) + '" aria-label="Buscar"></div><div id="lista">' + listaLanc() + '</div>';
  }
  function telaLanc(l) {
    if (!l || l.deleted) { S.lid = null; return pinta(); }
    var st = Contas.status(l), rec = l.tipo === "receita", g = Contas.pode("baixar");
    app.innerHTML = '<div class="bar"><button type="button" class="btn" data-voltar>← Voltar</button></div><section class="bloco cab"><div class="topo2"><h1>' + esc(l.descricao) + '</h1><span class="tag ' + ST[st][1] + '">' + ST[st][0] + '</span></div><p class="big ' + (rec ? "pos" : "") + '">' + (rec ? "+" : "−") + rs(l.valor) + '</p>' +
      '<p>' + (rec ? "Receita" : "Despesa") + " · " + esc(l.categoria) + " · " + esc(l.centro) + '</p><p>Vencimento: <b>' + Contas.dataBr(l.vencimento) + '</b>' + (l.pago_em ? " · " + (rec ? "recebido" : "pago") + " em <b>" + Contas.dataBr(l.pago_em) + "</b>" + (l.forma ? " (" + esc(l.forma) + ")" : "") : "") + '</p>' + (l.contraparte ? '<p>' + (rec ? "Cliente" : "Fornecedor") + ': ' + esc(l.contraparte) + '</p>' : "") + (l.parcela_total ? '<p>Parcela ' + l.parcela_n + ' de ' + l.parcela_total + '</p>' : "") + (l.obs ? '<p>' + esc(l.obs) + '</p>' : "") +
      (g ? '<button type="button" class="btn leve" style="margin-top:10px" data-editar>Editar lançamento</button>' : "") + '</section>' +
      (g && !l.pago_em ? (S.baixa ? '<div class="baixa"><label>Data do ' + (rec ? "recebimento" : "pagamento") + '<input id="b-data" type="date" value="' + Contas.hoje() + '" max="' + Contas.hoje() + '"></label><label>Forma<select id="b-forma"><option value="">Não informar</option>' + Contas.FORMAS.map(function (f) { return '<option' + (l.forma === f ? " selected" : "") + '>' + f + '</option>'; }).join("") + '</select></label><p class="erro" id="erro" role="alert"></p><button type="button" class="btn primary block" data-confbaixa>Confirmar ' + (rec ? "recebimento" : "pagamento") + '</button></div>' : '<div class="acoes"><button type="button" class="btn primary" data-baixa>' + (rec ? "Marcar como recebido" : "Marcar como pago") + '</button></div>') : "") +
      (g && l.pago_em ? '<div class="acoes"><button type="button" class="btn leve" data-desfazer>Desfazer ' + (rec ? "recebimento" : "pagamento") + '</button></div>' : "") +
      (g ? '<div class="acoes" style="margin-top:12px"><button type="button" class="btn leve perigo" data-del>Excluir lançamento</button>' + (l.parcela_total ? '<button type="button" class="btn leve perigo" data-delgrupo>Excluir todas as parcelas em aberto</button>' : "") + '</div>' : "");
  }
  function formLanc() {
    var f = S.form, l = f.id ? Contas.lanc(f.id) : null, g = Contas.pode("receita"), tipo = l ? l.tipo : (f.tipo || "despesa"), cats = tipo === "receita" ? Contas.CAT_R : Contas.CAT_D;
    app.innerHTML = '<div class="bar"><button type="button" class="btn" data-cancelar>← Voltar</button></div><section class="bloco"><h1 style="margin-bottom:12px">' + (l ? "Editar lançamento" : "Novo lançamento") + '</h1><p class="erro" id="erro" role="alert"></p>' +
      (!l && g ? '<div class="seg"><button type="button" data-tipo="despesa" aria-pressed="' + (tipo === "despesa") + '">Despesa</button><button type="button" data-tipo="receita" aria-pressed="' + (tipo === "receita") + '">Receita</button></div>' : "") +
      '<label>Descrição<input id="l-desc" maxlength="80" value="' + esc(l ? l.descricao : (f.descricao || "")) + '" placeholder="' + (tipo === "receita" ? "Venda de soja" : "Adubo, diesel, salário...") + '"></label>' +
      '<div class="dupla"><label>Valor (R$)<input id="l-valor" inputmode="decimal" value="' + esc(l ? String(l.valor).replace(".", ",") : "") + '"></label><label>Vencimento<input id="l-venc" type="date" value="' + esc(l ? l.vencimento : Contas.hoje()) + '"></label></div>' +
      (l ? "" : '<label>Parcelas (mensais)<input id="l-parc" inputmode="numeric" value="1"></label>') +
      '<div class="dupla"><label>Categoria<select id="l-cat">' + cats.map(function (c) { return '<option' + (l && l.categoria === c ? " selected" : "") + '>' + esc(c) + '</option>'; }).join("") + '</select></label><label>Centro de custo<select id="l-centro">' + Contas.CENTROS.map(function (c) { return '<option' + ((l ? l.centro : "Geral") === c ? " selected" : "") + '>' + c + '</option>'; }).join("") + '</select></label></div>' +
      '<label>' + (tipo === "receita" ? "Cliente" : "Fornecedor") + '<input id="l-contra" maxlength="60" list="dl-contra" value="' + esc(l ? l.contraparte : "") + '"></label><label>Forma de pagamento<select id="l-forma"><option value="">Não informar</option>' + Contas.FORMAS.map(function (x) { return '<option' + (l && l.forma === x ? " selected" : "") + '>' + x + '</option>'; }).join("") + '</select></label>' +
      (Contas.pode("baixar") ? '<label class="chkl"><input type="checkbox" id="l-pago"' + (l && l.pago_em ? " checked" : "") + '> Já foi ' + (tipo === "receita" ? "recebido" : "pago") + '</label><label>Data do ' + (tipo === "receita" ? "recebimento" : "pagamento") + '<input id="l-pagoem" type="date" value="' + esc(l && l.pago_em ? l.pago_em : Contas.hoje()) + '" max="' + Contas.hoje() + '"></label>' : "") +
      '<label>Observação<textarea id="l-obs" rows="2" maxlength="200">' + esc(l ? l.obs : "") + '</textarea></label><button type="button" class="btn primary block" data-salvar>Salvar lançamento</button></section><datalist id="dl-contra">' + Contas.contrapartes().map(function (x) { return '<option value="' + esc(x) + '">'; }).join("") + '</datalist>';
  }
  function lerForm(tipo) {
    var g = function (i) { return ($(i) || {}).value; }, pago = $("#l-pago") && $("#l-pago").checked;
    return { tipo: tipo, descricao: g("#l-desc"), valor: g("#l-valor"), vencimento: g("#l-venc"), parcelas: g("#l-parc"), categoria: g("#l-cat"), centro: g("#l-centro"), contraparte: g("#l-contra"), forma: g("#l-forma"), pago_em: pago ? g("#l-pagoem") : null, obs: g("#l-obs") };
  }

  /* ---------- Resultado ---------- */
  function telaResultado() {
    if (!Contas.pode("editar")) return bloqueio("Resultado");
    var faixa = S.modoPer === "safra" ? Contas.faixaSafra(S.safra) : Contas.faixaMes(S.mes), r = Contas.resumo(faixa[0], faixa[1]), f = Contas.fluxo(), mxC = Math.max.apply(null, [1].concat(r.centros.map(function (c) { return Math.max(c.receita, c.despesa); }))), mxK = r.cats.length ? r.cats[0].v : 1;
    app.innerHTML = '<div class="topo2"><h1>Resultado</h1></div><div class="seg"><button type="button" data-modoper="safra" aria-pressed="' + (S.modoPer === "safra") + '">Por safra</button><button type="button" data-modoper="mes" aria-pressed="' + (S.modoPer === "mes") + '">Por mês</button></div>' +
      '<label>' + (S.modoPer === "safra" ? "Safra (julho a junho)" : "Mês") + '<select id="fp">' + (S.modoPer === "safra" ? Contas.safras().map(function (s) { return '<option' + (s === S.safra ? " selected" : "") + '>' + esc(s) + '</option>'; }) : Contas.meses().map(function (m) { return '<option value="' + m + '"' + (m === S.mes ? " selected" : "") + '>' + Contas.mesNome(m) + '</option>'; })).join("") + '</select></label>' +
      '<section class="cards"><div class="num ok"><b>' + rs(r.receita) + '</b><span>receitas</span></div><div class="num bad"><b>' + rs(r.despesa) + '</b><span>despesas</span></div><div class="num ' + (r.resultado < 0 ? "bad" : "ok") + '"><b>' + rs(r.resultado) + '</b><span>resultado' + (r.margem != null ? " · margem " + Contas.pct(r.margem) : "") + '</span></div></section>' +
      '<section class="bloco"><h2>Previsto e realizado</h2><div class="lin" style="border:0;padding-top:0"><span>Receitas previstas</span><b>' + rs(r.receita) + '</b></div><div class="lin"><span>Já recebido no período</span><b>' + rs(r.recebido) + '</b></div><div class="lin"><span>Despesas previstas</span><b>' + rs(r.despesa) + '</b></div><div class="lin"><span>Já pago no período</span><b>' + rs(r.pago) + '</b></div><p class="dica">Previsto = pelo vencimento. Realizado = pela data em que foi pago ou recebido.</p></section>' +
      '<section class="bloco"><h2>Por centro de custo</h2>' + (r.centros.length ? r.centros.map(function (c) { return '<div class="cl"><div class="lin2"><b>' + esc(c.centro) + '</b><b class="' + (c.resultado < 0 ? "negv" : "pos") + '">' + rs(c.resultado) + '</b></div><small>Receita ' + rs(c.receita) + ' · despesa ' + rs(c.despesa) + '</small><div class="barra"><i style="width:' + Math.round(c.receita / mxC * 100) + '%"></i></div><div class="barra r"><i style="width:' + Math.round(c.despesa / mxC * 100) + '%"></i></div></div>'; }).join("") : '<p class="dica">Sem lançamentos neste período.</p>') + '</section>' +
      '<section class="bloco"><h2>Despesas por categoria</h2>' + (r.cats.length ? r.cats.map(function (c) { return '<div class="cl"><div class="lin2"><span>' + esc(c.categoria) + '</span><b>' + rs(c.v) + '</b></div><div class="barra r"><i style="width:' + Math.round(c.v / mxK * 100) + '%"></i></div></div>'; }).join("") : '<p class="dica">Sem despesas neste período.</p>') + '</section>' +
      '<section class="bloco"><h2>Caixa dos próximos 90 dias</h2>' + (f.configurado ? '<p>Caixa estimado hoje: <b>' + rs(f.saldoHoje) + '</b></p>' + (f.negativoEm ? '<div class="faixa">O caixa fica negativo em "' + esc(f.negativoEm) + '".</div>' : "") + '<table class="tbl"><tr><th>Quando</th><th>Entra</th><th>Sai</th><th>Caixa</th></tr>' + f.faixas.map(function (x) { return '<tr><td>' + x.faixa + '</td><td>' + rs(x.entra).replace("R$ ", "") + '</td><td>' + rs(x.sai).replace("R$ ", "") + '</td><td class="' + (x.saldo < 0 ? "negv" : "") + '"><b>' + rs(x.saldo).replace("R$ ", "") + '</b></td></tr>'; }).join("") + '</table>' : '<p>Informe quanto você tem em caixa hoje para ver a projeção.</p>') +
      '<div class="acoes" style="margin-top:12px"><button type="button" class="btn" data-saldo>' + (f.configurado ? "Atualizar saldo em caixa" : "Informar saldo em caixa") + '</button></div></section>' +
      '<div class="acoes nao-imp"><button type="button" class="btn" data-imprimir>Imprimir ou salvar em PDF</button></div>';
  }

  /* ---------- Ajustes ---------- */
  function telaAjustes() {
    var D = Contas.D(), p = Contas.perfil(), nuvem = Contas.logado(), vazio = !D.lancamentos.length;
    app.innerHTML = '<div class="topo2"><h1>Ajustes</h1></div>' +
      (nuvem ? '<section class="bloco"><h2>Conta</h2><p><b>' + esc(D.sess.user.email) + '</b></p><p>Perfil: ' + esc(Contas.ROLES[p.role] || p.role) + '</p><p class="sync-i">' + esc(Contas.estado.msg || "") + (Contas.pendentes() ? " " + Contas.pendentes() + " alteração(ões) esperando envio." : "") + '</p><div class="acoes"><button type="button" class="btn primary" data-sync>Sincronizar agora</button><button type="button" class="btn leve" data-sair>Sair</button></div></section>' :
        '<section class="bloco"><h2>Dados neste aparelho</h2><p>' + (Contas.nuvemConfigurada() ? "Você está usando só neste aparelho." : "A nuvem ainda não foi configurada. Veja o README para ligar o Supabase.") + '</p>' + (Contas.nuvemConfigurada() ? '<button type="button" class="btn block" data-entrarnuvem>Entrar na nuvem</button>' : "") + '</section>') +
      (Contas.pode("editar") && !nuvem ? '<section class="bloco"><h2>Propriedade</h2><label>Nome da fazenda<input id="x-nome" maxlength="50" value="' + esc(D.cfg.nome) + '"></label><button type="button" class="btn block" data-salvarnome>Salvar nome</button></section>' : "") +
      (Contas.pode("editar") ? '<section class="bloco"><h2>Planilhas</h2><div class="acoes"><button type="button" class="btn" data-csv>Baixar todos os lançamentos (CSV)</button></div></section>' : "") +
      (!nuvem ? '<section class="bloco"><h2>Cópia de segurança</h2><div class="acoes"><button type="button" class="btn" data-exportar>Baixar cópia dos dados</button><label class="btn" style="margin:0;cursor:pointer">Restaurar cópia<input id="x-imp" type="file" accept="application/json,.json" hidden></label>' + (vazio ? '<button type="button" class="btn leve" data-demo>Carregar exemplos</button>' : '<button type="button" class="btn leve perigo" data-limpar>Apagar tudo deste aparelho</button>') + '</div></section>' : "") +
      '<p class="dica">Este app organiza as contas e o resultado a partir do que é lançado. Ele não emite nota, não concilia com o banco e não substitui a contabilidade nem a declaração de imposto. Se um pagamento ou recebimento não for lançado, o caixa estimado fica diferente do real.</p>';
  }

  /* ---------- ações ---------- */
  function baixarArq(nome, txt, tipo) { var b = new Blob([txt], { type: tipo }), u = URL.createObjectURL(b), a = document.createElement("a"); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); }
  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-tab],[data-lanc],[data-pagar],[data-novo],[data-editar],[data-baixa],[data-confbaixa],[data-desfazer],[data-del],[data-delgrupo],[data-voltar],[data-cancelar],[data-salvar],[data-tipo],[data-modoper],[data-saldo],[data-imprimir],[data-demo],[data-limpar],[data-exportar],[data-csv],[data-sync],[data-sair],[data-entrar],[data-troca],[data-local],[data-entrarnuvem],[data-salvarnome]"); if (!el) return;
    var d = el.dataset, r, has = function (k) { return el.hasAttribute(k); };
    if (d.tab) return ir(d.tab);
    if (d.lanc) { S.lid = d.lanc; S.baixa = false; pinta(); return window.scrollTo(0, 0); }
    if (d.pagar) { S.lid = d.pagar; S.baixa = true; pinta(); return window.scrollTo(0, 0); }
    if (has("data-novo")) { S.form = { tipo: "despesa" }; pinta(); return window.scrollTo(0, 0); }
    if (d.tipo) { S.form.tipo = d.tipo; S.form.descricao = ($("#l-desc") || {}).value; return pinta(); }
    if (has("data-editar")) { S.form = { id: S.lid }; pinta(); return window.scrollTo(0, 0); }
    if (has("data-voltar")) { S.lid = null; S.baixa = false; return pinta(); }
    if (has("data-cancelar")) { S.form = null; return pinta(); }
    if (has("data-salvar")) {
      var l = S.form.id ? Contas.lanc(S.form.id) : null, dd = lerForm(l ? l.tipo : S.form.tipo); r = l ? Contas.upd(l.id, dd) : Contas.add(dd);
      if (r.erro) { $("#erro").textContent = r.erro; return; } var n = r.lancamentos ? r.lancamentos.length : 1; S.form = null; pinta(); toast(n > 1 ? n + " parcelas lançadas." : "Lançamento salvo."); return agendaSync();
    }
    if (has("data-baixa")) { S.baixa = true; return pinta(); }
    if (has("data-confbaixa")) { r = Contas.baixar(S.lid, $("#b-data").value, $("#b-forma").value); if (r.erro) { $("#erro").textContent = r.erro; return; } S.baixa = false; var li = Contas.lanc(S.lid); S.lid = null; pinta(); toast((li.tipo === "receita" ? "Recebimento" : "Pagamento") + " registrado."); return agendaSync(); }
    if (has("data-desfazer")) { Contas.desfazer(S.lid); pinta(); toast("Voltou para em aberto."); return agendaSync(); }
    if (has("data-del")) { if (confirm("Excluir este lançamento?")) { Contas.del(S.lid, false); S.lid = null; pinta(); toast("Lançamento excluído."); agendaSync(); } return; }
    if (has("data-delgrupo")) { if (confirm("Excluir todas as parcelas em aberto deste parcelamento? As já pagas ficam.")) { var q = Contas.del(S.lid, true); S.lid = null; pinta(); toast(q + " parcelas excluídas."); agendaSync(); } return; }
    if (d.modoper) { S.modoPer = d.modoper; return pinta(); }
    if (has("data-saldo")) {
      var v = prompt("Quanto você tem em caixa hoje (conta e dinheiro)? Digite o valor em R$:", ""); if (v == null) return; r = Contas.setSaldo(v, Contas.hoje()); if (r.erro) return toast(r.erro); pinta(); toast("Saldo em caixa atualizado."); return agendaSync();
    }
    if (has("data-imprimir")) return window.print();
    if (has("data-demo")) { Contas.demo(); pinta(); return toast("Exemplos carregados."); }
    if (has("data-limpar")) { if (confirm("Apagar todos os dados deste aparelho? Isso não pode ser desfeito.")) { Contas.limparTudo(); pinta(); toast("Dados apagados."); } return; }
    if (has("data-exportar")) return baixarArq("controladoria-copia.json", Contas.exportar(), "application/json");
    if (has("data-csv")) return baixarArq("lancamentos.csv", Contas.csv({}), "text/csv;charset=utf-8");
    if (has("data-sync")) { toast("Sincronizando..."); return Contas.sincronizar().then(function (ok) { pinta(); toast(ok ? "Sincronizado." : (Contas.estado.msg || "Não sincronizou.")); }); }
    if (has("data-sair")) { if (confirm("Sair da conta? Alterações ainda não enviadas serão perdidas neste aparelho.")) { Contas.sair(); S.lid = null; pinta(); } return; }
    if (has("data-troca")) { S.auth = S.auth === "criar" ? "entrar" : "criar"; return pinta(); }
    if (has("data-entrar")) return fazLogin();
    if (has("data-local")) { Contas.setModo("local"); S.tab = "contas"; return pinta(); }
    if (has("data-entrarnuvem")) { Contas.setModo(""); return pinta(); }
    if (has("data-salvarnome")) { Contas.D().cfg.nome = $("#x-nome").value.trim().slice(0, 50); Contas.salvar(); pinta(); return toast("Nome salvo."); }
  });
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.id === "ft") { S.fTipo = t.value; return pinta(); } if (t.id === "fs") { S.fSit = t.value; return pinta(); } if (t.id === "fc") { S.fCentro = t.value; return pinta(); } if (t.id === "fm") { S.fMes = t.value; return pinta(); }
    if (t.id === "fp") { if (S.modoPer === "safra") S.safra = t.value; else S.mes = t.value; return pinta(); }
    if (t.id === "x-imp" && t.files && t.files[0]) { var fr = new FileReader(); fr.onload = function () { try { Contas.importar(fr.result); pinta(); toast("Cópia restaurada."); } catch (er) { toast("Arquivo inválido."); } }; fr.readAsText(t.files[0]); }
  });
  document.addEventListener("input", function (e) { if (e.target.id === "busca") { S.q = e.target.value; $("#lista").innerHTML = listaLanc(); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.target.id === "l-senha" || e.target.id === "l-email")) { e.preventDefault(); fazLogin(); } });
  window.addEventListener("online", function () { Contas.sincronizar(); });
  setInterval(function () { if (!S.form) Contas.sincronizar(); }, 60000);
  ir(Contas.pode("editar") ? "contas" : "lancamentos"); if (Contas.logado()) Contas.sincronizar();
})();
