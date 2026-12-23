/* ============================================================================
   Barbearia Upgrade 2 — Área do barbeiro / administrador (página separada)
   GitHub Pages + Google Apps Script — backend NOVO (Code.gs v1).
   O PIN é conferido no servidor; nada de gestão fica na página do cliente.
   Folha do dia 9h–21h com marcador "agora", "Finalizar comanda" (conclui E
   recebe num toque), sócios, caixa (abrir/fechar/receber, totais por método
   e por mês), VIP do mês, ajustes/PIN (PIN padrão 1234).
   ----------------------------------------------------------------------------
   Sem CONFIG.API_URL, a página roda em MODO EXEMPLO com dados de exemplo
   locais (mesmo seed do Code.gs v1) e mostra um aviso visível — nada é
   salvo no servidor e nada finge que foi.
   ========================================================================== */
const CONFIG = {
  // ▼▼▼ URL DO EXEC UPGRADE2 (implantada 22/12/2026, Apps Script novo) ▼▼▼
  API_URL: "https://script.google.com/macros/s/AKfycbzZmDwm6Enn5Qongou9vLr7jLI6qQta0ulD53FhGrDcoLMgIfDRDSvCyekNf-e3Kf3jLQ/exec",
  PIX_KEY: "62.000.184/0001-47",
  OPEN_HOUR: 9, CLOSE_HOUR: 21,
  DEFAULT_PIN: "1234",
};
const SERVICE_LABEL = {
  corte: "Corte", barba: "Barba", combo: "Combo corte + barba",
  sobrancelha: "Sobrancelha", progressiva: "Progressiva",
};
const METHOD_LABEL = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", outro: "Outro" };

const state = {
  staffToken: sessionStorage.getItem("upgrade2_staff_token") || "",
  staffDate: localToday(),
  members: [],
};
function localToday(d){
  const n = d || new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}
