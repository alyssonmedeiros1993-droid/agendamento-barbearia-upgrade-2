/* ============================================================================
   Barbearia Upgrade 2 — página do cliente (GitHub Pages + Google Apps Script)
   Segue DESIGN-RIAN.md à risca: hero com close de corte real, prova social
   perto do botão de confirmar, VIP só com o nome, "só X horários hoje" com o
   número real, combo pré-selecionado, identificação automática sem botão,
   overlay "Agendando seu horário…" ao confirmar.
   ----------------------------------------------------------------------------
   PASSO ÚNICO DE CONFIGURAÇÃO: cole a URL do Web App do Apps Script NOVO
   em CONFIG.API_URL (ver SETUP-UPGRADE2.md). Enquanto a URL estiver vazia,
   a página roda em MODO EXEMPLO com dados de exemplo locais e mostra um
   aviso visível — NENHUM agendamento é salvo e nada finge que foi.
   ========================================================================== */
const CONFIG = {
  // ▼▼▼ URL DO EXEC UPGRADE2 (implantada 22/12/2026, Apps Script novo) ▼▼▼
  API_URL: "https://script.google.com/macros/s/AKfycbzZmDwm6Enn5Qongou9vLr7jLI6qQta0ulD53FhGrDcoLMgIfDRDSvCyekNf-e3Kf3jLQ/exec",
  WHATSAPP: "5584996417118",
  PIX_KEY: "62.000.184/0001-47",
  OPEN_HOUR: 9, CLOSE_HOUR: 21, SLOT_MIN: 30,
  DAYS_AHEAD: 14,
};
/* Data de HOJE no horário local. Nunca usar new Date().toISOString()
   para "hoje": depois das 21h ele já é o dia seguinte em UTC. */
function localToday(d){
  const n = d || new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}
function addDaysStr(iso, n){
  const [y, m, d] = iso.split("-").map(Number);
  return localToday(new Date(y, m - 1, d + n));
}

/* ---------- preços e regras (iguais aos do backend v1) ---------- */
const PRICES = {
  avulso:     { corte: 50, barba: 50, combo: 100, sobrancelha: 20, progressiva: 80 },
  socioSegTer:{ corte: 30, barba: 30, combo: 50,  sobrancelha: 10, progressiva: 80 },
  socioQuaDom:{ corte: 40, barba: 40, combo: 70,  sobrancelha: 10, progressiva: 80 },
};
const DURATIONS = { corte: 30, barba: 30, combo: 60, sobrancelha: 30, progressiva: 30 };
const SERVICE_LABEL = {
  corte: "Corte", barba: "Barba", combo: "Combo corte + barba",
  sobrancelha: "Sobrancelha", progressiva: "Progressiva",
};
const SERVICE_DESC = {
  corte: "Corte pensado para o formato do seu rosto — não é o mesmo corte para todo mundo.",
  barba: "Barba desenhada, alinhada, com a navalha no acabamento.",
  combo: "Cabelo e barba na mesma visita: você sai pronto.",
  sobrancelha: "Sobrancelha alinhada no formato do seu rosto.",
  progressiva: "Cabelo alinhado, com brilho.",
};
/* Detalhe que só aparece depois do toque no cartão (decisão §1.1). */
const SERVICE_DETAIL = {
  corte: "Lavagem, corte com visagismo e acabamento. 30 min. O corte leva em conta o formato do rosto, o caimento do cabelo e o estilo de quem senta na cadeira.",
  barba: "Desenho, alinhamento, navalha no acabamento e balm. 30 min.",
  combo: "Corte + barba na mesma visita, com o acabamento dos dois. 60 min.",
  sobrancelha: "Desenho e alinhamento no formato do rosto. 30 min.",
  progressiva: "Alinhamento e brilho. 30 min. Preço fixo, sem desconto de sócio.",
};
const SOCIO_LINE = {
  corte: "Sócio: R$ 30 seg–ter · R$ 40 qua–dom",
  barba: "Sócio: R$ 30 seg–ter · R$ 40 qua–dom",
  combo: "Sócio: R$ 50 seg–ter · R$ 70 qua–dom",
  sobrancelha: "Sócio: R$ 10",
  progressiva: "R$ 80 fixo — sem desconto de sócio",
};
const FEE = 199, EARLY_RENEWAL = 159; // R$ 199/ano; renovação antecipada 20% off

