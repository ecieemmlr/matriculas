"use strict";
(function () {
  const cfg = window.APP_CONFIG;
  const BUCKET = "fotos-alunos";
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);

  /* ====================================================================
     UTILIDADES
     ==================================================================== */
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const val = esc;
  const digits = (v) => String(v ?? "").replace(/\D/g, "");
  const fmtCPF = (v) => {
    const d = digits(v);
    return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : v || "";
  };
  const fmtCEP = (v) => {
    const d = digits(v);
    return d.length === 8 ? d.slice(0, 5) + "-" + d.slice(5) : v || "";
  };
  const fmtData = (v) => (v ? String(v).split("-").reverse().join("/") : "");
  const opts = (lista, sel) =>
    lista.map((o) => `<option value="${esc(o)}"${o === sel ? " selected" : ""}>${esc(o) || "—"}</option>`).join("");
  const ok = ({ data, error }) => {
    if (error) throw error;
    return data;
  };
  const numMat = (m) => `${m.ano_letivo}-${String(m.id).padStart(5, "0")}`;
  const turmaRotulo = (t) => [t.serie, t.nome !== t.serie ? t.nome : null, t.turno].filter(Boolean).join(" – ");

  const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
  const DOCS = [
    ["doc_certidao", "Certidão de nascimento"],
    ["doc_declaracao_escolaridade", "Declaração de escolaridade"],
    ["doc_historico", "Histórico escolar"],
    ["doc_residencia", "Comprovante de residência"],
    ["doc_vacina", "Cartão de vacinação"],
    ["doc_rg", "RG"],
    ["doc_cpf", "CPF"],
    ["doc_nis", "NIS"],
    ["doc_foto", "Foto 3x4"],
  ];
  const SITUACOES = { ativa: "Ativa", cancelada: "Cancelada", transferida: "Transferida" };
  const PAPEIS = { direcao: "Direção", secretaria: "Secretaria", consulta: "Consulta" };
  const COMPOSICOES = { mae_pai: "Mãe e Pai", duas_maes: "Duas mães", dois_pais: "Dois pais" };
  const VINCULOS = { mae_pai: ["Mãe", "Pai"], duas_maes: ["Mãe", "Mãe"], dois_pais: ["Pai", "Pai"] };
  const ROTULOS_FIL = { mae_pai: ["Mãe", "Pai"], duas_maes: ["Mãe 1", "Mãe 2"], dois_pais: ["Pai 1", "Pai 2"] };

  const pendencias = (m) => DOCS.filter(([k]) => !m[k]).map(([, l]) => l);

  function anoInicial() {
    const d = new Date();
    return d.getMonth() >= 9 ? d.getFullYear() + 1 : d.getFullYear(); // de outubro em diante, sugere o ano seguinte
  }
  const state = { perfil: null, ano: anoInicial(), view: "painel" };
  const podeEditar = () => !!state.perfil && ["direcao", "secretaria"].includes(state.perfil.papel);
  const ehDirecao = () => !!state.perfil && state.perfil.papel === "direcao";

  function validarCPF(cpf) {
    const d = digits(cpf);
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    for (let t = 9; t < 11; t++) {
      let soma = 0;
      for (let i = 0; i < t; i++) soma += Number(d[i]) * (t + 1 - i);
      if (((soma * 10) % 11) % 10 !== Number(d[t])) return false;
    }
    return true;
  }

  /* ---------- máscaras e regras dos campos ---------- */
  // Nomes: só letras (com acentos), espaço, apóstrofo e hífen
  const soLetras = (v) =>
    String(v ?? "").replace(/[^\p{L}\s'’-]/gu, "").replace(/\s{2,}/g, " ").replace(/^\s+/, "");
  function mascaraCPF(v) {
    const d = digits(v).slice(0, 11);
    if (d.length > 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    if (d.length > 6) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    if (d.length > 3) return `${d.slice(0, 3)}.${d.slice(3)}`;
    return d;
  }
  function mascaraTel(v) {
    const d = digits(v).slice(0, 11);
    if (!d) return "";
    if (d.length <= 2) return `(${d}`;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  const telefoneOk = (v) => {
    const d = digits(v);
    return d.length >= 10 && Number(d.slice(0, 2)) >= 11;
  };

  // qual regra vale para qual campo (pelo nome do campo)
  const REGRAS_CAMPO = {
    nome: "nome", r1_nome: "nome", r2_nome: "nome", municipio_nascimento: "nome", municipio: "nome",
    resp_legal_nome: "nome", resp_legal_parentesco: "nome", novo_sitio: "nome",
    cpf: "cpf", r1_cpf: "cpf", r2_cpf: "cpf", resp_legal_cpf: "cpf",
    telefone: "tel", r1_tel: "tel", r2_tel: "tel",
  };
  const FORMATADORES = { nome: soLetras, cpf: mascaraCPF, tel: mascaraTel };

  function mensagemCampo(tipo, valor) {
    const d = digits(valor);
    if (!d) return "";
    if (tipo === "cpf") return d.length < 11 ? "CPF incompleto" : validarCPF(d) ? "" : "CPF inválido";
    if (tipo === "tel") return d.length < 10 ? "Telefone incompleto" : Number(d.slice(0, 2)) < 11 ? "DDD inválido" : "";
    return "";
  }
  function atualizarMsg(inp, aoSair) {
    let msg = mensagemCampo(inp.dataset.mask, inp.value);
    // enquanto digita, o CPF só é avaliado quando já tem 11 dígitos; o telefone, só ao sair do campo
    if (!aoSair && inp.dataset.mask === "cpf" && digits(inp.value).length < 11) msg = "";
    if (!aoSair && inp.dataset.mask === "tel") msg = "";
    let s = inp.nextElementSibling;
    if (!s || !s.classList.contains("msg-campo")) {
      s = document.createElement("small");
      s.className = "msg-campo";
      inp.insertAdjacentElement("afterend", s);
    }
    s.textContent = msg;
    inp.classList.toggle("invalido", !!msg);
  }
  function ligarMascaras(raiz) {
    raiz.querySelectorAll("input[name]").forEach((inp) => {
      const tipo = REGRAS_CAMPO[inp.name];
      if (!tipo || inp.dataset.ligado) return;
      inp.dataset.ligado = "1";
      inp.dataset.mask = tipo;
      if (tipo === "cpf") {
        inp.placeholder = "000.000.000-00";
        inp.maxLength = 14;
        inp.inputMode = "numeric";
      }
      if (tipo === "tel") {
        inp.placeholder = "(__) _____-____";
        inp.maxLength = 15;
        inp.inputMode = "tel";
      }
      const fmt = FORMATADORES[tipo];
      inp.addEventListener("input", () => {
        const n = fmt(inp.value);
        if (n !== inp.value) inp.value = n;
        atualizarMsg(inp, false);
      });
      inp.addEventListener("blur", () => {
        inp.value = fmt(inp.value.trim());
        atualizarMsg(inp, true);
      });
      inp.value = fmt(inp.value);
    });
  }

  let toastTimer;
  function aviso(msg, tipo = "ok") {
    const el = $("#toast");
    el.textContent = msg;
    el.className = "show " + (tipo === "erro" ? "erro" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = ""), tipo === "erro" ? 7000 : 3500);
  }

  function traduzErro(e) {
    if (!e) return "Erro desconhecido.";
    const msg = e.message || String(e);
    if (e.code === "23505") {
      if (/cpf/i.test(msg)) return "Já existe um estudante cadastrado com este CPF.";
      if (/matricula/i.test(msg)) return "Este estudante já possui matrícula ativa neste ano letivo.";
      if (/turmas/i.test(msg)) return "Já existe uma turma igual a esta neste ano letivo.";
      return "Registro duplicado.";
    }
    if (e.code === "23503") return "Não é possível excluir: existem registros ligados a este item (por exemplo, matrículas).";
    if (/Could not find the function|schema cache/i.test(msg)) return "Falta rodar o arquivo atualizacao-lixeira.sql no Supabase.";
    if (e.code === "42501" || /row-level security/i.test(msg)) return "Você não tem permissão para esta ação.";
    if (/Failed to fetch|NetworkError/i.test(msg)) return "Sem conexão com a internet ou com o servidor. Tente novamente.";
    return msg;
  }

  // Envolve um manipulador: trata erros e evita clique duplo em botões de envio
  const seguro = (fn) => async (e, ...r) => {
    const btn = e && e.submitter;
    if (btn) btn.disabled = true;
    try {
      await fn(e, ...r);
    } catch (err) {
      aviso(traduzErro(err), "erro");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  function abrirModal(html) {
    const m = $("#modal");
    m.innerHTML = html;
    if (!m.open) m.showModal();
    m.scrollTop = 0;
  }
  function fecharModal() {
    const m = $("#modal");
    if (m.open) m.close();
    m.innerHTML = "";
  }

  // Lista, no topo do formulário, tudo o que falta preencher e marca os campos em vermelho
  function limparFaltas(form) {
    form.querySelectorAll(".faltas").forEach((el) => el.remove());
    form.querySelectorAll(".invalido").forEach((el) => el.classList.remove("invalido"));
  }
  function mostrarFaltas(form, faltas) {
    limparFaltas(form);
    const box = document.createElement("div");
    box.className = "faltas";
    box.setAttribute("role", "alert");
    box.innerHTML = `<strong>Para continuar, falta:</strong><ul>${faltas.map((f) => `<li>${esc(f.msg)}</li>`).join("")}</ul>`;
    const titulo = form.querySelector("h3");
    if (titulo) titulo.insertAdjacentElement("afterend", box);
    else form.prepend(box);
    let primeiro = null;
    faltas.forEach((f) => {
      if (!f.campo) return;
      const el = f.campo.startsWith("#") ? form.querySelector(f.campo) : form.elements[f.campo];
      if (el) {
        el.classList.add("invalido");
        if (!primeiro) primeiro = el;
      }
    });
    if (!form.dataset.faltasLigado) {
      form.dataset.faltasLigado = "1";
      const tirar = (e) => e.target.classList && e.target.classList.remove("invalido");
      form.addEventListener("input", tirar);
      form.addEventListener("change", tirar);
    }
    if (primeiro && typeof primeiro.focus === "function" && primeiro.tagName !== "DIV") primeiro.focus();
    else box.scrollIntoView({ block: "nearest" });
  }
  const emailOk = (v) => /^\S+@\S+\.\S+$/.test(v);

  // idade em anos completos (a partir de "AAAA-MM-DD"); null se a data for inválida
  function calcIdade(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return null;
    const [, y, mo, d] = m.map(Number);
    const h = new Date();
    if (y < 1900 || new Date(y, mo - 1, d) > h) return null;
    let n = h.getFullYear() - y;
    if (h.getMonth() + 1 < mo || (h.getMonth() + 1 === mo && h.getDate() < d)) n--;
    return n;
  }
  const textoIdade = (iso) => {
    const n = calcIdade(iso);
    return n === null ? "" : `(${n} ${n === 1 ? "ano" : "anos"}${n < 18 ? " · menor de idade" : ""})`;
  };

  function faltasAluno(form) {
    const f = new FormData(form);
    const g = (k) => String(f.get(k) ?? "").trim();
    const comp = g("composicao_familiar") || "mae_pai";
    const faltas = [];
    if (!g("nome")) faltas.push({ campo: "nome", msg: "Nome civil do estudante" });
    if (!g("cpf")) faltas.push({ campo: "cpf", msg: "CPF do estudante" });
    else if (!validarCPF(g("cpf"))) faltas.push({ campo: "cpf", msg: "CPF do estudante está inválido" });
    if (!g("data_nascimento")) faltas.push({ campo: "data_nascimento", msg: "Data de nascimento do estudante" });
    else if (calcIdade(g("data_nascimento")) === null) faltas.push({ campo: "data_nascimento", msg: "Data de nascimento do estudante está inválida" });
    if (!g("telefone")) faltas.push({ campo: "telefone", msg: "Telefone do estudante" });
    if (!g("email")) faltas.push({ campo: "email", msg: "E-mail do estudante" });
    else if (!emailOk(g("email"))) faltas.push({ campo: "email", msg: "E-mail do estudante está inválido" });
    if (!g("zona")) faltas.push({ campo: "#grupo-zona", msg: "Zona (urbana ou rural)" });
    if (g("zona") === "Rural" && !g("sitio")) faltas.push({ campo: "sitio", msg: "Sítio onde o estudante mora (escolha na lista ou use o + para adicionar)" });
    if (!g("r1_nome")) faltas.push({ campo: "r1_nome", msg: `Nome de ${ROTULOS_FIL[comp][0]} (se não houver, escreva "Não declarado")` });
    [1, 2].forEach((o) => {
      const rot = ROTULOS_FIL[comp][o - 1];
      if (g(`r${o}_cpf`) && !validarCPF(g(`r${o}_cpf`))) faltas.push({ campo: `r${o}_cpf`, msg: `CPF de ${rot} está inválido` });
      if (g(`r${o}_email`) && !emailOk(g(`r${o}_email`))) faltas.push({ campo: `r${o}_email`, msg: `E-mail de ${rot} está inválido` });
    });
    // menor de idade: pelo menos um responsável com nome, CPF, telefone e e-mail
    const idade = calcIdade(g("data_nascimento"));
    if (idade !== null && idade < 18) {
      const completo = (o) => g(`r${o}_nome`) && g(`r${o}_cpf`) && g(`r${o}_tel`) && g(`r${o}_email`);
      if (!completo(1) && !completo(2)) {
        const o = g("r2_nome") || g("r2_cpf") || g("r2_tel") || g("r2_email") ? (g("r1_nome") ? 2 : 1) : 1;
        const rot = ROTULOS_FIL[comp][o - 1];
        [["nome", "nome"], ["cpf", "CPF"], ["tel", "telefone"], ["email", "e-mail"]].forEach(([c, n]) => {
          if (!g(`r${o}_${c}`)) faltas.push({ campo: `r${o}_${c}`, msg: `Estudante menor de idade: ${n} de ${rot} (pelo menos um responsável completo)` });
        });
      }
    }
    const rotTel = ROTULOS_FIL[comp];
    [["telefone", "Telefone do estudante"], ["r1_tel", `Telefone de ${rotTel[0]}`], ["r2_tel", `Telefone de ${rotTel[1]}`]].forEach(([campo, rot]) => {
      if (g(campo) && !telefoneOk(g(campo))) faltas.push({ campo, msg: `${rot} está incompleto (use DDD + número)` });
    });
    return faltas;
  }

  function faltasMatricula(form, aluno) {
    const f = new FormData(form);
    const g = (k) => String(f.get(k) ?? "").trim();
    const faltas = [];
    if (!aluno) faltas.push({ campo: "#aluno-escolhido", msg: "Escolher o estudante (busque pelo nome ou CPF e clique no resultado)" });
    if (!Number(g("turma_id"))) faltas.push({ campo: "turma_id", msg: "Escolher a turma" });
    if (g("resp_legal_tipo") === "outro") {
      if (!g("resp_legal_nome")) faltas.push({ campo: "resp_legal_nome", msg: "Nome do responsável legal que assina a declaração" });
      if (g("resp_legal_cpf") && !validarCPF(g("resp_legal_cpf"))) faltas.push({ campo: "resp_legal_cpf", msg: "CPF do responsável legal está inválido" });
    }
    return faltas;
  }

  function baixarCSV(nome, linhas) {
    const celula = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita fórmulas em planilhas
      return `"${s.replace(/"/g, '""')}"`;
    };
    const csv = "\ufeff" + linhas.map((l) => l.map(celula).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* ====================================================================
     FOTO 3x4
     ==================================================================== */
  async function prepararFoto(file) {
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch (_) {
      throw new Error("Não foi possível ler esta imagem. Use uma foto em JPG ou PNG.");
    }
    const W = 450, H = 600; // proporção 3x4
    let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
    if (sw / sh > W / H) {
      const nw = sh * (W / H);
      sx = (sw - nw) / 2;
      sw = nw;
    } else {
      const nh = sw / (W / H);
      sy = (sh - nh) / 2;
      sh = nh;
    }
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, W, H);
    return await new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
  }
  const baixarFoto = async (path) => ok(await sb.storage.from(BUCKET).download(path));
  const blobParaDataURL = (blob) =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(blob);
    });

  /* ====================================================================
     LOGIN / INÍCIO
     ==================================================================== */
  function mostrarLogin(msg) {
    $("#tela-app").hidden = true;
    $("#tela-login").hidden = false;
    $("#login-erro").textContent = msg || "";
    state.perfil = null;
  }

  async function iniciar() {
    const { data } = await sb.auth.getSession();
    if (!data.session) return mostrarLogin();
    const { data: perfil, error } = await sb
      .from("perfis")
      .select("nome,papel")
      .eq("id", data.session.user.id)
      .maybeSingle();
    if (error || !perfil) {
      await sb.auth.signOut();
      return mostrarLogin(
        error
          ? "Não foi possível verificar sua permissão: " + traduzErro(error)
          : "Seu usuário ainda não foi autorizado a usar o sistema. Procure a direção da escola."
      );
    }
    state.perfil = perfil;
    $("#tela-login").hidden = true;
    $("#tela-app").hidden = false;
    $("#app-escola").textContent = cfg.ESCOLA_CURTO;
    $("#usuario-nome").textContent = `${perfil.nome} (${PAPEIS[perfil.papel]})`;
    $("#ano").value = state.ano;
    document.querySelectorAll('#menu button[data-view="lixeira"]').forEach((b) => (b.hidden = !ehDirecao()));
    await ir("painel");
  }

  const VIEWS = {
    painel: () => viewPainel(),
    alunos: () => viewAlunos(),
    matriculas: () => viewMatriculas(),
    turmas: () => viewTurmas(),
    relatorio: () => viewRelatorio(),
    exclusoes: () => viewExclusoes(),
    lixeira: () => viewLixeira(),
  };
  async function ir(nome) {
    state.view = nome;
    document.querySelectorAll("#menu button").forEach((b) => b.classList.toggle("ativo", b.dataset.view === nome));
    $("#conteudo").innerHTML = '<p class="muted">Carregando…</p>';
    try {
      await VIEWS[nome]();
    } catch (e) {
      $("#conteudo").innerHTML = `<p class="erro">Erro ao carregar: ${esc(traduzErro(e))}</p>`;
    }
  }

  /* ====================================================================
     PAINEL
     ==================================================================== */
  async function viewPainel() {
    const [turmas, mats] = await Promise.all([
      sb.from("vw_turmas_vagas").select("*").eq("ano_letivo", state.ano).order("serie").order("nome").then(ok),
      sb.from("matriculas").select("*").eq("ano_letivo", state.ano).eq("situacao", "ativa").then(ok),
    ]);
    const vagas = turmas.reduce((s, t) => s + t.vagas, 0);
    const ocup = turmas.reduce((s, t) => s + t.ocupadas, 0);
    const comPend = mats.filter((m) => pendencias(m).length > 0).length;
    let pedidosPend = 0;
    if (ehDirecao()) {
      try {
        const r = await sb.from("pedidos_exclusao").select("id", { count: "exact", head: true }).eq("status", "pendente");
        if (!r.error) pedidosPend = r.count || 0;
      } catch (_) { /* tabela ainda não criada */ }
    }
    let aRevisar = 0;
    try {
      const r = await sb.from("alunos").select("id", { count: "exact", head: true }).eq("status_cadastro", "a_revisar");
      if (!r.error) aRevisar = r.count || 0;
    } catch (_) { /* banco ainda sem o campo de revisão */ }
    $("#conteudo").innerHTML = `
      <h2>Painel – ${esc(state.ano)}</h2>
      <div class="kpis">
        <div class="kpi"><b>${ocup}</b><span>matrículas ativas</span></div>
        <div class="kpi"><b>${Math.max(vagas - ocup, 0)}</b><span>vagas livres (de ${vagas})</span></div>
        <div class="kpi"><b>${comPend}</b><span>matrículas com documentos pendentes</span></div>
        ${pedidosPend ? `<div class="kpi"><b>${pedidosPend}</b><span>pedidos de exclusão aguardando a sua decisão (menu Exclusões)</span></div>` : ""}
        ${aRevisar ? `<div class="kpi"><b>${aRevisar}</b><span>cadastros importados aguardando revisão (em Estudantes)</span></div>` : ""}
      </div>
      ${
        turmas.length
          ? `<div class="tabela-wrap"><table><thead><tr><th>Turma</th><th>Matriculados</th><th>Vagas</th><th>Livres</th><th>Ocupação</th></tr></thead><tbody>
          ${turmas
            .map((t) => {
              const pct = t.vagas ? Math.min(100, Math.round((t.ocupadas / t.vagas) * 100)) : 0;
              return `<tr><td>${esc(turmaRotulo(t))}</td><td>${t.ocupadas}</td><td>${t.vagas}</td><td>${Math.max(t.vagas - t.ocupadas, 0)}</td>
              <td><div class="barra ${pct >= 100 ? "cheia" : ""}"><span style="width:${pct}%"></span></div></td></tr>`;
            })
            .join("")}
          </tbody></table></div>`
          : `<p class="muted">Nenhuma turma cadastrada para ${esc(state.ano)}. Cadastre em <b>Turmas</b> para poder matricular.</p>`
      }`;
  }

  /* ====================================================================
     ESTUDANTES
     ==================================================================== */
  async function viewAlunos() {
    $("#conteudo").innerHTML = `
      <div class="barra-ferr">
        <h2>Estudantes</h2>
        <input type="search" id="busca-aluno" placeholder="Buscar por nome ou CPF…" autocomplete="off">
        <select id="filtro-status" title="Filtrar por situação do cadastro">
          <option value="">Todos os cadastros</option>
          <option value="a_revisar">A revisar</option>
          <option value="revisado">Revisados</option>
        </select>
        ${podeEditar() ? '<button class="btn primary" id="novo-aluno">+ Novo estudante</button>' : ""}
      </div>
      <div id="lista-alunos"></div>`;
    const lista = $("#lista-alunos");

    const carregar = seguro(async () => {
      const termo = $("#busca-aluno").value.trim().replace(/[,()%*\\]/g, " ");
      let q = sb
        .from("alunos")
        .select("id,nome,data_nascimento,cpf,telefone,foto_path,status_cadastro,responsaveis(ordem,nome,telefone)")
        .order("nome")
        .limit(500);
      if ($("#filtro-status").value) q = q.eq("status_cadastro", $("#filtro-status").value);
      if (termo) {
        const d = digits(termo);
        q = q.or(d.length >= 3 ? `nome.ilike.%${termo}%,cpf.ilike.%${d}%` : `nome.ilike.%${termo}%`);
      }
      const alunos = await q.then(ok);
      if (!alunos.length) {
        lista.innerHTML = '<p class="muted">Nenhum estudante encontrado.</p>';
        return;
      }
      lista.innerHTML = `<div class="tabela-wrap"><table><thead><tr><th>Nome civil</th><th>Nascimento</th><th>Filiação</th><th>Telefone</th><th>Cadastro</th><th>Foto</th><th></th></tr></thead><tbody>
        ${alunos
          .map((a) => {
            const r = (a.responsaveis || []).slice().sort((x, y) => x.ordem - y.ordem)[0] || {};
            return `<tr>
              <td>${esc(a.nome)}</td><td>${fmtData(a.data_nascimento)}</td><td>${esc(r.nome)}</td>
              <td>${esc(a.telefone || r.telefone)}</td>
              <td>${a.status_cadastro === "a_revisar" ? '<span class="tag aviso">A revisar</span>' : '<span class="tag ok">Revisado</span>'}</td>
              <td>${a.foto_path ? '<span class="tag ok">Sim</span>' : '<span class="tag aviso">Falta</span>'}</td>
              <td class="acoes">
                <button class="link" data-acao="abrir" data-id="${a.id}">${podeEditar() ? (a.status_cadastro === "a_revisar" ? "Revisar" : "Editar") : "Ver"}</button>
                ${podeEditar() && a.status_cadastro !== "a_revisar" ? `<button class="link" data-acao="matricular" data-id="${a.id}">Matricular</button>` : ""}
                ${ehDirecao() ? `<button class="link perigo" data-acao="excluir" data-id="${a.id}">Excluir</button>` : podeEditar() ? `<button class="link perigo" data-acao="solicitar" data-id="${a.id}">Solicitar exclusão</button>` : ""}
              </td></tr>`;
          })
          .join("")}
        </tbody></table></div>
        <p class="muted">${alunos.length} estudante(s)${alunos.length === 500 ? " (mostrando os 500 primeiros; use a busca ou o filtro)" : ""}.</p>`;
    });

    $("#filtro-status").addEventListener("change", carregar);
    let t;
    $("#busca-aluno").addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(carregar, 300);
    });
    if ($("#novo-aluno")) $("#novo-aluno").addEventListener("click", seguro(() => abrirAluno()));
    lista.addEventListener(
      "click",
      seguro(async (e) => {
        const b = e.target.closest("button[data-acao]");
        if (!b) return;
        const id = Number(b.dataset.id);
        if (b.dataset.acao === "abrir") await abrirAluno(id);
        else if (b.dataset.acao === "matricular") {
          const a = await sb.from("alunos").select("id,nome").eq("id", id).single().then(ok);
          await abrirNovaMatricula(a);
        } else if (b.dataset.acao === "solicitar") {
          const a = await sb.from("alunos").select("nome").eq("id", id).single().then(ok);
          await solicitarExclusao("estudante", id, a.nome, null);
        } else if (b.dataset.acao === "excluir") {
          if (!confirm("Excluir este estudante?\n\nEle (com a filiação e as matrículas) vai para a Lixeira, de onde você pode restaurar depois.")) return;
          const { error } = await sb.rpc("mover_para_lixeira", { p_tipo: "estudante", p_id: id });
          if (error) throw error;
          aviso("Estudante movido para a Lixeira.");
          await carregar();
        }
      })
    );
    await carregar();
  }

  function htmlFormAluno(a, rs, sitios = []) {
    const ro = !podeEditar();
    const A = a.id
      ? a
      : { uf: cfg.UF_PADRAO, municipio: cfg.MUNICIPIO_PADRAO, uf_nascimento: cfg.UF_PADRAO, nacionalidade: "Brasileira", composicao_familiar: "mae_pai" };
    const comp = A.composicao_familiar || "mae_pai";
    const rot = ROTULOS_FIL[comp];
    const r = (o) => rs.find((x) => x.ordem === o) || {};
    const sn = (campo, rotulo, descRotulo) => {
      const on = !!A[campo];
      return `<label>${rotulo}
          <select name="${campo}" data-toggle="${campo}_desc">${opts(["Não", "Sim"], on ? "Sim" : "Não")}</select></label>
        ${
          descRotulo
            ? `<label class="c2" data-desc="${campo}_desc" ${on ? "" : "hidden"}>${descRotulo}
          <input name="${campo}_desc" value="${val(A[campo + "_desc"])}"></label>`
            : ""
        }`;
    };
    const selOpt = (campo, rotulo, lista) =>
      `<label>${rotulo}<select name="${campo}">${opts(["", ...lista, ...(A[campo] && !lista.includes(A[campo]) ? [A[campo]] : [])], A[campo] || "")}</select></label>`;
    const bloco = (o) => `
      <fieldset class="filiacao"><legend id="leg-r${o}">${esc(rot[o - 1])}</legend>
        <input type="hidden" name="r${o}_id" value="${val(r(o).id)}">
        <div class="grade">
          <label class="c2">Nome${o === 1 ? " *" : ""}<input name="r${o}_nome" value="${val(r(o).nome)}"></label>
          <label>Data de nascimento<input type="date" name="r${o}_nasc" value="${val(r(o).data_nascimento)}"></label>
          <label>CPF<input name="r${o}_cpf" inputmode="numeric" value="${val(fmtCPF(r(o).cpf))}"></label>
          <label>Telefone<input type="tel" name="r${o}_tel" value="${val(r(o).telefone)}"></label>
          <label>E-mail<input type="email" name="r${o}_email" value="${val(r(o).email)}"></label>
          <label>RG<input name="r${o}_rg" value="${val(r(o).rg)}"></label>
          <label>Profissão<input name="r${o}_profissao" value="${val(r(o).profissao)}"></label>
          <label class="c2">Endereço<input name="r${o}_endereco" value="${val(r(o).endereco)}"></label>
        </div>
      </fieldset>`;

    return `<form id="form-aluno" class="modal-corpo" autocomplete="off" novalidate>
      <h3>${a.id ? esc(a.nome) : "Novo estudante"} ${a.status_cadastro === "a_revisar" ? '<span class="tag aviso">A revisar</span>' : ""}</h3>
      ${
        a.status_cadastro === "a_revisar"
          ? `<div class="aviso-revisao"><b>Cadastro importado do sistema antigo.</b> Confira cada campo com os documentos ou com o responsável, corrija o que for preciso
            e clique em <b>Salvar e marcar como revisado</b>. Só depois disso o estudante poderá ser matriculado. Use <b>Salvar</b> para guardar o que já corrigiu e continuar depois.
            Informações do sistema antigo que não couberam nos campos estão em <b>Observações</b>.</div>`
          : ""
      }
      <fieldset ${ro ? "disabled" : ""}>

        <h4>Foto 3x4</h4>
        <div class="foto-box">
          <div class="foto-preview" id="foto-preview">Sem foto</div>
          <div>
            <label class="btn" style="display:inline-block;cursor:pointer">Escolher foto…
              <input type="file" id="foto-arquivo" accept="image/*" hidden>
            </label>
            <button type="button" class="link perigo" id="foto-remover" hidden>Remover foto</button>
            <p class="muted" style="margin:6px 0 0;font-size:12px">A foto é recortada em 3x4 automaticamente e sai na ficha impressa.</p>
          </div>
        </div>

        <h4>Identificação</h4>
        <div class="grade">
          <label class="c2">Nome civil *<input name="nome" value="${val(A.nome)}"></label>
          ${selOpt("tipo_estudante", "Tipo de estudante", ["Novato", "Veterano"])}
          <label>CPF *<input name="cpf" inputmode="numeric" value="${val(fmtCPF(A.cpf))}"></label>
          <label>Nº da certidão de nascimento<input name="certidao_nascimento" inputmode="numeric" value="${val(A.certidao_nascimento)}"></label>
          ${selOpt("tipo_certidao", "Tipo de certidão", ["Novo", "Antigo"])}
          <label>Data de nascimento * <b id="idade-aluno" class="idade"></b><input type="date" name="data_nascimento" value="${val(A.data_nascimento)}"></label>
          <label>Sexo<select name="sexo">${opts(["", "Feminino", "Masculino"], A.sexo || "")}</select></label>
          <label>Raça/cor<select name="cor_raca">${opts(["", ...cfg.RACAS], A.cor_raca || "")}</select></label>
          <label>Nacionalidade<select name="nacionalidade">${opts(["", "Brasileira", "Brasileira naturalizada", "Estrangeira"], A.nacionalidade || "")}</select></label>
          <label>Município de nascimento<input name="municipio_nascimento" value="${val(A.municipio_nascimento)}"></label>
          <label>UF de nascimento<select name="uf_nascimento">${opts(["", ...UFS], A.uf_nascimento || "")}</select></label>
          <label>RG<input name="rg" value="${val(A.rg)}"></label>
          ${selOpt("tipo_rg", "Tipo de RG", ["Novo", "Antigo"])}
          <label>NIS<input name="nis" inputmode="numeric" value="${val(A.nis)}"></label>
          <label>Cartão SUS<input name="cartao_sus" inputmode="numeric" value="${val(A.cartao_sus)}"></label>
          <label>Telefone do estudante<input type="tel" name="telefone" value="${val(A.telefone)}"></label>
          <label>E-mail do estudante<input type="email" name="email" value="${val(A.email)}"></label>
        </div>

        <h4>Endereço</h4>
        <div class="grade">
          <div class="c2 grupo" id="grupo-zona" role="radiogroup" aria-label="Zona">
            <span class="rotulo">Zona *</span>
            <div class="opcoes">
              <label class="chk"><input type="radio" name="zona" value="Urbana"${A.zona === "Urbana" ? " checked" : ""}> Urbana</label>
              <label class="chk"><input type="radio" name="zona" value="Rural"${A.zona === "Rural" ? " checked" : ""}> Rural</label>
            </div>
          </div>
          <label>CEP<input name="cep" inputmode="numeric" value="${val(fmtCEP(A.cep))}"></label>
          <label>Estado<select name="uf">${opts(["", ...UFS], A.uf || "")}</select></label>
          <label>Município<input name="municipio" value="${val(A.municipio)}"></label>
          <label>Bairro<input name="bairro" value="${val(A.bairro)}"></label>
          <label class="c2" data-urbana>Rua<input name="rua" value="${val(A.rua)}"></label>
          <div class="c2 campo-sitio" data-rural>
            <span class="rotulo">Sítio / comunidade onde mora *</span>
            <div class="linha-sitio">
              <select name="sitio">${opts(["", ...[...new Set([...sitios, ...(A.sitio ? [A.sitio] : [])])].sort((x, y) => x.localeCompare(y, "pt-BR"))], A.sitio || "")}</select>
              <button type="button" class="btn" id="novo-sitio" title="Adicionar um sítio que não está na lista">+</button>
            </div>
            <div class="novo-sitio" hidden>
              <input name="novo_sitio" placeholder="Nome do novo sítio">
              <button type="button" class="btn primary peq" id="add-sitio">Adicionar</button>
              <button type="button" class="btn peq" id="cancelar-sitio">Cancelar</button>
            </div>
          </div>
          <label>Número<input name="numero" value="${val(A.numero)}"></label>
          <label>Complemento<input name="complemento" value="${val(A.complemento)}"></label>
        </div>

        <h4>Informações adicionais</h4>
        <div class="grade">
          <label>Tamanho do fardamento<select name="fardamento"><option value="">Selecione</option>${[...["PP","P","M","G","GG"], ...(A.fardamento && !["PP","P","M","G","GG"].includes(A.fardamento) ? [A.fardamento] : [])].map((x) => `<option value="${esc(x)}"${A.fardamento === x ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
          <label>Nº do calçado<input type="number" name="calcado" min="10" max="60" value="${val(A.calcado)}"></label>
          <label>Tamanho da calça<input name="tamanho_calca" value="${val(A.tamanho_calca)}"></label>
          <label>Peso (kg)<input name="peso_kg" inputmode="decimal" value="${val(A.peso_kg)}"></label>
          <label>Altura (cm)<input type="number" name="altura_cm" min="30" max="260" value="${val(A.altura_cm)}"></label>
          ${sn("restricao_alimentar", "Possui restrição alimentar?", "Qual?")}
          ${sn("possui_deficiencia", "Possui deficiência, transtorno do espectro autista ou altas habilidades/superdotação?", "Qual?")}
          ${sn("possui_transtorno", "Possui transtorno(s) que impacta(m) o desenvolvimento da aprendizagem?", "Qual?")}
          ${sn("necessita_cuidador", "Necessita de cuidador?")}
          <label>CID / laudo<input name="cid_laudo" value="${val(A.cid_laudo)}"></label>
          ${sn("transporte_escolar", "Utiliza transporte da escola?")}
          ${sn("bolsa_familia", "O estudante é beneficiário do Bolsa Família?")}
          <label class="full">Observações<textarea name="observacoes" rows="2">${esc(A.observacoes)}</textarea></label>
        </div>

        <h4>Filiação</h4>
        <label style="max-width:320px">Composição da filiação
          <select name="composicao_familiar" id="composicao">
            ${Object.entries(COMPOSICOES).map(([k, l]) => `<option value="${k}"${k === comp ? " selected" : ""}>${l}</option>`).join("")}
          </select>
        </label>
        <p class="muted" style="font-size:12px;margin:6px 0 0">Se não houver informação, escreva "Não declarado" no nome.</p>
        ${bloco(1)}
        ${bloco(2)}
      </fieldset>
      <div class="rodape-modal">
        <button type="button" class="btn" id="cancelar">${ro ? "Fechar" : "Cancelar"}</button>
        ${
          ro
            ? ""
            : a.status_cadastro === "a_revisar"
              ? '<button class="btn" value="salvar">Salvar</button><button class="btn primary" value="revisar">Salvar e marcar como revisado</button>'
              : `${a.id && a.revisado_em ? '<button type="button" class="btn" id="reabrir-revisao" title="Volta o cadastro para a situação A revisar">Desmarcar revisão</button>' : ""}<button class="btn" value="salvar">Salvar</button><button class="btn primary" value="matricular">Salvar e matricular</button>`
        }
      </div>
    </form>`;
  }

  async function abrirAluno(id) {
    let a = {};
    let rs = [];
    if (id) {
      a = await sb.from("alunos").select("*, responsaveis(*)").eq("id", id).single().then(ok);
      rs = a.responsaveis || [];
    }
    let sitios;
    try {
      sitios = (await sb.from("sitios").select("nome").order("nome").then(ok)).map((s) => s.nome);
    } catch (_) {
      sitios = [...cfg.SITIOS_PADRAO]; // o banco ainda não tem a lista de sítios
      aviso("Rode o arquivo atualizacao-sitios.sql no Supabase para a lista de sítios ficar salva e compartilhada.", "erro");
    }
    abrirModal(htmlFormAluno(a, rs, sitios));
    const form = $("#form-aluno");
    ligarMascaras(form);
    const campoNasc = form.elements.data_nascimento, rotIdade = form.querySelector("#idade-aluno");
    if (campoNasc && rotIdade) {
      const mostrar = () => { rotIdade.textContent = textoIdade(campoNasc.value); };
      campoNasc.addEventListener("input", mostrar);
      campoNasc.addEventListener("change", mostrar);
      mostrar();
    }
    $("#cancelar").addEventListener("click", fecharModal);
    const btnReabrir = $("#reabrir-revisao");
    if (btnReabrir) {
      btnReabrir.addEventListener(
        "click",
        seguro(async () => {
          if (!confirm("Desmarcar a revisão? O cadastro volta para “A revisar” e não poderá ser matriculado até ser revisado de novo.")) return;
          const { error } = await sb.from("alunos").update({ status_cadastro: "a_revisar", revisado_por: null, revisado_em: null }).eq("id", a.id);
          if (error) throw error;
          aviso("Revisão desmarcada: o cadastro voltou para “A revisar”.");
          fecharModal();
          if (state.view === "alunos") await ir("alunos");
        })
      );
    }

    // mostrar/ocultar campos "Qual?"
    form.querySelectorAll("select[data-toggle]").forEach((s) => {
      s.addEventListener("change", () => {
        const alvo = form.querySelector(`[data-desc="${s.dataset.toggle}"]`);
        if (alvo) alvo.hidden = s.value !== "Sim";
      });
    });
    // zona rural: no lugar da rua aparece a lista de sítios
    const ligarZona = () => {
      const marcada = form.querySelector("input[name=zona]:checked");
      const rural = !!marcada && marcada.value === "Rural";
      form.querySelectorAll("[data-rural]").forEach((e) => (e.hidden = !rural));
      form.querySelectorAll("[data-urbana]").forEach((e) => (e.hidden = rural));
    };
    form.querySelectorAll("input[name=zona]").forEach((r) => r.addEventListener("change", ligarZona));
    ligarZona();

    // botão "+": adiciona um sítio novo à lista (fica salvo para todos os usuários)
    const selSitio = form.querySelector("select[name=sitio]");
    const caixaSitio = form.querySelector(".novo-sitio");
    const campoNovo = caixaSitio.querySelector("input");
    const abrirCaixa = (abrir) => {
      caixaSitio.hidden = !abrir;
      if (abrir) {
        campoNovo.value = "";
        campoNovo.focus();
      }
    };
    $("#novo-sitio").addEventListener("click", () => abrirCaixa(caixaSitio.hidden));
    $("#cancelar-sitio").addEventListener("click", () => abrirCaixa(false));
    const adicionarSitio = seguro(async () => {
      const nome = soLetras(campoNovo.value).trim();
      if (nome.length < 2) throw new Error("Digite o nome do sítio.");
      const lista = [...selSitio.options].map((o) => o.value).filter(Boolean);
      const igual = lista.find((n) => n.toLowerCase() === nome.toLowerCase());
      if (igual) {
        selSitio.value = igual;
        abrirCaixa(false);
        aviso("Esse sítio já estava na lista e foi selecionado.");
        return;
      }
      const { error } = await sb.from("sitios").insert({ nome });
      if (error && error.code !== "23505") throw error;
      const nova = [...lista, nome].sort((x, y) => x.localeCompare(y, "pt-BR"));
      selSitio.innerHTML = opts(["", ...nova], nome);
      abrirCaixa(false);
      aviso("Sítio adicionado à lista.");
    });
    $("#add-sitio").addEventListener("click", adicionarSitio);
    campoNovo.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        adicionarSitio(e);
      }
    });
    // rótulos da filiação
    $("#composicao").addEventListener("change", (e) => {
      const rot = ROTULOS_FIL[e.target.value];
      $("#leg-r1").textContent = rot[0];
      $("#leg-r2").textContent = rot[1];
    });

    // foto
    let fotoNova = null;
    let fotoRemover = false;
    const prev = $("#foto-preview");
    const btnRem = $("#foto-remover");
    const mostrarFoto = (blob) => {
      prev.innerHTML = "";
      const img = document.createElement("img");
      img.src = URL.createObjectURL(blob);
      img.alt = "Foto 3x4";
      prev.appendChild(img);
      btnRem.hidden = !podeEditar();
    };
    if (a.foto_path) {
      baixarFoto(a.foto_path).then(mostrarFoto).catch(() => (prev.textContent = "Foto indisponível"));
    }
    $("#foto-arquivo").addEventListener(
      "change",
      seguro(async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        fotoNova = await prepararFoto(file);
        fotoRemover = false;
        mostrarFoto(fotoNova);
      })
    );
    btnRem.addEventListener("click", () => {
      fotoNova = null;
      fotoRemover = true;
      prev.textContent = "Sem foto";
      btnRem.hidden = true;
    });

    let idAtual = id;
    form.addEventListener(
      "submit",
      seguro(async (e) => {
        e.preventDefault();
        const acao = e.submitter && e.submitter.value;
        limparFaltas(form);
        const importado = a.status_cadastro === "a_revisar";
        const parcial = importado && acao === "salvar"; // guardar o progresso sem exigir tudo
        const faltas = parcial ? [] : faltasAluno(form);
        if (acao === "matricular") {
          const { count, error } = await sb.from("turmas").select("id", { count: "exact", head: true }).eq("ano_letivo", state.ano);
          if (!error && !count) {
            faltas.push({
              campo: null,
              msg: `Cadastre antes as turmas de ${state.ano} no menu Turmas (ou troque o Ano letivo no topo da tela). Para guardar o cadastro agora, clique em “Salvar”.`,
            });
          }
        }
        if (faltas.length) {
          mostrarFaltas(form, faltas);
          return;
        }
        idAtual = await salvarAluno(form, idAtual, a.foto_path, fotoNova, fotoRemover, { parcial, revisar: acao === "revisar" });
        aviso(acao === "revisar" ? "Cadastro revisado." : "Estudante salvo.");
        const nome = form.elements.nome.value.trim();
        fecharModal();
        if (acao === "matricular") await abrirNovaMatricula({ id: idAtual, nome });
        else if (state.view === "alunos") await ir("alunos");
      })
    );
  }

  async function salvarAluno(form, id, fotoAtual, fotoNova, fotoRemover, opcoes = {}) {
    const f = new FormData(form);
    const g = (k) => String(f.get(k) ?? "").trim();
    const num = (k, rot) => {
      if (!g(k)) return null;
      const n = Number(g(k).replace(",", "."));
      if (Number.isNaN(n)) throw new Error(`Valor inválido em "${rot}".`);
      return n;
    };
    const sim = (k) => g(k) === "Sim";

    if (!g("nome")) throw new Error("Informe o nome civil do estudante.");
    if (!opcoes.parcial && g("cpf") && !validarCPF(g("cpf"))) throw new Error("CPF do estudante inválido.");

    const comp = g("composicao_familiar");
    const vinc = VINCULOS[comp];
    const resp = [];
    for (const o of [1, 2]) {
      const cpf = digits(g(`r${o}_cpf`));
      if (!opcoes.parcial && cpf && !validarCPF(cpf)) throw new Error(`CPF inválido na filiação (${ROTULOS_FIL[comp][o - 1]}).`);
      resp.push({
        rid: g(`r${o}_id`),
        reg: {
          ordem: o,
          vinculo: vinc[o - 1],
          nome: g(`r${o}_nome`),
          data_nascimento: g(`r${o}_nasc`) || null,
          cpf: cpf || null,
          telefone: g(`r${o}_tel`) || null,
          email: g(`r${o}_email`) || null,
          rg: g(`r${o}_rg`) || null,
          profissao: g(`r${o}_profissao`) || null,
          endereco: g(`r${o}_endereco`) || null,
        },
      });
    }
    if (!resp[0].reg.nome) throw new Error('Informe o nome da filiação 1 (se não houver, escreva "Não declarado").');

    const aluno = {
      nome: g("nome"),
      cpf: digits(g("cpf")) || null,
      certidao_nascimento: g("certidao_nascimento") || null,
      data_nascimento: g("data_nascimento") || null,
      sexo: g("sexo") || null,
      cor_raca: g("cor_raca") || null,
      nacionalidade: g("nacionalidade") || null,
      municipio_nascimento: g("municipio_nascimento") || null,
      uf_nascimento: g("uf_nascimento") || null,
      rg: g("rg") || null,
      nis: digits(g("nis")) || null,
      telefone: g("telefone") || null,
      email: g("email") || null,
      cep: digits(g("cep")) || null,
      uf: g("uf") || null,
      municipio: g("municipio") || null,
      bairro: g("bairro") || null,
      rua: g("zona") === "Rural" ? null : g("rua") || null,
      numero: g("numero") || null,
      complemento: g("complemento") || null,
      zona: g("zona") || null,
      sitio: g("zona") === "Rural" ? g("sitio") || null : null,
      fardamento: g("fardamento") || null,
      calcado: num("calcado", "Nº do calçado"),
      peso_kg: num("peso_kg", "Peso"),
      altura_cm: num("altura_cm", "Altura"),
      restricao_alimentar: sim("restricao_alimentar"),
      restricao_alimentar_desc: sim("restricao_alimentar") ? g("restricao_alimentar_desc") || null : null,
      possui_deficiencia: sim("possui_deficiencia"),
      deficiencia_desc: sim("possui_deficiencia") ? g("possui_deficiencia_desc") || null : null,
      possui_transtorno: sim("possui_transtorno"),
      transtorno_desc: sim("possui_transtorno") ? g("possui_transtorno_desc") || null : null,
      transporte_escolar: sim("transporte_escolar"),
      bolsa_familia: sim("bolsa_familia"),
      composicao_familiar: comp,
      observacoes: g("observacoes") || null,
      tipo_estudante: g("tipo_estudante") || null,
      tipo_rg: g("tipo_rg") || null,
      tipo_certidao: g("tipo_certidao") || null,
      cartao_sus: digits(g("cartao_sus")) || null,
      tamanho_calca: g("tamanho_calca") || null,
      necessita_cuidador: sim("necessita_cuidador"),
      cid_laudo: g("cid_laudo") || null,
    };
    if (opcoes.revisar) {
      aluno.status_cadastro = "revisado";
      aluno.revisado_por = (state.perfil && state.perfil.nome) || null;
      aluno.revisado_em = new Date().toISOString();
    }

    let alunoId = id;
    if (id) {
      const { error } = await sb.from("alunos").update(aluno).eq("id", id);
      if (error) throw error;
    } else {
      alunoId = (await sb.from("alunos").insert(aluno).select("id").single().then(ok)).id;
    }

    for (const { rid, reg } of resp) {
      if (!reg.nome) {
        if (rid) {
          const { error } = await sb.from("responsaveis").delete().eq("id", rid);
          if (error) throw error;
        }
        continue;
      }
      const dados = { ...reg, aluno_id: alunoId };
      const { error } = rid ? await sb.from("responsaveis").update(dados).eq("id", rid) : await sb.from("responsaveis").insert(dados);
      if (error) throw error;
    }

    // foto (se falhar, o cadastro já está salvo)
    try {
      const caminho = `${alunoId}.jpg`;
      if (fotoNova) {
        const { error } = await sb.storage.from(BUCKET).upload(caminho, fotoNova, { upsert: true, contentType: "image/jpeg" });
        if (error) throw error;
        const r = await sb.from("alunos").update({ foto_path: caminho }).eq("id", alunoId);
        if (r.error) throw r.error;
      } else if (fotoRemover && fotoAtual) {
        await sb.storage.from(BUCKET).remove([fotoAtual]);
        const r = await sb.from("alunos").update({ foto_path: null }).eq("id", alunoId);
        if (r.error) throw r.error;
      }
    } catch (e) {
      aviso("Cadastro salvo, mas a foto não foi enviada: " + traduzErro(e), "erro");
    }
    return alunoId;
  }

  /* ====================================================================
     MATRÍCULAS
     ==================================================================== */
  function htmlDocs(m) {
    return `<div class="docs">${DOCS.map(
      ([k, l]) => `<label class="chk"><input type="checkbox" name="${k}"${m[k] ? " checked" : ""}> ${esc(l)}</label>`
    ).join("")}</div>`;
  }

  function opcoesTurma(turmas, atual) {
    return (
      '<option value="">Selecione a turma…</option>' +
      turmas
        .map((t) => {
          const livres = t.vagas - t.ocupadas;
          const bloqueada = livres <= 0 && t.id !== atual;
          return `<option value="${t.id}"${t.id === atual ? " selected" : ""}${bloqueada ? " disabled" : ""}>${esc(turmaRotulo(t))} — ${
            bloqueada ? "sem vagas" : livres + (livres === 1 ? " vaga livre" : " vagas livres")
          }</option>`;
        })
        .join("")
    );
  }

  function htmlRespLegal(aluno, m) {
    const rs = (aluno.responsaveis || []).slice().sort((a, b) => a.ordem - b.ordem);
    const ops = rs.map((r) => [r.ordem === 1 ? "f1" : "f2", `${r.vinculo} – ${r.nome}`]);
    ops.push(["outro", "Outra pessoa (informar)"], ["proprio", "O próprio estudante (maior de idade)"]);
    let tipo = m.resp_legal_tipo || "f1";
    if (!ops.some(([v]) => v === tipo)) tipo = ops[0][0];
    return `<fieldset class="resp-legal"><legend>Responsável legal que assina a declaração</legend>
      <label>Quem assina
        <select name="resp_legal_tipo">${ops.map(([v, l]) => `<option value="${v}"${v === tipo ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
      </label>
      <div class="grade outro" style="margin-top:10px" ${tipo === "outro" ? "" : "hidden"}>
        <label class="c2">Nome *<input name="resp_legal_nome" value="${val(m.resp_legal_nome)}"></label>
        <label>CPF<input name="resp_legal_cpf" inputmode="numeric" value="${val(fmtCPF(m.resp_legal_cpf))}"></label>
        <label>Parentesco<input name="resp_legal_parentesco" value="${val(m.resp_legal_parentesco)}"></label>
      </div></fieldset>`;
  }
  function ligarRespLegal(box) {
    const s = box.querySelector("select[name=resp_legal_tipo]");
    const o = box.querySelector(".outro");
    s.addEventListener("change", () => (o.hidden = s.value !== "outro"));
    ligarMascaras(box);
  }

  function lerMatricula(form) {
    const f = new FormData(form);
    const g = (k) => String(f.get(k) ?? "").trim();
    const turma = Number(g("turma_id"));
    if (!turma) throw new Error("Selecione a turma.");
    const tipo = g("resp_legal_tipo") || "f1";
    const o = {
      turma_id: turma,
      resp_legal_tipo: tipo,
      resp_legal_nome: null,
      resp_legal_cpf: null,
      resp_legal_parentesco: null,
    };
    if (tipo === "outro") {
      if (!g("resp_legal_nome")) throw new Error("Informe o nome do responsável legal.");
      if (g("resp_legal_cpf") && !validarCPF(g("resp_legal_cpf"))) throw new Error("CPF do responsável legal inválido.");
      o.resp_legal_nome = g("resp_legal_nome");
      o.resp_legal_cpf = digits(g("resp_legal_cpf")) || null;
      o.resp_legal_parentesco = g("resp_legal_parentesco") || null;
    }
    DOCS.forEach(([k]) => (o[k] = f.get(k) === "on"));
    return o;
  }

  async function viewMatriculas() {
    $("#conteudo").innerHTML = `
      <div class="barra-ferr">
        <h2>Matrículas ${esc(state.ano)}</h2>
        <input type="search" id="busca-mat" placeholder="Buscar estudante…" autocomplete="off">
        <select id="filtro-sit">
          <option value="">Todas as situações</option>
          <option value="ativa" selected>Ativas</option>
          <option value="cancelada">Canceladas</option>
          <option value="transferida">Transferidas</option>
        </select>
        <button class="btn" id="exportar">Exportar CSV</button>
        ${podeEditar() ? '<button class="btn primary" id="nova-mat">+ Nova matrícula</button>' : ""}
      </div>
      <div id="lista-mat"></div>`;
    const dados = await sb
      .from("matriculas")
      .select("*, alunos(id,nome,cpf), turmas(serie,nome,turno)")
      .eq("ano_letivo", state.ano)
      .order("id", { ascending: false })
      .limit(1000)
      .then(ok);

    const filtrados = () => {
      const termo = $("#busca-mat").value.trim().toLowerCase();
      const sit = $("#filtro-sit").value;
      return dados.filter(
        (m) => (!sit || m.situacao === sit) && (!termo || m.alunos.nome.toLowerCase().includes(termo) || digits(m.alunos.cpf).includes(digits(termo) || "§"))
      );
    };
    const desenhar = () => {
      const l = filtrados();
      $("#lista-mat").innerHTML = l.length
        ? `<div class="tabela-wrap"><table><thead><tr><th>Nº</th><th>Estudante</th><th>Turma</th><th>Situação</th><th>Documentos</th><th></th></tr></thead><tbody>
          ${l
            .map((m) => {
              const p = pendencias(m);
              return `<tr>
                <td>${esc(numMat(m))}</td><td>${esc(m.alunos.nome)}</td><td>${esc(turmaRotulo(m.turmas))}</td>
                <td><span class="tag ${m.situacao === "ativa" ? "ok" : "erro"}">${esc(SITUACOES[m.situacao])}</span></td>
                <td>${p.length ? `<span class="tag aviso" title="${esc(p.join(", "))}">${p.length} pendente(s)</span>` : '<span class="tag ok">Completa</span>'}</td>
                <td class="acoes">
                  <button class="link" data-acao="ficha" data-id="${m.id}">Ficha</button>
                  ${p.length ? `<button class="link" data-acao="pendencia" data-id="${m.id}">Declaração de pendência</button>` : ""}
                  ${podeEditar() ? `<button class="link" data-acao="editar" data-id="${m.id}">Editar</button>` : ""}
                  ${ehDirecao() ? `<button class="link perigo" data-acao="excluir" data-id="${m.id}">Excluir</button>` : podeEditar() ? `<button class="link perigo" data-acao="solicitar" data-id="${m.id}">Solicitar exclusão</button>` : ""}
                </td></tr>`;
            })
            .join("")}
          </tbody></table></div><p class="muted">${l.length} matrícula(s).</p>`
        : '<p class="muted">Nenhuma matrícula encontrada.</p>';
    };
    desenhar();

    $("#busca-mat").addEventListener("input", desenhar);
    $("#filtro-sit").addEventListener("change", desenhar);
    $("#exportar").addEventListener("click", () => {
      const linhas = [["Nº", "Estudante", "CPF", "Série", "Turma", "Turno", "Situação", "Data da matrícula", "Documentos pendentes"]];
      filtrados().forEach((m) =>
        linhas.push([numMat(m), m.alunos.nome, fmtCPF(m.alunos.cpf), m.turmas.serie, m.turmas.nome, m.turmas.turno, SITUACOES[m.situacao], fmtData(m.data_matricula), pendencias(m).join(", ")])
      );
      baixarCSV(`matriculas-${state.ano}.csv`, linhas);
    });
    if ($("#nova-mat")) $("#nova-mat").addEventListener("click", seguro(() => abrirNovaMatricula(null)));
    $("#lista-mat").addEventListener(
      "click",
      seguro(async (e) => {
        const b = e.target.closest("button[data-acao]");
        if (!b) return;
        const id = Number(b.dataset.id);
        if (b.dataset.acao === "ficha") await imprimirFicha(id);
        else if (b.dataset.acao === "pendencia") await imprimirFicha(id, true);
        else if (b.dataset.acao === "editar") await abrirEditarMatricula(id);
        else if (b.dataset.acao === "solicitar") {
          const m = dados.find((x) => x.id === id);
          await solicitarExclusao("matricula", id, m.alunos.nome, `Matrícula ${numMat(m)} – ${turmaRotulo(m.turmas)}`);
        } else if (b.dataset.acao === "excluir") {
          const m = dados.find((x) => x.id === id);
          if (
            !confirm(
              `Excluir a matrícula ${numMat(m)} de ${m.alunos.nome}?\n\nEla vai para a Lixeira, de onde você pode restaurar depois. Se o estudante apenas saiu da escola, prefira Editar → Situação (Cancelada ou Transferida), que mantém o histórico.`
            )
          )
            return;
          const { error } = await sb.rpc("mover_para_lixeira", { p_tipo: "matricula", p_id: id, p_detalhe: `Matrícula ${numMat(m)} – ${turmaRotulo(m.turmas)}` });
          if (error) throw error;
          aviso("Matrícula movida para a Lixeira.");
          await ir("matriculas");
        }
      })
    );
  }

  /* ====================================================================
     PEDIDOS DE EXCLUSÃO (secretaria solicita, direção aprova)
     ==================================================================== */
  async function solicitarExclusao(tipo, alvoId, nome, detalhe) {
    const motivo = (prompt(`Solicitar exclusão de ${tipo === "estudante" ? "estudante" : "matrícula"}: ${nome}\n\nInforme o motivo (a direção vai analisar o pedido):`) || "").trim();
    if (!motivo) return;
    const { error } = await sb.from("pedidos_exclusao").insert({
      tipo, alvo_id: alvoId, alvo_nome: nome, detalhe, motivo,
      solicitado_por: (state.perfil && state.perfil.nome) || null,
    });
    if (error) {
      if (error.code === "23505") throw new Error("Já existe um pedido de exclusão pendente para este item.");
      if (error.code === "42P01" || /pedidos_exclusao/.test(error.message || "")) throw new Error("Rode o arquivo atualizacao-exclusoes.sql no Supabase para ativar os pedidos de exclusão.");
      throw error;
    }
    aviso("Pedido enviado. A exclusão só acontece depois da aprovação da direção.");
  }

  async function viewLixeira() {
    if (!ehDirecao()) {
      $("#conteudo").innerHTML = '<p class="erro">Somente a direção acessa a Lixeira.</p>';
      return;
    }
    const itens = await sb.from("lixeira").select("*").eq("status", "na_lixeira").order("excluido_em", { ascending: false }).then(ok);
    const quando = (d) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
    $("#conteudo").innerHTML = `
      <div class="barra-ferr"><h2>Lixeira</h2></div>
      <p class="muted">Itens excluídos ficam aqui e não aparecem em listas, relatórios nem na contagem de vagas. Você pode restaurar ou apagar de vez.
      Se um estudante for restaurado, a filiação e as matrículas dele voltam juntas. Para restaurar uma matrícula, o estudante precisa estar no sistema.</p>
      <div id="area-lixeira">${
        itens.length
          ? `<div class="tabela-wrap"><table><thead><tr><th>Tipo</th><th>Item</th><th>Excluído por</th><th>Motivo</th><th></th></tr></thead><tbody>
          ${itens.map((x) => `<tr><td>${x.tipo === "estudante" ? "Estudante" : "Matrícula"}</td>
            <td>${esc(x.alvo_nome)}${x.detalhe ? `<br><span class="muted">${esc(x.detalhe)}</span>` : ""}</td>
            <td>${esc(x.excluido_por)}<br><span class="muted">${quando(x.excluido_em)}</span></td><td>${esc(x.motivo)}</td>
            <td class="acoes"><button class="link" data-acao="restaurar" data-id="${x.id}">Restaurar</button><button class="link perigo" data-acao="apagar" data-id="${x.id}">Apagar de vez</button></td></tr>`).join("")}
          </tbody></table></div>`
          : '<p class="muted">A lixeira está vazia.</p>'
      }</div>`;
    $("#area-lixeira").addEventListener(
      "click",
      seguro(async (e) => {
        const b = e.target.closest("button[data-acao]");
        if (!b) return;
        const x = itens.find((i) => i.id === Number(b.dataset.id));
        if (b.dataset.acao === "restaurar") {
          const { error } = await sb.rpc("restaurar_da_lixeira", { p_id: x.id });
          if (error) throw error;
          aviso("Restaurado.");
        } else {
          if (!confirm(`Apagar DEFINITIVAMENTE ${x.alvo_nome}?\n\nOs dados serão eliminados e não poderão mais ser recuperados.`)) return;
          const { data, error } = await sb.rpc("apagar_da_lixeira", { p_id: x.id });
          if (error) throw error;
          if (data) await sb.storage.from(BUCKET).remove([data]);
          aviso("Apagado definitivamente.");
        }
        await ir("lixeira");
      })
    );
  }

  async function viewExclusoes() {
    const pedidos = await sb.from("pedidos_exclusao").select("*").order("solicitado_em", { ascending: false }).limit(300).then(ok);
    const pend = pedidos.filter((p) => p.status === "pendente");
    const hist = pedidos.filter((p) => p.status !== "pendente");
    const quando = (d) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
    const tipoTxt = (p) => (p.tipo === "estudante" ? "Estudante" : "Matrícula");
    $("#conteudo").innerHTML = `
      <div class="barra-ferr"><h2>Pedidos de exclusão</h2></div>
      <p class="muted">A secretaria solicita; a exclusão só acontece quando a direção aprova. Fica um registro de quem pediu, quem decidiu e quando.</p>
      <h3>Aguardando decisão (${pend.length})</h3>
      <div id="area-pend">${
        pend.length
          ? `<div class="tabela-wrap"><table><thead><tr><th>Tipo</th><th>Item</th><th>Motivo</th><th>Solicitado por</th><th></th></tr></thead><tbody>
          ${pend.map((p) => `<tr><td>${tipoTxt(p)}</td><td>${esc(p.alvo_nome)}${p.detalhe ? `<br><span class="muted">${esc(p.detalhe)}</span>` : ""}</td>
            <td>${esc(p.motivo)}</td><td>${esc(p.solicitado_por)}<br><span class="muted">${quando(p.solicitado_em)}</span></td>
            <td class="acoes">${ehDirecao() ? `<button class="link perigo" data-acao="aprovar" data-id="${p.id}">Aprovar e excluir</button><button class="link" data-acao="recusar" data-id="${p.id}">Recusar</button>` : '<span class="muted">aguardando a direção</span>'}</td></tr>`).join("")}
          </tbody></table></div>`
          : '<p class="muted">Nenhum pedido pendente.</p>'
      }</div>
      <h3 style="margin-top:22px">Histórico</h3>
      ${
        hist.length
          ? `<div class="tabela-wrap"><table><thead><tr><th>Tipo</th><th>Item</th><th>Motivo</th><th>Solicitado por</th><th>Decisão</th></tr></thead><tbody>
          ${hist.map((p) => `<tr><td>${tipoTxt(p)}</td><td>${esc(p.alvo_nome)}${p.detalhe ? `<br><span class="muted">${esc(p.detalhe)}</span>` : ""}</td><td>${esc(p.motivo)}</td>
            <td>${esc(p.solicitado_por)}<br><span class="muted">${quando(p.solicitado_em)}</span></td>
            <td><span class="tag ${p.status === "aprovado" ? "erro" : "ok"}">${p.status === "aprovado" ? "Excluído" : "Recusado"}</span><br><span class="muted">${esc(p.decidido_por)} · ${quando(p.decidido_em)}</span></td></tr>`).join("")}
          </tbody></table></div>`
          : '<p class="muted">Nada decidido ainda.</p>'
      }`;
    $("#area-pend").addEventListener(
      "click",
      seguro(async (e) => {
        const b = e.target.closest("button[data-acao]");
        if (!b || !ehDirecao()) return;
        const p = pend.find((x) => x.id === Number(b.dataset.id));
        const decisao = { decidido_por: (state.perfil && state.perfil.nome) || null, decidido_em: new Date().toISOString() };
        if (b.dataset.acao === "recusar") {
          const { error } = await sb.from("pedidos_exclusao").update({ ...decisao, status: "recusado" }).eq("id", p.id);
          if (error) throw error;
          aviso("Pedido recusado.");
        } else {
          if (!confirm(`Aprovar a exclusão ${p.tipo === "estudante" ? "do estudante" : "da matrícula de"} ${p.alvo_nome}?\n\nO item vai para a Lixeira, de onde você pode restaurar depois.`)) return;
          const { error } = await sb.rpc("mover_para_lixeira", { p_tipo: p.tipo, p_id: p.alvo_id, p_motivo: p.motivo, p_detalhe: p.detalhe, p_pedido: p.id });
          if (error) throw error;
          aviso("Pedido aprovado: item movido para a Lixeira.");
        }
        await ir("exclusoes");
      })
    );
  }

  async function abrirNovaMatricula(alunoPre) {
    const turmas = await sb.from("vw_turmas_vagas").select("*").eq("ano_letivo", state.ano).order("serie").order("nome").then(ok);
    if (!turmas.length) {
      abrirModal(`<div class="modal-corpo">
        <h3>Cadastre as turmas primeiro</h3>
        <p>Ainda não há turmas cadastradas para o ano letivo <strong>${esc(state.ano)}</strong>, e a matrícula precisa de uma turma.</p>
        <p class="muted">Se você acabou de salvar um estudante, ele já está na lista de Estudantes: depois de criar as turmas, use o botão <b>Matricular</b> ao lado do nome dele. Se as turmas são de outro ano, troque o <b>Ano letivo</b> no topo da tela.</p>
        <div class="rodape-modal">
          <button class="btn" id="fechar-ok">Fechar</button>
          <button class="btn primary" id="ir-turmas">Ir para Turmas</button>
        </div></div>`);
      $("#fechar-ok").addEventListener("click", fecharModal);
      $("#ir-turmas").addEventListener("click", async () => {
        fecharModal();
        await ir("turmas");
      });
      return;
    }
    let aluno = null;
    abrirModal(`<form id="form-mat" class="modal-corpo" novalidate>
      <h3>Nova matrícula – ${esc(state.ano)}</h3>
      <div class="campo">
        <label>Estudante *</label>
        <div id="aluno-escolhido" class="escolhido">Nenhum estudante selecionado</div>
        <input type="search" id="busca-aluno-mat" placeholder="Digite o nome ou CPF para buscar…" autocomplete="off">
        <div id="res-aluno" class="resultados"></div>
      </div>
      <label>Turma (série – turma – turno) *<select name="turma_id">${opcoesTurma(turmas, null)}</select></label>
      <div id="bloco-resp"></div>
      <h4>Documentos entregues</h4>
      ${htmlDocs({})}
      <div class="rodape-modal">
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn primary">Confirmar matrícula</button>
      </div>
    </form>`);
    const form = $("#form-mat");
    $("#cancelar").addEventListener("click", fecharModal);

    const escolher = async (id) => {
      aluno = await sb.from("alunos").select("id,nome,cpf,foto_path,responsaveis(ordem,vinculo,nome)").eq("id", id).single().then(ok);
      $("#aluno-escolhido").textContent = aluno.nome;
      $("#res-aluno").innerHTML = "";
      $("#busca-aluno-mat").value = "";
      $("#bloco-resp").innerHTML = htmlRespLegal(aluno, {});
      ligarRespLegal($("#bloco-resp"));
      const chk = form.querySelector("input[name=doc_foto]");
      if (chk) chk.checked = !!aluno.foto_path;
    };

    // busca enquanto digita: carrega a lista uma vez e filtra na tela (sem diferenciar maiúsculas e acentos)
    const busca = $("#busca-aluno-mat");
    const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    let todos = null;
    const carregarTodos = async () => {
      if (!todos) {
        todos = (
          await sb.from("alunos").select("id,nome,cpf,data_nascimento,status_cadastro").order("nome").limit(3000).then(ok)
        ).map((a) => ({ ...a, _n: semAcento(a.nome), _c: digits(a.cpf) }));
      }
      return todos;
    };
    const linhaAluno = (a, bloqueado) =>
      `<button type="button" ${bloqueado ? "disabled" : `data-id="${a.id}"`}>${esc(a.nome)} <span class="muted">${a.data_nascimento ? "· " + fmtData(a.data_nascimento) : ""} ${a.cpf ? "· " + fmtCPF(a.cpf) : ""}${bloqueado ? " · A revisar (revise antes de matricular)" : ""}</span></button>`;
    const buscar = seguro(async () => {
      const termo = semAcento(busca.value).trim();
      if (!termo) {
        $("#res-aluno").innerHTML = "";
        return;
      }
      const lista = await carregarTodos();
      const partes = termo.split(/\s+/);
      const d = digits(termo);
      const acha = (a) => (d.length >= 3 && a._c.includes(d)) || partes.every((p) => a._n.includes(p));
      const pontua = (a) => (a._n.startsWith(termo) ? 0 : a._n.split(" ").some((w) => w.startsWith(partes[0])) ? 1 : 2);
      const achados = lista.filter(acha).sort((x, y) => pontua(x) - pontua(y) || x._n.localeCompare(y._n));
      const ok_ = achados.filter((a) => a.status_cadastro !== "a_revisar");
      const rev = achados.filter((a) => a.status_cadastro === "a_revisar");
      let html = ok_.slice(0, 15).map((a) => linhaAluno(a, false)).join("");
      if (ok_.length > 15) html += `<p class="muted">Mostrando 15 de ${ok_.length}. Continue digitando para refinar.</p>`;
      if (rev.length) html += `<p class="muted" style="margin:6px 0 2px">Ainda não revisados (não podem ser matriculados):</p>` + rev.slice(0, 5).map((a) => linhaAluno(a, true)).join("");
      $("#res-aluno").innerHTML = html || '<p class="muted">Nenhum estudante encontrado. Cadastre-o em Estudantes.</p>';
    });
    busca.addEventListener("keydown", (e) => {
      if (e.key === "Enter") e.preventDefault();
    });
    busca.addEventListener("input", buscar);
    busca.addEventListener("focus", () => { carregarTodos().catch(() => {}); });
    $("#res-aluno").addEventListener("click", seguro(async (e) => {
      const b = e.target.closest("button[data-id]");
      if (b) await escolher(Number(b.dataset.id));
    }));
    if (alunoPre) await escolher(alunoPre.id);

    form.addEventListener(
      "submit",
      seguro(async (e) => {
        e.preventDefault();
        limparFaltas(form);
        const faltas = faltasMatricula(form, aluno);
        if (faltas.length) {
          mostrarFaltas(form, faltas);
          return;
        }
        const h = new Date();
        const hoje = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`; // data local (não UTC)
        const dados = { ...lerMatricula(form), aluno_id: aluno.id, ano_letivo: state.ano, data_matricula: hoje };
        const nova = await sb.from("matriculas").insert(dados).select("id,ano_letivo").single().then(ok);
        abrirModal(`<div class="modal-corpo">
          <h3>Matrícula realizada</h3>
          <p>Nº <strong>${esc(numMat(nova))}</strong> – ${esc(aluno.nome)}.</p>
          ${pendencias(dados).length ? `<p class="muted">Há documentos pendentes: a declaração de pendência já sai junto com a ficha.</p>` : ""}
          <div class="rodape-modal">
            <button class="btn" id="fechar-ok">Fechar</button>
            <button class="btn primary" id="imprimir-ok">Imprimir ficha</button>
          </div></div>`);
        $("#fechar-ok").addEventListener("click", async () => {
          fecharModal();
          await ir(state.view);
        });
        $("#imprimir-ok").addEventListener("click", () => imprimirFicha(nova.id));
      })
    );
  }

  async function abrirEditarMatricula(id) {
    const m = await sb.from("matriculas").select("*, alunos(id,nome,responsaveis(ordem,vinculo,nome))").eq("id", id).single().then(ok);
    const turmas = await sb.from("vw_turmas_vagas").select("*").eq("ano_letivo", m.ano_letivo).order("serie").order("nome").then(ok);
    abrirModal(`<form id="form-mat" class="modal-corpo" novalidate>
      <h3>Matrícula ${esc(numMat(m))}</h3>
      <p><strong>${esc(m.alunos.nome)}</strong></p>
      <div class="grade">
        <label class="c2">Turma<select name="turma_id">${opcoesTurma(turmas, m.turma_id)}</select></label>
        <label>Situação<select name="situacao">${Object.entries(SITUACOES).map(([k, l]) => `<option value="${k}"${k === m.situacao ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>
      <div id="bloco-resp" style="margin-top:12px">${htmlRespLegal(m.alunos, m)}</div>
      <h4>Documentos entregues</h4>
      ${htmlDocs(m)}
      <div class="rodape-modal">
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn primary">Salvar</button>
      </div>
    </form>`);
    ligarRespLegal($("#bloco-resp"));
    $("#cancelar").addEventListener("click", fecharModal);
    $("#form-mat").addEventListener(
      "submit",
      seguro(async (e) => {
        e.preventDefault();
        limparFaltas(e.target);
        const faltas = faltasMatricula(e.target, true);
        if (faltas.length) {
          mostrarFaltas(e.target, faltas);
          return;
        }
        const dados = { ...lerMatricula(e.target), situacao: new FormData(e.target).get("situacao") };
        const { error } = await sb.from("matriculas").update(dados).eq("id", id);
        if (error) throw error;
        aviso("Matrícula atualizada.");
        fecharModal();
        await ir("matriculas");
      })
    );
  }

  /* ====================================================================
     TURMAS
     ==================================================================== */
  async function viewTurmas() {
    const turmas = await sb.from("vw_turmas_vagas").select("*").eq("ano_letivo", state.ano).order("serie").order("nome").then(ok);
    $("#conteudo").innerHTML = `<div id="area-turmas">
      <div class="barra-ferr">
        <h2>Turmas ${esc(state.ano)}</h2>
        ${podeEditar() ? '<button class="btn primary" id="nova-turma">+ Nova turma</button>' : ""}
      </div>
      ${
        turmas.length
          ? `<div class="tabela-wrap"><table><thead><tr><th>Série</th><th>Turma</th><th>Turno</th><th>Vagas</th><th>Matriculados</th><th>Livres</th><th></th></tr></thead><tbody>
          ${turmas
            .map(
              (t) => `<tr><td>${esc(t.serie)}</td><td>${esc(t.nome)}</td><td>${esc(t.turno)}</td><td>${t.vagas}</td><td>${t.ocupadas}</td><td>${Math.max(t.vagas - t.ocupadas, 0)}</td>
            <td class="acoes"><button class="link" data-acao="frequencia" data-id="${t.id}">Lista de frequência</button>
            ${podeEditar() ? `<button class="link" data-acao="editar" data-id="${t.id}">Editar</button>` : ""}
            ${ehDirecao() ? `<button class="link perigo" data-acao="excluir" data-id="${t.id}">Excluir</button>` : ""}</td></tr>`
            )
            .join("")}
          </tbody></table></div>`
          : `<p class="muted">Nenhuma turma cadastrada para ${esc(state.ano)}. ${podeEditar() ? "Clique em “+ Nova turma”." : ""}</p>`
      }</div>`;
    if ($("#nova-turma")) $("#nova-turma").addEventListener("click", () => abrirTurma({}));
    $("#area-turmas").addEventListener(
      "click",
      seguro(async (e) => {
        const b = e.target.closest("button[data-acao]");
        if (!b) return;
        const t = turmas.find((x) => x.id === Number(b.dataset.id));
        if (b.dataset.acao === "frequencia") await imprimirFrequencia(t.id);
        else if (b.dataset.acao === "editar") abrirTurma(t);
        else if (b.dataset.acao === "excluir") {
          if (!confirm(`Excluir a turma ${turmaRotulo(t)}? (Só é possível se não houver matrículas nela.)`)) return;
          const { error } = await sb.from("turmas").delete().eq("id", t.id);
          if (error) throw error;
          aviso("Turma excluída.");
          await ir("turmas");
        }
      })
    );
  }

  function abrirTurma(t) {
    abrirModal(`<form id="form-turma" class="modal-corpo">
      <h3>${t.id ? "Editar turma" : "Nova turma"}</h3>
      <div class="grade">
        <label>Ano letivo *<input type="number" name="ano_letivo" required min="2000" max="2100" value="${val(t.ano_letivo ?? state.ano)}"></label>
        <label>Série *<select name="serie" required>${opts(["", ...cfg.SERIES], t.serie || "")}</select></label>
        <label>Turma *<input name="nome" required list="lista-turmas" value="${val(t.nome)}"></label>
        <datalist id="lista-turmas">${cfg.TURMAS_NOMES.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
        <label>Turno *<select name="turno" required>${opts(["", ...cfg.TURNOS], t.turno || "")}</select></label>
        <label>Vagas *<input type="number" name="vagas" required min="0" value="${val(t.vagas ?? 40)}"></label>
      </div>
      <div class="rodape-modal">
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn primary">Salvar</button>
      </div></form>`);
    $("#cancelar").addEventListener("click", fecharModal);
    $("#form-turma").addEventListener(
      "submit",
      seguro(async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const dados = {
          ano_letivo: Number(f.get("ano_letivo")),
          serie: String(f.get("serie")).trim(),
          nome: String(f.get("nome")).trim(),
          turno: String(f.get("turno")).trim(),
          vagas: Number(f.get("vagas")),
        };
        const { error } = t.id ? await sb.from("turmas").update(dados).eq("id", t.id) : await sb.from("turmas").insert(dados);
        if (error) throw error;
        aviso("Turma salva.");
        fecharModal();
        await ir("turmas");
      })
    );
  }

  /* ====================================================================
     RELATÓRIO
     ==================================================================== */
  async function buscarTodas(montar) {
    const tam = 1000;
    let tudo = [];
    for (let i = 0; ; i += tam) {
      const lote = await montar(i, i + tam - 1).then(ok);
      tudo = tudo.concat(lote);
      if (lote.length < tam) break;
    }
    return tudo;
  }

  const contar = (lista, chave) => {
    const m = new Map();
    lista.forEach((x) => {
      const k = chave(x);
      m.set(k, (m.get(k) || 0) + 1);
    });
    return m;
  };
  function ordenar(mapa, ordem) {
    const linhas = ordem.map((k) => [k, mapa.get(k) || 0]);
    [...mapa.entries()]
      .filter(([k]) => !ordem.includes(k))
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]), "pt-BR"))
      .forEach((e) => linhas.push(e));
    return linhas.filter(([k, n]) => n > 0 || !/^Não informad/.test(k));
  }

  function calcularRelatorio(mats, turmas) {
    const al = mats.map((m) => m.alunos);
    const simNao = (b) => (b ? "Sim" : "Não");
    const sitios = new Map();
    al.filter((a) => a.zona === "Rural").forEach((a) => {
      const bruto = (a.sitio || "").trim();
      const chave = bruto.toLowerCase();
      const atual = sitios.get(chave) || { nome: bruto || "Sem sítio informado", n: 0 };
      atual.n++;
      sitios.set(chave, atual);
    });
    return {
      total: mats.length,
      turmas,
      turnos: ordenar(contar(mats, (m) => m.turmas.turno), cfg.TURNOS),
      genero: ordenar(contar(al, (a) => a.sexo || "Não informado"), ["Feminino", "Masculino", "Não informado"]),
      zona: ordenar(contar(al, (a) => a.zona || "Não informada"), ["Urbana", "Rural", "Não informada"]),
      bolsa: ordenar(contar(al, (a) => simNao(a.bolsa_familia)), ["Sim", "Não"]),
      transporte: ordenar(contar(al, (a) => simNao(a.transporte_escolar)), ["Sim", "Não"]),
      ruraisTotal: al.filter((a) => a.zona === "Rural").length,
      sitios: [...sitios.values()]
        .sort((x, y) => y.n - x.n || x.nome.localeCompare(y.nome, "pt-BR"))
        .map((s) => [s.nome, s.n]),
    };
  }

  const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
  function cartaoRel(titulo, linhas, total, nota) {
    return `<div class="rel-card"><h3>${esc(titulo)}</h3>
      <div class="rel-corpo">${
        linhas.length
          ? linhas
              .map(
                ([rot, n]) => `<div class="rel-linha"><span class="rot">${esc(rot)}</span><b>${n}</b><span class="pc">${pct(n, total)}%</span>
                <div class="barra"><span style="width:${pct(n, total)}%"></span></div></div>`
              )
              .join("")
          : '<p class="muted">Sem dados.</p>'
      }</div>
      ${nota ? `<p class="muted nota">${esc(nota)}</p>` : ""}</div>`;
  }

  function htmlRelatorio(r) {
    const somaOcup = r.turmas.reduce((s, t) => s + t.ocupadas, 0);
    const somaVagas = r.turmas.reduce((s, t) => s + t.vagas, 0);
    return `<h2>Relatório – ${esc(state.ano)}</h2>
      <p class="muted">Considera as matrículas <b>ativas</b> do ano letivo ${esc(state.ano)}.</p>
      <div class="kpis"><div class="kpi"><b>${r.total}</b><span>total de estudantes matriculados</span></div></div>
      <div class="rel-grid">
        ${cartaoRel("Estudantes por turno", r.turnos, r.total)}
        ${cartaoRel("Estudantes por gênero", r.genero, r.total)}
        ${cartaoRel("Zona urbana e rural", r.zona, r.total)}
        ${cartaoRel("Recebem Bolsa Família", r.bolsa, r.total)}
        ${cartaoRel("Utilizam o transporte escolar", r.transporte, r.total)}
        ${cartaoRel("Estudantes por sítio (zona rural)", r.sitios, r.ruraisTotal, r.ruraisTotal ? `Percentual sobre os ${r.ruraisTotal} estudantes da zona rural.` : "Nenhum estudante da zona rural cadastrado.")}
      </div>
      <h3 class="rel-sub">Estudantes por turma</h3>
      ${
        r.turmas.length
          ? `<div class="tabela-wrap"><table><thead><tr><th>Turma</th><th>Matriculados</th><th>Vagas</th><th>Livres</th><th>Lista de frequência</th></tr></thead><tbody>
          ${r.turmas
            .map(
              (t) => `<tr><td>${esc(turmaRotulo(t))}</td><td>${t.ocupadas}</td><td>${t.vagas}</td><td>${Math.max(t.vagas - t.ocupadas, 0)}</td>
              <td><button class="btn peq" data-acao="frequencia" data-id="${t.id}">Imprimir lista</button></td></tr>`
            )
            .join("")}
          <tr class="total"><td>Total</td><td>${somaOcup}</td><td>${somaVagas}</td><td>${Math.max(somaVagas - somaOcup, 0)}</td><td></td></tr>
          </tbody></table></div>`
          : `<p class="muted">Nenhuma turma cadastrada para ${esc(state.ano)}.</p>`
      }`;
  }

  async function viewRelatorio() {
    const [mats, turmas] = await Promise.all([
      buscarTodas((a, b) =>
        sb
          .from("matriculas")
          .select("id,turmas(turno),alunos(sexo,zona,sitio,bolsa_familia,transporte_escolar)")
          .eq("ano_letivo", state.ano)
          .eq("situacao", "ativa")
          .order("id")
          .range(a, b)
      ),
      sb.from("vw_turmas_vagas").select("*").eq("ano_letivo", state.ano).order("serie").order("nome").then(ok),
    ]);
    $("#conteudo").innerHTML = `<div id="area-rel">${htmlRelatorio(calcularRelatorio(mats, turmas))}</div>`;
    $("#area-rel").addEventListener(
      "click",
      seguro(async (e) => {
        const b = e.target.closest("button[data-acao=frequencia]");
        if (b) await imprimirFrequencia(Number(b.dataset.id));
      })
    );
  }

  /* ====================================================================
     LISTA DE FREQUÊNCIA (impressão / PDF)
     ==================================================================== */
  function frequenciaHTML(t, nomes) {
    const alt = Math.max(5.2, Math.min(9, 236 / nomes.length)).toFixed(2); // ajusta a altura das linhas para caber em uma folha
    const info = [
      `Série: <b>${esc(t.serie)}</b>`,
      t.nome !== t.serie ? `Turma: <b>${esc(t.nome)}</b>` : "",
      `Turno: <b>${esc(t.turno)}</b>`,
      `Ano letivo: <b>${esc(t.ano_letivo)}</b>`,
      `Estudantes: <b>${nomes.length}</b>`,
    ]
      .filter(Boolean)
      .join(" &nbsp;·&nbsp; ");
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Lista de frequência – ${esc(turmaRotulo(t))}</title>
      <style>
        @page { size: A4; margin: 10mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; color: #000; margin: 0; }
        h1 { font-size: 12.5pt; text-align: center; text-transform: uppercase; margin: 0 0 2mm; }
        .info { text-align: center; font-size: 10.5pt; }
        h2 { text-align: center; font-size: 14pt; letter-spacing: .08em; margin: 4mm 0 2mm; }
        .data { text-align: right; margin-bottom: 2mm; }
        table { width: 100%; border-collapse: collapse; }
        thead { display: table-header-group; }
        tr { page-break-inside: avoid; }
        th { border: 1px solid #000; background: #eee; font-size: 9pt; height: 6mm; text-align: left; padding: 0 2mm; }
        td { border: 1px solid #000; height: ${alt}mm; padding: 0 2mm; line-height: 1.1; vertical-align: middle; }
        td.n { width: 10mm; text-align: center; }
        td.nome { width: 88mm; }
        th.n { text-align: center; }
      </style></head><body>
      <h1>${esc(cfg.ESCOLA_NOME)}</h1>
      <div class="info">${info}</div>
      <h2>LISTA DE FREQUÊNCIA</h2>
      <div class="data">Data: ____/____/________</div>
      <table>
        <thead><tr><th class="n">Nº</th><th>Nome do estudante</th><th>Assinatura</th></tr></thead>
        <tbody>${nomes.map((n, i) => `<tr><td class="n">${i + 1}</td><td class="nome">${esc(n)}</td><td></td></tr>`).join("")}</tbody>
      </table></body></html>`;
  }

  async function imprimirFrequencia(turmaId) {
    const w = window.open("", "_blank"); // abre já no clique, para o navegador não bloquear
    if (!w) {
      aviso("O navegador bloqueou a janela. Permita pop-ups para este site e tente de novo.", "erro");
      return;
    }
    w.document.write("<p style='font-family:sans-serif'>Preparando a lista…</p>");
    try {
      const t = await sb.from("turmas").select("*").eq("id", turmaId).single().then(ok);
      const mats = await buscarTodas((a, b) =>
        sb.from("matriculas").select("id,alunos(nome)").eq("turma_id", turmaId).eq("situacao", "ativa").order("id").range(a, b)
      );
      const nomes = mats
        .map((m) => m.alunos.nome)
        .sort((x, y) => x.localeCompare(y, "pt-BR", { sensitivity: "base" })); // ordem alfabética
      if (!nomes.length) {
        w.close();
        aviso("Esta turma ainda não tem estudantes matriculados.", "erro");
        return;
      }
      w.document.open();
      w.document.write(frequenciaHTML(t, nomes));
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 400);
    } catch (e) {
      w.close();
      aviso(traduzErro(e), "erro");
    }
  }

  /* ====================================================================
     FICHA DE MATRÍCULA (impressão / PDF)
     ==================================================================== */
  function respLegal(m, a) {
    const rs = a.responsaveis || [];
    const por = (o) => rs.find((r) => r.ordem === o);
    // maior de idade (18+): as declarações saem no nome e CPF do próprio estudante
    const idade = calcIdade(a.data_nascimento);
    if (idade !== null && idade >= 18) return { nome: a.nome, cpf: a.cpf, proprio: true };
    if (m.resp_legal_tipo === "outro") return { nome: m.resp_legal_nome, cpf: m.resp_legal_cpf, proprio: false };
    if (m.resp_legal_tipo === "proprio") return { nome: a.nome, cpf: a.cpf, proprio: true };
    const r = m.resp_legal_tipo === "f2" ? por(2) : por(1);
    return r ? { nome: r.nome, cpf: r.cpf, proprio: false } : { nome: "", cpf: "", proprio: false };
  }

  const preencher = (tpl, v) =>
    esc(tpl).replace(/\{\{(\w+)\}\}/g, (_, k) => `<strong>${esc(v[k]) || "______________________"}</strong>`);

  function fichaHTML(m, fotoUrl, soPendencia) {
    const a = m.alunos;
    const t = m.turmas;
    const rs = (a.responsaveis || []).slice().sort((x, y) => x.ordem - y.ordem);
    const rl = respLegal(m, a);
    const pend = pendencias(m);
    const comp = a.composicao_familiar || "mae_pai";
    const F = (rot, v, w = "w25") => `<div class="f ${w}"><span>${esc(rot)}</span><b>${esc(v) || "&nbsp;"}</b></div>`;
    const SN = (b, d) => (b ? "Sim" + (d ? " – " + d : "") : "Não");
    const valores = {
      RESPONSAVEL: rl.nome,
      CPF: fmtCPF(rl.cpf),
      ESTUDANTE: a.nome,
      TURMA: turmaRotulo(t),
      ANO: String(m.ano_letivo),
    };
    const assinaturas = `
      <div class="ass">
        <div><div class="linha"></div>${esc(rl.proprio ? "Estudante" : "Responsável legal")}</div>
        <div><div class="linha"></div>Secretaria da escola</div>
      </div>`;
    // data da declaração = data da matrícula
    const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    const dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(m.data_matricula || ""));
    const dataExtenso = dm ? `${Number(dm[3])} de ${MESES[Number(dm[2]) - 1]} de ${dm[1]}` : "______ de ____________________ de ________";
    const dataLinha = `<p class="data">${esc(cfg.CIDADE)}, ${dataExtenso}.</p>`;

    const urlLogo = (p) => new URL(p, document.baseURI).href;
    const logos = `<div class="logos">
        ${cfg.LOGO_ESQUERDA ? `<img class="lg-esq" src="${esc(urlLogo(cfg.LOGO_ESQUERDA))}" alt="">` : "<span></span>"}
        ${cfg.LOGO_CENTRO ? `<img class="lg-cen" src="${esc(urlLogo(cfg.LOGO_CENTRO))}" alt="">` : "<span></span>"}
        ${cfg.LOGO_DIREITA ?`<img class="lg-dir" src="${esc(urlLogo(cfg.LOGO_DIREITA))}" alt="">` : "<span></span>"}
      </div>`;

    const paginaPendencia = pend.length
      ? `<section class="pagina ${soPendencia ? "" : "quebra"}">
          ${logos}
          <h2>${esc(cfg.ESCOLA_NOME)}</h2>
          <h1>${esc(cfg.PENDENCIA_TITULO)}</h1>
          <p class="txt">${preencher(rl.proprio ? cfg.PENDENCIA_ABERTURA_PROPRIO : cfg.PENDENCIA_ABERTURA, valores)}</p>
          <ul class="pend">${pend.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
          <p class="txt">${esc(cfg.PENDENCIA_FECHAMENTO)}</p>
          ${dataLinha}
          ${assinaturas}
        </section>`
      : "";

    const paginaFicha = soPendencia
      ? ""
      : `<section class="pagina">
          ${logos}
          <div class="cab">
            <div class="foto">${fotoUrl ? `<img src="${fotoUrl}" alt="">` : "FOTO<br>3x4"}</div>
            <div class="tit">
              <h2>${esc(cfg.ESCOLA_NOME)}</h2>
              <h1>FICHA DE MATRÍCULA</h1>
              <div>Ano letivo: <b>${esc(m.ano_letivo)}</b> &nbsp;·&nbsp; Nº da matrícula: <b>${esc(numMat(m))}</b></div>
              <div>Situação: <b>${esc(SITUACOES[m.situacao])}</b> &nbsp;·&nbsp; Data da matrícula: <b>${fmtData(m.data_matricula)}</b></div>
            </div>
          </div>

          <h3>Matrícula</h3>
          <div class="row">${F("Série", t.serie, "w33")}${F("Turno", t.turno, "w33")}${F("Turma", t.nome, "w33")}</div>

          <h3>Estudante</h3>
          <div class="row">
            ${F("Nome civil", a.nome, "w66")}${F("CPF", fmtCPF(a.cpf), "w33")}
            ${F("Nº da certidão de nascimento", a.certidao_nascimento, "w50")}${F("Data de nascimento", fmtData(a.data_nascimento), "w25")}${F("Sexo", a.sexo, "w25")}
            ${F("Raça/cor", a.cor_raca)}${F("Nacionalidade", a.nacionalidade)}${F("Município de nascimento", a.municipio_nascimento)}${F("UF", a.uf_nascimento)}
            ${F("RG", a.rg)}${F("NIS", a.nis)}${F("Telefone", a.telefone)}${F("E-mail", a.email)}
          </div>

          <h3>Endereço</h3>
          <div class="row">
            ${a.zona === "Rural" ? F("Sítio / comunidade", a.sitio, "w50") : F("Rua", a.rua, "w50")}${F("Número", a.numero, "w25")}${F("Complemento", a.complemento, "w25")}
            ${F("Bairro", a.bairro, "w33")}${F("Município", a.municipio, "w33")}${F("Estado", a.uf, "w16")}${F("Zona", a.zona, "w16")}
            ${F("CEP", fmtCEP(a.cep), "w25")}
          </div>

          <h3>Informações adicionais</h3>
          <div class="row">
            ${F("Fardamento", a.fardamento)}${F("Nº do calçado", a.calcado)}${F("Peso (kg)", a.peso_kg)}${F("Altura (cm)", a.altura_cm)}
            ${F("Restrição alimentar?", SN(a.restricao_alimentar, a.restricao_alimentar_desc), "w50")}${F("Transporte da escola?", SN(a.transporte_escolar), "w25")}${F("Bolsa Família?", SN(a.bolsa_familia), "w25")}
            ${F("Deficiência, TEA ou altas habilidades/superdotação?", SN(a.possui_deficiencia, a.deficiencia_desc), "w50")}${F("Transtorno(s) que impacta(m) a aprendizagem?", SN(a.possui_transtorno, a.transtorno_desc), "w50")}
            ${a.observacoes ? F("Observações", a.observacoes, "w100") : ""}
          </div>

          <h3>Filiação</h3>
          ${
            rs.length
              ? rs
                  .map(
                    (r) => `<div class="row">${F(ROTULOS_FIL[comp][r.ordem - 1], r.nome, "w28")}${F("Nascimento", fmtData(r.data_nascimento), "w14")}${F("CPF", fmtCPF(r.cpf), "w18")}${F("Telefone", r.telefone, "w16")}${F("E-mail", r.email, "w22")}</div>`
                  )
                  .join("")
              : '<div class="row">' + F("Filiação", "", "w100") + "</div>"
          }

          <h3>Documentos entregues</h3>
          <div class="docs">${DOCS.map(([k, l]) => `<div><span class="cx">${m[k] ? "X" : ""}</span> ${esc(l)}</div>`).join("")}</div>

          <div class="decl">
            <h3>${esc(cfg.DECLARACAO_TITULO)}</h3>
            <p class="txt">${preencher(rl.proprio ? cfg.DECLARACAO_ABERTURA_PROPRIO : cfg.DECLARACAO_ABERTURA, valores)}</p>
            <ol>${cfg.DECLARACAO_ITENS.map((i) => `<li>${esc(i)}</li>`).join("")}</ol>
            ${dataLinha}
            ${assinaturas}
          </div>
        </section>`;

    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Ficha de matrícula ${esc(numMat(m))}</title>
      <style>
        @page { size: A4; margin: 11mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; color: #000; margin: 0; }
        .pagina.quebra { page-break-before: always; }
        h1 { font-size: 15pt; margin: 4px 0; }
        h2 { font-size: 10.5pt; margin: 0; text-transform: uppercase; }
        h3 { font-size: 9pt; text-transform: uppercase; background: #e8e8e8; padding: 1px 6px; margin: 6px 0 2px; }
        .logos { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 6px; }
        .lg-esq { height: 12mm; width: auto; justify-self: start; }
        .lg-cen { height: 16mm; width: auto; justify-self: center; }
        .lg-dir { height: 16mm; width: auto; justify-self: end; }
        .cab { display: flex; gap: 14px; align-items: flex-start; }
        .tit { flex: 1; text-align: center; line-height: 1.5; padding-top: 4px; }
        .foto { width: 30mm; height: 40mm; border: 1px solid #000; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 8pt; color: #555; flex: none; overflow: hidden; order: 2; }
        .foto img { width: 100%; height: 100%; object-fit: cover; }
        .row { display: flex; flex-wrap: wrap; }
        .f { padding: 1px 5px 2px; border-bottom: 1px solid #888; }
        .f span { display: block; font-size: 6.5pt; color: #444; text-transform: uppercase; }
        .f b { display: block; font-weight: normal; min-height: 11px; word-break: break-word; }
        .w14 { width: 14%; } .w16 { width: 16.66%; } .w18 { width: 18%; } .w22 { width: 22%; } .w25 { width: 25%; } .w28 { width: 28%; } .w33 { width: 33.33%; } .w50 { width: 50%; } .w66 { width: 66.66%; } .w100 { width: 100%; }
        .docs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px 10px; padding: 3px 6px; }
        .cx { display: inline-block; width: 11px; height: 11px; border: 1px solid #000; text-align: center; line-height: 10px; font-size: 9px; vertical-align: -1px; margin-right: 3px; }
        .decl { margin-top: 8px; page-break-inside: avoid; }
        .txt { text-align: justify; line-height: 1.5; margin: 6px 0; }
        ol { margin: 4px 0 4px 18px; padding: 0; line-height: 1.45; text-align: justify; }
        ul.pend { line-height: 1.7; }
        .data { margin: 10px 0 0; }
        .ass { display: flex; gap: 30px; margin-top: 26px; text-align: center; }
        .ass > div { flex: 1; }
        .linha { border-top: 1px solid #000; margin-bottom: 3px; }
        .pagina > h2, .pagina > h1 { text-align: center; }
      </style></head><body>${paginaFicha}${paginaPendencia}</body></html>`;
  }

  async function imprimirFicha(id, soPendencia = false) {
    const w = window.open("", "_blank"); // abre já no clique, para o navegador não bloquear
    if (!w) {
      aviso("O navegador bloqueou a janela. Permita pop-ups para este site e tente de novo.", "erro");
      return;
    }
    w.document.write("<p style='font-family:sans-serif'>Preparando a ficha…</p>");
    try {
      const m = await sb.from("matriculas").select("*, alunos(*, responsaveis(*)), turmas(*)").eq("id", id).single().then(ok);
      let fotoUrl = "";
      if (m.alunos.foto_path && !soPendencia) {
        try {
          fotoUrl = await blobParaDataURL(await baixarFoto(m.alunos.foto_path));
        } catch (_) {
          /* segue sem foto */
        }
      }
      w.document.open();
      w.document.write(fichaHTML(m, fotoUrl, soPendencia));
      w.document.close();
      w.focus();
      // espera as imagens (logos e foto) carregarem antes de abrir a impressão
      const carregando = Array.from(w.document.images)
        .filter((img) => !img.complete)
        .map((img) => new Promise((res) => { img.onload = img.onerror = res; }));
      await Promise.race([Promise.all(carregando), new Promise((res) => setTimeout(res, 5000))]);
      setTimeout(() => w.print(), 300);
    } catch (e) {
      w.close();
      aviso(traduzErro(e), "erro");
    }
  }

  /* ====================================================================
     INICIALIZAÇÃO
     ==================================================================== */
  $("#login-escola").textContent = cfg.ESCOLA_NOME;
  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    btn.disabled = true;
    $("#login-erro").textContent = "";
    const f = new FormData(e.target);
    const { error } = await sb.auth.signInWithPassword({ email: String(f.get("email")).trim(), password: String(f.get("senha")) });
    btn.disabled = false;
    if (error) {
      $("#login-erro").textContent = "E-mail ou senha incorretos.";
      return;
    }
    e.target.reset();
    await iniciar();
  });
  $("#menu").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]");
    if (b) ir(b.dataset.view);
  });
  $("#ano").addEventListener("change", (e) => {
    const n = Number(e.target.value);
    if (n >= 2000 && n <= 2100) {
      state.ano = n;
      ir(state.view);
    }
  });
  $("#btn-sair").addEventListener("click", async () => {
    await sb.auth.signOut();
    mostrarLogin();
  });
  sb.auth.onAuthStateChange((evento) => {
    if (evento === "SIGNED_OUT") mostrarLogin();
  });

  iniciar();
})();