function addDaysStr(iso, n){
  const [y, m, d] = iso.split("-").map(Number);
  return localToday(new Date(y, m - 1, d + n));
}
const $ = id => document.getElementById(id);
const apiConfigured = () => !!CONFIG.API_URL;
function money(v){ return "R$ " + Number(v || 0).toFixed(0); }
function onlyDigits(v){ return String(v == null ? "" : v).replace(/\D/g, ""); }
function fmtPhone(d){ d = onlyDigits(d); if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`; return d; }
function addMinutes(hhmm, min){
  const [h, m] = hhmm.split(":").map(Number);
  const t = h * 60 + m + min;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}
/* Texto do lembrete ao cliente: só o serviço e a hora, sem preço, e
   deixando claro que é automático. Combo vira "corte + barba". */
function reminderServicesLabel(services){
  const map = { corte: "corte", barba: "barba", combo: "corte + barba", sobrancelha: "sobrancelha", progressiva: "progressiva" };
  return (services || []).map(s => map[s] || s).join(" + ");
}
function reminderText(a){
  return `Lembrete automático da Barbearia Upgrade: oi, ${a.name}! Você tem ${reminderServicesLabel(a.services)} hoje às ${a.time}. Até já!`;
}
function fmtDateBR(iso){
  if (!iso) return "—";
  const p = String(iso).split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso);
}
function currentMonthStr(){
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
}

/* ---------- MODO EXEMPLO (sem backend ligado) ----------
   Dados de exemplo em memória, espelhando o seed do Code.gs v1.
   As ações mudam só o estado local desta aba — nada é salvo no servidor,
   e o aviso de modo exemplo fica sempre visível. */
const DEMO = {
  pin: "1234",
  members: [
    { name: "Cliente Exemplo", phone: "84990000099", startDate: "2026-12-22", expiresOn: "2027-12-22", daysLeft: null, isMember: true, earlyRenewal: false, renewalFee: 199, feePending: false, savedThisYear: 100 },
    { name: "Sócio Pendente Exemplo", phone: "84990000098", startDate: "", expiresOn: "", daysLeft: null, isMember: false, earlyRenewal: false, renewalFee: 199, feePending: true, savedThisYear: 0 },
  ],
  appointments: [],
  blocks: [],
  caixa: {}, // data -> { aberto, fechado, saldoInicial, recebimentos: [{id, appointmentId, name, amount, method}] }
};
function demoSeed(){
  const today = localToday();
  DEMO.appointments = [
    { id: "demo-a1", date: today, time: "10:00", minutes: 30, phone: "84990000099", name: "Cliente Exemplo", services: ["corte"], total: 30, full: 50, status: "agendado", paid: true, paymentMethod: "pix", reminderMinutes: 30, reminderSent: false },
    { id: "demo-a2", date: today, time: "14:30", minutes: 60, phone: "84990000098", name: "Sócio Pendente Exemplo", services: ["combo"], total: 100, full: 100, status: "agendado", paid: false, paymentMethod: "", reminderMinutes: 30, reminderSent: false },
    { id: "demo-a3", date: addDaysStr(today, 1), time: "10:00", minutes: 90, phone: "84990000099", name: "Cliente Exemplo", services: ["combo", "sobrancelha"], total: 80, full: 120, status: "agendado", paid: false, paymentMethod: "", reminderMinutes: 30, reminderSent: false },
  ];
  DEMO.caixa = {};
  DEMO.caixa[today] = { aberto: true, fechado: false, saldoInicial: 0, recebimentos: [
    { id: "demo-r1", appointmentId: "demo-a1", name: "Cliente Exemplo", amount: 30, method: "pix" },
  ]};
}
function demoDaysLeft(expiresOn){
  if (!expiresOn) return null;
  const [y, m, d] = expiresOn.split("-").map(Number);
  const exp = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((exp - today) / 86400000);
}
function demoCaixaDay(date){
  const c = DEMO.caixa[date] || { aberto: false, fechado: false, saldoInicial: 0, recebimentos: [] };
  const totalRecebido = c.recebimentos.reduce((s, r) => s + r.amount, 0);
  return { date, aberto: c.aberto, fechado: c.fechado, saldoInicial: c.saldoInicial, recebimentos: c.recebimentos, totalRecebido, total: c.saldoInicial + totalRecebido, countRecebimentos: c.recebimentos.length };
}
function demoApi(action, payload = {}){
  if (action === "verifyPin"){
    if (payload.pin === DEMO.pin) return Promise.resolve({ ok: true, token: "demo-token" });
    return Promise.reject(new Error("PIN incorreto."));
  }
  if (action === "changePin"){
    DEMO.pin = payload.newPin;
    return Promise.resolve({ ok: true });
  }
  if (action === "listAppointments"){
    const list = DEMO.appointments.filter(a => a.date >= payload.from && a.date <= payload.to)
      .sort((x, y) => (x.date + x.time) < (y.date + y.time) ? -1 : 1);
    return Promise.resolve({ ok: true, appointments: list });
  }
  if (action === "listBlocks"){
    return Promise.resolve({ ok: true, blocks: DEMO.blocks.filter(b => b.date >= payload.from && b.date <= payload.to) });
  }
  if (action === "listMembers"){
    const ms = DEMO.members.map(m => ({ ...m, daysLeft: demoDaysLeft(m.expiresOn) }));
    return Promise.resolve({ ok: true, members: ms });
  }
  if (action === "createBlock"){
    DEMO.blocks.push({ id: "demo-b" + Date.now(), date: payload.date, start: payload.start, end: payload.end, reason: payload.reason });
    return Promise.resolve({ ok: true });
  }
  if (action === "deleteBlock"){
    DEMO.blocks = DEMO.blocks.filter(b => String(b.id) !== String(payload.id));
    return Promise.resolve({ ok: true });
  }
  if (action === "createAppointment"){
    const clash = DEMO.appointments.some(a => a.date === payload.date && a.status !== "cancelado" &&
      (a.time < addMinutes(payload.time, 30) && payload.time < addMinutes(a.time, a.minutes)));
    if (clash) return Promise.resolve({ ok: true, conflict: true });
    const id = "demo-a" + Date.now();
    const total = { corte: 50, barba: 50, combo: 100, sobrancelha: 20, progressiva: 80 };
    const minutes = { corte: 30, barba: 30, combo: 60, sobrancelha: 30, progressiva: 30 };
    let t = 0, mn = 0;
    payload.services.forEach(s => { t += total[s] || 0; mn += minutes[s] || 30; });
    DEMO.appointments.push({ id, date: payload.date, time: payload.time, minutes: mn, phone: payload.phone, name: payload.name, services: payload.services, total: t, full: t, status: "agendado", paid: false, paymentMethod: "", reminderMinutes: null, reminderSent: false });
    return Promise.resolve({ ok: true, id, total: t });
  }
  if (action === "setStatus"){
    const a = DEMO.appointments.find(x => x.id === payload.id);
    if (a){ a.status = payload.status; if (payload.status === "cancelado"){ a.paid = false; Object.values(DEMO.caixa).forEach(c => { c.recebimentos = c.recebimentos.filter(r => r.appointmentId !== a.id); }); } }
    return Promise.resolve({ ok: true });
  }
  if (action === "setPayment"){
    const a = DEMO.appointments.find(x => x.id === payload.id);
    if (!a) return Promise.resolve({ ok: true });
    a.paid = !!payload.paid; a.paymentMethod = payload.method || "";
    const c = DEMO.caixa[a.date];
    if (payload.paid){
      if (c && !c.recebimentos.some(r => r.appointmentId === a.id)) c.recebimentos.push({ id: "demo-r" + Date.now(), appointmentId: a.id, name: a.name, amount: a.total, method: payload.method || "pix" });
    } else if (c) c.recebimentos = c.recebimentos.filter(r => r.appointmentId !== a.id);
    return Promise.resolve({ ok: true });
  }
  if (action === "confirmMemberPayment"){
    const m = DEMO.members.find(x => x.phone === payload.phone);
    if (m){ m.feePending = false; m.isMember = true; if (!m.expiresOn){ m.expiresOn = addDaysStr(localToday(), 365); } }
    return Promise.resolve({ ok: true });
  }
  if (action === "updateMember"){
    const m = DEMO.members.find(x => x.phone === payload.phone);
    if (m){ if (payload.startDate !== undefined) m.startDate = payload.startDate; if (payload.expiresOn !== undefined) m.expiresOn = payload.expiresOn; if (payload.feePending !== undefined) m.feePending = payload.feePending; }
    return Promise.resolve({ ok: true });
  }
  if (action === "createMember"){
    if (DEMO.members.some(x => x.phone === payload.phone)) return Promise.reject(new Error("Este WhatsApp já é sócio. Use a lista de sócios para editar ou confirmar o Pix."));
    DEMO.members.push({ name: payload.name, phone: payload.phone, startDate: payload.startDate || localToday(), expiresOn: addDaysStr(payload.startDate || localToday(), 365), daysLeft: 365, isMember: true, earlyRenewal: false, renewalFee: 199, feePending: false, savedThisYear: 0 });
    return Promise.resolve({ ok: true });
  }
  if (action === "requestMembership"){
    if (DEMO.members.some(x => x.phone === payload.phone)) return Promise.reject(new Error("Este WhatsApp já é sócio. Use a lista de sócios para editar ou confirmar o Pix."));
    DEMO.members.push({ name: payload.name, phone: payload.phone, startDate: "", expiresOn: "", daysLeft: null, isMember: false, earlyRenewal: false, renewalFee: 199, feePending: true, savedThisYear: 0 });
    return Promise.resolve({ ok: true, amount: 199, earlyRenewal: false, pixKey: CONFIG.PIX_KEY });
  }
  if (action === "deleteMember"){
    DEMO.members = DEMO.members.filter(x => x.phone !== payload.phone);
    return Promise.resolve({ ok: true });
  }
  if (action === "openCaixa"){
    if (DEMO.caixa[payload.date] && DEMO.caixa[payload.date].aberto) return Promise.reject(new Error("Caixa já aberto."));
    DEMO.caixa[payload.date] = { aberto: true, fechado: false, saldoInicial: Number(payload.initialAmount) || 0, recebimentos: (DEMO.caixa[payload.date] || { recebimentos: [] }).recebimentos };
    return Promise.resolve({ ok: true, day: demoCaixaDay(payload.date) });
  }
  if (action === "closeCaixa"){
    const c = DEMO.caixa[payload.date];
    if (!c || !c.aberto) return Promise.reject(new Error("Caixa não aberto."));
    c.fechado = true;
    return Promise.resolve({ ok: true, day: demoCaixaDay(payload.date) });
  }
  if (action === "reopenCaixa"){
    const c = DEMO.caixa[payload.date];
    if (!c || !c.aberto) return Promise.reject(new Error("Caixa não aberto."));
    c.fechado = false;
    return Promise.resolve({ ok: true, day: demoCaixaDay(payload.date) });
  }
  if (action === "getCaixaDay") return Promise.resolve({ ok: true, day: demoCaixaDay(payload.date) });
  if (action === "getCaixaMonth"){
    const days = Object.keys(DEMO.caixa).filter(d => d.slice(0, 7) === payload.month).sort().map(d => {
      const s = demoCaixaDay(d);
      return { date: s.date, aberto: s.aberto, fechado: s.fechado, saldoInicial: s.saldoInicial, totalRecebido: s.totalRecebido, total: s.total, count: s.countRecebimentos };
    });
    return Promise.resolve({ ok: true, month: payload.month, days, totalRecebidoMes: days.reduce((s, x) => s + x.totalRecebido, 0), totalMes: days.reduce((s, x) => s + x.total, 0), countRecebimentosMes: days.reduce((s, x) => s + x.count, 0) });
  }
  if (action === "getTopSpenders"){
    const byPhone = {};
    Object.values(DEMO.caixa).forEach(c => c.recebimentos.forEach(r => {
      const a = DEMO.appointments.find(x => x.id === r.appointmentId);
      const phone = a ? a.phone : "";
      if (!byPhone[phone]) byPhone[phone] = { name: r.name, phone, total: 0, count: 0 };
      byPhone[phone].total += r.amount; byPhone[phone].count += 1;
    }));
    const ranking = Object.values(byPhone).sort((x, y) => y.total - x.total);
    return Promise.resolve({ ok: true, month: payload.month, ranking });
  }
  if (action === "getVipOfMonth"){
    return demoApi("getTopSpenders", payload).then(r => ({ ok: true, month: payload.month, name: r.ranking.length ? r.ranking[0].name : null, total: r.ranking.length ? r.ranking[0].total : 0 }));
  }
  if (action === "identifyClient"){
    const m = DEMO.members.find(x => x.phone === payload.phone);
    if (!m) return Promise.resolve({ ok: true, clients: [] });
    return Promise.resolve({ ok: true, clients: [{ name: m.name, phone: m.phone, isMember: m.isMember, memberSince: m.startDate || "", expiresOn: m.expiresOn || null, daysLeft: demoDaysLeft(m.expiresOn), saved: m.savedThisYear || 0, feePending: !!m.feePending }] });
  }
  if (action === "markReminderSent") return Promise.resolve({ ok: true });
  return Promise.reject(new Error("Ação não suportada em modo exemplo: " + action));
}

/* ---------- chamadas ao backend (20 s de timeout) ---------- */
async function api(action, payload = {}){
  if (!apiConfigured()) return demoApi(action, payload);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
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
  const el = $("apiError"); el.textContent = "Erro: " + msg + " Tente de novo."; el.classList.remove("hidden");
}
function clearApiError(){ $("apiError").classList.add("hidden"); }
/* B6 (modo exemplo): nenhuma mensagem de sucesso pode parecer real.
   Em modo exemplo as ações mudam só o estado local desta aba — nada é
   salvo no servidor e recarregar a página desfaz tudo. */
const demoSuffix = () => apiConfigured() ? "" : " (exemplo — não salvo)";

/* ---------- PIN (conferido no servidor) ---------- */
/* Abas Barbeiro / Administrador (§3.5): um só PIN, duas visões na mesma
   página. Barbeiro: agenda, agendar cliente, próximos, associar sócio.
   Administrador: lista de sócios — só "Confirmar Pix recebido" e
   "Editar datas". Caixa e Ajustes são comuns às duas áreas (§3.6/§3.7). */
function switchStaffTab(tab){
  const barbeiro = tab === "barbeiro";
  $("tabBarbeiro").classList.toggle("hidden", !barbeiro);
  $("tabAdmin").classList.toggle("hidden", barbeiro);
  $("tabBtnBarbeiro").setAttribute("aria-selected", barbeiro ? "true" : "false");
  $("tabBtnAdmin").setAttribute("aria-selected", barbeiro ? "false" : "true");
  $("tabBtnBarbeiro").classList.toggle("btn-green", barbeiro);
  $("tabBtnBarbeiro").classList.toggle("btn-ghost", !barbeiro);
  $("tabBtnAdmin").classList.toggle("btn-green", !barbeiro);
  $("tabBtnAdmin").classList.toggle("btn-ghost", barbeiro);
}
$("tabBtnBarbeiro").addEventListener("click", () => switchStaffTab("barbeiro"));
$("tabBtnAdmin").addEventListener("click", () => switchStaffTab("admin"));
$("btnPin").addEventListener("click", async () => {
  clearApiError();
  const pin = $("pin").value.trim();
  if (!/^\d{4,8}$/.test(pin)){ $("pinMsg").textContent = "O PIN tem de 4 a 8 dígitos."; return; }
  try {
    const r = await api("verifyPin", { pin });
    state.staffToken = r.token; sessionStorage.setItem("upgrade2_staff_token", r.token);
    $("pinCard").classList.add("hidden"); $("staffArea").classList.remove("hidden");
    loadStaff();
  } catch (e){ $("pinMsg").textContent = "PIN incorreto. Tente de novo."; }
});
$("pin").addEventListener("keydown", e => { if (e.key === "Enter") $("btnPin").click(); });
$("btnLogout").addEventListener("click", () => {
  state.staffToken = ""; sessionStorage.removeItem("upgrade2_staff_token");
  $("staffArea").classList.add("hidden"); $("pinCard").classList.remove("hidden"); $("pin").value = "";
});
$("btnChangePin").addEventListener("click", async () => {
  const np = $("newPin").value.trim();
  if (!/^\d{4,8}$/.test(np)){ $("settingsMsg").textContent = "Novo PIN: 4 a 8 dígitos."; return; }
  try { await api("changePin", { token: state.staffToken, newPin: np }); $("settingsMsg").textContent = "PIN trocado. Guarde o novo PIN — o antigo não funciona mais." + (apiConfigured() ? "" : " (exemplo — não salvo: recarregando a página, o PIN volta a 1234.)"); $("newPin").value = ""; }
  catch (e){ showApiError(e.message); }
});
$("btnCopyPix").addEventListener("click", () => {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CONFIG.PIX_KEY).then(() => alert("Chave Pix copiada: " + CONFIG.PIX_KEY));
  else alert("Chave Pix (CNPJ): " + CONFIG.PIX_KEY);
});

/* ---------- agenda do dia ---------- */
function setStaffDate(d){ state.staffDate = d; $("staffDate").value = d; loadStaff(); }
$("btnToday").addEventListener("click", () => setStaffDate(localToday()));
$("btnPrevDay").addEventListener("click", () => setStaffDate(addDaysStr(state.staffDate, -1)));
$("btnNextDay").addEventListener("click", () => setStaffDate(addDaysStr(state.staffDate, 1)));
$("staffDate").addEventListener("change", e => setStaffDate(e.target.value));
$("btnAgendarCliente").addEventListener("click", () => {
  $("newBookingCard").scrollIntoView({ behavior: "smooth", block: "start" });
  $("nbName").focus({ preventScroll: true });
});
$("btnBlock").addEventListener("click", async () => {
  const start = $("blockStart").value.trim(), end = $("blockEnd").value.trim(), reason = $("blockReason").value.trim();
  if (!start || !end || !reason){ alert("Informe início, fim e o motivo do bloqueio."); return; }
  try { await api("createBlock", { token: state.staffToken, date: state.staffDate, start, end, reason }); loadStaff(); }
  catch (e){ showApiError(e.message); }
});
/* ---------- novo agendamento (walk-in / agendar pelo cliente) ---------- */
$("nbPhone").addEventListener("input", async () => {
  const phone = onlyDigits($("nbPhone").value);
  const note = $("nbMemberNote");
  if (phone.length < 10){ note.textContent = ""; return; }
  try {
    const r = await api("identifyClient", { phone });
    if (r.clients && r.clients.length){
      const c = r.clients[0];
      if (c.isMember) note.textContent = "Sócio ativo — preço de sócio aplicado";
      else if (c.feePending === true || c.memberSince === "") note.textContent = "Anuidade aguardando Pix — preço cheio nesta visita.";
      else note.textContent = "Cliente conhecido — preço cheio nesta visita.";
    } else note.textContent = "Número novo — o cadastro é criado na hora.";
  } catch (e){ note.textContent = ""; }
});
$("btnNewBooking").addEventListener("click", async () => {
  clearApiError();
  const name = $("nbName").value.trim();
  const phone = onlyDigits($("nbPhone").value);
  const date = $("nbDate").value || state.staffDate;
  const time = $("nbTime").value.trim();
  const services = [...document.querySelectorAll("input[name=nbService]:checked")].map(x => x.value);
  const msg = $("nbMsg");
  if (!name){ msg.textContent = "Informe o nome do cliente."; return; }
  if (phone.length < 10 || phone.length > 11){ msg.textContent = "WhatsApp inválido. Digite com DDD, só números."; return; }
  if (!services.length){ msg.textContent = "Escolha ao menos um serviço."; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)){ msg.textContent = "Escolha a data."; return; }
  if (!/^\d{2}:\d{2}$/.test(time)){ msg.textContent = "Horário no formato HH:MM (ex.: 14:30)."; return; }
  msg.textContent = "Criando…";
  try {
    const r = await api("createAppointment", { token: state.staffToken, phone, name, services, date, time, reminderMinutes: null });
    if (r.conflict){ msg.textContent = "Esse horário já está ocupado. Escolha outro."; return; }
    msg.textContent = `Agendamento criado: ${name} — ${date.split("-").reverse().join("/")} às ${time} · ${money(r.total)}.${demoSuffix()}`;
    $("nbName").value = ""; $("nbPhone").value = ""; $("nbTime").value = ""; $("nbMemberNote").textContent = "";
    document.querySelectorAll("input[name=nbService]:checked").forEach(x => { x.checked = false; });
    setStaffDate(date);
  } catch (e){ showApiError(e.message); msg.textContent = ""; }
});
async function loadStaff(){
  if (!state.staffToken) return;
  $("staffDate").value = state.staffDate;
  if ($("nbDate") && !$("nbDate").value) $("nbDate").value = state.staffDate;
  if ($("caixaDate") && !$("caixaDate").value) $("caixaDate").value = state.staffDate;
  if ($("caixaMonth") && !$("caixaMonth").value) $("caixaMonth").value = currentMonthStr();
  const d = new Date(state.staffDate + "T12:00:00");
  $("staffDateTitle").textContent = `${["domingo","segunda","terça","quarta","quinta","sexta","sábado"][d.getDay()]}, ${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()}`;
  clearApiError();
  $("staffSummary").innerHTML = `<p class="muted">Carregando agenda…</p>`;
  $("timeline").innerHTML = `<p class="muted">Carregando agenda…</p>`;
  $("reminders").innerHTML = "";
  const today = localToday();
  // UMA só busca de agendamentos e a agenda do dia e a lista de próximos
  // filtram ESSES mesmos dados — nunca podem divergir.
  const from = addDaysStr(state.staffDate < today ? state.staffDate : today, -1);
  const to = addDaysStr(state.staffDate > today ? state.staffDate : today, 14);
  const [apptsR, blocksR, membersR, caixaR] = await Promise.all([
    apiWithRetry("listAppointments", { token: state.staffToken, from, to }),
    apiWithRetry("listBlocks", { token: state.staffToken, from, to }),
    apiWithRetry("listMembers", { token: state.staffToken }),
    apiWithRetry("getCaixaDay", { token: state.staffToken, date: state.staffDate }),
  ]);
  if (apptsR.ok){
    const all = apptsR.data.appointments || [];
    const day = all.filter(a => a.date === state.staffDate && a.status !== "cancelado");
    const dayBlocks = blocksR.ok ? (blocksR.data.blocks || []).filter(b => b.date === state.staffDate) : [];
    renderTimeline(day, dayBlocks);
    $("staffSummary").innerHTML = `<div class="kv"><span>Agendamentos no dia</span><b>${day.length}</b></div>
      <div class="kv"><span>Recebido no dia</span><b>${money(day.filter(a => a.paid).reduce((s, a) => s + a.total, 0))}</b></div>`;
    renderUpcoming(all);
  } else {
    $("staffSummary").innerHTML = "";
    $("timeline").innerHTML = "";
    showApiError("Não consegui carregar a agenda agora. Toque em Hoje para tentar de novo.");
    renderUpcoming(null);
  }
  if (membersR.ok){
    state.members = membersR.data.members || [];
    renderMembers();
  }
  if (caixaR.ok) renderCaixaDay(caixaR.data.day);
  loadCaixaMonth();
}
async function apiWithRetry(action, payload){
  try { return { ok: true, data: await api(action, payload) }; }
  catch (e){
    await new Promise(s => setTimeout(s, 2000));
    try { return { ok: true, data: await api(action, payload) }; }
    catch (e2){ return { ok: false, error: e2.message }; }
  }
}
function renderUpcoming(list){
  const el = $("upcoming"); if (!el) return;
  if (list === null){ el.innerHTML = `<p class="muted">Não consegui carregar os próximos agendamentos agora.</p>`; return; }
  const today = localToday();
  const next = list.filter(a => a.status === "agendado" && a.date >= today)
    .sort((x, y) => (x.date + x.time) < (y.date + y.time) ? -1 : 1);
  if (!next.length){ el.innerHTML = `<p class="muted">Nenhum agendamento nos próximos 14 dias.</p>`; return; }
  el.innerHTML = next.map(a => {
    const [y, m, d] = a.date.split("-").map(Number);
    const label = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
    return `<div class="kv"><span><b>${label} · ${a.time}</b> — ${a.name}<br><span class="muted small">${a.services.map(s => SERVICE_LABEL[s] || s).join(" + ")} · ${money(a.total)} · ${fmtPhone(a.phone)}</span></span><button class="btn btn-ghost" style="width:auto;padding:6px 12px" type="button" data-day="${a.date}">Ver dia</button></div>`;
  }).join("");
  el.querySelectorAll("button[data-day]").forEach(b => b.addEventListener("click", () => {
    setStaffDate(b.dataset.day);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
}
function methodPickerHTML(a, kind){
  return `<div class="method-picker" data-kind="${kind}" data-id="${a.id}">
    <span class="muted small" style="align-self:center">Receber por:</span>
    <button type="button" data-method="pix">Pix</button>
    <button type="button" data-method="dinheiro">Dinheiro</button>
    <button type="button" data-method="cartao">Cartão</button>
    <button type="button" data-method="outro">Outro</button>
  </div>`;
}
function renderTimeline(appts, blocks){
  const tl = $("timeline"); tl.innerHTML = "";
  const now = new Date(); const isToday = state.staffDate === localToday();
  for (let h = CONFIG.OPEN_HOUR; h < CONFIG.CLOSE_HOUR; h++){
    const t = `${String(h).padStart(2,"0")}:00`;
    const hour = document.createElement("div"); hour.className = "hour"; hour.textContent = t;
    if (isToday && now.getHours() === h) hour.innerHTML += ` <span class="nowline">← agora</span>`;
    tl.appendChild(hour);
    for (const a of appts.filter(x => x.time.startsWith(String(h).padStart(2,"0") + ":"))){
      const div = document.createElement("div"); div.className = "band" + (a.status === "concluido" ? " done" : "");
      div.innerHTML = `<b>${a.time}–${addMinutes(a.time, a.minutes)} · ${a.name}</b>
        <div class="meta">${a.services.map(s => SERVICE_LABEL[s] || s).join(" + ")} · ${money(a.total)} · ${a.paid ? "pago ✓" : "pagamento pendente"} · ${fmtPhone(a.phone)}</div>
        <div class="actions">
          ${a.paid
            ? `<button data-act="unpaid" type="button">Desfazer recebido</button>`
            : `<button data-act="receive" type="button">Receber (Pix/dinheiro/cartão)</button>`}
          ${a.status !== "concluido" ? `<button data-act="finalize" type="button" class="primary">Finalizar comanda</button>
          <button data-act="conclude" type="button">Concluir e deixar a receber</button>` : ""}
          <button data-act="cancel" type="button">Cancelar</button>
          <button data-act="wa" type="button">WhatsApp</button>
        </div>
        <div class="picker-slot"></div>`;
      const slot = div.querySelector(".picker-slot");
      div.querySelectorAll("button").forEach(btn => btn.addEventListener("click", async () => {
        try {
          if (btn.dataset.act === "wa"){ window.open(`https://wa.me/${onlyDigits(a.phone)}`, "_blank"); return; }
          if (btn.dataset.act === "receive" || btn.dataset.act === "finalize"){
            // Escolhe o método primeiro; só então recebe (e conclui, no caso
            // de "Finalizar comanda"). Receber e Concluir são independentes:
            // o caixa soma no Receber, não no Concluir.
            slot.innerHTML = methodPickerHTML(a, btn.dataset.act);
            slot.querySelectorAll("button[data-method]").forEach(mb => mb.addEventListener("click", async () => {
              try {
                if (btn.dataset.act === "finalize") await api("setStatus", { token: state.staffToken, id: a.id, status: "concluido" });
                await api("setPayment", { token: state.staffToken, id: a.id, paid: true, method: mb.dataset.method });
                loadStaff();
              } catch (e){ showApiError(e.message); }
            }));
            return;
          }
          if (btn.dataset.act === "unpaid"){ await api("setPayment", { token: state.staffToken, id: a.id, paid: false, method: "" }); }
          if (btn.dataset.act === "conclude"){ await api("setStatus", { token: state.staffToken, id: a.id, status: "concluido" }); }
          if (btn.dataset.act === "cancel"){
            if (btn.dataset.armed){ await api("setStatus", { token: state.staffToken, id: a.id, status: "cancelado" }); }
            else { btn.dataset.armed = "1"; btn.textContent = "Tocar de novo para confirmar o cancelamento"; return; }
          }
          loadStaff();
        } catch (e){ showApiError(e.message); }
      }));
      tl.appendChild(div);
    }
    for (const b of blocks.filter(x => x.start.startsWith(String(h).padStart(2,"0") + ":"))){
      const div = document.createElement("div"); div.className = "band blocked";
      div.innerHTML = `<b>🔒 ${b.start}–${b.end} · Bloqueado</b><div class="meta">${b.reason}</div>
        <div class="actions"><button type="button">Desbloquear</button></div>`;
      div.querySelector("button").addEventListener("click", async () => { try { await api("deleteBlock", { token: state.staffToken, id: b.id }); loadStaff(); } catch (e){ showApiError(e.message); } });
      tl.appendChild(div);
    }
  }
  const rem = $("reminders");
  const due = appts.filter(a => a.status === "agendado" && a.reminderMinutes);
  rem.innerHTML = due.length ? due.map(a => `<div class="kv"><span>${a.time} · ${a.name} — ${a.services.map(s => SERVICE_LABEL[s] || s).join(" + ")} · lembrete ${a.reminderMinutes} min antes</span><button class="btn btn-ghost" style="width:auto;padding:6px 12px" type="button" onclick="window.open('https://wa.me/${onlyDigits(a.phone)}?text=${encodeURIComponent(reminderText(a))}','_blank')">Enviar no WhatsApp</button></div>`).join("") : `<p class="muted">Nenhum lembrete neste dia.</p>`;
}