function isSegTer(dateStr){ const d = new Date(dateStr + "T12:00:00"); const w = d.getDay(); return w === 1 || w === 2; }
function priceTable(isMember, dateStr){
  if (!isMember) return PRICES.avulso;
  return isSegTer(dateStr) ? PRICES.socioSegTer : PRICES.socioQuaDom;
}
/* Corte + barba na mesma comanda vira combo automaticamente. Nunca soma 30+30. */
function normalizeServices(selected){
  const s = new Set(selected);
  if (s.has("corte") && s.has("barba")) { s.delete("corte"); s.delete("barba"); s.add("combo"); }
  return [...s];
}
function priceComanda(services, isMember, dateStr){
  const table = priceTable(isMember, dateStr);
  const norm = normalizeServices(services);
  let tot = 0, ful = 0, min = 0;
  norm.forEach(function(s){ tot += table[s]; ful += PRICES.avulso[s]; min += DURATIONS[s]; });
  return { services: norm, total: tot, full: ful, saving: ful - tot, minutes: min };
}
function money(v){ return "R$ " + Number(v || 0).toFixed(0); }
function onlyDigits(v){ return String(v == null ? "" : v).replace(/\D/g, ""); }
function fmtPhone(d){ d = onlyDigits(d); if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`; return d; }
function fmtDateBR(iso){
  if (!iso) return "—";
  const p = String(iso).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso);
}
function addMinutes(hhmm, min){
  const [h, m] = hhmm.split(":").map(Number);
  const t = h * 60 + m + min;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}
function overlaps(aStart, aMin, bStart, bMin){
  const toMin = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  return toMin(aStart) < toMin(bStart) + bMin && toMin(bStart) < toMin(aStart) + aMin;
}
function timeLabel(hhmm){ const [h, m] = hhmm.split(":").map(Number); return h + "h" + (m === 0 ? "" : String(m).padStart(2, "0")); }
/* Exporta as regras para testes (node) sem tocar na página. */
if (typeof module !== "undefined") module.exports = { priceComanda, normalizeServices, overlaps, isSegTer, validateReschedule, PRICES };

/* ---------- estado ---------- */
const state = {
  phone: "", name: "", identified: false, isNew: false, isMember: false, memberSince: null,
  memberSaved: 0, memberExpiresOn: null, memberDaysLeft: null, memberPending: false,
  services: new Set(["combo"]), // combo pré-selecionado ("Mais pedido")
  date: "", time: "", reminderMin: 30,
  availability: [], identifying: false,
};
const DOW_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const $ = id => document.getElementById(id);
const apiConfigured = () => !!CONFIG.API_URL;

/* ---------- MODO EXEMPLO (sem backend ligado) ----------
   Dados de exemplo locais, espelhando o seed do Code.gs v1
   (Cliente Exemplo 84990000099, sócio ativo até 2027-12-22, agendamento
   de exemplo combo + sobrancelha). Nada aqui é salvo em lugar nenhum:
   confirmar em modo exemplo é BLOQUEADO com aviso. */
const DEMO = {
  memberPhone: "84990000099",
  pendingPhone: "84990000098",
  member: { name: "Cliente Exemplo", phone: "84990000099", isMember: true, memberSince: "2026-12-22", expiresOn: "2027-12-22", daysLeft: null, saved: 100, feePending: false },
  pending: { name: "Sócio Pendente Exemplo", phone: "84990000098", isMember: false, memberSince: "", expiresOn: null, daysLeft: null, saved: 0, feePending: true },
  vipName: "Cliente Exemplo",
};
function demoDaysLeft(expiresOn){
  const [y, m, d] = expiresOn.split("-").map(Number);
  const exp = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((exp - today) / 86400000);
}
function demoOccupied(){
  const today = localToday();
  return [
    { date: today, time: "10:00", minutes: 60 },
    { date: today, time: "14:30", minutes: 30 },
    { date: addDaysStr(today, 1), time: "10:00", minutes: 90 }, // agendamento de exemplo do seed
  ];
}
function demoApi(action, payload = {}){
  if (action === "identifyClient"){
    if (payload.phone === DEMO.memberPhone){
      const m = { ...DEMO.member, daysLeft: demoDaysLeft(DEMO.member.expiresOn) };
      return Promise.resolve({ ok: true, clients: [m] });
    }
    if (payload.phone === DEMO.pendingPhone) return Promise.resolve({ ok: true, clients: [{ ...DEMO.pending }] });
    return Promise.resolve({ ok: true, clients: [] });
  }
  if (action === "listAvailability"){
    const occ = demoOccupied().filter(o => o.date >= payload.from && o.date <= payload.to);
    return Promise.resolve({ ok: true, occupied: occ });
  }
  if (action === "getVipOfMonth") return Promise.resolve({ ok: true, name: DEMO.vipName, total: 0 });
  if (action === "listMyAppointments"){
    if (payload.phone === DEMO.memberPhone){
      return Promise.resolve({ ok: true, appointments: [{
        id: "demo-1", date: addDaysStr(localToday(), 1), time: "10:00", minutes: 90,
        phone: DEMO.memberPhone, name: "Cliente Exemplo",
        services: ["combo", "sobrancelha"], total: 80, full: 120,
        status: "agendado", paid: false, reminderMinutes: 30, reminderSent: false,
      }]});
    }
    return Promise.resolve({ ok: true, appointments: [] });
  }
  // Escrita em modo exemplo: nunca finge que salvou.
  return Promise.reject(new Error("Modo exemplo — o backend novo ainda não foi ligado. Nada foi salvo. Fale com a barbearia pelo WhatsApp (84) 99641-7118."));
}

/* ---------- chamadas ao backend (Apps Script) ---------- */
async function api(action, payload = {}){
  if (!apiConfigured()) return demoApi(action, payload);
  /* Timeout de 20 s (M9): sem ele, uma rede travada deixava o overlay
     "Agendando seu horário…" preso para sempre e os botões travados. */
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // evita preflight CORS
      body: JSON.stringify({ action, ...payload }),
      signal: ctrl.signal,
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Erro no servidor");
    return data;
  } catch (e){
    if (e && e.name === "AbortError") throw new Error("A conexão com o servidor demorou demais (20 s). Tente de novo — nada foi alterado.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
function showApiError(msg){
  const el = $("apiError");
  /* A mensagem de timeout já traz "Tente de novo" — não repetir. */
  const retry = msg.includes("Tente de novo") ? "" : " Tente de novo.";
  el.textContent = "Erro: " + msg + retry + " Se continuar, fale com a barbearia no WhatsApp (84) 99641-7118."; el.classList.remove("hidden");
}
function clearApiError(){ $("apiError").classList.add("hidden"); }
function showError(id){ $(id).classList.add("show"); }
function hideError(id){ $(id).classList.remove("show"); }

/* ---------- serviços (combo pré-selecionado, detalhe após o toque) ---------- */
function renderServices(){
  const box = $("services"); box.innerHTML = "";
  for (const key of ["corte", "barba", "combo", "sobrancelha", "progressiva"]){
    const card = document.createElement("div");
    card.className = "service";
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-pressed", state.services.has(key) ? "true" : "false");
    card.dataset.id = key;
    card.innerHTML =
      '<span class="check" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2"><path d="M4 12.5l5 5L20 6.5"/></svg></span>' +
      (key === "combo" ? '<span class="badge">Mais pedido</span>' : "") +
      "<h3>" + SERVICE_LABEL[key] + "</h3><p>" + SERVICE_DESC[key] + "</p>" +
      '<span class="price">' + money(PRICES.avulso[key]) + "</span>" +
      '<span class="member-price">' + SOCIO_LINE[key] + "</span>" +
      '<button type="button" class="svc-detail-toggle" aria-expanded="false">Ver detalhes</button>' +
      '<p class="svc-detail hidden">' + SERVICE_DETAIL[key] + "</p>";
    const toggle = () => {
      if (key === "combo"){ state.services.delete("corte"); state.services.delete("barba"); }
      if (key === "corte" || key === "barba"){ state.services.delete("combo"); }
      state.services.has(key) ? state.services.delete(key) : state.services.add(key);
      hideError("err-service");
      renderServices(); renderTimes(); updateSummary();
    };
    card.addEventListener("click", toggle);
    card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " "){ e.preventDefault(); toggle(); } });
    card.querySelector(".svc-detail-toggle").addEventListener("click", e => {
      e.stopPropagation();
      const detail = card.querySelector(".svc-detail");
      const btn = card.querySelector(".svc-detail-toggle");
      const open = detail.classList.toggle("hidden");
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      btn.textContent = open ? "Ver detalhes" : "Esconder detalhes";
    });
    box.appendChild(card);
  }
  const note = $("comboNote");
  if (note){
    if (state.services.has("corte") && state.services.has("barba")){
      note.classList.remove("hidden");
      const table = priceTable(state.isMember, state.date || localToday());
      note.textContent = "Combo aplicado: corte + barba na mesma visita viram combo — " + money(table.combo) + ".";
    } else note.classList.add("hidden");
  }
}

/* ---------- dias: próximos 14 dias ---------- */
function renderDays(){
  const box = $("days"); box.innerHTML = "";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = 0; i < CONFIG.DAYS_AHEAD; i++){
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "day";
    b.setAttribute("aria-pressed", state.date === iso ? "true" : "false");
    b.innerHTML =
      '<span class="dow">' + DOW_SHORT[date.getDay()] + "</span>" +
      '<span class="dnum">' + date.getDate() + "</span>" +
      '<span class="dmon">' + MONTHS_SHORT[date.getMonth()] + "</span>" +
      (i === 0 ? '<span class="today-tag">Hoje</span>' : i === 1 ? '<span class="today-tag">Amanhã</span>' : "");
    b.addEventListener("click", async () => {
      state.date = iso; state.time = "";
      renderDays(); renderServices(); await loadAvailability(); renderTimes(); updateSummary();
      hideError("err-day");
    });
    box.appendChild(b);
  }
}
async function loadAvailability(){
  if (!state.date) return;
  try {
    const r = await api("listAvailability", { from: state.date, to: state.date });
    state.availability = r.occupied || [];
  } catch (e){ showApiError(e.message); }
}

/* ---------- horários: só os livres aparecem (ocupado some, não fica riscado) ---------- */
function freeSlots(){
  const pricing = priceComanda([...state.services], state.isMember, state.date || localToday());
  const now = new Date();
  const isToday = state.date === localToday();
  const slots = [];
  for (let mins = 9 * 60; mins <= 20 * 60 + 30; mins += 30){
    const h = Math.floor(mins / 60), mm = mins % 60;
    const hhmm = String(h).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
    /* Auditoria Upgrade 2 (M1): exclui qualquer horário em que início +
       duração passa das 21h — a mesma conta do validateReschedule() e do
       backend (createAppointment_). Ex.: combo+sobrancelha (90 min) não
       cabe às 20h00 (terminaria 21h30); o último horário dele é 19h30. */
    if (mins + (pricing.minutes || 30) > CONFIG.CLOSE_HOUR * 60) continue;
    const past = isToday && (h < now.getHours() || (h === now.getHours() && mm <= now.getMinutes()));
    if (past) continue;
    const busy = state.availability.some(o => overlaps(hhmm, pricing.minutes || 30, o.time, o.minutes || 30));
    if (busy) continue;
    slots.push(hhmm);
  }
  return slots;
}
function renderTimes(){
  const box = $("times"); box.innerHTML = "";
  const counter = $("slotCount");
  if (!state.date){ counter.hidden = true; return; }
  const slots = freeSlots();
  const isToday = state.date === localToday();
  if (!slots.length){
    counter.hidden = true;
    const p = document.createElement("p");
    p.className = "times-empty";
    p.textContent = "Os horários deste dia já foram todos reservados. Escolha outro dia acima.";
    box.appendChild(p);
    return;
  }
  // Contador real de escassez (decisão 5.4): número verdadeiro da agenda.
  counter.hidden = false;
  counter.textContent = isToday
    ? "Só " + slots.length + (slots.length === 1 ? " horário hoje" : " horários hoje")
    : "Só " + slots.length + (slots.length === 1 ? " horário neste dia" : " horários neste dia");
  for (const hhmm of slots){
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "time";
    btn.textContent = timeLabel(hhmm);
    btn.setAttribute("aria-pressed", state.time === hhmm ? "true" : "false");
    btn.addEventListener("click", () => {
      state.time = hhmm;
      box.querySelectorAll(".time").forEach(el => el.setAttribute("aria-pressed", el === btn ? "true" : "false"));
      hideError("err-time");
      updateSummary();
    });
    box.appendChild(btn);
  }
}

/* ---------- convite do Sócio ---------- */
function socioTotalsForSelection(){
  const sel = [...state.services];
  if (!sel.length) return null;
  const seg = priceComanda(sel, true, "2026-12-22"); // terça
  const qua = priceComanda(sel, true, "2026-12-23"); // quarta
  return { seg: seg.total, qua: qua.total, saving: Math.max(seg.saving, qua.saving), single: sel.length === 1 };
}
function updateSummary(){
  const p = priceComanda([...state.services], state.isMember, state.date || localToday());
  $("sum-service").textContent = p.services.length ? p.services.map(s => SERVICE_LABEL[s]).join(" + ") : "—";
  const d = state.date ? new Date(state.date + "T12:00:00") : null;
  $("sum-day").textContent = d ? DOW_SHORT[d.getDay()] + ", " + d.getDate() + " de " + MONTHS_SHORT[d.getMonth()] : "—";
  $("sum-time").textContent = state.time ? timeLabel(state.time) : "—";
  $("sum-total").textContent = money(state.services.size ? p.total : 0);
  $("mb-total").textContent = money(state.services.size ? p.total : 0);
  const savingEl = $("sum-saving");
  if (state.services.size && state.isMember && p.saving > 0){
    savingEl.textContent = "Você economiza " + money(p.saving) + " como sócio" + (state.memberSaved > 0 ? " · você já economizou " + money(state.memberSaved) : "");
    savingEl.classList.add("show");
  } else if (state.isMember && state.memberSaved > 0){
    savingEl.textContent = "Você já economizou " + money(state.memberSaved) + " como sócio";
    savingEl.classList.add("show");
  } else savingEl.classList.remove("show");

  /* Aviso de renovação do ex-sócio (Tela 10, item 13): sem bloquear a
     reserva avulsa. X = economia real do ano corrente. */
  const nudge = $("renew-nudge");
  if (!state.isMember && state.memberExpiresOn && state.memberDaysLeft !== null && state.memberDaysLeft < 0 && state.memberSaved > 0){
    nudge.innerHTML = "Renove o Sócio Upgrade — no último ano você economizou <strong>" + money(state.memberSaved) + "</strong>. Investiu R$ 199 e economizou <strong>" + money(state.memberSaved) + "</strong>.";
    nudge.classList.add("show");
  } else nudge.classList.remove("show");

  const callout = $("sum-socio-callout");
  const serviceInvite = $("service-invite");
  if (state.isMember){
    callout.classList.remove("show");
    serviceInvite.hidden = true;
  } else {
    /* Convite do Sócio só depois da escolha do serviço (direção única):
       sem serviço escolhido, fica escondido. Sem economia (ex.:
       progressiva, preço fixo sem desconto de sócio), não há convite
       — mostrar "economiza R$ 0" seria mentir. */
    if (state.services.size && state.date){
      const pm = priceComanda([...state.services], true, state.date);
      if (pm.saving > 0){
        $("sum-socio-text").innerHTML =
          "Como sócio, esta visita sairia por <strong>" + money(pm.total) +
          "</strong> — você economizaria <strong>" + money(pm.saving) + "</strong>.";
        callout.classList.add("show");
      } else {
        callout.classList.remove("show");
      }
    } else {
      callout.classList.remove("show");
    }
    const t = socioTotalsForSelection();
    if (t && t.saving > 0){
      serviceInvite.hidden = false;
      const label = t.single ? "Neste serviço" : "Nesta visita";
      $("service-invite-text").innerHTML =
        label + ", sócio paga <strong>" + money(t.seg) + " seg–ter</strong> e <strong>" +
        money(t.qua) + " qua–dom</strong> — economiza até <strong>" + money(t.saving) + " por visita</strong>.";
    } else {
      serviceInvite.hidden = true;
    }
  }
}

/* ---------- identificação automática ao digitar o WhatsApp ---------- */
/* Não há botão "Identificar": ao completar o número, a página busca o
   cadastro sozinha. Nome travado para cliente conhecido; número novo
   digita o nome no mesmo cartão.
   Sócio pendente: identifyClient devolve feePending — é esse o sinal usado
   aqui. memberSince "" continua como reserva (pedido novo sem ciclo):
   cobre o modo exemplo e um backend que ainda não devolva o campo.
   Renovação pendente: o sócio continua ativo (preço de sócio) até o fim
   do ciclo vigente — o aviso só diz que a renovação aguarda o Pix. */
let identifySeq = 0;
let identifyTimer = null;
async function autoIdentify(){
  const phone = onlyDigits($("phone").value);
  if (phone.length < 10 || phone.length > 11) return;
  const seq = ++identifySeq;
  state.identifying = true;
  clearApiError();
  $("identifyBox").classList.remove("hidden");
  $("identifyResult").innerHTML = `<div class="alert">Conferindo seu número…</div>`;
  try {
    const r = await api("identifyClient", { phone });
    if (seq !== identifySeq) return; /* resposta de uma digitação antiga */
    state.phone = phone;
    $("identifyBox").classList.remove("hidden");
    if (r.clients && r.clients.length){
      const c = r.clients[0];
      state.name = c.name; state.identified = true; state.isNew = false; state.isMember = !!c.isMember; state.memberSince = c.memberSince || null;
      state.memberSaved = c.saved || 0; state.memberExpiresOn = c.expiresOn || null; state.memberDaysLeft = (c.daysLeft !== undefined ? c.daysLeft : null);
      state.memberPending = c.feePending === true || c.memberSince === "";
      $("name").value = c.name; $("name").disabled = true;
      let memberLine = "";
      if (c.isMember){
        memberLine = " 👑 Sócio Upgrade — preço de sócio aplicado automaticamente";
        if (c.expiresOn){
          memberLine += `<br><span class="muted small">Vence em ${fmtDateBR(c.expiresOn)}` + ((c.daysLeft !== null && c.daysLeft !== undefined) ? ` · faltam ${c.daysLeft} dia${c.daysLeft === 1 ? "" : "s"}` : "") + `</span>`;
        }
        if (c.saved > 0) memberLine += `<br><span class="muted small">Você já economizou ${money(c.saved)} como sócio</span>`;
        /* Renovação pendente (M3): continua sócio até o vencimento — o
           aviso é só sobre a renovação aguardando o Pix. */
        if (c.feePending) memberLine += `<br><span class="muted small">Sua renovação está aguardando a confirmação do Pix — você continua com o preço de sócio até o vencimento.</span>`;
      } else if (state.memberPending){
        memberLine = " — sua anuidade do Sócio Upgrade ainda está aguardando a confirmação do Pix. O preço desta visita é o preço cheio.";
      }
      $("identifyResult").innerHTML = `<div class="alert ok">Agendando como <b>${c.name}</b>${memberLine}.</div>`;
    } else {
      state.name = $("name").value.trim(); state.identified = false; state.isNew = true; state.isMember = false; state.memberSaved = 0; state.memberExpiresOn = null; state.memberDaysLeft = null; state.memberPending = false;
      $("name").disabled = false;
      $("identifyResult").innerHTML = `<div class="alert ok">Número novo por aqui — é só digitar seu nome acima e confirmar.</div>`;
    }
    hideError("err-phone");
    renderServices(); renderTimes(); updateSummary();
  } catch (e){
    $("identifyBox").classList.add("hidden");
    showApiError(e.message);
  }
  state.identifying = false;
}
$("phone").addEventListener("input", () => {
  if (state.identified || state.isNew){
    const wasRegistered = state.identified && !state.isNew;
    state.identified = false; state.isNew = false; state.isMember = false; state.memberSaved = 0; state.memberExpiresOn = null; state.memberDaysLeft = null; state.memberPending = false;
    if (wasRegistered){ state.name = ""; $("name").value = ""; }
    $("name").disabled = false; $("identifyBox").classList.add("hidden"); renderServices(); updateSummary();
  }
  clearTimeout(identifyTimer);
  const phone = onlyDigits($("phone").value);
  if (phone.length >= 10 && phone.length <= 11) identifyTimer = setTimeout(autoIdentify, 500);
});
$("name").addEventListener("input", function(){
  this.classList.remove("invalid"); hideError("err-name");
});
$("socioCpf").addEventListener("input", e => {
  let d = onlyDigits(e.target.value).slice(0, 11);
  if (d.length > 9) d = d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, "$1.$2.$3-$4");
  else if (d.length > 6) d = d.replace(/(\d{3})(\d{3})(\d{0,3})/, "$1.$2.$3");
  else if (d.length > 3) d = d.replace(/(\d{3})(\d{0,3})/, "$1.$2");
  e.target.value = d;
});

/* ---------- lembrete no WhatsApp (padrão: 30 min antes) ---------- */
document.querySelectorAll("#reminderRow button").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll("#reminderRow button").forEach(x => x.classList.remove("active"));
  b.classList.add("active"); state.reminderMin = b.dataset.min === "" ? null : Number(b.dataset.min);
}));

/* ---------- "Ver o antes" (o antes só aparece depois do toque) ---------- */
$("heroBeforeBtn").addEventListener("click", () => {
  const box = $("heroBefore");
  const open = box.classList.toggle("hidden");
  $("heroBeforeBtn").setAttribute("aria-expanded", open ? "false" : "true");
  $("heroBeforeBtn").textContent = open ? "Ver o antes" : "Esconder o antes";
});

/* ---------- confirmar agendamento (DIRETO, sem WhatsApp) ---------- */
async function confirmBooking(){
  clearApiError();
  if (state.identifying){ alert("Identificando seu número, aguarde um instante e toque de novo."); return; }
  if (!apiConfigured()){
    /* MODO EXEMPLO: nunca finge que agendou. Bloqueia com aviso. */
    $("demoBanner").classList.remove("hidden");
    showApiError("Modo exemplo — o backend novo ainda não foi ligado. Nenhum agendamento foi salvo. Fale com a barbearia pelo WhatsApp (84) 99641-7118.");
    window.scrollTo({ top: 0 });
    return;
  }
  const name = $("name").value.trim();
  let firstBad = null;
  if (!state.services.size){ showError("err-service"); firstBad = firstBad || "services"; }
  if (!state.date){ showError("err-day"); firstBad = firstBad || "days"; }
  if (!state.time){ showError("err-time"); firstBad = firstBad || "times"; }
  const phoneDigits = onlyDigits($("phone").value);
  if (phoneDigits.length < 10 || phoneDigits.length > 11){ showError("err-phone"); firstBad = firstBad || "phone"; }
  else state.phone = phoneDigits;
  if (!name){ showError("err-name"); $("name").classList.add("invalid"); firstBad = firstBad || "name"; }
  if (firstBad){
    const el = $(firstBad);
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    if (firstBad === "name") el.focus({ preventScroll: true });
    return;
  }
  state.name = name;
  const p = priceComanda([...state.services], state.isMember, state.date);
  setConfirmBusy(true);
  showBookingOverlay(true);
  try {
    const r = await api("createAppointment", {
      phone: state.phone, name: state.name, services: p.services,
      date: state.date, time: state.time, reminderMinutes: state.reminderMin || null,
    });
    if (r.conflict){ showBookingOverlay(false); setConfirmBusy(false); alert("Esse horário acabou de ser ocupado. Escolha outro horário."); await loadAvailability(); renderTimes(); return; }
    showBookingOverlay(false);
    $("successText").textContent = `${state.name}, seu ${p.services.map(s => SERVICE_LABEL[s]).join(" + ")} está marcado para ${state.date.split("-").reverse().join("/")} às ${state.time} (${p.minutes} min) — total ${money(r.total ?? p.total)}.`;
    $("agendar").classList.add("hidden"); $("mine").classList.add("hidden"); $("success").classList.remove("hidden");
    window.scrollTo({ top: 0 });
  } catch (e){ showBookingOverlay(false); showApiError(e.message); }
  setConfirmBusy(false);
}
let mbTotalHTML = null;
function setConfirmBusy(busy){
  const btn = $("confirm-btn"); const btnM = $("confirm-btn-mobile");
  btn.disabled = busy; btn.textContent = busy ? "Reservando…" : "Confirmar meu horário";
  if (btnM){
    if (mbTotalHTML === null) mbTotalHTML = btnM.innerHTML;
    btnM.disabled = busy;
    btnM.innerHTML = busy ? "Reservando…" : mbTotalHTML;
    if (!busy) updateSummary();
  }
}
function showBookingOverlay(show){
  const ov = $("booking-overlay"); if (!ov) return;
  ov.classList.toggle("hidden", !show);
}
$("confirm-btn").addEventListener("click", confirmBooking);
$("confirm-btn-mobile").addEventListener("click", confirmBooking);
$("btnSuccessMine").addEventListener("click", () => { $("minePhone").value = fmtPhone(state.phone); showMine(); loadMine(); });
$("btnSuccessNew").addEventListener("click", () => {
  state.services.clear(); state.services.add("combo"); state.time = ""; state.date = "";
  renderServices(); renderDays(); renderTimes(); updateSummary();
  $("success").classList.add("hidden"); $("agendar").classList.remove("hidden");
  window.scrollTo({ top: 0 });
});

/* ---------- meus agendamentos ---------- */
/* Validação do remarcar (M8): o front não aceita qualquer digitação —
   o backend também valida, mas o cliente já recebe o erro na hora.
   Devolve null quando está tudo certo, ou a mensagem de erro. */
function validateReschedule(dateStr, timeStr, services){
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!dateRe.test(dateStr || "")) return "Data inválida. Use o formato AAAA-MM-DD, por exemplo 2026-12-28.";
  const parts = dateStr.split("-").map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (d.getFullYear() !== parts[0] || d.getMonth() !== parts[1] - 1 || d.getDate() !== parts[2])
    return "Data inválida — esse dia não existe no calendário.";
  if (!timeRe.test(timeStr || "")) return "Horário inválido. Use o formato HH:MM, por exemplo 14:30.";
  const [hh, mm] = timeStr.split(":").map(Number);
  const startMin = hh * 60 + mm;
  if (startMin < CONFIG.OPEN_HOUR * 60 || startMin > 20 * 60 + 30)
    return "Horário fora do funcionamento. A barbearia atende das 9h às 21h e o último horário é 20h30.";
  if (mm % CONFIG.SLOT_MIN !== 0) return "Os horários são de 30 em 30 minutos (ex.: 14:00 ou 14:30).";
  const norm = normalizeServices(services || []);
  let minutes = 0;
  for (const s of norm) minutes += DURATIONS[s] || 30;
  if (startMin + minutes > CONFIG.CLOSE_HOUR * 60)
    return `Esse serviço dura ${minutes} min e terminaria depois das 21h. Escolha um horário mais cedo.`;
  const today = localToday();
  if (dateStr < today) return "Essa data já passou. Escolha um dia de hoje em diante.";
  const now = new Date();
  if (dateStr === today && startMin <= now.getHours() * 60 + now.getMinutes())
    return "Esse horário de hoje já passou. Escolha um horário mais tarde ou outro dia.";
  const max = new Date(); max.setDate(max.getDate() + CONFIG.DAYS_AHEAD - 1);
  const maxIso = `${max.getFullYear()}-${String(max.getMonth() + 1).padStart(2, "0")}-${String(max.getDate()).padStart(2, "0")}`;
  if (dateStr > maxIso) return `Só dá para remarcar até ${maxIso.split("-").reverse().join("/")} (14 dias à frente).`;
  return null;
}
function showMine(){
  $("agendar").classList.add("hidden"); $("success").classList.add("hidden");
  $("mine").classList.remove("hidden");
  $("mine").scrollIntoView({ behavior: "smooth" });
}
$("linkMine").addEventListener("click", e => { e.preventDefault(); if (state.phone) $("minePhone").value = fmtPhone(state.phone); showMine(); if (state.phone) loadMine(); });
async function loadMine(){
  clearApiError();
  const phone = onlyDigits($("minePhone").value);
  if (phone.length < 10){ alert("Digite seu WhatsApp com DDD."); return; }
  try {
    const r = await api("listMyAppointments", { phone });
    const box = $("mineList");
    if (!r.appointments || !r.appointments.length){ box.innerHTML = `<p class="muted">Nenhum agendamento futuro encontrado para esse número.</p>`; return; }
    box.innerHTML = "";
    for (const a of r.appointments){
      const div = document.createElement("div"); div.className = "mine-item" + (a.status === "concluido" ? " done" : "");
      div.innerHTML = `<b>${a.services.map(s => SERVICE_LABEL[s] || s).join(" + ")}</b>
        <div class="meta">${a.date.split("-").reverse().join("/")} às ${a.time} · ${money(a.total)} · ${a.status === "agendado" ? "agendado" : a.status}</div>
        <div class="actions">
          ${a.status === "agendado" ? `<button data-act="confirm" type="button">Confirmar presença</button>
          <button data-act="reschedule" type="button">Remarcar</button>
          <button data-act="cancel" type="button">Cancelar</button>` : ""}
        </div>`;
      div.querySelectorAll("button").forEach(btn => btn.addEventListener("click", async () => {
        try {
          if (btn.dataset.act === "confirm"){ await api("confirmMyAppointment", { phone, id: a.id }); alert("Presença confirmada. Até lá!"); }
          if (btn.dataset.act === "cancel"){
            if (btn.dataset.armed){ await api("cancelMyAppointment", { phone, id: a.id }); }
            else { btn.dataset.armed = "1"; btn.textContent = "Tocar de novo para confirmar o cancelamento"; return; }
          }
          if (btn.dataset.act === "reschedule"){
            const d = prompt("Nova data (AAAA-MM-DD):", a.date); if (!d) return;
            const t = prompt("Novo horário (HH:MM):", a.time); if (!t) return;
            const err = validateReschedule(d.trim(), t.trim(), a.services);
            if (err){ alert(err); return; }
            const r = await api("rescheduleMyAppointment", { phone, id: a.id, date: d.trim(), time: t.trim() });
            if (r && r.conflict){ alert("Esse horário já foi reservado — escolha outro horário."); return; }
          }
          loadMine();
        } catch (e){ showApiError(e.message); }
      }));
      box.appendChild(div);
    }
  } catch (e){ showApiError(e.message); }
}
$("btnMine").addEventListener("click", loadMine);

/* ---------- sócio: cadastro + Pix ---------- */
function validCpf(d){
  d = onlyDigits(d); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const calc = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}
$("btnSocio").addEventListener("click", async () => {
  clearApiError();
  const phone = onlyDigits($("socioPhone").value), name = $("socioName").value.trim(), cpf = $("socioCpf").value;
  if (phone.length < 10 || !name){ alert("Informe WhatsApp e nome."); return; }
  if (!validCpf(cpf)){ alert("CPF inválido. Confira os 11 dígitos."); return; }
  if (!apiConfigured()){
    $("socioResult").innerHTML = `<div class="alert warn"><b>Modo exemplo.</b> O pedido de sócio não foi registrado — o backend novo ainda não foi ligado. Fale com a barbearia pelo WhatsApp (84) 99641-7118.</div>`;
    return;
  }
  try {
    const r = await api("requestMembership", { phone, name, cpf: onlyDigits(cpf) });
    const socioMsg = r.earlyRenewal
      ? `Renovação registrada. Você está renovando com antecedência, então a anuidade sai por <b>${money(r.amount || EARLY_RENEWAL)}</b> (20% off) — pague com a chave Pix abaixo e envie o comprovante no WhatsApp (84) 99641-7118. Assim que a barbearia confirmar o Pix, seu sócio renova por mais 1 ano.<br><br>Depois do vencimento, a renovação volta a R$ 199.`
      : `Pedido registrado. Pague a anuidade de <b>${money(r.amount || FEE)}</b> com a chave Pix abaixo e envie o comprovante no WhatsApp (84) 99641-7118. Assim que a barbearia confirmar o Pix, sua anuidade ativa por 1 ano.`;
    $("socioResult").innerHTML = `<div class="alert ok">${socioMsg}</div>
      <div class="pixbox">Chave Pix (CNPJ): <code>${CONFIG.PIX_KEY}</code><br>
      <div class="btn-row" style="margin-top:10px"><button class="btn btn-ghost" type="button" id="btnCopyPix2">Copiar chave Pix</button></div></div>`;
    $("btnCopyPix2").addEventListener("click", () => copyPixKey($("btnCopyPix2")));
  } catch (e){ showApiError(e.message); }
});
function copyPixKey(btn){
  const key = CONFIG.PIX_KEY;
  const done = () => { btn.textContent = "Chave copiada!"; setTimeout(() => { btn.textContent = "Copiar chave Pix"; }, 2200); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(key).then(done, () => fallbackCopy(key, done));
  else fallbackCopy(key, done);
}
function fallbackCopy(key, done){
  const ta = document.createElement("textarea");
  ta.value = key; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); done(); } catch (e) { /* sem cópia automática: a chave está visível na tela */ }
  document.body.removeChild(ta);
}
$("copy-pix").addEventListener("click", function(){ copyPixKey(this); });
$("send-receipt").href = "https://wa.me/" + CONFIG.WHATSAPP + "?text=" + encodeURIComponent(
  "Olá, Barbearia Upgrade! Acabei de pagar a anuidade do Sócio Upgrade (R$ 199) pelo Pix. Segue o comprovante para liberar meu desconto."
);
$("whats-link").href = "https://wa.me/" + CONFIG.WHATSAPP + "?text=" + encodeURIComponent(
  "Olá, Barbearia Upgrade! Quero agendar um horário."
);

/* ---------- Cliente VIP do mês (banner no topo da página) ---------- */
/* Ação pública getVipOfMonth (backend v1). Qualquer erro, ou nome vazio,
   só deixa o banner escondido — nada quebra. O backend devolve SÓ o nome;
   o banner mostra SOMENTE o nome (nunca telefone, nunca valor). */
async function loadVipOfMonth(){
  try {
    const r = await api("getVipOfMonth", {});
    const name = r && typeof r.name === "string" ? r.name.trim() : "";
    if (!name) return;
    const banner = $("vip-banner");
    if (!banner) return;
    $("vip-name").textContent = name; // textContent: o nome nunca vira HTML
    banner.classList.remove("hidden");
  } catch (e){ /* sem VIP neste mês: fica escondido */ }
}

/* ---------- início ---------- */
(function init(){
  if (!apiConfigured()){ $("demoBanner").classList.remove("hidden"); $("noApi").classList.add("hidden"); }
  renderServices(); renderDays(); renderTimes(); updateSummary();
  loadVipOfMonth(); // fire-and-forget: não bloqueia o resto da página
})();