/* ---------- sócios ---------- */
function renderMembers(){
  const ml = $("membersList");
  if (!state.members.length){ ml.innerHTML = `<p class="muted">Nenhum sócio ainda.</p>`; return; }
  ml.innerHTML = "";
  for (const m of state.members){
    const venc = m.expiresOn ? `vence ${fmtDateBR(m.expiresOn)}` : "sem vencimento";
    const falta = (m.daysLeft !== null && m.daysLeft !== undefined) ? (m.daysLeft >= 0 ? ` · faltam ${m.daysLeft} dia${m.daysLeft === 1 ? "" : "s"}` : ` · vencido há ${-m.daysLeft} dia${m.daysLeft === -1 ? "" : "s"}`) : "";
    const renov = m.earlyRenewal ? ` · renovação R$ ${m.renewalFee}` : "";
    const row = document.createElement("div");
    row.className = "member-row";
    row.innerHTML = `<div><b>${m.name} ${m.isMember ? "👑" : ""}</b><br><span class="muted small">${fmtPhone(m.phone)} · ${venc}${falta} · economizou ${money(m.savedThisYear || 0)} esse ano${renov}</span></div>
      <div class="muted small">${m.feePending ? "Aguardando Pix" : "Ativo"}</div>
      <div class="actions">
        ${m.feePending ? `<button type="button" data-act="confirm">Confirmar Pix recebido</button>` : ""}
        <button type="button" data-act="edit">Editar datas</button>
        <button type="button" data-act="delete">Excluir sócio</button>
      </div>
      <div class="edit-slot"></div>`;
    const slot = row.querySelector(".edit-slot");
    row.querySelectorAll("button").forEach(btn => btn.addEventListener("click", async () => {
      try {
        if (btn.dataset.act === "confirm"){
          await api("confirmMemberPayment", { token: state.staffToken, phone: m.phone });
          loadStaff();
        }
        if (btn.dataset.act === "delete"){
          if (btn.dataset.armed){ await api("deleteMember", { token: state.staffToken, phone: m.phone }); loadStaff(); }
          else { btn.dataset.armed = "1"; btn.textContent = "Tocar de novo para confirmar a exclusão"; }
        }
        if (btn.dataset.act === "edit"){
          slot.innerHTML = `<div class="member-edit">
            <input type="date" data-field="startDate" value="${m.startDate || ""}" aria-label="Data de início (AAAA-MM-DD)">
            <input type="date" data-field="expiresOn" value="${m.expiresOn || ""}" aria-label="Data de vencimento (AAAA-MM-DD)">
            <button type="button" class="btn btn-green" data-act="save">Salvar datas</button>
          </div><p class="muted small">Início e vencimento são independentes: editar o início nunca reescreve o vencimento.</p>`;
          slot.querySelector("[data-act=save]").addEventListener("click", async () => {
            const startDate = slot.querySelector("[data-field=startDate]").value;
            const expiresOn = slot.querySelector("[data-field=expiresOn]").value;
            try {
              /* Auditoria Upgrade 2 (A1), defesa no front: só envia o campo
                 que mudou. Se o início vier vazio porque listMembers não o
                 devolveu (backend antigo), ele NÃO é enviado — e updateMember
                 só toca no campo quando ele vem no payload. Limpar o início
                 de propósito continua possível: basta apagar a data do campo
                 (valor "" diferente do atual). */
              const payload = { token: state.staffToken, phone: m.phone };
              if (startDate !== (m.startDate || "")) payload.startDate = startDate;
              if (expiresOn !== (m.expiresOn || "")) payload.expiresOn = expiresOn;
              await api("updateMember", payload);
              loadStaff();
            } catch (e){ showApiError(e.message); }
          });
        }
      } catch (e){ showApiError(e.message); }
    }));
    ml.appendChild(row);
  }
}
function validCpf(d){
  d = onlyDigits(d); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const calc = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}
function maskCpfInput(el){
  el.addEventListener("input", e => {
    let d = onlyDigits(e.target.value).slice(0, 11);
    if (d.length > 9) d = d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, "$1.$2.$3-$4");
    else if (d.length > 6) d = d.replace(/(\d{3})(\d{3})(\d{0,3})/, "$1.$2.$3");
    else if (d.length > 3) d = d.replace(/(\d{3})(\d{0,3})/, "$1.$2");
    e.target.value = d;
  });
}
maskCpfInput($("newMemberPixCpf"));
maskCpfInput($("newMemberPaidCpf"));
$("btnNewMemberPix").addEventListener("click", async () => {
  const phone = onlyDigits($("newMemberPixPhone").value), name = $("newMemberPixName").value.trim(), cpf = $("newMemberPixCpf").value;
  const msg = $("newMemberPixMsg");
  if (phone.length < 10 || !name){ msg.textContent = "Informe WhatsApp e nome."; return; }
  if (!validCpf(cpf)){ msg.textContent = "CPF inválido. Confira os 11 dígitos."; return; }
  msg.textContent = "Registrando…";
  try {
    const r = await api("requestMembership", { token: state.staffToken, phone, name, cpf: onlyDigits(cpf) });
    msg.textContent = `Pedido registrado (anuidade R$ ${r.amount}). O sócio fica "Aguardando Pix" até você confirmar o recebimento. Chave Pix (CNPJ): ${CONFIG.PIX_KEY}${demoSuffix()}`;
    $("newMemberPixPhone").value = ""; $("newMemberPixName").value = ""; $("newMemberPixCpf").value = "";
    loadStaff();
  } catch (e){ msg.textContent = ""; showApiError(e.message); }
});
$("btnNewMemberPaid").addEventListener("click", async () => {
  const phone = onlyDigits($("newMemberPaidPhone").value), name = $("newMemberPaidName").value.trim(), cpf = $("newMemberPaidCpf").value;
  const start = $("newMemberPaidStart").value || localToday();
  const msg = $("newMemberPaidMsg");
  if (phone.length < 10 || !name){ msg.textContent = "Informe WhatsApp e nome."; return; }
  if (cpf && !validCpf(cpf)){ msg.textContent = "CPF inválido. Confira os 11 dígitos."; return; }
  msg.textContent = "Associando…";
  try {
    await api("createMember", { token: state.staffToken, phone, name, cpf: onlyDigits(cpf), startDate: start });
    msg.textContent = `Sócio associado: ${name} — ciclo de 1 ano a partir de ${fmtDateBR(start)}.${demoSuffix()}`;
    $("newMemberPaidPhone").value = ""; $("newMemberPaidName").value = ""; $("newMemberPaidCpf").value = ""; $("newMemberPaidStart").value = "";
    loadStaff();
  } catch (e){ msg.textContent = ""; showApiError(e.message); }
});

/* ---------- caixa ---------- */
function methodTotals(recebimentos){
  const t = { pix: 0, dinheiro: 0, cartao: 0, outro: 0 };
  (recebimentos || []).forEach(r => { const k = (r.method || "outro").toLowerCase(); t[k] = (t[k] || 0) + Number(r.amount || 0); });
  return t;
}
function renderCaixaDay(day){
  const el = $("caixaDay");
  if (!day){ el.innerHTML = `<p class="muted">Não consegui carregar o caixa agora.</p>`; return; }
  const by = methodTotals(day.recebimentos);
  el.innerHTML = `<div class="kv"><span>Caixa do dia ${fmtDateBR(day.date)}</span><b>${day.aberto ? (day.fechado ? "Fechado" : "Aberto") : "Não aberto"}</b></div>
    <div class="kv"><span>Saldo inicial</span><b>${money(day.saldoInicial)}</b></div>
    <div class="caixa-total">
      <div class="kv"><span>Pix</span><b>${money(by.pix)}</b></div>
      <div class="kv"><span>Dinheiro</span><b>${money(by.dinheiro)}</b></div>
      <div class="kv"><span>Cartão</span><b>${money(by.cartao)}</b></div>
      <div class="kv"><span>Outro</span><b>${money(by.outro)}</b></div>
    </div>
    <div class="kv"><span>Recebido no dia (${day.countRecebimentos} comandas)</span><b>${money(day.totalRecebido)}</b></div>
    <div class="kv"><span>Total do dia</span><b>${money(day.total)}</b></div>
    ${(day.recebimentos || []).map(r => `<div class="kv"><span>${r.name} · ${METHOD_LABEL[(r.method || "outro").toLowerCase()] || r.method}</span><b>${money(r.amount)}</b></div>`).join("") || `<p class="muted">Nenhum recebimento neste dia.</p>`}`;
}
$("btnOpenCaixa").addEventListener("click", async () => {
  const date = $("caixaDate").value || state.staffDate;
  const initial = Number($("caixaInitial").value) || 0;
  const msg = $("caixaMsg");
  try {
    const r = await api("openCaixa", { token: state.staffToken, date, initialAmount: initial });
    msg.textContent = `Caixa de ${fmtDateBR(date)} aberto${initial ? " com saldo inicial de " + money(initial) : ""}.${demoSuffix()}`;
    renderCaixaDay(r.day);
  } catch (e){ msg.textContent = ""; showApiError(e.message); }
});
$("btnCloseCaixa").addEventListener("click", async () => {
  const date = $("caixaDate").value || state.staffDate;
  const msg = $("caixaMsg");
  try {
    const r = await api("closeCaixa", { token: state.staffToken, date });
    msg.textContent = `Caixa de ${fmtDateBR(date)} fechado. Total do dia: ${money(r.day.total)}.${demoSuffix()}`;
    renderCaixaDay(r.day);
  } catch (e){ msg.textContent = ""; showApiError(e.message); }
});
$("btnReopenCaixa").addEventListener("click", async () => {
  const date = $("caixaDate").value || state.staffDate;
  const msg = $("caixaMsg");
  try {
    const r = await api("reopenCaixa", { token: state.staffToken, date });
    msg.textContent = `Caixa de ${fmtDateBR(date)} reaberto.${demoSuffix()}`;
    renderCaixaDay(r.day);
  } catch (e){ msg.textContent = ""; showApiError(e.message); }
});
async function loadCaixaMonth(){
  const month = ($("caixaMonth").value || currentMonthStr()).slice(0, 7);
  const sumEl = $("caixaMonthSummary"), topEl = $("topSpenders");
  try {
    const [mR, tR] = await Promise.all([
      api("getCaixaMonth", { token: state.staffToken, month }),
      api("getTopSpenders", { token: state.staffToken, month }),
    ]);
    sumEl.innerHTML = `<div class="kv"><span>Total recebido no mês</span><b>${money(mR.totalRecebidoMes)}</b></div>
      <div class="kv"><span>Total do mês (saldo inicial + recebimentos)</span><b>${money(mR.totalMes)}</b></div>
      <div class="kv"><span>Comandas recebidas no mês</span><b>${mR.countRecebimentosMes}</b></div>`;
    const ranking = tR.ranking || [];
    if (!ranking.length){ topEl.innerHTML = `<p class="muted">Sem recebimentos neste mês — o VIP do mês aparece depois do primeiro recebimento.</p>`; return; }
    const vip = ranking[0];
    topEl.innerHTML = ranking.map((r, i) => `<div class="kv"><span>${i === 0 ? "👑 " : ""}<b>${r.name}</b> · ${r.count} comanda${r.count === 1 ? "" : "s"}</span><b>${money(r.total)}</b></div>`).join("") +
      `<div class="btn-row" style="margin-top:10px"><button class="btn btn-ghost" type="button" id="btnCongratsVip">Parabenizar no WhatsApp</button></div>`;
    $("btnCongratsVip").addEventListener("click", () => {
      const text = `Olá, ${vip.name}! Você é o Cliente VIP do mês da Barbearia Upgrade — quem mais investiu em cuidado este mês. Obrigado pela confiança!`;
      window.open(`https://wa.me/${onlyDigits(vip.phone)}?text=${encodeURIComponent(text)}`, "_blank");
    });
  } catch (e){
    sumEl.innerHTML = `<p class="muted">Não consegui carregar o caixa do mês agora.</p>`;
    topEl.innerHTML = "";
  }
}
$("btnLoadCaixaMonth").addEventListener("click", loadCaixaMonth);

/* ---------- início ---------- */
(function init(){
  if (!apiConfigured()) $("demoBanner").classList.remove("hidden");
  demoSeed();
  if (state.staffToken){ $("pinCard").classList.add("hidden"); $("staffArea").classList.remove("hidden"); loadStaff(); }
})();
