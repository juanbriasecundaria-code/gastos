(function(){
"use strict";

function startApp(preloadedStore, cloudMode, cloudUid){

var MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
var CAT_FIJAS = ["Alquiler","Expensas","Gas","Luz","Cable e internet","Celular","Suscripciones mensuales","Impuestos","Obra Social / Prepaga","Seguro","Transporte","Cuotas Tarjeta de Crédito","Universidad","Otros egresos"];
var CAT_VARIABLES = ["Alimentación","Salidas / Entretenimiento","Ropa","Compras","Regalos","Bebidas","Vacaciones","Futbol","Créditos","Transferencias hacia","Universidad","Suscripción","Servicios","Otros"];
var STORAGE_KEY = "libroGastos_v2";
var LEGACY_KEY = "libroGastos_v1";
var DEFAULT_YEAR = "2026";
function cloudCacheKey(){ return STORAGE_KEY+'_cloud_'+cloudUid; }

var collapsedGroups = new Set();
var ICON_EDIT='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>';
var ICON_DEL='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
var ICON_CHEV='<svg class="icon chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

function isActiveYearCurrent(){
  return parseInt(STORE.activeEjercicio,10) === new Date().getFullYear();
}
function currentMonthIdxForDisplay(){
  return isActiveYearCurrent() ? new Date().getMonth() : -1;
}
// Último índice de mes con datos "reales" para el ejercicio activo:
// 11 si es un año ya cerrado, el mes actual si es el año en curso,
// -1 si el ejercicio todavía no empezó.
function lastRealMonthIdx(){
  var yr=parseInt(STORE.activeEjercicio,10), now=new Date(), ny=now.getFullYear(), nm=now.getMonth();
  if(yr<ny) return 11;
  if(yr>ny) return -1;
  return nm;
}
function resetCollapsedForActiveYear(){
  collapsedGroups.clear();
  var yearNum = parseInt(STORE.activeEjercicio, 10);
  var nowYear = new Date().getFullYear();
  var nowMonth = new Date().getMonth();
  ['ingresos','gastos','dolar'].forEach(function(sec){
    MESES.forEach(function(m, idx){
      var shouldCollapse;
      if(yearNum < nowYear) shouldCollapse = true;
      else if(yearNum > nowYear) shouldCollapse = false;
      else shouldCollapse = idx < nowMonth;
      if(shouldCollapse) collapsedGroups.add(sec+'-'+m);
    });
  });
}

var fmt = new Intl.NumberFormat('es-AR', {maximumFractionDigits:0});
var fmtDec = new Intl.NumberFormat('es-AR', {minimumFractionDigits:2, maximumFractionDigits:2});

function money(n){
  if(n===null || n===undefined || isNaN(n)) return "-";
  var neg = n < 0;
  var s = "$" + fmt.format(Math.abs(Math.round(n)));
  return neg ? "-"+s : s;
}
// Igual que money() pero siempre con 2 decimales (centavos). Se usa solo en el resumen lateral
// y en las listas de Ingresos y Gastos; el resto de la app sigue mostrando pesos enteros.
function moneyDec(n){
  if(n===null || n===undefined || isNaN(n)) return "-";
  var r = Math.round(n*100)/100;
  var s = "$" + fmtDec.format(Math.abs(r));
  return r < 0 ? "-"+s : s;
}
function usd(n){
  if(n===null || n===undefined || isNaN(n)) return "-";
  return "US$" + fmtDec.format(n);
}
// Variantes para usar dentro de innerHTML: envuelven el valor en un <span>
// con color de alerta cuando es negativo (saldo en contra, USD netos
// negativos, etc). No usar en textContent ni dentro de <text> de SVG.
function moneyNeg(n){
  var s = money(n);
  return (typeof n === 'number' && n < 0) ? '<span class="neg-amt">'+s+'</span>' : s;
}
function usdNeg(n){
  var s = usd(n);
  return (typeof n === 'number' && n < 0) ? '<span class="neg-amt">'+s+'</span>' : s;
}
function fmtCot(n){
  n = +n || 0;
  return '$' + (Math.abs(n - Math.round(n)) < 0.005 ? fmt.format(Math.round(n)) : fmtDec.format(n));
}
function usdDetailHtml(it){
  if(it.cant===null || it.cant===undefined) return '<span class="usd-gasto">Carga manual</span>';
  return '<span class="usd-gasto">'+money(it.cant)+'<em>gastados</em></span>'+
    '<small class="usd-cot"><span class="cot-lbl">Cotización</span><span class="cot-chip">'+fmtCot(it.valor)+'</span></small>';
}
function uid(prefix){ return prefix + "_" + Math.random().toString(36).slice(2,9); }
function currentAutor(){ return window.__gastosCurrentUsername || null; }
function esSoloLectura(){ return window.__gastosCurrentRol === 'lector'; }

/* ===================== FECHAS (helpers) ===================== */
// Parsea un string "YYYY-MM-DD" (el que devuelve un <input type="date">) como fecha
// LOCAL, evitando el corrimiento de un día que da "new Date('YYYY-MM-DD')" por UTC.
function parseFechaLocal(str){
  if(!str) return null;
  var partes = str.split('-');
  if(partes.length !== 3) return null;
  var y = parseInt(partes[0],10), m = parseInt(partes[1],10), d = parseInt(partes[2],10);
  if(isNaN(y) || isNaN(m) || isNaN(d)) return null;
  return new Date(y, m-1, d);
}
// Fecha automática para un movimiento nuevo: hoy, ubicado en el mes y ejercicio elegidos.
function fechaAutoParaMes(mes){
  var hoy = new Date();
  var mi = MESES.indexOf(mes); if(mi < 0) mi = hoy.getMonth();
  var y = parseInt(STORE.activeEjercicio, 10) || hoy.getFullYear();
  var ultimo = new Date(y, mi+1, 0).getDate();
  return formatFechaISO(new Date(y, mi, Math.min(hoy.getDate(), ultimo)));
}
function formatFechaISO(date){
  var y = date.getFullYear();
  var m = String(date.getMonth()+1).padStart(2,'0');
  var d = String(date.getDate()).padStart(2,'0');
  return y+'-'+m+'-'+d;
}
function formatFechaCorta(str){
  var d = parseFechaLocal(str);
  if(!d) return '';
  return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0');
}

/* ===================== MONEY INPUT (formato de miles + fórmulas de suma) ===================== */
function formatSingleMoneyTerm(raw){
  raw = String(raw||'').replace(/\./g,'');
  var parts = raw.split(',');
  var intPart = parts[0].replace(/[^\d]/g,'');
  var decPart = parts.length>1 ? parts[1].replace(/[^\d]/g,'').slice(0,2) : null;
  intPart = intPart.replace(/^0+(?=\d)/,'');
  var withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return withDots + (decPart!==null ? ','+decPart : (raw.indexOf(',')!==-1 ? ',' : ''));
}
function parseMoneyValue(str){
  if(str===null || str===undefined) return NaN;
  str = String(str).replace(/\s+/g,'');
  if(str==='') return NaN;
  // Fórmulas con + - * / (sin eval). Ej: "45000/3", "1500,50*2+200"
  var pos = 0;
  function num(){
    var m = /^[\d.,]+/.exec(str.slice(pos));
    if(!m) return NaN;
    pos += m[0].length;
    return parseFloat(m[0].replace(/\./g,'').replace(',', '.'));
  }
  function factor(){
    var sign = 1;
    while(str[pos]==='+' || str[pos]==='-'){ if(str[pos]==='-') sign = -sign; pos++; }
    return sign*num();
  }
  function term(){
    var v = factor();
    while(str[pos]==='*' || str[pos]==='/'){
      var op = str[pos++], r = factor();
      if(op==='*') v *= r; else { if(r===0) return NaN; v /= r; }
    }
    return v;
  }
  var res = term();
  while(str[pos]==='+' || str[pos]==='-'){
    var op = str[pos++], r = term();
    res = (op==='+') ? res + r : res - r;
  }
  if(pos!==str.length || !isFinite(res)) return NaN;
  return Math.round(res*100)/100;
}
function hasMoneyFormula(str){
  str = String(str||'');
  return /[+\-*\/]/.test(str.slice(1)) || (str.length && (str[0]==='+'));
}
function formatMoneyLive(raw){
  raw = String(raw||'');
  var parts = raw.split(/([+\-*\/])/);
  return parts.map(function(p){
    return (p==='+'||p==='-'||p==='*'||p==='/') ? p : formatSingleMoneyTerm(p);
  }).join('');
}
function countDigits(str){ return (String(str).match(/[\d,+\-*\/]/g)||[]).length; }
function setCaretByDigitCount(el, formatted, digitCount){
  var count=0, pos=formatted.length;
  if(digitCount<=0){ el.setSelectionRange(0,0); return; }
  for(var i=0;i<formatted.length;i++){
    if(/[\d,+\-*\/]/.test(formatted[i])) count++;
    if(count>=digitCount){ pos=i+1; break; }
  }
  el.setSelectionRange(pos,pos);
}
// Si el carácter recién tipeado (justo antes del cursor) es un punto, lo pasa a coma decimal.
// Si el número que se está escribiendo ya tiene coma, el punto se descarta. Devuelve null si no aplica.
function dotToDecimalComma(value, caret){
  if(value.charAt(caret-1)!=='.') return null;
  var before = value.slice(0, caret-1), after = value.slice(caret);
  var termino = before.split(/[+\-*\/]/).pop() + after.split(/[+\-*\/]/)[0];
  var rep = termino.indexOf(',')!==-1 ? '' : ',';
  return {value: before + rep + after, caret: caret-1+rep.length};
}
function attachMoneyInput(el, previewEl){
  if(!el) return;
  function refreshPreview(){
    if(!previewEl) return;
    if(!hasMoneyFormula(el.value)){
      previewEl.style.display = 'none';
      previewEl.textContent = '';
      return;
    }
    var sum = parseMoneyValue(el.value);
    if(isNaN(sum)){
      previewEl.style.display = 'none';
      previewEl.textContent = '';
      return;
    }
    previewEl.style.display = 'block';
    previewEl.textContent = '= '+money(sum);
  }
  el.addEventListener('input', function(e){
    var cursorPos = el.selectionStart;
    // Un punto tipeado a mano funciona como coma decimal (los puntos de miles los pone la app sola).
    if(e && e.inputType==='insertText' && e.data==='.'){
      var fixed = dotToDecimalComma(el.value, cursorPos);
      if(fixed){ el.value = fixed.value; cursorPos = fixed.caret; el.setSelectionRange(cursorPos, cursorPos); }
    }
    var digitsBefore = countDigits(el.value.slice(0,cursorPos));
    var formatted = formatMoneyLive(el.value);
    el.value = formatted;
    setCaretByDigitCount(el, formatted, digitsBefore);
    refreshPreview();
  });
  refreshPreview();
}
function setMoneyInputValue(el, num){
  if(!el) return;
  if(num===null || num===undefined || isNaN(num)){ el.value=''; return; }
  var str = String(Math.round(num*100)/100).replace('.', ',');
  el.value = formatMoneyLive(str);
}


/* ===================== DATA ===================== */
var seed = JSON.parse(document.getElementById('seedData').textContent);

function normalizeExercise(data){
  if(!data) data = {};
  if(!data.ingresos) data.ingresos = [];
  if(!data.gastos) data.gastos = [];
  if(!data.dolar) data.dolar = [];
  if(!data.inversion) data.inversion = []; // movimientos de inversión ya guardados: se conservan aunque la pestaña ya no exista
  if(!data.customCategorias) data.customCategorias = {Fijo:[], Variable:[]};
  if(!data.customCategorias.Fijo) data.customCategorias.Fijo = [];
  if(!data.customCategorias.Variable) data.customCategorias.Variable = [];
  if(!data.deletedBaseCategorias) data.deletedBaseCategorias = {Fijo:[], Variable:[]};
  if(!data.deletedBaseCategorias.Fijo) data.deletedBaseCategorias.Fijo = [];
  if(!data.deletedBaseCategorias.Variable) data.deletedBaseCategorias.Variable = [];
  if(!data.presupuestos) data.presupuestos = {};
  sanitizeEntryIds(data);
  data.gastos.forEach(function(g){            // etiquetas libres: lista de textos cortos, máx. 8 por gasto
    if(g.etiquetas===undefined) return;
    var seen = {}, out = [];
    (Array.isArray(g.etiquetas) ? g.etiquetas : []).forEach(function(t){
      if(typeof t !== 'string') return;
      t = t.replace(/\s+/g,' ').trim().slice(0,24);
      var k = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
      if(!t || seen[k] || out.length>=8) return;
      seen[k] = 1; out.push(t);
    });
    if(out.length) g.etiquetas = out; else delete g.etiquetas;
  });
  return data;
}

/* Los datos de un libro compartido los puede escribir otra persona: nos aseguramos de que
   los ids (que se usan en atributos HTML) solo tengan caracteres inocuos. */
function sanitizeEntryIds(data){
  ['ingresos','gastos','dolar','inversion'].forEach(function(k){
    if(!Array.isArray(data[k])){ data[k] = []; return; }
    data[k] = data[k].filter(function(x){ return x && typeof x === 'object'; });
    data[k].forEach(function(x){
      if(typeof x.id === 'string' && !/^[\w.:-]+$/.test(x.id)){
        x.id = x.id.replace(/[^\w.:-]/g, '_') || uid('x');
      }
    });
  });
}

function normalizeStoreObj(raw){
  try{
    var store = (typeof raw === 'string') ? JSON.parse(raw) : raw;
    if(store && store.ejercicios && Object.keys(store.ejercicios).length){
      Object.keys(store.ejercicios).forEach(function(y){ store.ejercicios[y] = normalizeExercise(store.ejercicios[y]); });
      if(!store.activeEjercicio || !store.ejercicios[store.activeEjercicio]){
        store.activeEjercicio = Object.keys(store.ejercicios).sort()[0];
      }
      if(!Array.isArray(store.reglas)) store.reglas = [];
      if(!Array.isArray(store.recordatorios)) store.recordatorios = [];
      if(!Array.isArray(store.metas)) store.metas = [];
      if(!store.catIconos || typeof store.catIconos!=='object' || Array.isArray(store.catIconos)) store.catIconos = {};
      return store;
    }
  }catch(e){ /* inválido, seguimos */ }
  return null;
}

function loadStore(){
  if(cloudMode){
    // Modo con login: los datos de este usuario SOLO pueden venir de:
    // 1) lo que ya bajamos de Firestore para su cuenta, o
    // 2) una copia local guardada antes con ESTA MISMA cuenta (para uso offline).
    // Nunca se usan datos locales de otra sesión ni los datos de ejemplo.
    var fromCloud = normalizeStoreObj(preloadedStore);
    if(fromCloud) return fromCloud;
    var cachedRaw = localStorage.getItem(cloudCacheKey());
    var fromCache = cachedRaw ? normalizeStoreObj(cachedRaw) : null;
    if(fromCache) return fromCache;
    // Cuenta nueva: arranca 100% vacía.
    var storeCloudNew = { activeEjercicio: DEFAULT_YEAR, ejercicios:{} };
    storeCloudNew.ejercicios[DEFAULT_YEAR] = normalizeExercise({});
    return storeCloudNew;
  }

  // ---- Modo local (sin login / Firebase no configurado) ----
  var raw = localStorage.getItem(STORAGE_KEY);
  var fromLocal = raw ? normalizeStoreObj(raw) : null;
  if(fromLocal) return fromLocal;
  // Migración desde versión anterior (un solo ejercicio, sin años)
  var legacyRaw = localStorage.getItem(LEGACY_KEY);
  if(legacyRaw){
    try{
      var legacy = normalizeExercise(JSON.parse(legacyRaw));
      var storeMig = { activeEjercicio: DEFAULT_YEAR, ejercicios:{} };
      storeMig.ejercicios[DEFAULT_YEAR] = legacy;
      return storeMig;
    }catch(e){ /* fall through */ }
  }
  // Usuario nuevo: datos originales del Excel
  var storeNew = { activeEjercicio: DEFAULT_YEAR, ejercicios:{} };
  storeNew.ejercicios[DEFAULT_YEAR] = normalizeExercise(JSON.parse(JSON.stringify(seed)));
  return storeNew;
}
function saveData(){
  if(typeof invalidateArrastreCache === 'function') invalidateArrastreCache(); // los datos cambiaron: el cache de arrastre quedaría desactualizado
  if(cloudMode){
    localStorage.setItem(cloudCacheKey(), JSON.stringify(STORE));
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(STORE));
  }
  if(window.__gastosCloudSync) window.__gastosCloudSync(STORE);
}

var STORE = loadStore();
var DATA = STORE.ejercicios[STORE.activeEjercicio];

function catsFor(tipo){
  var base = tipo === 'Fijo' ? CAT_FIJAS : CAT_VARIABLES;
  var deletedBase = DATA.deletedBaseCategorias[tipo] || [];
  var baseVisible = base.filter(function(c){ return deletedBase.indexOf(c)===-1; });
  var custom = DATA.customCategorias[tipo] || [];
  return baseVisible.concat(custom).sort(function(a,b){ return a.localeCompare(b, 'es'); });
}

/* ===================== REGLAS DE CATEGORIZACIÓN AUTOMÁTICA ===================== */
/* Viven en STORE.reglas (compartidas entre ejercicios y sincronizadas con el libro).
   Cada regla: {id, texto, tipo:'Fijo'|'Variable', cat}. Si la descripción de un gasto
   CONTIENE el texto (sin distinguir mayúsculas ni tildes), se asignan tipo y categoría.
   Si coinciden varias, gana la de texto más largo (la más específica). */
function getReglas(){ if(!Array.isArray(STORE.reglas)) STORE.reglas = []; return STORE.reglas; }
function matchRegla(desc){
  var t = normalizeSearchText(desc||'').trim();
  if(!t) return null;
  var best = null, bestLen = 0;
  getReglas().forEach(function(r){
    var k = normalizeSearchText(r.texto||'').trim();
    if(!k || k.length < bestLen || t.indexOf(k) === -1) return;
    if(k.length === bestLen && best) return; // empate: queda la primera
    if(catsFor(r.tipo).indexOf(r.cat) === -1) return; // la categoría ya no existe en este ejercicio
    best = r; bestLen = k.length;
  });
  return best;
}
/* API para cualquier flujo de carga/importación: window.categorizarGasto('COMPRA CARREFOUR 123') → {tipo,cat,texto} | null */
window.categorizarGasto = function(desc){ var r = matchRegla(desc); return r ? {tipo:r.tipo, cat:r.cat, texto:r.texto} : null; };

/* ===================== ÍCONOS DE CATEGORÍA =====================
   Íconos de línea (estilo lucide, sin emoji), todos en el código para que funcionen sin internet.
   Cada categoría usa: el ícono que eligió el usuario (STORE.catIconos[nombre]) → si no, el que
   corresponde por palabras del nombre → si no, la etiqueta genérica.
   kw: una palabra del nombre que EMPIEZA con eso; "=x" exige la palabra exacta (así "gas" no
   agarra "gastos"). El orden importa: gana el primero que coincide. */
var CAT_ICONS = [
  { id:'tarjeta', label:'Tarjeta', kw:['tarjeta','visa','master','amex','cuota'],
    svg:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>' },
  { id:'hamburguesa', label:'Comida', kw:['alimentaci','comida','aliment','delivery','rapida','rápida','hambur','pedidos'],
    svg:'<path d="M4 11c0-3.9 3.6-7 8-7s8 3.1 8 7z"/><path d="M3 14.5c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/><path d="M4 17.5h16V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>' },
  { id:'carrito', label:'Súper', kw:['super','súper','almacen','almacén','mercado','despensa','verduler','carnicer','chino'],
    svg:'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>' },
  { id:'cubiertos', label:'Restaurante', kw:['restaurant','resto','cena','almuerzo'],
    svg:'<path d="M5 2v6a2 2 0 0 0 4 0V2"/><path d="M7 8v14"/><path d="M17 2c-1.7 0-3 2.5-3 6s1.3 5 3 5v9"/>' },
  { id:'cafe', label:'Café', kw:['cafe','café','cafeter','merienda','desayuno'],
    svg:'<path d="M10 2v2M14 2v2M6 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>' },
  { id:'copa', label:'Salidas', kw:['salida','=bar','=bares','=boliche','fiesta','previa'],
    svg:'<path d="M8 22h8"/><path d="M7 10h10"/><path d="M12 15v7"/><path d="M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5z"/>' },
  { id:'vaso', label:'Bebidas', kw:['bebida','gaseosa','agua mineral','birra','cerveza'],
    svg:'<path d="m6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8"/><path d="M5 8h14"/><path d="M7 15a6.5 6.5 0 0 1 5 0 6.5 6.5 0 0 0 5 0"/><path d="m12 8 1-6h2"/>' },
  { id:'ticket', label:'Entretenimiento', kw:['entreten','ocio','=cine','teatro','recital','show','entrada'],
    svg:'<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 17v2M13 11v2"/>' },
  { id:'casa', label:'Casa', kw:['alquiler','renta','vivienda','casa','hogar','depto','departamento'],
    svg:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>' },
  { id:'edificio', label:'Expensas', kw:['expensa','consorcio','edificio'],
    svg:'<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>' },
  { id:'llama', label:'Gas', kw:['=gas','garrafa','calefac'],
    svg:'<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>' },
  { id:'rayo', label:'Luz', kw:['=luz','electric','edenor','edesur','servicio'],
    svg:'<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>' },
  { id:'gota', label:'Agua', kw:['=agua','aysa'],
    svg:'<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' },
  { id:'wifi', label:'Internet', kw:['cable','internet','wifi','fibra'],
    svg:'<path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><path d="M2 9a14.5 14.5 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor" stroke="none"/>' },
  { id:'celular', label:'Celular', kw:['celular','móvil','movil','telefon','teléfon','movistar'],
    svg:'<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>' },
  { id:'play', label:'Suscripciones', kw:['suscrip','streaming','netflix','disney','=hbo','prime','=max','youtube'],
    svg:'<rect x="2" y="4" width="20" height="14" rx="2.5"/><path d="M10 8.5v5l4.5-2.5z"/><path d="M8 21h8"/>' },
  { id:'musica', label:'Música', kw:['musica','música','spotify'],
    svg:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>' },
  { id:'joystick', label:'Juegos', kw:['juego','=ps5','=ps4','playstation','xbox','steam','gamer'],
    svg:'<path d="M6 11h4M8 9v4"/><path d="M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.6 9.42 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.41.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.55-.6-6.58-.69-7.26A4 4 0 0 0 17.32 5z"/>' },
  { id:'auto', label:'Auto', kw:['=auto','autos','nafta','combustible','=ypf','=shell','patente','=vtv','cochera','estacionam','peaje'],
    svg:'<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>' },
  { id:'colectivo', label:'Transporte', kw:['transporte','colectivo','=sube','=uber','=cabify','=didi','=tren','=subte','remis','taxi'],
    svg:'<path d="M8 6v6M15 6v6M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2s-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>' },
  { id:'avion', label:'Viajes', kw:['vacacion','viaje','turismo','vuelo','hotel'],
    svg:'<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>' },
  { id:'pelota', label:'Deportes', kw:['deporte','futbol','fútbol','tenis','padel','pádel','club','partido'],
    svg:'<circle cx="12" cy="12" r="10"/><path d="m12 7 4.3 3.1-1.7 5h-5.2l-1.7-5z"/><path d="M12 2v5M16.3 10.1 21.5 9M14.6 15.1l3 4.4M9.4 15.1l-3 4.4M7.7 10.1 2.5 9"/>' },
  { id:'pesa', label:'Gimnasio', kw:['gimnas','=gym','fitness','crossfit','entrena'],
    svg:'<rect x="5" y="6" width="3.5" height="12" rx="1.2"/><rect x="15.5" y="6" width="3.5" height="12" rx="1.2"/><path d="M2.5 9.5v5M21.5 9.5v5M8.5 12h7"/>' },
  { id:'salud', label:'Salud', kw:['salud','obra social','prepaga','medic','médic','doctor','odont','osde','swiss'],
    svg:'<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>' },
  { id:'pastilla', label:'Farmacia', kw:['farmacia','remedio','medicamento'],
    svg:'<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z"/><path d="m8.5 8.5 7 7"/>' },
  { id:'escudo', label:'Seguro', kw:['seguro'],
    svg:'<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z"/><path d="m9 12 2 2 4-4"/>' },
  { id:'birrete', label:'Estudio', kw:['universidad','facultad','facu','colegio','escuela','curso','educ','cuota escolar'],
    svg:'<path d="M21.42 10.92a1 1 0 0 0-.02-1.84L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.83l8.57 3.91a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>' },
  { id:'libro', label:'Libros', kw:['libro','libreria','librería'],
    svg:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>' },
  { id:'recibo', label:'Impuestos', kw:['impuesto','afip','arca','=iva','=abl','rentas','municipal','monotributo'],
    svg:'<path d="M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h3"/>' },
  { id:'bolsa', label:'Compras', kw:['compra','shopping','mercadolibre','=meli'],
    svg:'<path d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>' },
  { id:'remera', label:'Ropa', kw:['ropa','indumentaria','vestimenta','calzado','zapatilla'],
    svg:'<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>' },
  { id:'regalo', label:'Regalos', kw:['regalo','cumple'],
    svg:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>' },
  { id:'mano-moneda', label:'Créditos', kw:['credito','crédito','prestamo','préstamo','deuda','financ'],
    svg:'<path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/>' },
  { id:'banco', label:'Banco', kw:['banco','bancari','comision','comisión'],
    svg:'<path d="M3 21h18"/><path d="M5 21V10M10 21V10M14 21V10M19 21V10"/><path d="M2 10l10-6 10 6"/>' },
  { id:'flechas', label:'Transferencias', kw:['transferencia','envio','envío','giro'],
    svg:'<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>' },
  { id:'huella', label:'Mascotas', kw:['mascota','perro','gato','veterinari'],
    svg:'<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.05Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10z"/>' },
  { id:'llave', label:'Arreglos', kw:['arreglo','mantenim','reparac','plomer','ferreter','mecanic','mecánic','taller'],
    svg:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>' },
  { id:'tijera', label:'Cuidado personal', kw:['peluquer','barber','estetica','estética','belleza','perfum'],
    svg:'<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>' },
  { id:'chanchito', label:'Ahorro', kw:['ahorro','inversion','inversión','plazo fijo'],
    svg:'<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/><path d="M16 11h.01"/>' },
  { id:'maletin', label:'Trabajo', kw:['sueldo','salario','trabajo','oficina','laboral','honorario'],
    svg:'<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect x="2" y="6" width="20" height="14" rx="2"/>' },
  { id:'brillo', label:'Extra', kw:['extra','bono','aguinaldo','premio'],
    svg:'<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4M22 5h-4"/>' },
  { id:'subida', label:'Ingreso', kw:['ingreso','venta','cobro','interes','interés','renta financ'],
    svg:'<path d="M22 7 13.5 15.5l-5-5L2 17"/><path d="M16 7h6v6"/>' },
  { id:'dolar', label:'Dólar', kw:['dolar','dólar','usd'],
    svg:'<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>' },
  { id:'etiqueta', label:'Otros', kw:[],
    svg:'<path d="M12.6 2.6a2 2 0 0 0-1.4-.6H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>' }
];
var CAT_ICON_BY_ID = {};
CAT_ICONS.forEach(function(d){ CAT_ICON_BY_ID[d.id] = d; });
function _iconWords(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(Boolean); }
function _iconKwMatch(words, full, kw){
  var exact = kw.charAt(0)==='=', k = _iconWords(exact ? kw.slice(1) : kw).join(' ');
  if(!k) return false;
  if(k.indexOf(' ')!==-1) return (' '+words.join(' ')+' ').indexOf(' '+k) !== -1; // frase de varias palabras
  return words.some(function(w){ return exact ? w===k : w.indexOf(k)===0; });
}
/* Ícono automático (sin mirar la elección del usuario) */
function catIconAutoId(name){
  var words = _iconWords(name);
  var def = CAT_ICONS.find(function(d){ return d.kw.some(function(k){ return _iconKwMatch(words, name, k); }); });
  return def ? def.id : 'etiqueta';
}
function getCatIconos(){ if(!STORE.catIconos || typeof STORE.catIconos!=='object' || Array.isArray(STORE.catIconos)) STORE.catIconos = {}; return STORE.catIconos; }
function catIconId(name){
  var elegido = getCatIconos()[name];
  return (elegido && CAT_ICON_BY_ID[elegido]) ? elegido : catIconAutoId(name);
}
function iconSvgById(id, cls){
  var d = CAT_ICON_BY_ID[id] || CAT_ICON_BY_ID.etiqueta;
  return '<svg class="icon '+(cls||'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d.svg+'</svg>';
}
function catIconSvg(catName, cls){ return iconSvgById(catIconId(catName), cls || 'cat-icon'); }
/* Ingresos: Sueldo → maletín, Extra → brillo, el resto según palabras; si no, flecha de suba */
function ingIconSvg(tipo, cls){
  var id = getCatIconos()['ingreso:'+tipo];
  if(!id || !CAT_ICON_BY_ID[id]){ id = catIconAutoId(tipo); if(id==='etiqueta') id = 'subida'; }
  return iconSvgById(id, cls);
}
/* Ícono chico (cuadradito con el color del tipo) para listas de categorías */
function catMiniIco(cat, kind){ return '<span class="ci-mini k-'+(kind||'var')+'" aria-hidden="true">'+(kind==='otras' ? iconSvgById('etiqueta') : catIconSvg(cat, ''))+'</span>'; }
function setCatIcono(name, id){
  var m = getCatIconos();
  if(!id || id===catIconAutoId(name)) delete m[name]; else m[name] = id;
}

/* Selector de ícono: devuelve una promesa con el id elegido, '' para "automático", o null si se cancela */
function pickCatIcon(o){
  return new Promise(function(resolve){
    var name = o.name, kc = o.kc || 'var(--variable)';
    var auto = catIconAutoId(name), actual = getCatIconos()[name] || '';
    var sel = actual && CAT_ICON_BY_ID[actual] ? actual : '';
    var prev = document.activeElement, ov = document.createElement('div');
    ov.className = 'account-overlay open';
    var box = document.createElement('div'); box.className = 'account-box confirm-box ip-box';
    box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','ipTitle');
    box.style.setProperty('--kc', kc);
    function grid(){
      return '<button type="button" class="ip-opt ip-auto'+(sel===''?' active':'')+'" data-ip="" aria-pressed="'+(sel==='')+'" title="Automático: lo elige según el nombre">'+iconSvgById(auto)+'<span>Automático</span></button>'+
        CAT_ICONS.filter(function(d){ return d.id!=='dolar' && d.id!=='subida'; }).map(function(d){
          return '<button type="button" class="ip-opt'+(sel===d.id?' active':'')+'" data-ip="'+d.id+'" aria-pressed="'+(sel===d.id)+'" title="'+escapeHtml(d.label)+'">'+iconSvgById(d.id)+'<span>'+escapeHtml(d.label)+'</span></button>';
        }).join('');
    }
    function preview(){ return iconSvgById(sel || auto); }
    box.innerHTML = '<div class="ip-head"><span class="ip-prev" id="ipPrev">'+preview()+'</span><div><h3 id="ipTitle">Ícono de la categoría</h3><p class="ip-name">'+escapeHtml(name)+'</p></div></div>'+
      (o.intro ? '<p class="ip-intro">'+escapeHtml(o.intro)+'</p>' : '')+
      '<div class="ip-grid" id="ipGrid">'+grid()+'</div>'+
      '<div class="confirm-actions"><button type="button" class="ghost-btn" data-ip-cancel>'+(o.cancelLabel||'Cancelar')+'</button><button type="button" class="btn" data-ip-ok>Guardar</button></div>';
    ov.appendChild(box); document.body.appendChild(ov);
    function done(v){ document.removeEventListener('keydown',onKey,true); ov.remove(); if(prev&&prev.focus) prev.focus(); resolve(v); }
    function onKey(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); done(null); } }
    document.addEventListener('keydown',onKey,true);
    ov.addEventListener('click',function(e){ if(e.target===ov) done(null); });
    box.addEventListener('click',function(e){
      var b = e.target.closest('[data-ip]');
      if(b){
        sel = b.getAttribute('data-ip');
        box.querySelectorAll('.ip-opt').forEach(function(x){ var on = x===b; x.classList.toggle('active', on); x.setAttribute('aria-pressed', on); });
        box.querySelector('#ipPrev').innerHTML = preview();
        return;
      }
      if(e.target.closest('[data-ip-cancel]')) return done(null);
      if(e.target.closest('[data-ip-ok]')) return done(sel);
    });
    setTimeout(function(){ var a = box.querySelector('.ip-opt.active'); if(a) a.focus(); }, 30);
  });
}
/* Abre el selector y guarda la elección (sincroniza con el libro, como las reglas) */
function editarIconoCategoria(name, tipo, intro){
  return pickCatIcon({ name:name, kc: tipo==='Fijo' ? 'var(--fijo)' : 'var(--variable)', intro:intro, cancelLabel: intro ? 'Dejar automático' : 'Cancelar' }).then(function(id){
    if(id===null) return false;
    setCatIcono(name, id);
    saveData();
    if(typeof renderAll==='function') renderAll();
    return true;
  });
}
function isCustomCat(tipo, cat){
  return (DATA.customCategorias[tipo]||[]).indexOf(cat) !== -1;
}

/* ===================== EJERCICIOS (años) ===================== */
function ejercicioYears(){
  return Object.keys(STORE.ejercicios).sort();
}
function renderEjercicioSelect(){
  var sel = document.getElementById('ejercicioSelect');
  sel.innerHTML = "";
  ejercicioYears().forEach(function(y){
    var o = document.createElement('option');
    o.value = y; o.textContent = 'Ejercicio '+y;
    if(y === STORE.activeEjercicio) o.selected = true;
    sel.appendChild(o);
  });
}
function switchEjercicio(year){
  if(!STORE.ejercicios[year]) return;
  STORE.activeEjercicio = year;
  DATA = STORE.ejercicios[year];
  saveData();
  resetCollapsedForActiveYear();
  fillCatSelect(false);
  if(typeof updateDescDatalist==='function') updateDescDatalist();
  renderEjercicioSelect();
  renderAll();
  toast('Ejercicio '+year+' activo');
}
document.getElementById('ejercicioSelect').addEventListener('change', function(e){
  switchEjercicio(e.target.value);
});
document.getElementById('btnNuevoEjercicio').addEventListener('click', async function(){
  var sugerido = String(Math.max.apply(null, ejercicioYears().map(Number))+1);
  var input = await askPrompt({title:'Nuevo ejercicio', label:'Año del nuevo ejercicio', value:sugerido, inputMode:'numeric', confirmLabel:'Crear'});
  if(!input) return;
  var year = input.trim();
  if(!/^\d{4}$/.test(year)){
    toast('Ingresá un año válido (ej: 2027)');
    return;
  }
  if(STORE.ejercicios[year]){
    toast('El ejercicio '+year+' ya existe');
    switchEjercicio(year);
    return;
  }
  var nuevo = normalizeExercise({
    customCategorias:{
      Fijo: (DATA.customCategorias.Fijo||[]).slice(),
      Variable: (DATA.customCategorias.Variable||[]).slice()
    }
    // deletedBaseCategorias NO se hereda: el ejercicio nuevo arranca con
    // todas las categorías originales visibles, aunque en otro ejercicio
    // hayas eliminado alguna.
  });
  STORE.ejercicios[year] = nuevo;
  switchEjercicio(year);
  toast('Ejercicio '+year+' creado');
});
document.getElementById('btnDeleteEjercicio').addEventListener('click', function(){
  var years = ejercicioYears();
  if(years.length<=1){
    toast('No podés eliminar el único ejercicio');
    return;
  }
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés eliminar ejercicios.'); return; }
  var actual = STORE.activeEjercicio;
  askConfirm({
    title: 'Eliminar el ejercicio ' + actual,
    paragraphs: ['Se borran todos los ingresos, gastos y compras de dólares de ese año. Antes se guarda una copia automática y vas a poder deshacerlo unos segundos.'],
    stats: [['Registros que se borran', String(exerciseRecords(DATA))]],
    confirmLabel: 'Eliminar ejercicio',
    altLabel: 'Descargar copia y eliminar',
    level: 'danger'
  }).then(function(res){
    if(!res) return;
    if(res === 'alt') downloadBackupFile();
    var snap = takeSnapshot('Antes de eliminar el ejercicio ' + actual);
    delete STORE.ejercicios[actual];
    STORE.activeEjercicio = ejercicioYears()[0];
    DATA = STORE.ejercicios[STORE.activeEjercicio];
    saveData();
    resetCollapsedForActiveYear();
    fillCatSelect(false);
    if(typeof updateDescDatalist==='function') updateDescDatalist();
    renderEjercicioSelect();
    renderAll();
    toast('Ejercicio '+actual+' eliminado', { action: undoFromSnapshot(snap, 'Ejercicio '+actual+' recuperado'), duration: 12000 });
  });
});
renderEjercicioSelect();
resetCollapsedForActiveYear();

/* ===== Ejercicio nuevo automático =====
   Si el año actual todavía no tiene ejercicio (p. ej. el 1/01), se crea solo al abrir la app,
   igual que «Nuevo ejercicio»: hereda las categorías propias, no los presupuestos ni los registros.
   Si se saltearon años, también se crean los intermedios para no cortar el arrastre del saldo. */
function ensureEjercicioActual(){
  try{
    if(esSoloLectura()) return false;
    var cy = new Date().getFullYear();
    var years = ejercicioYears().map(Number);
    if(!years.length) return false;
    var max = Math.max.apply(null, years);
    if(max >= cy || STORE.ejercicios[String(cy)]) return false;
    var activoEraUltimo = STORE.activeEjercicio === String(max);
    var snap = takeSnapshot('Antes de crear el ejercicio ' + cy);
    var molde = STORE.ejercicios[String(max)];
    var creados = [];
    for(var y = max+1; y <= cy; y++){
      STORE.ejercicios[String(y)] = normalizeExercise({
        customCategorias:{
          Fijo: ((molde.customCategorias||{}).Fijo||[]).slice(),
          Variable: ((molde.customCategorias||{}).Variable||[]).slice()
        }
      });
      molde = STORE.ejercicios[String(y)];
      creados.push(y);
    }
    if(activoEraUltimo){
      STORE.activeEjercicio = String(cy);
      DATA = STORE.ejercicios[STORE.activeEjercicio];
      resetCollapsedForActiveYear();
      fillCatSelect(false);
      if(typeof updateDescDatalist==='function') updateDescDatalist();
    }
    saveData();
    renderEjercicioSelect();
    renderAll();
    toast('Se creó el ejercicio ' + cy + (creados.length>1 ? ' (y los años intermedios)' : ''), { action: undoFromSnapshot(snap, 'Ejercicio ' + cy + ' deshecho'), duration: 12000 });
    return true;
  }catch(e){ console.error('No se pudo crear el ejercicio automático:', e); return false; }
}
setTimeout(ensureEjercicioActual, 800);
document.addEventListener('visibilitychange', function(){ if(!document.hidden) ensureEjercicioActual(); });


/* ===================== TOAST ===================== */
var toastEl = document.getElementById('toast');
var toastTimer;
function toast(msg, opts){
  opts = opts || {};
  toastEl.textContent = '';
  var span = document.createElement('span');
  span.textContent = msg;
  toastEl.appendChild(span);
  toastEl.classList.toggle('has-action', !!opts.action);
  if(opts.action){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = opts.actionLabel || 'Deshacer';
    b.addEventListener('click', function(){
      clearTimeout(toastTimer);
      toastEl.classList.remove('show', 'has-action');
      opts.action();
    });
    toastEl.appendChild(b);
  }
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toastEl.classList.remove('show'); }, opts.duration || (opts.action ? 7000 : 2200));
}

/* ===================== COPIAS AUTOMÁTICAS + CONFIRMACIÓN ===================== */
// Antes de cualquier operación que reemplaza datos (importar, restaurar, eliminar
// ejercicio) se guarda una copia local (las últimas 3) y se ofrece "Deshacer".
function snapKey(){ return STORAGE_KEY + '_snaps' + (cloudMode ? '_' + cloudUid : ''); }
function exerciseRecords(e){
  e = e || {};
  return (e.ingresos||[]).length + (e.gastos||[]).length + (e.dolar||[]).length + (e.inversion||[]).length;
}
function storeStats(store){
  var years = Object.keys((store && store.ejercicios) || {});
  var regs = 0;
  years.forEach(function(y){ regs += exerciseRecords(store.ejercicios[y]); });
  return { ejercicios: years.length, registros: regs };
}
function statsText(st){ return st.ejercicios + ' ejercicio(s) · ' + st.registros + ' registros'; }
function readSnaps(){
  try{
    var a = JSON.parse(localStorage.getItem(snapKey()) || '[]');
    return Array.isArray(a) ? a : [];
  }catch(e){ return []; }
}
function updateSnapshotButton(){
  var el = document.getElementById('btnRecoverSnapshot');
  if(el) el.style.display = readSnaps().length ? '' : 'none';
}
function takeSnapshot(reason){
  var snap = { ts: Date.now(), reason: reason, json: JSON.stringify(STORE) };
  var snaps = [snap].concat(readSnaps()).slice(0, 3);
  // Si no entra en localStorage, se van soltando las copias más viejas.
  while(snaps.length){
    try{ localStorage.setItem(snapKey(), JSON.stringify(snaps)); break; }
    catch(e){ snaps.pop(); }
  }
  updateSnapshotButton();
  return snap; // siempre queda en memoria para el "Deshacer", aunque no entre en localStorage
}
function restoreFromJson(json){
  var incoming = normalizeStoreObj(json);
  if(!incoming){ toast('No se pudo restaurar la copia'); return false; }
  STORE = incoming;
  DATA = STORE.ejercicios[STORE.activeEjercicio];
  saveData(); resetCollapsedForActiveYear(); fillCatSelect(false); updateDescDatalist(); renderEjercicioSelect(); renderAll();
  return true;
}
function undoFromSnapshot(snap, okMsg){
  return function(){ if(restoreFromJson(snap.json)) toast(okMsg); };
}
function downloadBackupFile(){
  var blob = new Blob([JSON.stringify(STORE, null, 2)], {type:'application/json'});
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = 'gastos-backup-'+(new Date().toISOString().slice(0,10))+'.json';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  markBackupDone(true);
}

/* ===================== AVISO DE RESPALDO ===================== */
// Guarda (en este dispositivo) cuándo se descargó el último backup .json y,
// si pasaron más de BACKUP_MAX_DAYS días, avisa una vez por día al abrir la app.
var BACKUP_KEY = 'libroGastos_lastBackup';
var BACKUP_REMIND_KEY = 'libroGastos_backupRemindedOn';
var BACKUP_DAYS_KEY = 'libroGastos_backupDays';   // cada cuántos días avisar (0 = no avisar)
var BACKUP_REAL_KEY = 'libroGastos_lastBackupReal'; // última descarga real (BACKUP_KEY también se siembra al primer uso)
var BACKUP_MAX_DAYS = 30;
function getBackupDays(){
  try{
    var v = localStorage.getItem(BACKUP_DAYS_KEY);
    if(v===null) return BACKUP_MAX_DAYS;
    var n = parseInt(v,10);
    return (n===0 || (n>0 && n<=365)) ? n : BACKUP_MAX_DAYS;
  }catch(e){ return BACKUP_MAX_DAYS; }
}
function markBackupDone(real){
  try{
    localStorage.setItem(BACKUP_KEY, String(Date.now()));
    if(real) localStorage.setItem(BACKUP_REAL_KEY, String(Date.now()));
  }catch(e){}
  renderBackupStatus();
}
// Muestra en el menú «Datos» cuándo fue el último backup y marca el menú con un punto si ya toca respaldar.
function renderBackupStatus(){
  var st = document.getElementById('backupStatus'), sum = document.querySelector('.data-summary'), sel = document.getElementById('backupDays');
  if(!st) return;
  try{
    var real = parseInt(localStorage.getItem(BACKUP_REAL_KEY),10), last = parseInt(localStorage.getItem(BACKUP_KEY),10);
    var max = getBackupDays();
    if(sel) sel.value = String(max);
    if(real){
      var d = Math.floor((Date.now()-real)/86400000);
      st.textContent = d<=0 ? 'Último backup: hoy' : (d===1 ? 'Último backup: ayer' : 'Último backup: hace '+d+' días');
    } else {
      st.textContent = 'Todavía no descargaste un backup desde este dispositivo';
    }
    var dias = last ? Math.floor((Date.now()-last)/86400000) : 0;
    var due = max>0 && dias>=max && storeHasData();
    if(sum){
      sum.classList.toggle('backup-due', due);
      if(due) sum.setAttribute('title','Hace '+dias+' días que no descargás un backup'); else sum.removeAttribute('title');
    }
  }catch(e){}
}
(function(){
  var sel = document.getElementById('backupDays'); if(!sel) return;
  sel.addEventListener('change', function(){
    try{ localStorage.setItem(BACKUP_DAYS_KEY, sel.value); localStorage.removeItem(BACKUP_REMIND_KEY); }catch(e){}
    renderBackupStatus();
    toast(sel.value==='0' ? 'No se avisará por backups' : 'Te avisaré si pasan más de '+sel.value+' días sin backup');
  });
})();
function storeHasData(){
  try{
    var ej = STORE.ejercicios || {};
    return Object.keys(ej).some(function(y){
      var e = ej[y] || {};
      return ['ingresos','gastos','dolar','inversion'].some(function(k){ return e[k] && e[k].length; });
    });
  }catch(e){ return false; }
}
function checkBackupReminder(){
  if(window.__backupChecked) return;
  window.__backupChecked = true;
  try{
    var last = parseInt(localStorage.getItem(BACKUP_KEY), 10);
    if(!last){ markBackupDone(); return; }   // primer uso con esta función: se empieza a contar desde hoy
    renderBackupStatus();
    var maxDias = getBackupDays();
    if(maxDias===0) return;                  // el usuario eligió no recibir avisos
    var days = Math.floor((Date.now() - last) / 86400000);
    if(days < maxDias) return;
    var hoy = new Date().toISOString().slice(0,10);
    if(localStorage.getItem(BACKUP_REMIND_KEY) === hoy) return;   // ya se avisó hoy
    setTimeout(function(){
      if(esSoloLectura() || !storeHasData()) return;
      try{ localStorage.setItem(BACKUP_REMIND_KEY, hoy); }catch(e){}
      toast('Hace ' + days + ' días que no descargás un backup', {
        action: function(){ downloadBackupFile(); toast('Backup descargado (todos los ejercicios)'); },
        actionLabel: 'Descargar',
        duration: 12000
      });
    }, 4000);
  }catch(e){}
}
// Diálogo de confirmación accesible. Devuelve una Promesa: false (cancelar), true (confirmar)
// o 'alt' (acción alternativa, p. ej. "Descargar copia y continuar").
// o.level diferencia el peso visual de la acción:
//   'neutral' (por defecto) — cambios de estado sin pérdida de datos (cerrar sesión, salir de un libro)
//   'danger'  — borra o reemplaza datos, pero hay copia automática + deshacer (eliminar ejercicio, importar backup)
//   'severe'  — irreversible, sin deshacer posible (eliminar la cuenta)
var CONFIRM_ICON = {
  danger: '<svg class="icon confirm-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  severe: '<svg class="icon confirm-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
};
function askConfirm(o){
  return new Promise(function(resolve){
    var prev = document.activeElement;
    // o.level manda si está presente; si no, se infiere del viejo o.danger por compatibilidad.
    var level = o.level || (o.danger === false ? 'neutral' : 'danger');
    var ov = document.createElement('div');
    ov.className = 'account-overlay open';
    var box = document.createElement('div');
    box.className = 'account-box confirm-box confirm-box--' + level;
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    var tid = 'confirmTitle' + Date.now();
    box.setAttribute('aria-labelledby', tid);
    var hWrap = document.createElement('div'); hWrap.className = 'confirm-head';
    if(level === 'danger' || level === 'severe'){
      var icoWrap = document.createElement('span'); icoWrap.className = 'confirm-ico';
      icoWrap.innerHTML = CONFIRM_ICON[level];
      hWrap.appendChild(icoWrap);
    }
    var h = document.createElement('h3');
    h.id = tid; h.textContent = o.title;
    hWrap.appendChild(h);
    box.appendChild(hWrap);
    (o.paragraphs || []).forEach(function(t){
      var p = document.createElement('p'); p.textContent = t; box.appendChild(p);
    });
    if(o.stats && o.stats.length){
      var st = document.createElement('div'); st.className = 'confirm-stats';
      o.stats.forEach(function(r){
        var d = document.createElement('div');
        var a = document.createElement('span'); a.textContent = r[0];
        var b = document.createElement('strong'); b.textContent = r[1];
        d.appendChild(a); d.appendChild(b); st.appendChild(d);
      });
      box.appendChild(st);
    }
    var act = document.createElement('div'); act.className = 'confirm-actions';
    function mk(label, cls, val){
      var b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.textContent = label;
      b.addEventListener('click', function(){ done(val); });
      act.appendChild(b);
      return b;
    }
    if(o.altLabel) mk(o.altLabel, 'ghost-btn confirm-alt', 'alt');
    var cancel = mk('Cancelar', 'ghost-btn', false);
    var confirmCls = level === 'neutral' ? 'btn' : 'btn btn-danger';
    var confirmBtn = mk(o.confirmLabel || 'Continuar', confirmCls, true);
    box.appendChild(act); ov.appendChild(box); document.body.appendChild(ov);
    // Para acciones irreversibles (nivel "severe"), el botón de confirmar
    // se habilita recién después de un segundo y medio: evita un Enter/click
    // accidental sobre una acción que no tiene vuelta atrás.
    var severeTmr = null;
    if(level === 'severe'){
      confirmBtn.disabled = true;
      var baseLabel = o.confirmLabel || 'Continuar';
      var left = 2;
      confirmBtn.textContent = baseLabel + ' (' + left + ')';
      severeTmr = setInterval(function(){
        left--;
        if(left <= 0){
          clearInterval(severeTmr);
          confirmBtn.disabled = false;
          confirmBtn.textContent = baseLabel;
        } else {
          confirmBtn.textContent = baseLabel + ' (' + left + ')';
        }
      }, 700);
    }
    function onKey(e){
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); done(false); return; }
      if(e.key === 'Tab'){
        var f = [].filter.call(box.querySelectorAll('button'), function(b){ return !b.disabled; });
        if(!f.length) return;
        var first = f[0], last = f[f.length-1];
        if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
        else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
      }
    }
    function done(val){
      if(severeTmr) clearInterval(severeTmr);
      document.removeEventListener('keydown', onKey, true);
      ov.remove();
      if(prev && prev.focus) prev.focus();
      resolve(val);
    }
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', function(e){ if(e.target === ov) done(false); });
    cancel.focus();
  });
}

/* ===================== NAV ===================== */
// Centraliza el cambio de vista (la usan los botones del menú y también
// los shortcuts del ícono / accesos directos del manifest, vía URL).
function activarTab(tab){
  var view = document.getElementById('view-'+tab);
  if(!view || view.classList.contains('active')) return !!view;
  document.body.dataset.tab = tab;
  document.querySelectorAll('.nav-btn[data-tab]').forEach(function(b){
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  var saliente = document.querySelector('.view.active');
  if(saliente){
    saliente.classList.remove('active');
    saliente.classList.add('leaving');
    // Saca la vista anterior del flujo recién cuando terminó su fade-out
    // (con fallback por si 'animationend' no llega a disparar)
    var limpiar = function(){ saliente.classList.remove('leaving'); };
    saliente.addEventListener('animationend', limpiar, {once:true});
    setTimeout(limpiar, 220);
  }
  view.classList.add('active');
  if(tab==='movimientos' && typeof renderMovimientos==='function'){ try{ renderMovimientos(); }catch(_e){} } // centra el mes elegido ahora que la vista es visible
  // En mobile, asegurar que el tab activo quede visible dentro del nav con scroll horizontal
  var sideBtn = document.querySelector('.sidebar .nav-btn[data-tab="'+tab+'"]');
  if(sideBtn && sideBtn.scrollIntoView){
    sideBtn.scrollIntoView({inline:'center', block:'nearest', behavior:'smooth'});
  }
  return true;
}
document.querySelectorAll('.nav-btn[data-tab]').forEach(function(btn){
  btn.addEventListener('click', function(){ activarTab(btn.dataset.tab); });
});

/* ===================== SHORTCUTS DEL ÍCONO (manifest) =====================
   Los shortcuts "Agregar gasto" / "Ver resumen del mes" abren la app con
   ?tab=XXX (y opcionalmente &action=add) en la URL. Lo resolvemos acá, una
   vez que ya existen las vistas en el DOM. */
(function(){
  try{
    var params = new URLSearchParams(window.location.search);
    var tab = params.get('tab');
    if(tab && activarTab(tab)){
      if(params.get('action') === 'add' && tab === 'gastos'){
        // el panel de carga se define más abajo: se abre apenas termina de arrancar la app
        activarTab('movimientos');
        setTimeout(function(){ if(window.abrirCarga) window.abrirCarga('gasto'); }, 300);
      } else if(false){
        setTimeout(function(){
          var form = document.getElementById('formGasto');
          if(form){
            form.scrollIntoView({behavior:'smooth', block:'start'});
            var firstField = form.querySelector('input, select, textarea');
            if(firstField) firstField.focus({preventScroll:true});
          }
        }, 300);
      }
      // Limpiamos la URL para que un refresh posterior no te vuelva a tirar al mismo tab
      if(window.history && window.history.replaceState){
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }catch(e){}
})();

/* ===================== MENÚ MOBILE (cajón lateral) ===================== */
(function(){
  var btn = document.getElementById('btnMobileMenu');
  var sidebar = document.querySelector('.sidebar');
  var backdrop = document.getElementById('mobileSidebarBackdrop');
  if(!btn || !sidebar || !backdrop) return;
  function open(){
    sidebar.classList.add('mobile-open');
    backdrop.classList.add('open');
    btn.setAttribute('aria-expanded','true');
  }
  function close(){
    sidebar.classList.remove('mobile-open');
    backdrop.classList.remove('open');
    btn.setAttribute('aria-expanded','false');
  }
  btn.addEventListener('click', function(){
    sidebar.classList.contains('mobile-open') ? close() : open();
  });
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', function(e){
    if(e.key==='Escape') close();
  });
  // Al elegir una vista desde el cajón, cerrarlo
  sidebar.querySelectorAll('.nav-btn[data-tab]').forEach(function(b){
    b.addEventListener('click', close);
  });
})();

/* ===================== TEMA CLARO / OSCURO ===================== */
var THEME_KEY = 'libroGastos_theme';
// persist=false: solo aplica visualmente (lo usa el modo automático, para no
// "fijar" una preferencia manual cuando en realidad sigue al sistema).
function applyTheme(theme, persist){
  document.documentElement.classList.toggle('theme-light', theme==='light');
  var btnTheme = document.getElementById('btnThemeToggle');
  if(btnTheme) btnTheme.innerHTML = theme==='light'
    ? '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> Modo oscuro'
    : '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg> Modo claro';
  if(persist !== false){
    try{ localStorage.setItem(THEME_KEY, theme); }catch(e){}
  }
}
(function(){
  var saved = null;
  try{ saved = localStorage.getItem(THEME_KEY); }catch(e){}
  var mq = (window.matchMedia) ? window.matchMedia('(prefers-color-scheme: light)') : null;

  if(saved === 'light' || saved === 'dark'){
    applyTheme(saved, false); // ya estaba aplicado por el script anti-flash; solo sincroniza el botón
  }else{
    applyTheme(mq && mq.matches ? 'light' : 'dark', false); // modo automático: sigue al sistema
  }

  // Mientras el usuario no haya tocado el botón (no hay preferencia guardada),
  // si cambia el modo claro/oscuro del sistema (ej. a la noche), la app lo sigue solita.
  if(mq){
    var onSystemChange = function(e){
      var current = null;
      try{ current = localStorage.getItem(THEME_KEY); }catch(err){}
      if(current !== 'light' && current !== 'dark'){
        applyTheme(e.matches ? 'light' : 'dark', false);
        renderGraficos();
      }
    };
    if(mq.addEventListener) mq.addEventListener('change', onSystemChange);
    else if(mq.addListener) mq.addListener(onSystemChange); // Safari viejo
  }

  var btnTheme = document.getElementById('btnThemeToggle');
  if(btnTheme){
    btnTheme.addEventListener('click', function(){
      var isLight = document.documentElement.classList.contains('theme-light');
      applyTheme(isLight ? 'dark' : 'light'); // acá sí persiste: a partir de ahora es manual
      renderGraficos(); // los charts SVG usan colores fijos que hay que releer del nuevo tema
    });
  }
})();

/* ===================== SELECT POPULATION ===================== */
function fillMonthSelect(sel, withAll){
  sel.innerHTML = "";
  if(withAll){
    var o = document.createElement('option');
    o.value=""; o.textContent="Todos los meses";
    sel.appendChild(o);
  }
  MESES.forEach(function(m){
    var o = document.createElement('option');
    o.value=m; o.textContent=m;
    sel.appendChild(o);
  });
}
["ingMes","gasMes","usdMes"].forEach(function(id){
  fillMonthSelect(document.getElementById(id), false);
});
fillMonthSelect(document.getElementById('filtMes'), true);
fillMonthSelect(document.getElementById('filtIngMes'), true);
fillMonthSelect(document.getElementById('filtUsdMes'), true);
fillMonthSelect(document.getElementById('hormigaMes'), true);
fillMonthSelect(document.getElementById('presuChartMes'), false);

['usdCant','usdValor','usdTotal'].forEach(function(id){
  attachMoneyInput(document.getElementById(id));
});
attachMoneyInput(document.getElementById('hormigaUmbral'));
attachMoneyInput(document.getElementById('ingMonto'), document.getElementById('ingMontoPreview'));
attachMoneyInput(document.getElementById('gasMonto'), document.getElementById('gasMontoPreview'));

function fillCatSelect(preserve){
  var sel = document.getElementById('gasCat');
  var tipo = document.getElementById('gasTipo').value;
  var prev = preserve ? sel.value : null;
  var list = catsFor(tipo);
  sel.innerHTML = "";
  list.forEach(function(c){
    var o = document.createElement('option');
    o.value=c; o.textContent=c;
    sel.appendChild(o);
  });
  var newOpt = document.createElement('option');
  newOpt.value = '__new__';
  newOpt.textContent = '+ Agregar categoría nueva…';
  sel.appendChild(newOpt);
  if(prev && list.indexOf(prev)!==-1) sel.value = prev;
  updateDelCatButton();
}
document.getElementById('gasTipo').addEventListener('change', function(){ fillCatSelect(false); updateDescSuggestSource(); });
fillCatSelect(false);

function updateDelCatButton(){
  var cat = document.getElementById('gasCat').value;
  var btn = document.getElementById('btnDelCat');
  btn.disabled = (cat === '__new__' || !cat);
  var ib = document.getElementById('btnIcoCat');
  if(ib){
    var ok = !(cat === '__new__' || !cat);
    ib.disabled = !ok;
    ib.innerHTML = ok ? catIconSvg(cat, '') : iconSvgById('etiqueta');
    ib.style.color = document.getElementById('gasTipo').value==='Fijo' ? 'var(--fijo-ink, var(--fijo))' : 'var(--variable)';
  }
}
document.getElementById('btnIcoCat').addEventListener('click', function(){
  var tipo = document.getElementById('gasTipo').value;
  var cat = document.getElementById('gasCat').value;
  if(cat === '__new__' || !cat) return;
  editarIconoCategoria(cat, tipo).then(function(ok){ if(ok){ updateDelCatButton(); toast('Ícono de "'+cat+'" actualizado'); } });
});
document.getElementById('btnDelCat').addEventListener('click', async function(){
  var tipo = document.getElementById('gasTipo').value;
  var cat = document.getElementById('gasCat').value;
  if(cat === '__new__' || !cat) return;
  var enUso = DATA.gastos.filter(function(g){ return g.tipo===tipo && g.cat===cat; }).length;
  if(enUso>0){
    toast('No se puede eliminar: tiene '+enUso+' gasto(s) cargado(s) con esa categoría');
    return;
  }
  var esBase = !isCustomCat(tipo, cat);
  var msg = esBase
    ? '¿Eliminar la categoría original "'+cat+'"? Podés volver a agregarla después escribiendo el mismo nombre en "+ Agregar categoría nueva".'
    : '¿Eliminar la categoría "'+cat+'"? Esta acción no se puede deshacer.';
  if(!(await askConfirmSimple(msg, 'danger'))) return;
  if(esBase){
    if(DATA.deletedBaseCategorias[tipo].indexOf(cat)===-1) DATA.deletedBaseCategorias[tipo].push(cat);
  } else {
    DATA.customCategorias[tipo] = DATA.customCategorias[tipo].filter(function(c){ return c!==cat; });
    var _otroTipo = tipo==='Fijo' ? 'Variable' : 'Fijo';
    if(catsFor(_otroTipo).indexOf(cat)===-1) delete getCatIconos()[cat]; // nadie más usa ese nombre: se olvida el ícono elegido
  }
  saveData();
  fillCatSelect(false);
  toast('Categoría "'+cat+'" eliminada');
  if(typeof renderAll==='function') renderAll();
});

function updateDescDatalist(){ updateDescSuggestSource(); }

/* ===================== AUTOCOMPLETADO DE DESCRIPCIÓN (estilo Proveedores) ===================== */
var _gasDescOptions = [];
var _gasDescSuggestIdx = -1;
function updateDescSuggestSource(){
  var cat = document.getElementById('gasCat').value;
  var seen = {};
  DATA.gastos.forEach(function(g){
    if(g.cat===cat && g.desc) seen[g.desc]=true;
  });
  _gasDescOptions = Object.keys(seen).sort(function(a,b){ return a.localeCompare(b,'es'); });
}
function descGetMatches(q){
  if(!q) return _gasDescOptions;
  var lq = normalizeSearchText(q);
  return [
    ..._gasDescOptions.filter(function(n){ return normalizeSearchText(n).indexOf(lq)===0; }),
    ..._gasDescOptions.filter(function(n){ return normalizeSearchText(n).indexOf(lq)!==0 && normalizeSearchText(n).indexOf(lq)!==-1; })
  ];
}
function descSuggest(val){
  var list = document.getElementById('gasDescSuggest');
  var q = val.trim();
  var matches = descGetMatches(q);
  _gasDescSuggestIdx = -1;
  if(!matches.length || (matches.length===1 && matches[0]===q)){
    list.style.display='none';
    return;
  }
  var nq = normalizeSearchText(q);
  list.innerHTML = matches.slice(0,30).map(function(n, i){
    var esc = escapeHtml(n);
    if(nq){
      var idx = normalizeSearchText(n).indexOf(nq);
      if(idx!==-1){
        esc = escapeHtml(n.slice(0,idx))+'<strong>'+escapeHtml(n.slice(idx, idx+nq.length))+'</strong>'+escapeHtml(n.slice(idx+nq.length));
      }
    }
    return '<div class="suggest-item" data-idx="'+i+'">'+esc+'</div>';
  }).join('');
  list.style.display='block';
}
function descSelectSug(name){
  document.getElementById('gasDesc').value = name;
  document.getElementById('gasDescSuggest').style.display='none';
  _gasDescSuggestIdx = -1;
}
var gasDescInput = document.getElementById('gasDesc');
var gasDescSuggestEl = document.getElementById('gasDescSuggest');
gasDescInput.addEventListener('input', function(){ descSuggest(this.value); });
gasDescInput.addEventListener('focus', function(){ descSuggest(this.value); });
gasDescSuggestEl.addEventListener('mousedown', function(e){
  var item = e.target.closest('.suggest-item');
  if(!item) return;
  e.preventDefault();
  var matches = descGetMatches(gasDescInput.value.trim());
  descSelectSug(matches[+item.dataset.idx]);
});
gasDescInput.addEventListener('keydown', function(e){
  var list = gasDescSuggestEl;
  var items = list.querySelectorAll('.suggest-item');
  if(!items.length) return;
  if(e.key==='ArrowDown'){
    e.preventDefault();
    _gasDescSuggestIdx = Math.min(_gasDescSuggestIdx+1, items.length-1);
  } else if(e.key==='ArrowUp'){
    e.preventDefault();
    _gasDescSuggestIdx = Math.max(_gasDescSuggestIdx-1, -1);
  } else if(e.key==='Enter' && _gasDescSuggestIdx>=0){
    e.preventDefault();
    var matches = descGetMatches(gasDescInput.value.trim());
    descSelectSug(matches[_gasDescSuggestIdx]);
    return;
  } else if(e.key==='Escape'){
    list.style.display='none';
    _gasDescSuggestIdx=-1;
    return;
  } else { return; }
  items.forEach(function(el,i){ el.classList.toggle('active', i===_gasDescSuggestIdx); });
  if(_gasDescSuggestIdx>=0) items[_gasDescSuggestIdx].scrollIntoView({block:'nearest'});
});
document.addEventListener('mousedown', function(e){
  if(gasDescSuggestEl && !gasDescSuggestEl.contains(e.target) && e.target!==gasDescInput){
    gasDescSuggestEl.style.display='none';
  }
});

document.getElementById('gasCat').addEventListener('change', async function(e){
  var sel = e.target;
  if(sel.value !== '__new__'){ updateDescSuggestSource(); updateDelCatButton(); return; }
  var tipo = document.getElementById('gasTipo').value;
  var nombre = await askPrompt({title:'Nueva categoría', label:'Nombre de la nueva categoría de gasto '+tipo.toLowerCase(), confirmLabel:'Agregar'});
  nombre = nombre ? nombre.trim() : '';
  if(!nombre){
    fillCatSelect(false);
    return;
  }
  var existentes = catsFor(tipo);
  var yaExiste = existentes.some(function(c){ return c.toLowerCase()===nombre.toLowerCase(); });
  if(!yaExiste){
    DATA.customCategorias[tipo].push(nombre);
    saveData();
  }
  fillCatSelect(false);
  sel.value = yaExiste ? existentes.filter(function(c){return c.toLowerCase()===nombre.toLowerCase();})[0] : nombre;
  toast('Categoría "'+nombre+'" agregada');
  updateDescSuggestSource();
  updateDelCatButton();
  if(typeof renderAll==='function') renderAll();
  if(!yaExiste){
    await editarIconoCategoria(nombre, tipo, 'Elegí cómo se va a ver en la carga y en Movimientos. Si lo dejás en automático, se elige según el nombre.');
    updateDelCatButton();
  }
});
updateDescSuggestSource();

/* current month default = current real month name if within Enero-Diciembre else Enero */
(function setDefaultMonths(){
  var idx = new Date().getMonth();
  var m = MESES[idx] || "Enero";
  ["ingMes","gasMes","usdMes","presuChartMes"].forEach(function(id){
    document.getElementById(id).value = m;
  });
})();

/* ===================== COMPUTATION ===================== */
function computeMonthBase(mes){
  var ingresos = DATA.ingresos.filter(function(x){return x.mes===mes;});
  var totalIngresos = ingresos.reduce(function(s,x){return Math.round((s+(+x.monto||0))*100)/100;},0);

  var gastosMes = DATA.gastos.filter(function(x){return x.mes===mes;});
  var fijosPorCat = {}, variablesPorCat = {};
  CAT_FIJAS.forEach(function(c){ fijosPorCat[c]=0; });
  CAT_VARIABLES.forEach(function(c){ variablesPorCat[c]=0; });
  var totalFijos=0, totalVariables=0;
  gastosMes.forEach(function(g){
    var m = +g.monto || 0;
    if(g.tipo === 'Fijo'){
      if(!(g.cat in fijosPorCat)) fijosPorCat[g.cat]=0;
      fijosPorCat[g.cat]+=m; totalFijos+=m;
    } else {
      if(!(g.cat in variablesPorCat)) variablesPorCat[g.cat]=0;
      variablesPorCat[g.cat]+=m; totalVariables+=m;
    }
  });
  var totalGastos = totalFijos+totalVariables;

  var dolarMes = DATA.dolar.filter(function(x){return x.mes===mes;});
  var pesosGastadosUsd = dolarMes.reduce(function(s,x){
    var c = (x.cant===null||x.cant===undefined) ? 0 : (+x.cant||0);
    return s+c;
  },0);
  var totalUsd = dolarMes.reduce(function(s,x){return s+(+x.total||0);},0);

  var totalGastado = totalGastos + pesosGastadosUsd;
  var totalRestante = totalIngresos - totalGastado;

  return {
    mes:mes, totalIngresos:totalIngresos,
    fijosPorCat:fijosPorCat, variablesPorCat:variablesPorCat,
    totalFijos:totalFijos, totalVariables:totalVariables, totalGastos:totalGastos,
    pesosGastadosUsd:pesosGastadosUsd, totalUsd:totalUsd,
    totalGastado:totalGastado, totalRestante:totalRestante
  };
}

/* ===================== ARRASTRE DE SALDO ENTRE MESES =====================
   El saldo restante de cada mes pasa solo al mes siguiente (también de diciembre a enero
   si existe el ejercicio anterior). Config en STORE.arrastre = {activo, desde:'AAAA-MM'};
   «desde» es el primer mes que recibe saldo, para no duplicar los que ya cargaste a mano como ingreso extra. */
var ARRASTRE_DESDE_DEFAULT = '2026-11';
function arrastreCfg(){
  var c = STORE.arrastre;
  if(!c || typeof c!=='object') return {activo:true, desde:ARRASTRE_DESDE_DEFAULT};
  return {activo:c.activo!==false, desde:/^\d{4}-\d{2}$/.test(c.desde||'') ? c.desde : ARRASTRE_DESDE_DEFAULT};
}
// Cache de arrastre: sin esto, cada una de las 12 llamadas a computeMonth() de un render
// recalculaba TODA la cadena histórica desde «desde» otra vez (y hay 5 vistas distintas que
// hacen esas 12 llamadas), así que con varios años cargados el costo crecía con el cuadrado
// de los años. Acá cada mes histórico se calcula una sola vez y la cadena se arma de forma
// incremental; se invalida en saveData() y cuando llegan datos de otra persona del libro
// compartido (únicos puntos donde los datos pueden cambiar).
var _restanteCache = {}; // k (año*12+mes) -> totalRestante de ese mes, de cualquier ejercicio ya cargado
var _carryCache = {};    // k (año*12+mes) -> saldo que ENTRA a ese mes (lo que devolvía arrastreInto)
function invalidateArrastreCache(){ _restanteCache = {}; _carryCache = {}; }
function restanteDeMes(k){
  if(k in _restanteCache) return _restanteCache[k];
  var ex = STORE.ejercicios[String(Math.floor(k/12))];
  var val = 0;
  if(ex){
    var prevDATA = DATA;
    DATA = ex;
    val = computeMonthBase(MESES[((k%12)+12)%12]).totalRestante;
    DATA = prevDATA;
  }
  _restanteCache[k] = val;
  return val;
}
function arrastreInto(year, mi){
  // Saldo que entra al mes «mi» del ejercicio «year» = suma de (ingresos − gastado) de todos los
  // meses desde el anterior a «desde» hasta el mes previo al pedido.
  var cfg = arrastreCfg();
  if(!cfg.activo) return 0;
  var desde = parseInt(cfg.desde.slice(0,4),10)*12 + (parseInt(cfg.desde.slice(5,7),10)-1);
  var target = parseInt(year,10)*12 + mi;
  if(target < desde) return 0;
  var base = desde - 1;
  if(!(base in _carryCache)) _carryCache[base] = 0;
  var k = base;
  while(k < target){
    if(!((k+1) in _carryCache)) _carryCache[k+1] = _carryCache[k] + restanteDeMes(k);
    k++;
  }
  return _carryCache[target];
}
function computeMonth(mes, idx){
  var m = computeMonthBase(mes);
  var mi = MESES.indexOf(mes);
  var a = mi>=0 ? arrastreInto(STORE.activeEjercicio, mi) : 0;
  a = Math.round(a*100)/100;
  m.arrastre = a;
  m.restanteMes = m.totalRestante;        // ingresos − gastado, sin el saldo que viene del mes anterior
  m.totalRestante = m.totalRestante + a;  // saldo disponible al cierre del mes (incluye lo arrastrado)
  return m;
}


/* ===================== PROYECCIÓN DE FIN DE MES =====================
   Solo para el mes en curso del ejercicio del año actual.
   - Fijos, recurrentes, cuotas y gastos con fecha futura: se toman tal como están cargados (ya están "comprometidos").
   - Variables sueltos hasta hoy: se proyectan a ritmo lineal (gastado ÷ días transcurridos × días del mes).
   - Dólares comprados: se toman como están.
   Con menos de 3 días transcurridos no se extrapola (hay muy pocos datos). */
function projectMonth(){
  var now = new Date(), y = now.getFullYear();
  if(String(STORE.activeEjercicio)!==String(y)) return null;
  var mi = now.getMonth(), mes = MESES[mi], dias = new Date(y,mi+1,0).getDate(), hoy = now.getDate();
  var hoyIso = y+'-'+String(mi+1).padStart(2,'0')+'-'+String(hoy).padStart(2,'0');
  var cm = computeMonth(mes);
  var confiable = hoy>=3 || hoy>=dias;
  var factor = hoy>=dias ? 1 : dias/hoy;
  var fijos = 0, varComprometido = 0, varRitmo = 0, porCat = {};
  DATA.gastos.forEach(function(g){
    if(g.mes!==mes) return;
    var m = +g.monto||0;
    if(g.tipo==='Fijo'){ fijos += m; return; }
    var comprometido = !!(g.recurrente || g.cuotaGrupoId || (g.fecha && g.fecha>hoyIso));
    var c = porCat[g.cat] || (porCat[g.cat] = {base:0, fijo:0});
    if(comprometido){ varComprometido += m; c.fijo += m; } else { varRitmo += m; c.base += m; }
  });
  var catProy = {};
  Object.keys(porCat).forEach(function(cat){ catProy[cat] = porCat[cat].fijo + (confiable ? porCat[cat].base*factor : porCat[cat].base); });
  var varProy = varComprometido + (confiable ? varRitmo*factor : varRitmo);
  var gastosProy = fijos + varProy;
  var totalProy = gastosProy + cm.pesosGastadosUsd;
  return {mes:mes, mi:mi, dias:dias, hoy:hoy, confiable:confiable, ingresos:cm.totalIngresos,
          gastosProy:gastosProy, totalProy:totalProy, restanteProy:cm.totalIngresos+cm.arrastre-totalProy,
          real:cm.totalGastos, catProy:catProy};
}

/* ===================== RESUMEN VIEW ===================== */
var pivotCollapsed = {}; // recuerda qué grupos (fijo/variable) están colapsados entre renders
// Mismos paths que los íconos de navegación de cada vista (sidebar/bottom-nav),
// en miniatura, para que cada KPI se identifique de un vistazo sin leer el label.
var KPI_ICONS = {
  ingreso: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  gasto: '<path d="M4 3v18l3-2 3 2 3-2 3 2 3-2 3 2V3l-3 2-3-2-3 2-3-2-3 2z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/>',
  dolar: '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  tendencia: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>'
};
function kpiIco(kind, extraCls){
  return '<svg class="kpi-ico'+(extraCls?' '+extraCls:'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+KPI_ICONS[kind]+'</svg>';
}
/* Resumen en prosa (2-3 líneas arriba de los KPI): pensado para leer de un vistazo
   o para mostrarle la pantalla a otra persona sin explicar la tabla. */
function renderResumenProse(months){
  var el = document.getElementById('resumenProse'); if(!el) return;
  var now = new Date(), esActual = String(STORE.activeEjercicio)===String(now.getFullYear());
  var mi = -1;
  if(esActual) mi = now.getMonth();
  else { for(var i=months.length-1;i>=0;i--){ if(months[i].totalGastos>0 || months[i].totalIngresos>0){ mi=i; break; } } }
  if(mi<0 || !(months[mi].totalGastos>0 || months[mi].totalIngresos>0)){ el.hidden=true; el.innerHTML=''; return; }
  var m = months[mi], mes = MESES[mi], prev = mi>0 ? months[mi-1] : null, mesPrev = mi>0 ? MESES[mi-1] : '';
  function A(v){ return '<strong class="prose-amt">'+money(v)+'</strong>'; }
  var s1;
  if(esActual){
    s1 = 'En '+mes+' llevás gastado '+A(m.totalGastos);
    if(prev && prev.totalGastos>0) s1 += ', el '+Math.round(m.totalGastos/prev.totalGastos*100)+'% de lo que gastaste en '+mesPrev;
  } else {
    s1 = 'En '+mes+' gastaste '+A(m.totalGastos);
    if(prev && prev.totalGastos>0){
      var pct = Math.round((m.totalGastos-prev.totalGastos)/prev.totalGastos*100);
      s1 += pct===0 ? ', igual que en '+mesPrev : ', un '+Math.abs(pct)+'% '+(pct>0?'más':'menos')+' que en '+mesPrev;
    }
  }
  s1 += '.';
  var r = m.totalRestante, s2 = '';
  if(m.totalIngresos>0 || r!==0){
    if(r>=0) s2 = esActual ? ' Te quedan '+A(r)+' disponibles.' : ' Te sobraron '+A(r)+'.';
    else s2 = ' Estás '+A(-r)+' en rojo.';
  }
  el.innerHTML = s1+s2; el.hidden = false;
}
/* ===================== INICIO: TARJETA DEL MES =====================
   Responde "¿cómo voy este mes?": cuánto queda, en qué se fue y qué viene. */
function renderInicio(months){
  var grid = document.getElementById('inicioGrid'); if(!grid) return;
  var now = new Date(), esActual = String(STORE.activeEjercicio)===String(now.getFullYear());
  var mi = -1;
  if(esActual) mi = now.getMonth();
  else { for(var i=months.length-1;i>=0;i--){ if(months[i].totalGastos>0 || months[i].totalIngresos>0){ mi=i; break; } } }
  if(mi<0){ grid.innerHTML=''; return; }
  var m = months[mi], mes = MESES[mi];
  var t = document.getElementById('inicioTitle'); if(t) t.textContent = esActual ? mes : 'Resumen';
  var entro = m.totalIngresos + (m.arrastre||0);
  var queda = m.totalRestante;
  var fijos = m.totalFijos, vars = m.totalVariables, usdP = m.pesosGastadosUsd||0;
  var base = Math.max(entro, fijos+vars+usdP, 1);
  function seg(v, c, lbl){ return v>0 ? '<span class="hb-seg" style="flex:'+(v/base*1000).toFixed(0)+';background:'+c+'" title="'+escapeHtml(lbl+': '+money(v))+'"></span>' : ''; }
  var libre = Math.max(0, base-fijos-vars-usdP);
  var bar = '<div class="hb-bar" aria-hidden="true">'+seg(fijos,'var(--fijo)','Fijos')+seg(vars,'var(--variable)','Variables')+seg(usdP,'var(--dolar)','Dólares')+seg(libre,'var(--surface-3)','Libre')+'</div>';
  var leg = '<div class="hb-legend"><span><i style="background:var(--fijo)"></i>Fijos '+compactMoney(fijos)+'</span><span><i style="background:var(--variable)"></i>Variables '+compactMoney(vars)+'</span>'+(usdP>0?'<span><i style="background:var(--dolar)"></i>Dólares '+compactMoney(usdP)+'</span>':'')+'<span><i style="background:var(--surface-3)"></i>Libre</span></div>';
  var stats = '';
  var p = null; try{ p = projectMonth(); }catch(_e){}
  if(esActual && p){
    var diasRest = Math.max(1, p.dias - p.hoy + 1);
    if(queda>0) stats += '<div class="hb-stat"><div class="hb-stat-lbl">Por día, hasta fin de mes</div><div class="hb-stat-val">'+money(queda/diasRest)+'</div></div>';
    if(p.confiable && p.ingresos>0) stats += '<div class="hb-stat"><div class="hb-stat-lbl">Si seguís a este ritmo</div><div class="hb-stat-val'+(p.restanteProy<0?' neg':'')+'">'+(p.restanteProy>=0?'Cerrás con '+compactMoney(p.restanteProy):'Cerrás '+compactMoney(-p.restanteProy)+' en rojo')+'</div></div>';
  }
  var cuo = null; try{ cuo = montoComprometidoCuotas(); }catch(_e){}
  if(cuo && cuo.cuotas>0) stats += '<div class="hb-stat"><div class="hb-stat-lbl">Comprometido en cuotas</div><div class="hb-stat-val">'+compactMoney(cuo.total)+'</div></div>';
  var heroLbl = esActual ? 'Te quedan este mes' : ('Te sobró en '+mes);
  if(queda<0) heroLbl = esActual ? 'Estás en rojo este mes' : ('Quedaste en rojo en '+mes);
  var hero = '<div class="hero-card">'+
    '<div class="hb-lbl">'+heroLbl+'</div>'+
    '<div class="hb-val'+(queda<0?' neg':'')+'">'+money(Math.abs(queda))+'</div>'+
    '<div class="hb-sub">de '+money(entro)+' que entraron'+((m.arrastre||0)>0?' (incluye '+compactMoney(m.arrastre)+' del mes anterior)':'')+'</div>'+
    bar+leg+(stats?'<div class="hb-stats">'+stats+'</div>':'')+'</div>';

  // En qué se fue (categorías del mes)
  var cats = [];
  Object.keys(m.fijosPorCat||{}).forEach(function(c){ if(m.fijosPorCat[c]>0) cats.push({c:c, v:m.fijosPorCat[c], col:'var(--fijo)', k:'fijo'}); });
  Object.keys(m.variablesPorCat||{}).forEach(function(c){ if(m.variablesPorCat[c]>0) cats.push({c:c, v:m.variablesPorCat[c], col:'var(--variable)', k:'var'}); });
  cats.sort(function(a,b){return b.v-a.v;});
  var catMax = cats.length ? cats[0].v : 1;
  var catsHtml = cats.length ? cats.slice(0,5).map(function(x){
    var presu = DATA.presupuestos ? (DATA.presupuestos[presuKey('Variable',x.c)] || DATA.presupuestos[presuKey('Fijo',x.c)]) : null;
    var over = presu && x.v>presu;
    return '<div class="ic-row" role="button" tabindex="0" data-cat="'+escapeHtml(x.c)+'"><div class="ic-top"><span class="ic-name">'+catMiniIco(x.c, x.k)+'<span class="ic-label">'+escapeHtml(x.c)+'</span>'+(over?' <span class="presu-badge">+'+Math.round((x.v/presu-1)*100)+'%</span>':'')+'</span><b>'+money(x.v)+'</b></div>'+
      '<span class="ic-track"><span style="width:'+Math.max(2,Math.round(x.v/catMax*100))+'%;background:'+(over?'var(--neg)':x.col)+'"></span></span></div>';
  }).join('') : '<p class="ic-empty">Todavía no hay gastos en '+mes+'.</p>';
  var catsCard = '<div class="side-card"><div class="sc-head"><h2>En qué se fue</h2><button type="button" class="sc-link" data-goto-tab="graficos">Ver gráficos</button></div><div id="inicioCats">'+catsHtml+'</div></div>';

  // Próximos pagos: recurrentes y cuotas con fecha futura (próximos 35 días)
  var pagosHtml = '';
  if(esActual){
    var hoyIso = formatFechaISO(now), lim = formatFechaISO(new Date(now.getFullYear(), now.getMonth(), now.getDate()+35));
    var prox = DATA.gastos.filter(function(g){ return (g.recurrente || g.cuotaGrupoId) && g.fecha && g.fecha>hoyIso && g.fecha<=lim; })
      .sort(function(a,b){ return a.fecha<b.fecha?-1:a.fecha>b.fecha?1:0; }).slice(0,4);
    if(prox.length){
      var MC=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
      pagosHtml = '<div class="side-card"><div class="sc-head"><h2>Próximos pagos</h2></div>'+prox.map(function(g){
        var d = parseFechaLocal(g.fecha);
        return '<div class="pp-row"><span class="pp-date"><b>'+d.getDate()+'</b>'+MC[d.getMonth()]+'</span><span class="pp-name">'+escapeHtml(g.desc||g.cat)+'</span><span class="pp-amt">'+money(g.monto)+'</span></div>';
      }).join('')+'</div>';
    }
  }
  grid.innerHTML = hero+'<div class="inicio-side">'+catsCard+pagosHtml+'</div>';
}

function renderResumen(){
  var months = MESES.map(computeMonth);
  try{ renderResumenProse(months); }catch(_e){}
  try{ renderInicio(months); }catch(_e){ console.error(_e); }
  var yearIngresos = months.reduce(function(s,m){return s+m.totalIngresos;},0);
  var yearGastos = months.reduce(function(s,m){return s+m.totalGastos;},0);
  var yearRestante = months.reduce(function(s,m){return s+m.restanteMes;},0);
  var yearUsd = months.reduce(function(s,m){return s+m.totalUsd;},0);
  var restantePos = yearRestante>=0;

  var kpiRow = document.getElementById('kpiRow');
  var kpiRowMes = document.getElementById('kpiRowMes'); kpiRowMes.innerHTML='';
  kpiRow.innerHTML =
    '<div class="kpi k-ingreso"><div class="kpi-label">'+kpiIco('ingreso')+'Ingresos del año</div><div class="kpi-value">'+money(yearIngresos)+'</div><div class="kpi-sub">acumulado 12 meses</div></div>'+
    '<div class="kpi k-gasto"><div class="kpi-label">'+kpiIco('gasto')+'Gastos del año</div><div class="kpi-value">'+money(yearGastos)+'</div><div class="kpi-sub">fijos + variables</div></div>'+
    '<div class="kpi k-restante kpi-hero" style="--accent:'+(restantePos?'var(--ingreso)':'var(--neg)')+'"><div class="kpi-label">'+kpiIco('tendencia', restantePos?'':'kpi-ico-down')+'Restante del año</div><div class="kpi-value'+(yearRestante<0?' neg':'')+'">'+money(yearRestante)+'</div><div class="kpi-sub">ingresos − gastado total</div></div>'+
    '<div class="kpi k-usd"><div class="kpi-label">'+kpiIco('dolar')+'USD comprados</div><div class="kpi-value">'+usd(yearUsd)+'</div><div class="kpi-sub">total del año</div></div>';
  (function(){
    var p = null; try{ p = projectMonth(); }catch(_e){}
    if(!p) return;
    var sub;
    if(!p.confiable) sub = 'Muy temprano para proyectar: faltan datos de los primeros días';
    else if(p.ingresos>0) sub = p.restanteProy>=0
      ? 'a este ritmo cerrás con '+money(p.restanteProy)+' libres'
      : 'a este ritmo cerrás '+money(-p.restanteProy)+' en rojo';
    else sub = 'a este ritmo, gasto total del mes';
    kpiRowMes.insertAdjacentHTML('beforeend',
      '<div class="kpi k-proyeccion" title="Los gastos fijos, las cuotas y los recurrentes se toman como están cargados; los variables se proyectan según el ritmo diario del mes.">'+
      '<div class="kpi-label">'+kpiIco('gasto')+'Proyección de '+p.mes+'</div><div class="kpi-value'+(p.confiable && p.ingresos>0 && p.restanteProy<0?' neg':'')+'">'+money(p.totalProy)+'</div>'+
      '<div class="kpi-sub'+(p.confiable && p.ingresos>0 ? ' kpi-proj-amt' : '')+'">'+sub+'</div></div>');
  })();
  (function(){
    var comprometido = montoComprometidoCuotas();
    if(comprometido && comprometido.cuotas>0){
      kpiRowMes.insertAdjacentHTML('beforeend',
        '<div class="kpi k-cuotas kpi-cuotas"><div class="kpi-label">'+kpiIco('gasto')+'Comprometido en cuotas</div><div class="kpi-value">'+money(comprometido.total)+'</div><div class="kpi-sub">'+comprometido.cuotas+' cuota(s) pendiente(s), resto del año</div></div>');
    }
  })();
  (function(){
    function vb(fn, kind){
      var v = months.map(fn);
      for(var i=v.length-1;i>0;i--){
        if(v[i]!==0 && v[i-1]!==0){
          var pct=((v[i]-v[i-1])/Math.abs(v[i-1]))*100, up=pct>=0, good=kind==='ingreso'?up:!up;
          return ' <span class="var-badge '+(good?'var-good':'var-bad')+'" title="'+MESES[i]+' vs. '+MESES[i-1]+(good?' (a favor)':' (en contra)')+'">'+(up?'▲':'▼')+' '+(Math.abs(pct)>=300?money(Math.abs(v[i]-v[i-1])):Math.abs(Math.round(pct))+'%')+' vs '+MESES[i-1].slice(0,3)+'</span>';
        }
      }
      return '';
    }
    var subs = kpiRow.querySelectorAll('.kpi-sub');
    if(subs[0]) subs[0].insertAdjacentHTML('beforeend', vb(function(m){return m.totalIngresos;},'ingreso'));
    if(subs[1]) subs[1].insertAdjacentHTML('beforeend', vb(function(m){return m.totalGastos;},'gasto'));
    if(subs[2]) subs[2].insertAdjacentHTML('beforeend', vb(function(m){return m.totalRestante;},'ingreso'));
  })();

  var lblMes = document.getElementById('kpiLblMes'); if(lblMes) lblMes.hidden = !kpiRowMes.childElementCount;

  var table = document.getElementById('pivotTable');
  var html = '<thead><tr><th>Categoría</th>';
  MESES.forEach(function(m){ html += '<th>'+m.slice(0,3)+'</th>'; });
  html += '<th class="col-total">Total</th></tr></thead><tbody>';

  var rowIdx = 0;
  function delayAttr(){
    var d = Math.min(rowIdx*22, 260);
    rowIdx++;
    return ' style="animation-delay:'+d+'ms"';
  }

  // Variación entre los dos últimos meses consecutivos con datos (para saber si "veníamos subiendo o bajando")
  function variationBadge(vals, kind){
    for(var i=vals.length-1; i>0; i--){
      if(vals[i]!==0 && vals[i-1]!==0){
        var pct = ((vals[i]-vals[i-1])/Math.abs(vals[i-1]))*100;
        var up = pct >= 0;
        var good = kind==='ingreso' ? up : !up;
        return '<span class="var-badge '+(good?'var-good':'var-bad')+'" title="Último mes con datos vs. '+MESES[i-1]+(good?' (a favor)':' (en contra)')+'">'+(up?'▲':'▼')+' '+Math.abs(Math.round(pct))+'%</span>';
      }
    }
    return '';
  }

  function rowFor(label, valuesFn, cls, variationKind, sinTotal, totalFn){
    var vals = months.map(valuesFn);
    var tot = totalFn ? totalFn() : vals.reduce(function(a,b){return a+b;},0);
    var r = '<tr class="'+(cls||'')+'"'+delayAttr()+'><td>'+label+'</td>';
    vals.forEach(function(v){ r += '<td class="'+(v===0?'zero':'')+'">'+(v===0?'–':moneyNeg(v))+'</td>'; });
    var badge = variationKind ? variationBadge(vals, variationKind) : '';
    r += '<td class="col-total">'+(sinTotal?'–':moneyNeg(tot))+badge+'</td></tr>';
    return r;
  }

  // Filas de categoría: ordenadas por influencia (mayor a menor), con ícono, barra relativa y heatmap por celda
  function catRowsHtml(cats, valuesFn, groupKey){
    var collapsed = !!pivotCollapsed[groupKey];
    var tipo = groupKey==='fijo' ? 'Fijo' : 'Variable';
    var curIdx = currentMonthIdxForDisplay();
    var rows = cats.map(function(cat){
      var vals = months.map(function(m){ return valuesFn(m, cat); });
      var tot = vals.reduce(function(a,b){return a+b;},0);
      return {cat:cat, vals:vals, tot:tot};
    }).filter(function(r){ return r.tot !== 0; });
    rows.sort(function(a,b){ return b.tot - a.tot; });
    var maxTot = rows.reduce(function(m,r){return Math.max(m,r.tot);},0) || 1;
    var groupTot = rows.reduce(function(sm,r){return sm+r.tot;},0) || 1;
    return rows.map(function(r){
      var presupuesto = DATA.presupuestos[presuKey(tipo, r.cat)];
      var barStyle, badge = '';
      if(presupuesto && curIdx>=0){
        var gastadoMes = r.vals[curIdx];
        var pctBudget = (gastadoMes/presupuesto)*100;
        var w = Math.min(100, Math.max(4, Math.round(pctBudget)));
        var color = pctBudget>=100 ? 'var(--neg)' : (pctBudget>=80 ? 'var(--warn)' : 'var(--'+groupKey+')');
        barStyle = 'width:'+w+'%;background:'+color+';';
        if(pctBudget>=100){
          badge = '<span class="presu-badge" title="Superaste el presupuesto de '+money(presupuesto)+' para '+MESES[curIdx]+'">+'+Math.round(pctBudget-100)+'%</span>';
        }
      } else {
        var pct = Math.max(4, Math.round((r.tot/maxTot)*100));
        barStyle = 'width:'+pct+'%;';
      }
      var meterTxt, meterTitle;
      if(presupuesto && curIdx>=0){
        meterTxt = Math.round(((r.vals[curIdx]||0)/presupuesto)*100)+'%';
        meterTitle = money(r.vals[curIdx]||0)+' de '+money(presupuesto)+' de presupuesto en '+MESES[curIdx];
      } else {
        var shareV = (r.tot/groupTot)*100;
        meterTxt = (shareV<1 ? '<1' : Math.round(shareV))+'%';
        meterTitle = meterTxt+' del total de gastos '+(tipo==='Fijo'?'fijos':'variables')+' del año (la barra es relativa a la categoría más grande)';
      }
      var cells = '<td>'+catIconSvg(r.cat)+'<span class="cat-label"><span class="cat-name">'+escapeHtml(r.cat)+badge+'</span>'+
        '<span class="cat-meter"><span class="cat-bar-wrap"><span class="cat-bar" style="'+barStyle+'"></span></span><span class="cat-pct" title="'+meterTitle+'">'+meterTxt+'</span></span></span></td>';
      r.vals.forEach(function(v){
        if(v===0){ cells += '<td class="zero">–</td>'; return; }
        cells += '<td>'+money(v)+'</td>';
      });
      cells += '<td class="col-total">'+money(r.tot)+'</td>';
      return '<tr class="cat-row cat-'+groupKey+(collapsed?' row-collapsed':'')+'" data-group="'+groupKey+'"'+delayAttr()+'>'+cells+'</tr>';
    }).join('');
  }

  // Encabezado de grupo colapsable (fijo/variable, que suelen tener muchas categorías)
  function grpRowHtml(label, key, collapsible){
    var collapsed = collapsible && !!pivotCollapsed[key];
    var chevron = collapsible ? '<span class="grp-chevron'+(collapsed?' is-collapsed':'')+'">'+ICON_CHEV+'</span>' : '';
    var attrs = collapsible ? ' data-toggle="'+key+'" role="button" tabindex="0"' : '';
    return '<tr class="grp-row grp-'+key+'"'+attrs+delayAttr()+'><td>'+chevron+label+'</td>'+
      MESES.map(function(){return '<td></td>';}).join('')+'<td class="col-total"></td></tr>';
  }

  html += grpRowHtml('Ingresos', 'ingreso', false);
  html += rowFor('Total Ingresos', function(m){return m.totalIngresos;}, '', 'ingreso');
  var hayArrastre = months.some(function(m){return m.arrastre!==0;});
  if(hayArrastre) html += rowFor('Saldo del mes anterior', function(m){return m.arrastre;}, '', null, true);

  html += grpRowHtml('Gastos fijos', 'fijo', true);
  html += catRowsHtml(catsFor('Fijo'), function(m,cat){return m.fijosPorCat[cat]||0;}, 'fijo');
  html += rowFor('Total Gastos Fijos', function(m){return m.totalFijos;}, 'total-row');

  html += grpRowHtml('Gastos variables', 'variable', true);
  html += catRowsHtml(catsFor('Variable'), function(m,cat){return m.variablesPorCat[cat]||0;}, 'variable');
  html += rowFor('Total Gastos Variables', function(m){return m.totalVariables;}, 'total-row');

  html += rowFor('Gastos Totales', function(m){return m.totalGastos;}, 'total-row', 'gasto');

  html += grpRowHtml('Compra dólar', 'dolar', false);
  html += rowFor('$ Gastados', function(m){return m.pesosGastadosUsd;});
  var dolarRowVals = months.map(function(m){return m.totalUsd;});
  var dolarTot = dolarRowVals.reduce(function(a,b){return a+b;},0);
  html += '<tr'+delayAttr()+'><td>USD Totales</td>'+dolarRowVals.map(function(v){return '<td class="'+(v===0?'zero':'')+'">'+(v===0?'–':usdNeg(v))+'</td>';}).join('')+'<td class="col-total">'+usdNeg(dolarTot)+'</td></tr>';

  html += grpRowHtml('Resumen', 'resumen', false);
  html += rowFor('Total Gastado', function(m){return m.totalGastado;});
  html += rowFor('Total Restante', function(m){return m.totalRestante;}, 'total-row', 'ingreso', false, function(){return months.reduce(function(a,m){return a+m.restanteMes;},0);});

  html += '</tbody>';
  table.classList.remove('pivot-anim');
  table.innerHTML = html;
  if(!window.__pivotAnimated){ window.__pivotAnimated = true; table.classList.add('pivot-anim'); }
  (function(){
    var ci = currentMonthIdxForDisplay();
    if(ci<0) return;
    var col = ci+1;
    Array.prototype.forEach.call(table.rows, function(tr){
      if(tr.cells.length>=14 && tr.cells[col]) tr.cells[col].classList.add('col-cur');
    });
    var wrap = table.closest('.table-wrap');
    if(wrap && !window.__pivotScrolled){
      requestAnimationFrame(function(){
        if(!wrap.clientWidth || wrap.scrollWidth<=wrap.clientWidth) return;
        var th = table.rows[0] && table.rows[0].cells[col]; if(!th) return;
        var first = table.rows[0].cells[0].offsetWidth || 0;
        wrap.scrollLeft = Math.max(0, th.offsetLeft - first - 8);
        window.__pivotScrolled = true;
      });
    }
  })();
  (function(){
    var yr=parseInt(STORE.activeEjercicio,10), now=new Date(), ny=now.getFullYear(), nm=now.getMonth();
    var cur = yr===ny ? nm : -1;
    for(var r=0;r<table.rows.length;r++){
      var cs=table.rows[r].cells;
      for(var i=0;i<12;i++){
        var c=cs[i+1]; if(!c) continue;
        if(i===cur) c.classList.add('m-cur');
        else if(yr>ny || (yr===ny && i>nm)) c.classList.add('m-future');
      }
    }
  })();

  if(!table.dataset.toggleBound){
    table.dataset.toggleBound = '1';
    table.addEventListener('click', function(e){
      var trigger = e.target.closest('[data-toggle]');
      if(!trigger) return;
      var key = trigger.getAttribute('data-toggle');
      pivotCollapsed[key] = !pivotCollapsed[key];
      renderResumen();
    });
    table.addEventListener('keydown', function(e){
      if(e.key !== 'Enter' && e.key !== ' ') return;
      var trigger = e.target.closest('[data-toggle]');
      if(!trigger) return;
      e.preventDefault();
      var key = trigger.getAttribute('data-toggle');
      pivotCollapsed[key] = !pivotCollapsed[key];
      renderResumen();
    });
  }
}

/* ===================== ENTRY LISTS (generic) ===================== */
function groupByMonth(arr){
  var groups = {};
  MESES.forEach(function(m){ groups[m]=[]; });
  arr.forEach(function(x){
    if(!groups[x.mes]) groups[x.mes]=[];
    groups[x.mes].push(x);
  });
  return groups;
}

function monthHeadHtml(sec, mes, rightLabel){
  var key = sec+'-'+mes;
  var collapsed = collapsedGroups.has(key);
  var esMesActual = mes===MESES[currentMonthIdxForDisplay()];
  return '<div class="month-group-head'+(collapsed?' is-collapsed':'')+'" data-sec="'+sec+'" data-mes="'+mes+'">'+
    '<span class="mg-label"><span class="chev">'+ICON_CHEV+'</span>'+mes+(esMesActual?' <span style="color:var(--text-faint);font-weight:400;margin-left:6px;">(mes actual)</span>':'')+'</span>'+
    '<span>'+rightLabel+'</span></div>';
}

function renderIngresos(){
  var container = document.getElementById('listIngresos');
  var filtMes = document.getElementById('filtIngMes').value;
  var filtTipo = document.getElementById('filtIngTipo').value;
  var arr = DATA.ingresos.filter(function(x){
    if(filtMes && x.mes!==filtMes) return false;
    if(filtTipo && x.tipo!==filtTipo) return false;
    return true;
  });
  var groups = groupByMonth(arr);
  var html = "";
  var any = false;
  MESES.forEach(function(mes, mi){
    var items = groups[mes];
    // Saldo que arrastra el mes anterior (si la opción está activa): se muestra como una fila
    // "Extra" de solo lectura, no es un ingreso cargado — por eso no tiene editar/eliminar ni
    // cuenta para duplicarlo. Respeta los mismos filtros de mes/tipo que el resto de la lista.
    var arrastreMes = (!filtMes || filtMes===mes) && filtTipo!=='Sueldo' ? Math.round(arrastreInto(STORE.activeEjercicio, mi)*100)/100 : 0;
    if(!items.length && !arrastreMes) return;
    any = true;
    var total = items.reduce(function(s,x){return Math.round((s+(+x.monto||0))*100)/100;},0) + arrastreMes;
    var collapsed = collapsedGroups.has('ingresos-'+mes);
    html += '<div class="month-group">'+monthHeadHtml('ingresos', mes, moneyDec(total))+'<div class="entry-list"'+(collapsed?' style="display:none"':'')+'>';
    if(arrastreMes){
      var mesAnteriorNombre = MESES[(mi+11)%12];
      html += '<div class="entry-row entry-row--arrastre"><span class="tag tag-extra">Extra</span><span class="entry-desc">Saldo de '+mesAnteriorNombre+'<small>Se traslada solo, no lo repitas a mano</small></span><span class="entry-amt'+(arrastreMes<0?' neg':'')+'">'+moneyDec(arrastreMes)+'</span></div>';
    }
    items.forEach(function(it){
      var tagClass = it.tipo==='Sueldo' ? 'tag-sueldo' : 'tag-extra';
      var isEd = editingId.ingresos===it.id;
      var ingRecurBadge = it.recurrente ? '<span class="recur-badge" title="Ingreso recurrente"><svg class="icon" style="width:11px;height:11px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></span>' : '';
      var ingSub = [it.fecha?formatFechaCorta(it.fecha):null, fmtMonedaOrig(it.monedaOrig)||null, it.autor?escapeHtml(it.autor):null].filter(Boolean).join(' · ');
      html += '<div class="entry-row'+(isEd?' is-editing':'')+'"><span class="tag '+tagClass+'">'+escapeHtml(it.tipo)+'</span><span class="entry-desc">'+ingRecurBadge+(ingSub?('<small>'+ingSub+'</small>'):'')+'</span><span class="entry-amt">'+moneyDec(it.monto)+'</span><button class="entry-edit" data-kind="ingresos" data-id="'+escapeHtml(it.id)+'" title="Editar" aria-label="Editar">'+ICON_EDIT+'</button><button class="entry-del" data-kind="ingresos" data-id="'+escapeHtml(it.id)+'" title="Eliminar" aria-label="Eliminar">'+ICON_DEL+'</button></div>';
    });
    html += '</div></div>';
  });
  container.innerHTML = any ? html : (DATA.ingresos.length ? '<div class="empty-state">No hay ingresos que coincidan con el filtro.</div>' : '<div class="empty-state">Todavía no cargaste ingresos.<button type="button" class="btn btn-accent-ingreso empty-cta" data-focus="ingMonto">Cargar mi primer ingreso</button></div>');
}

/* ===================== ETIQUETAS LIBRES =====================
   g.etiquetas = ['vacaciones','regalo'] (opcional). Se comparan sin distinguir mayúsculas ni tildes,
   y al escribir una que ya existe se reutiliza su forma original (así "Vacaciones" y "vacaciones" son una sola). */
function tagKey(t){ return normalizeSearchText(t); }
function allTagsIndex(){   // etiquetas de todos los ejercicios: {clave:{nombre, n}}
  var idx = {};
  Object.keys(STORE.ejercicios||{}).forEach(function(y){
    ((STORE.ejercicios[y]||{}).gastos||[]).forEach(function(g){
      (g.etiquetas||[]).forEach(function(t){ var k = tagKey(t); if(!idx[k]) idx[k] = {nombre:t, n:0}; idx[k].n++; });
    });
  });
  return idx;
}
function parseTags(str){
  var idx = allTagsIndex(), seen = {}, out = [];
  String(str||'').split(/[,;\n]/).forEach(function(t){
    t = t.replace(/^[#\s]+/,'').replace(/\s+/g,' ').trim().slice(0,24);
    if(!t) return;
    var k = tagKey(t); if(seen[k] || out.length>=8) return;
    seen[k] = 1; out.push(idx[k] ? idx[k].nombre : t);
  });
  return out;
}
function setTags(g, tags){ if(tags && tags.length) g.etiquetas = tags.slice(); else delete g.etiquetas; }
function gastoTieneTag(g, key){ return (g.etiquetas||[]).some(function(t){ return tagKey(t)===key; }); }
function tagChipsHtml(g){
  if(!g.etiquetas || !g.etiquetas.length) return '';
  return '<span class="tag-chips">'+g.etiquetas.map(function(t){
    return '<button type="button" class="tag-chip" data-tag="'+escapeHtml(tagKey(t))+'" title="Ver solo gastos con esta etiqueta">#'+escapeHtml(t)+'</button>';
  }).join('')+'</span>';
}
// Etiquetas más usadas como atajos bajo el campo del formulario (las que ya están escritas no se repiten)
function renderTagSug(){
  var box = document.getElementById('gasEtiquetasSug'), inp = document.getElementById('gasEtiquetas'); if(!box || !inp) return;
  var ya = {}; parseTags(inp.value).forEach(function(t){ ya[tagKey(t)] = 1; });
  var arr = Object.keys(allTagsIndex()).map(function(k){ var o = allTagsIndex()[k]; return {k:k, nombre:o.nombre, n:o.n}; })
    .filter(function(o){ return !ya[o.k]; })
    .sort(function(a,b){ return b.n-a.n || a.nombre.localeCompare(b.nombre); }).slice(0,8);
  box.innerHTML = arr.map(function(o){ return '<button type="button" class="tag-chip tag-sug-btn" data-sug="'+escapeHtml(o.nombre)+'" aria-label="Agregar la etiqueta '+escapeHtml(o.nombre)+'">+ '+escapeHtml(o.nombre)+'</button>'; }).join('');
}
(function(){
  var inp = document.getElementById('gasEtiquetas'), box = document.getElementById('gasEtiquetasSug');
  if(!inp || !box) return;
  inp.addEventListener('input', renderTagSug);
  box.addEventListener('click', function(e){
    var b = e.target.closest('[data-sug]'); if(!b) return;
    var cur = inp.value.replace(/[,;\s]+$/,'');
    inp.value = (cur ? cur+', ' : '') + b.getAttribute('data-sug');
    renderTagSug(); inp.focus();
  });
})();

function renderGastos(){
  var container = document.getElementById('listGastos');
  var filtMes = document.getElementById('filtMes').value;
  var filtTipo = document.getElementById('filtTipo').value;
  var filtBusq = document.getElementById('filtBusqueda').value.trim().toLowerCase();

  var arr = DATA.gastos.filter(function(g){
    if(filtMes && g.mes!==filtMes) return false;
    if(filtTipo && g.tipo!==filtTipo) return false;
    if(!gastoPasaFiltrosExtra(g)) return false;
    if(filtBusq){
      var hay = (g.cat+' '+(g.desc||'')+' '+(g.etiquetas||[]).join(' ')).toLowerCase();
      if(hay.indexOf(filtBusq)===-1) return false;
    }
    return true;
  });

  var groups = groupByMonth(arr);
  ordenarGrupos(groups);
  var html = "";
  var any = false;
  MESES.forEach(function(mes){
    var items = groups[mes];
    if(!items.length) return;
    any = true;
    var total = items.reduce(function(s,x){return Math.round((s+(+x.monto||0))*100)/100;},0);
    var collapsed = collapsedGroups.has('gastos-'+mes);
    html += '<div class="month-group">'+monthHeadHtml('gastos', mes, moneyDec(total))+'<div class="entry-list"'+(collapsed?' style="display:none"':'')+'>';
    items.forEach(function(it){
      var tagClass = it.tipo==='Fijo' ? 'tag-fijo' : 'tag-variable';
      var isEd = editingId.gastos===it.id;
      var _monedaTxt = fmtMonedaOrig(it.monedaOrig || it.monedaOrigTotal);
      var subLine = [it.fecha?formatFechaCorta(it.fecha):null, it.desc?escapeHtml(it.desc):null, _monedaTxt||null, it.autor?escapeHtml(it.autor):null].filter(Boolean).join(' · ');
      var cuotaBadge = it.cuotaGrupoId ? '<span class="cuota-badge" title="Cuota '+it.cuotaNum+' de '+it.cuotaTotal+' — compra total '+money(it.cuotaMontoTotal)+'">Cuota '+it.cuotaNum+'/'+it.cuotaTotal+'</span>' : '';
      var recurBadge = (it.recurrente && !it.cuotaGrupoId) ? '<span class="recur-badge" title="Gasto recurrente"><svg class="icon" style="width:11px;height:11px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></span>' : '';
      html += '<div class="entry-row has-dup'+(isEd?' is-editing':'')+'"><span class="tag '+tagClass+'">'+escapeHtml(it.tipo)+'</span><span class="entry-desc">'+cuotaBadge+recurBadge+escapeHtml(it.cat)+(subLine?('<small>'+subLine+'</small>'):'')+tagChipsHtml(it)+'</span><span class="entry-amt">'+moneyDec(it.monto)+'</span><button class="entry-dup" data-dup="'+escapeHtml(it.id)+'" title="Duplicar" aria-label="Duplicar">'+ICON_DUP+'</button><button class="entry-edit" data-kind="gastos" data-id="'+escapeHtml(it.id)+'" title="Editar" aria-label="Editar">'+ICON_EDIT+'</button><button class="entry-del" data-kind="gastos" data-id="'+escapeHtml(it.id)+'" title="Eliminar" aria-label="Eliminar">'+ICON_DEL+'</button></div>';
    });
    html += '</div></div>';
  });
  container.innerHTML = any ? html : (DATA.gastos.length ? '<div class="empty-state">No hay gastos que coincidan con el filtro.</div>' : '<div class="empty-state">Todavía no cargaste gastos.<button type="button" class="btn btn-accent-fijo empty-cta" data-focus="gasMonto">Cargar mi primer gasto</button></div>');
}

function renderDolar(){
  var container = document.getElementById('listDolar');
  var filtMes = document.getElementById('filtUsdMes').value;
  var arr = DATA.dolar.filter(function(x){ return !filtMes || x.mes===filtMes; });
  var groups = groupByMonth(arr);
  var html = "";
  var any = false;
  MESES.forEach(function(mes){
    var items = groups[mes];
    if(!items.length) return;
    any = true;
    var totalUsd = items.reduce(function(s,x){return s+(+x.total||0);},0);
    var collapsed = collapsedGroups.has('dolar-'+mes);
    html += '<div class="month-group">'+monthHeadHtml('dolar', mes, usdNeg(totalUsd))+'<div class="entry-list"'+(collapsed?' style="display:none"':'')+'>';
    items.forEach(function(it){
      var detail = usdDetailHtml(it);
      var isEd = editingId.dolar===it.id;
      html += '<div class="entry-row'+(isEd?' is-editing':'')+'"><span class="tag tag-usd">USD</span><span class="entry-desc">'+detail+'</span><span class="entry-amt">'+usd(it.total)+'</span><button class="entry-edit" data-kind="dolar" data-id="'+escapeHtml(it.id)+'" title="Editar" aria-label="Editar">'+ICON_EDIT+'</button><button class="entry-del" data-kind="dolar" data-id="'+escapeHtml(it.id)+'" title="Eliminar" aria-label="Eliminar">'+ICON_DEL+'</button></div>';
    });
    html += '</div></div>';
  });
  container.innerHTML = any ? html : '<div class="empty-state">Todavía no registraste compras de dólares.<button type="button" class="btn btn-accent-dolar empty-cta" data-focus="usdCant">Registrar mi primera compra</button></div>';
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

/* ===================== EDICIÓN DE ENTRADAS ===================== */
var editingId = { ingresos:null, gastos:null, dolar:null };
var SECTION_FORM = {
  ingresos:{formId:'formIngreso', titleId:'ingFormTitle', submitId:'ingSubmitBtn', cancelId:'ingCancelEdit', mesId:'ingMes', addTitle:'Agregar ingreso', editTitle:'Editar ingreso', addBtn:'Agregar', editBtn:'Guardar cambios'},
  gastos:{formId:'formGasto', titleId:'gasFormTitle', submitId:'gasSubmitBtn', cancelId:'gasCancelEdit', mesId:'gasMes', addTitle:'Agregar gasto', editTitle:'Editar gasto', addBtn:'Agregar', editBtn:'Guardar cambios'},
  dolar:{formId:'formDolar', titleId:'usdFormTitle', submitId:'usdSubmitBtn', cancelId:'usdCancelEdit', mesId:'usdMes', addTitle:'Registrar compra', editTitle:'Editar compra', addBtn:'Agregar', editBtn:'Guardar cambios'}
};

function setFormEditMode(kind, isEditing){
  var cfg = SECTION_FORM[kind];
  document.getElementById(cfg.titleId).innerHTML = isEditing ? (cfg.editTitle+'<span class="edit-badge">editando</span>') : cfg.addTitle;
  document.getElementById(cfg.submitId).textContent = isEditing ? cfg.editBtn : cfg.addBtn;
  document.getElementById(cfg.cancelId).style.display = isEditing ? 'inline-flex' : 'none';
  document.getElementById(cfg.formId).closest('.form-card').classList.toggle('is-editing', isEditing);
  if(kind==='gastos'){
    var repeatWrap = document.getElementById('gasRepeatWrap');
    if(repeatWrap) repeatWrap.style.display = isEditing ? 'none' : '';
    var repeatOptions = document.getElementById('gasRepeatOptions');
    if(repeatOptions) repeatOptions.style.display = isEditing ? 'none' : (document.getElementById('gasRepeat').checked ? '' : 'none');
    var cuotasWrap = document.getElementById('gasCuotasWrap');
    if(cuotasWrap) cuotasWrap.style.display = isEditing ? 'none' : '';
    var cuotasOptions = document.getElementById('gasCuotasOptions');
    if(cuotasOptions) cuotasOptions.style.display = isEditing ? 'none' : (document.getElementById('gasCuotas').checked ? '' : 'none');
  }
  if(kind==='ingresos'){
    var ingRepeatWrap = document.getElementById('ingRepeatWrap');
    if(ingRepeatWrap) ingRepeatWrap.style.display = isEditing ? 'none' : '';
    var ingRepeatOptions = document.getElementById('ingRepeatOptions');
    if(ingRepeatOptions) ingRepeatOptions.style.display = isEditing ? 'none' : (document.getElementById('ingRepeat').checked ? '' : 'none');
  }
}

function hideMoneyPreview(id){
  var el = document.getElementById(id);
  if(el){ el.style.display='none'; el.textContent=''; }
}
function resetFormDefaults(kind){
  var cfg = SECTION_FORM[kind];
  document.getElementById(cfg.formId).reset();
  var idx = new Date().getMonth();
  document.getElementById(cfg.mesId).value = MESES[idx] || 'Enero';
  if(kind==='gastos'){
    fillCatSelect(false); updateDescDatalist(); renderTagSug();
    var ro = document.getElementById('gasRepeatOptions');
    var rd = document.getElementById('gasRepeatDias');
    if(ro) ro.style.display = 'none';
    if(rd) rd.style.display = 'none';
    var cc = document.getElementById('gasCuotas');
    if(cc){ cc.checked = false; if(window.__syncGasCuotas) window.__syncGasCuotas(); }
    if(window.__gasSplit) window.__gasSplit.reset();
    if(__gasMoneda) __gasMoneda.reset();
    var gm = document.getElementById('gasMore');
    if(gm) gm.open = false; // vuelve al paso 1 del wizard mobile
  }
  if(kind==='ingresos'){
    hideMoneyPreview('ingMontoPreview');
    var iro = document.getElementById('ingRepeatOptions');
    var ird = document.getElementById('ingRepeatDias');
    if(iro) iro.style.display = 'none';
    if(ird) ird.style.display = 'none';
    if(__ingMoneda) __ingMoneda.reset();
  }
  if(kind==='gastos') hideMoneyPreview('gasMontoPreview');
}

function cancelEdit(kind){
  editingId[kind] = null;
  setFormEditMode(kind, false);
  resetFormDefaults(kind);
  renderAll();
}

function populateFormForEdit(kind, item){
  if(kind==='ingresos'){
    document.getElementById('ingMes').value = item.mes;
    document.getElementById('ingFecha').value = item.fecha || '';
    document.getElementById('ingTipo').value = item.tipo;
    setMoneyInputValue(document.getElementById('ingMonto'), item.monto);
    hideMoneyPreview('ingMontoPreview');
    if(__ingMoneda) __ingMoneda.populateFromItem(item);
  } else if(kind==='gastos'){
    document.getElementById('gasMes').value = item.mes;
    document.getElementById('gasFecha').value = item.fecha || '';
    document.getElementById('gasTipo').value = item.tipo;
    fillCatSelect(false);
    document.getElementById('gasCat').value = item.cat;
    updateDelCatButton();
    updateDescDatalist();
    document.getElementById('gasDesc').value = item.desc||'';
    document.getElementById('gasEtiquetas').value = (item.etiquetas||[]).join(', '); renderTagSug();
    setMoneyInputValue(document.getElementById('gasMonto'), item.monto);
    hideMoneyPreview('gasMontoPreview');
    if(window.__gasSplit) window.__gasSplit.populateFromItem(item);
    if(__gasMoneda) __gasMoneda.populateFromItem({monedaOrig: item.monedaOrig || item.monedaOrigTotal});
  } else if(kind==='dolar'){
    document.getElementById('usdMes').value = item.mes;
    setMoneyInputValue(document.getElementById('usdCant'), item.cant);
    setMoneyInputValue(document.getElementById('usdValor'), item.valor);
    setMoneyInputValue(document.getElementById('usdTotal'), item.total);
  }
}

function startEdit(kind, id){
  var item = DATA[kind].filter(function(x){return x.id===id;})[0];
  if(!item) return;
  editingId[kind] = id;
  populateFormForEdit(kind, item);
  setFormEditMode(kind, true);
  if(kind==='gastos'){ if(window.setGasFormOpen) window.setGasFormOpen(true); var _mo=document.getElementById('gasMore'); if(_mo && item.fecha) _mo.open=true; }
  renderAll();
  var formCard = document.getElementById(SECTION_FORM[kind].formId).closest('.form-card');
  formCard.scrollIntoView({behavior:'smooth', block:'start'});
}
Object.keys(SECTION_FORM).forEach(function(kind){
  document.getElementById(SECTION_FORM[kind].cancelId).addEventListener('click', function(){ cancelEdit(kind); });
});

/* ===================== DELETE (event delegation) ===================== */
document.getElementById('view-ingresos').addEventListener('click', onDelClick);
document.getElementById('view-gastos').addEventListener('click', onDelClick);
document.getElementById('view-dolar').addEventListener('click', onDelClick);
async function onDelClick(e){
  var toggleHead = e.target.closest('.month-group-head');
  if(toggleHead){
    var key = toggleHead.dataset.sec+'-'+toggleHead.dataset.mes;
    if(collapsedGroups.has(key)) collapsedGroups.delete(key); else collapsedGroups.add(key);
    renderAll();
    return;
  }
  var editBtn = e.target.closest('.entry-edit');
  if(editBtn){
    startEdit(editBtn.dataset.kind, editBtn.dataset.id);
    return;
  }
  var btn = e.target.closest('.entry-del');
  if(!btn) return;
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés eliminar registros.'); return; }
  var kind = btn.dataset.kind, id = btn.dataset.id;
  if(editingId[kind]===id){
    editingId[kind] = null;
    setFormEditMode(kind, false);
    resetFormDefaults(kind);
  }
  var delYear = STORE.activeEjercicio;
  var delIdx = DATA[kind].findIndex(function(x){return x.id===id;});
  var delItem = delIdx >= 0 ? DATA[kind][delIdx] : null;
  var delExtra = [];
  if(kind==='gastos' && delItem && (delItem.recurrente || delItem.cuotaGrupoId)){
    var sig = gastosSiguientes(delItem);
    if(sig.length){
      var esCuotaDel = !!delItem.cuotaGrupoId;
      var r = await askConfirm({title: esCuotaDel?'Cuota de compra':'Gasto recurrente', paragraphs:[esCuotaDel?('Esta compra tiene '+sig.length+' cuota(s) más adelante.'):('Este gasto se repite: hay '+sig.length+' más adelante.')], altLabel:(esCuotaDel?'Esta':'Este')+' y las siguientes ('+(sig.length+1)+')', confirmLabel:esCuotaDel?'Solo esta':'Solo este', level:'neutral'});
      if(!r) return;
      if(r==='alt') delExtra = sig.map(function(g){ return {item:g, idx:DATA.gastos.indexOf(g)}; });
    }
  }
  if(kind==='ingresos' && delItem && delItem.recurrente){
    var sigI2 = ingresosSiguientes(delItem);
    if(sigI2.length){
      var rI = await askConfirm({title:'Ingreso recurrente', paragraphs:['Este ingreso se repite: hay '+sigI2.length+' más adelante.'], altLabel:'Este y los siguientes ('+(sigI2.length+1)+')', confirmLabel:'Solo este', level:'neutral'});
      if(!rI) return;
      if(rI==='alt') delExtra = sigI2.map(function(g){ return {item:g, idx:DATA.ingresos.indexOf(g)}; });
    }
  }
  var delIds = [id].concat(delExtra.map(function(x){return x.item.id;}));
  delIdx = DATA[kind].findIndex(function(x){return x.id===id;});
  DATA[kind] = DATA[kind].filter(function(x){return delIds.indexOf(x.id)===-1;});
  saveData();
  renderAll();
  toast(delIds.length>1 ? delIds.length+' registros eliminados' : 'Registro eliminado', delItem ? { action: function(){
    restoreDeletedEntry(delYear, kind, delItem, delIdx);
    delExtra.forEach(function(x){ restoreDeletedEntry(delYear, kind, x.item, x.idx); });
  } } : undefined);
}
function restoreDeletedEntry(year, kind, item, idx){
  var ex = STORE.ejercicios[year];
  if(!ex || !ex[kind]){ toast('No se pudo deshacer: el ejercicio ya no existe'); return; }
  if(!ex[kind].some(function(x){return x.id===item.id;})){
    ex[kind].splice(Math.min(idx, ex[kind].length), 0, item);
  }
  DATA = STORE.ejercicios[STORE.activeEjercicio];
  saveData(); renderAll();
  toast('Registro restaurado');
}

/* ===================== FORMS ===================== */
document.getElementById('formIngreso').addEventListener('submit', async function(e){
  e.preventDefault();
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés cargar ingresos.'); return; }
  var fd = new FormData(e.target);
  var monto = parseMoneyValue(fd.get('monto'));
  if(isNaN(monto)) return;
  var ingFecha = fd.get('fecha') || '';
  var _antesI = new Set(DATA.ingresos.map(function(x){return x.id;}));
  var _editadoI = editingId.ingresos;
  var _monedaValI = __ingMoneda ? __ingMoneda.readForSave() : undefined;
  if(editingId.ingresos){
    var item = DATA.ingresos.filter(function(x){return x.id===editingId.ingresos;})[0];
    if(item){
      var _sigI = item.recurrente ? ingresosSiguientes(item) : [];
      var _alcI = false;
      if(_sigI.length){
        _alcI = await askConfirm({title:'Editar ingreso recurrente', paragraphs:['Podés aplicar tipo y monto a los '+_sigI.length+' siguientes. La fecha y el mes de cada uno no cambian.'], altLabel:'Este y los siguientes ('+(_sigI.length+1)+')', confirmLabel:'Solo este', level:'neutral'});
        if(!_alcI) return;
      }
      item.mes=fd.get('mes'); item.fecha=ingFecha; item.tipo=fd.get('tipo'); item.monto=monto; item.autor=currentAutor();
      if(_monedaValI!==undefined) item.monedaOrig = _monedaValI; else delete item.monedaOrig;
      if(_alcI==='alt') _sigI.forEach(function(g){ g.tipo=item.tipo; g.monto=monto; g.autor=currentAutor(); });
    }
    editingId.ingresos = null;
    setFormEditMode('ingresos', false);
    toast('Ingreso actualizado');
  } else {
    var mes = fd.get('mes');
    var tipo = fd.get('tipo');
    var repetir = fd.get('repetir') === 'on';
    if(repetir){
      var freq = document.getElementById('ingRepeatFreq').value || 'mensual';
      var creadosI = 0;
      if(freq === 'mensual'){
        var startIdxI = MESES.indexOf(mes);
        var fechaBaseI = ingFecha ? parseFechaLocal(ingFecha) : null;
        MESES.forEach(function(m, i){
          if(i < startIdxI) return;
          var yaExiste = DATA.ingresos.some(function(x){ return x.mes===m && x.tipo===tipo; });
          if(yaExiste) return;
          var fechaOcurrencia = '';
          if(fechaBaseI) fechaOcurrencia = formatFechaISO(new Date(fechaBaseI.getFullYear(), i, fechaBaseI.getDate()));
          DATA.ingresos.push({id:uid('ing'), mes:m, fecha:fechaOcurrencia, tipo:tipo, monto:monto, recurrente:true, autor:currentAutor(), monedaOrig:_monedaValI});
          creadosI++;
        });
        toast(creadosI>1 ? 'Ingreso agregado y repetido en '+(creadosI-1)+' mes(es) más' : 'Ingreso agregado');
      } else if(!ingFecha){
        toast('Para repetir de forma semanal, quincenal o cada N días, completá la Fecha.');
        return;
      } else {
        var intervaloI = freq==='semanal' ? 7 : freq==='quincenal' ? 15 : Math.max(1, parseInt(document.getElementById('ingRepeatDias').value,10) || 1);
        var yearNumI = parseInt(STORE.activeEjercicio, 10);
        var finEjercicioI = new Date(yearNumI, 11, 31);
        var cursorI = parseFechaLocal(ingFecha);
        if(!cursorI){ toast('Fecha inválida.'); return; }
        var salvaguardaI = 0;
        while(cursorI.getTime() <= finEjercicioI.getTime() && salvaguardaI < 500){
          salvaguardaI++;
          var fechaIsoI = formatFechaISO(cursorI);
          var mesOcurrenciaI = MESES[cursorI.getMonth()];
          var yaExisteI = DATA.ingresos.some(function(x){ return x.fecha===fechaIsoI && x.tipo===tipo; });
          if(!yaExisteI){
            DATA.ingresos.push({id:uid('ing'), mes:mesOcurrenciaI, fecha:fechaIsoI, tipo:tipo, monto:monto, recurrente:true, recurrenciaFreq:freq, autor:currentAutor(), monedaOrig:_monedaValI});
            creadosI++;
          }
          cursorI = new Date(cursorI.getFullYear(), cursorI.getMonth(), cursorI.getDate()+intervaloI);
        }
        toast(creadosI>1 ? 'Ingreso agregado y repetido '+(creadosI-1)+' vez(es) más' : 'Ingreso agregado');
      }
    } else {
      DATA.ingresos.push({id:uid('ing'), mes:mes, fecha:ingFecha, tipo:tipo, monto:monto, autor:currentAutor(), monedaOrig:_monedaValI});
      toast('Ingreso agregado');
    }
  }
  saveData(); renderAll();
  flashEntry('ingresos', _antesI, _editadoI, fd.get('mes'));
  document.getElementById('ingMonto').value = '';
  document.getElementById('ingFecha').value = '';
  document.getElementById('ingRepeat').checked = false;
  document.getElementById('ingRepeatOptions').style.display = 'none';
  document.getElementById('ingRepeatDias').style.display = 'none';
  if(__ingMoneda) __ingMoneda.reset();
  hideMoneyPreview('ingMontoPreview');
});

/* Mostrar/ocultar las opciones de frecuencia según el checkbox (Ingresos) */
(function(){
  var chk = document.getElementById('ingRepeat');
  var opts = document.getElementById('ingRepeatOptions');
  var freqSel = document.getElementById('ingRepeatFreq');
  var diasInput = document.getElementById('ingRepeatDias');
  if(!chk || !opts || !freqSel || !diasInput) return;
  function sync(){
    opts.style.display = chk.checked ? '' : 'none';
    diasInput.style.display = (chk.checked && freqSel.value==='personalizado') ? '' : 'none';
  }
  chk.addEventListener('change', sync);
  freqSel.addEventListener('change', sync);
  sync();
})();

document.getElementById('formGasto').addEventListener('submit', async function(e){
  e.preventDefault();
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés cargar gastos.'); return; }
  var fd = new FormData(e.target);
  var monto = parseMoneyValue(fd.get('monto'));
  if(isNaN(monto)) return;
  var cat = fd.get('cat');
  if(cat==='__new__') return;
  var gasFechaVal = fd.get('fecha') || '';
  // Gasto nuevo sin fecha: se pone sola la de hoy (el día en que se carga).
  // Si se eligió otro mes, se usa el mismo día dentro de ese mes (o su último día).
  if(!gasFechaVal && !editingId.gastos) gasFechaVal = fechaAutoParaMes(fd.get('mes'));
  var _antes = new Set(DATA.gastos.map(function(x){return x.id;}));
  var _editado = editingId.gastos;
  var _tags = parseTags(fd.get('etiquetas'));
  var _splitVal = window.__gasSplit ? window.__gasSplit.readForSave() : undefined;
  var _monedaVal = __gasMoneda ? __gasMoneda.readForSave() : undefined;
  if(editingId.gastos){
    var item = DATA.gastos.filter(function(x){return x.id===editingId.gastos;})[0];
    if(item){
      var _esCuotaItem = !!item.cuotaGrupoId;
      var _sig = (item.recurrente || _esCuotaItem) ? gastosSiguientes(item) : [];
      var _alc = false;
      if(_sig.length){
        _alc = _esCuotaItem
          ? await askConfirm({title:'Editar cuota', paragraphs:['Esta compra tiene '+_sig.length+' cuota(s) más adelante. El monto de cada cuota no se puede editar en bloque (quedó fijado al cargar la compra); se puede aplicar tipo, categoría y descripción a las siguientes.'], altLabel:'Esta y las siguientes ('+(_sig.length+1)+')', confirmLabel:'Solo esta', level:'neutral'})
          : await askConfirm({title:'Editar gasto recurrente', paragraphs:['Podés aplicar tipo, categoría, descripción y monto a los '+_sig.length+' siguientes. La fecha y el mes de cada uno no cambian.'], altLabel:'Este y los siguientes ('+(_sig.length+1)+')', confirmLabel:'Solo este', level:'neutral'});
        if(!_alc) return;
      }
      var _montoFinal = (_esCuotaItem && _alc==='alt') ? item.monto : monto; // en cuotas, "y las siguientes" no toca el monto
      item.mes=fd.get('mes'); item.fecha=gasFechaVal; item.tipo=fd.get('tipo'); item.cat=cat; item.desc=fd.get('desc')||''; item.monto=_montoFinal; item.autor=currentAutor(); setTags(item,_tags);
      if(_splitVal!==undefined) item.split = _splitVal;
      if(_monedaVal!==undefined) item.monedaOrig = _monedaVal; else delete item.monedaOrig;
      if(_alc==='alt') _sig.forEach(function(g){ g.tipo=item.tipo; g.cat=cat; g.desc=item.desc; if(!_esCuotaItem) g.monto=monto; g.autor=currentAutor(); setTags(g,_tags); });
    }
    editingId.gastos = null;
    setFormEditMode('gastos', false);
    toast('Gasto actualizado');
  } else {
    var mes = fd.get('mes');
    var tipo = fd.get('tipo');
    var desc = fd.get('desc')||'';
    var repetir = fd.get('repetir') === 'on';
    var esCuotas = document.getElementById('gasCuotas').checked;
    if(esCuotas){
      var nCuotas = Math.max(2, parseInt(document.getElementById('gasCuotasN').value,10) || 2);
      var montoBase = Math.round((monto/nCuotas)*100)/100;
      var cuotaGrupoId = uid('cuo');
      var startIdx = MESES.indexOf(mes);
      var fechaBaseCuo = gasFechaVal ? parseFechaLocal(gasFechaVal) : null;
      var acumuladoCuo = 0, creadasCuo = 0;
      for(var ci=0; ci<nCuotas; ci++){
        var mi = startIdx + ci;
        if(mi >= MESES.length) break; // se corta al fin del ejercicio; el resto queda para el año que viene
        var montoCuota = (ci===nCuotas-1) ? Math.round((monto-acumuladoCuo)*100)/100 : montoBase;
        if(ci < nCuotas-1) acumuladoCuo += montoBase;
        var fechaCuo = '';
        if(fechaBaseCuo) fechaCuo = formatFechaISO(new Date(fechaBaseCuo.getFullYear(), mi, fechaBaseCuo.getDate()));
        DATA.gastos.push({
          id:uid('gas'), mes:MESES[mi], fecha:fechaCuo, tipo:tipo, cat:cat, desc:desc, monto:montoCuota,
          cuotaGrupoId:cuotaGrupoId, cuotaNum:ci+1, cuotaTotal:nCuotas, cuotaMontoTotal:monto,
          autor:currentAutor(), split:_splitVal,
          monedaOrigTotal: ci===0 ? _monedaVal : undefined // la moneda original es de la compra completa, no de cada cuota
        });
        creadasCuo++;
      }
      var fueraCuo = nCuotas - creadasCuo;
      toast(fueraCuo>0 ? 'Compra en '+nCuotas+' cuotas cargada ('+fueraCuo+' quedan para el próximo ejercicio)' : 'Compra en '+nCuotas+' cuotas cargada');
    } else if(repetir){
      var freq = document.getElementById('gasRepeatFreq').value || 'mensual';
      var creados = 0;
      if(freq === 'mensual'){
        // Comportamiento clásico: un registro por mes hasta fin de año, conservando
        // el mismo día del mes en cada ocurrencia si se cargó una fecha.
        var startIdx = MESES.indexOf(mes);
        var fechaBase = gasFechaVal ? parseFechaLocal(gasFechaVal) : null;
        MESES.forEach(function(m, i){
          if(i < startIdx) return; // no tocar meses anteriores al elegido
          var yaExiste = DATA.gastos.some(function(x){
            return x.mes===m && x.tipo===tipo && x.cat===cat && (x.desc||'')===desc;
          });
          if(yaExiste) return; // evitar duplicar si ya había un gasto igual cargado ese mes
          var fechaOcurrencia = '';
          if(fechaBase) fechaOcurrencia = formatFechaISO(new Date(fechaBase.getFullYear(), i, fechaBase.getDate()));
          DATA.gastos.push({id:uid('gas'), mes:m, fecha:fechaOcurrencia, tipo:tipo, cat:cat, desc:desc, monto:monto, recurrente:true, autor:currentAutor(), split:_splitVal, monedaOrig:_monedaVal});
          creados++;
        });
        toast(creados>1 ? 'Gasto agregado y repetido en '+(creados-1)+' mes(es) más' : 'Gasto agregado');
      } else if(!gasFechaVal){
        toast('Para repetir de forma semanal, quincenal o cada N días, completá la Fecha.');
        return;
      } else {
        var intervalo = freq==='semanal' ? 7 : freq==='quincenal' ? 15 : Math.max(1, parseInt(document.getElementById('gasRepeatDias').value,10) || 1);
        var yearNum = parseInt(STORE.activeEjercicio, 10);
        var finEjercicio = new Date(yearNum, 11, 31);
        var cursor = parseFechaLocal(gasFechaVal);
        if(!cursor){ toast('Fecha inválida.'); return; }
        var salvaguarda = 0;
        while(cursor.getTime() <= finEjercicio.getTime() && salvaguarda < 500){
          salvaguarda++;
          var fechaIso = formatFechaISO(cursor);
          var mesOcurrencia = MESES[cursor.getMonth()];
          var yaExiste = DATA.gastos.some(function(x){
            return x.fecha===fechaIso && x.tipo===tipo && x.cat===cat && (x.desc||'')===desc;
          });
          if(!yaExiste){
            DATA.gastos.push({id:uid('gas'), mes:mesOcurrencia, fecha:fechaIso, tipo:tipo, cat:cat, desc:desc, monto:monto, recurrente:true, recurrenciaFreq:freq, autor:currentAutor(), split:_splitVal, monedaOrig:_monedaVal});
            creados++;
          }
          cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()+intervalo);
        }
        toast(creados>1 ? 'Gasto agregado y repetido '+(creados-1)+' vez(es) más' : 'Gasto agregado');
      }
    } else {
      DATA.gastos.push({id:uid('gas'), mes:mes, fecha:gasFechaVal, tipo:tipo, cat:cat, desc:desc, monto:monto, autor:currentAutor(), split:_splitVal, monedaOrig:_monedaVal});
      toast('Gasto agregado');
    }
  }
  if(!_editado && _tags.length) DATA.gastos.forEach(function(g){ if(!_antes.has(g.id)) g.etiquetas = _tags.slice(); });
  saveData(); updateDescDatalist(); renderAll();
  flashEntry('gastos', _antes, _editado, fd.get('mes'));
  try{ budgetAlert(fd.get('tipo'), cat, fd.get('mes')); }catch(_e){}
  if(window.innerWidth<=860 && window.setGasFormOpen) window.setGasFormOpen(false);
  document.getElementById('gasDesc').value='';
  document.getElementById('gasEtiquetas').value=''; renderTagSug();
  document.getElementById('gasMonto').value='';
  document.getElementById('gasFecha').value='';
  document.getElementById('gasRepeat').checked = false;
  document.getElementById('gasRepeatOptions').style.display = 'none';
  document.getElementById('gasRepeatDias').style.display = 'none';
  document.getElementById('gasCuotas').checked = false;
  if(window.__syncGasCuotas) window.__syncGasCuotas();
  if(window.__gasSplit) window.__gasSplit.reset();
  if(__gasMoneda) __gasMoneda.reset();
  var gm2 = document.getElementById('gasMore');
  if(gm2) gm2.open = false; // vuelve al paso 1 del wizard mobile
  hideMoneyPreview('gasMontoPreview');
});

/* Mostrar/ocultar las opciones de frecuencia según el checkbox y el select */
(function(){
  var chk = document.getElementById('gasRepeat');
  var opts = document.getElementById('gasRepeatOptions');
  var freqSel = document.getElementById('gasRepeatFreq');
  var diasInput = document.getElementById('gasRepeatDias');
  function sync(){
    opts.style.display = chk.checked ? '' : 'none';
    diasInput.style.display = (chk.checked && freqSel.value==='personalizado') ? '' : 'none';
    var chkCuotas = document.getElementById('gasCuotas');
    if(chk.checked && chkCuotas && chkCuotas.checked){ chkCuotas.checked = false; if(window.__syncGasCuotas) window.__syncGasCuotas(); }
  }
  chk.addEventListener('change', sync);
  freqSel.addEventListener('change', sync);
  sync();
})();

/* Cuotas de tarjeta de crédito: toggle, exclusión mutua con "Repetir",
   y preview en vivo de "N cuotas de $X" con ajuste de redondeo en la última. */
(function(){
  var chkCuotas = document.getElementById('gasCuotas');
  var chkRepeat = document.getElementById('gasRepeat');
  var opts = document.getElementById('gasCuotasOptions');
  var nInput = document.getElementById('gasCuotasN');
  var montoInput = document.getElementById('gasMonto');
  var montoLabel = document.getElementById('gasMontoLabel');
  var preview = document.getElementById('gasCuotaPreview');
  var hint = document.getElementById('gasCuotaHint');
  var mesSel = document.getElementById('gasMes');

  function montosCuotas(total, n){
    // Reparte el total en n cuotas, ajustando la diferencia de redondeo en la última.
    var base = Math.round((total/n)*100)/100;
    var montos = [];
    for(var i=0;i<n-1;i++) montos.push(base);
    var acumulado = base*(n-1);
    montos.push(Math.round((total-acumulado)*100)/100);
    return montos;
  }

  function sync(){
    var activo = chkCuotas.checked;
    opts.style.display = activo ? '' : 'none';
    montoLabel.textContent = activo ? 'Monto total de la compra' : 'Monto';
    if(activo && chkRepeat.checked){ chkRepeat.checked = false; chkRepeat.dispatchEvent(new Event('change')); }
    actualizarPreview();
  }
  function actualizarPreview(){
    if(!chkCuotas.checked){ preview.textContent=''; hint.style.display='none'; return; }
    var total = parseMoneyValue(montoInput.value);
    var n = Math.max(2, parseInt(nInput.value,10) || 2);
    if(isNaN(total) || total<=0){ preview.textContent=''; hint.style.display='none'; return; }
    var montos = montosCuotas(total, n);
    preview.textContent = n+' cuotas de '+money(montos[0])+(montos[n-1]!==montos[0] ? ' (última '+money(montos[n-1])+')' : '');
    var startIdx = MESES.indexOf(mesSel.value);
    var restantesEnEjercicio = MESES.length - startIdx;
    if(n > restantesEnEjercicio){
      var fuera = n - restantesEnEjercicio;
      hint.style.display = '';
      hint.textContent = 'Ojo: '+fuera+' cuota(s) caen después de diciembre — vas a tener que cargarlas vos cuando abras el próximo ejercicio.';
    } else {
      hint.style.display = 'none';
    }
  }
  chkCuotas.addEventListener('change', sync);
  nInput.addEventListener('input', actualizarPreview);
  montoInput.addEventListener('input', actualizarPreview);
  mesSel.addEventListener('change', actualizarPreview);
  sync();
  window.__syncGasCuotas = sync; // para resetear desde el submit handler
})();

/* ===== Moneda original (referencia): para gastos/ingresos hechos en otra moneda.
   El monto en pesos sigue siendo el que manda para todos los totales, KPIs, gráficos,
   presupuestos y liquidación — esto solo guarda el monto y la moneda real como recordatorio,
   y ayuda a hacer la conversión al cargar. ===== */
var MONEDAS_EXTRA = [
  {c:'USD', n:'Dólar estadounidense'},
  {c:'EUR', n:'Euro'},
  {c:'GBP', n:'Libra esterlina'},
  {c:'BRL', n:'Real brasileño'},
  {c:'UYU', n:'Peso uruguayo'},
  {c:'CLP', n:'Peso chileno'},
  {c:'PYG', n:'Guaraní paraguayo'},
  {c:'BOB', n:'Boliviano'},
  {c:'PEN', n:'Sol peruano'},
  {c:'COP', n:'Peso colombiano'},
  {c:'MXN', n:'Peso mexicano'}
];
function monedaLabel(c){ var m = MONEDAS_EXTRA.filter(function(x){return x.c===c;})[0]; return m ? m.c : c; }
function fmtMonedaOrig(mo){
  if(!mo || !mo.moneda || !mo.monto) return '';
  var n = (+mo.monto).toLocaleString('es-AR', {minimumFractionDigits:0, maximumFractionDigits:2});
  return mo.moneda+' '+n;
}
function setupMonedaWidget(prefix, montoFieldId){
  var chk = document.getElementById(prefix+'MonedaOn');
  var opts = document.getElementById(prefix+'MonedaOptions');
  var sel = document.getElementById(prefix+'MonedaSel');
  var montoExtInp = document.getElementById(prefix+'MonedaMonto');
  var tcInp = document.getElementById(prefix+'MonedaTC');
  var aplicarBtn = document.getElementById(prefix+'MonedaAplicar');
  var hint = document.getElementById(prefix+'MonedaHint');
  var montoPrincipal = document.getElementById(montoFieldId);
  if(!chk || !opts || !sel || !montoExtInp || !tcInp || !aplicarBtn || !hint || !montoPrincipal) return null;

  sel.innerHTML = MONEDAS_EXTRA.map(function(m){ return '<option value="'+m.c+'">'+m.c+' — '+escapeHtml(m.n)+'</option>'; }).join('');

  function actualizarHint(){
    var monto = parseMoneyValue(montoExtInp.value);
    var tc = parseMoneyValue(tcInp.value);
    if(isNaN(monto) || isNaN(tc) || monto<=0 || tc<=0){ hint.textContent = ''; return; }
    hint.textContent = '≈ '+money(Math.round(monto*tc*100)/100)+' al tipo de cambio cargado.';
  }
  function sync(){
    opts.style.display = chk.checked ? '' : 'none';
    if(!chk.checked) hint.textContent = '';
  }
  chk.addEventListener('change', sync);
  montoExtInp.addEventListener('input', actualizarHint);
  tcInp.addEventListener('input', actualizarHint);
  aplicarBtn.addEventListener('click', function(){
    var monto = parseMoneyValue(montoExtInp.value);
    var tc = parseMoneyValue(tcInp.value);
    if(isNaN(monto) || monto<=0){ toast('Cargá el monto en la moneda original.'); return; }
    if(isNaN(tc) || tc<=0){ toast('Cargá el tipo de cambio usado.'); return; }
    setMoneyInputValue(montoPrincipal, Math.round(monto*tc*100)/100);
    montoPrincipal.dispatchEvent(new Event('input', {bubbles:true}));
    toast('Monto completado');
  });
  sync();

  return {
    reset: function(){
      chk.checked = false; sel.value = MONEDAS_EXTRA[0].c;
      montoExtInp.value = ''; tcInp.value = ''; hint.textContent = '';
      sync();
    },
    populateFromItem: function(item){
      var mo = item.monedaOrig;
      if(mo && mo.moneda){
        chk.checked = true; sel.value = mo.moneda;
        setMoneyInputValue(montoExtInp, mo.monto||'');
        if(mo.tc) setMoneyInputValue(tcInp, mo.tc);
      } else {
        chk.checked = false;
      }
      sync(); actualizarHint();
    },
    readForSave: function(){
      if(!chk.checked) return undefined;
      var monto = parseMoneyValue(montoExtInp.value);
      if(isNaN(monto) || monto<=0) return undefined;
      var tc = parseMoneyValue(tcInp.value);
      return {moneda: sel.value, monto: monto, tc: (!isNaN(tc) && tc>0) ? tc : undefined};
    }
  };
}
var __gasMoneda = setupMonedaWidget('gas', 'gasMonto');
var __ingMoneda = setupMonedaWidget('ing', 'ingMonto');

/* ===== Reparto de gastos entre los miembros de un libro compartido ===== */
// window.__gastosMiembros lo completa el módulo de cuenta/Firebase (más abajo en el archivo)
// cada vez que cambia la lista de miembros del libro activo.
function gastosMiembrosUsernames(){
  var m = window.__gastosMiembros || {};
  var vistos = {}, out = [];
  Object.keys(m).forEach(function(uidM){
    var u = m[uidM] && m[uidM].username;
    if(!u || vistos[u]) return;
    vistos[u] = 1; out.push(u);
  });
  return out;
}
function esLibroCompartido(){ return gastosMiembrosUsernames().length >= 2; }
var __lastMiembrosUsernamesJson = null;
// Llamado por el módulo de cuenta/Firebase cada vez que carga o cambia la lista de miembros
// del libro activo (alguien se une, sale, o cambia de rol).
window.__gastosOnMiembros = function(miembros){
  window.__gastosMiembros = miembros || {};
  var usernames = gastosMiembrosUsernames();
  var json = JSON.stringify(usernames.slice().sort());
  if(json === __lastMiembrosUsernamesJson) return; // no cambió realmente la lista, no tocar nada
  __lastMiembrosUsernamesJson = json;
  var compartido = usernames.length >= 2;
  if(window.__gasSplit){
    window.__gasSplit.setVisible(compartido);
    if(compartido) window.__gasSplit.refreshMiembros();
  }
  var so = document.getElementById('shareOverlay');
  if(so && so.classList.contains('open')) renderLiquidacion();
};

(function(){
  var wrap = document.getElementById('gasSplitWrap');
  if(!wrap) return;
  var modoSel = document.getElementById('gasSplitModo');
  var pagadorSel = document.getElementById('gasSplitPagador');
  var partesBox = document.getElementById('gasSplitPartes');
  var hint = document.getElementById('gasSplitHint');
  var montoInput = document.getElementById('gasMonto');

  function poblarSelects(){
    var miembros = gastosMiembrosUsernames();
    var prevPagador = pagadorSel.value;
    pagadorSel.innerHTML = miembros.map(function(u){
      return '<option value="'+escapeHtml(u)+'">'+escapeHtml(u)+(u===currentAutor()?' (vos)':'')+'</option>';
    }).join('');
    if(miembros.indexOf(prevPagador)!==-1) pagadorSel.value = prevPagador;
    else if(miembros.indexOf(currentAutor())!==-1) pagadorSel.value = currentAutor();
  }

  function sumaPartes(){
    var s = 0;
    partesBox.querySelectorAll('.gasSplitParteInput').forEach(function(inp){
      var v = parseMoneyValue(inp.value);
      if(!isNaN(v)) s += v;
    });
    return Math.round(s*100)/100;
  }

  function actualizarHintPartes(){
    if(modoSel.value !== 'personalizado'){ return; }
    var total = parseMoneyValue(montoInput.value);
    var asignado = sumaPartes();
    if(isNaN(total)){ hint.textContent = ''; return; }
    var falta = Math.round((total-asignado)*100)/100;
    if(Math.abs(falta) < 0.01){ hint.textContent = 'Asignado '+money(asignado)+' — cierra con el total.'; hint.style.color = 'var(--ingreso)'; }
    else { hint.textContent = falta>0 ? 'Falta asignar '+money(falta)+'.' : 'Te pasaste por '+money(-falta)+'.'; hint.style.color = 'var(--neg)'; }
  }

  function construirPartes(valoresPrevios){
    var miembros = gastosMiembrosUsernames();
    partesBox.innerHTML = miembros.map(function(u){
      return '<div class="split-parte-row"><span>'+escapeHtml(u)+'</span><input type="text" inputmode="decimal" class="money-input gasSplitParteInput" data-user="'+escapeHtml(u)+'" placeholder="0"></div>';
    }).join('');
    if(valoresPrevios){
      partesBox.querySelectorAll('.gasSplitParteInput').forEach(function(inp){
        var u = inp.getAttribute('data-user');
        if(valoresPrevios[u]!==undefined) setMoneyInputValue(inp, valoresPrevios[u]);
      });
    }
    partesBox.querySelectorAll('.gasSplitParteInput').forEach(function(inp){
      inp.addEventListener('input', actualizarHintPartes);
    });
    actualizarHintPartes();
  }

  function sync(){
    if(modoSel.value === 'personalizado'){
      partesBox.style.display = '';
      construirPartes();
    } else {
      partesBox.style.display = 'none';
      hint.style.color = 'var(--text-faint)';
      hint.textContent = modoSel.value==='personal' ? 'Este gasto no se va a contar en la liquidación.' : '';
    }
  }

  modoSel.addEventListener('change', sync);
  montoInput.addEventListener('input', actualizarHintPartes);

  window.__gasSplit = {
    refreshMiembros: function(){ poblarSelects(); if(modoSel.value==='personalizado') construirPartes(); },
    setVisible: function(v){ wrap.style.display = v ? '' : 'none'; },
    reset: function(){ modoSel.value = 'igual'; poblarSelects(); sync(); },
    populateFromItem: function(item){
      var sp = item.split;
      poblarSelects();
      modoSel.value = (sp && sp.modo) || 'igual';
      var pagador = (sp && sp.pagador) || item.autor;
      if(pagador && gastosMiembrosUsernames().indexOf(pagador)!==-1) pagadorSel.value = pagador;
      if(modoSel.value==='personalizado'){
        partesBox.style.display = '';
        construirPartes(sp && sp.partes);
      } else {
        partesBox.style.display = 'none';
        hint.style.color = 'var(--text-faint)';
        hint.textContent = modoSel.value==='personal' ? 'Este gasto no se va a contar en la liquidación.' : '';
      }
    },
    readForSave: function(){
      if(!esLibroCompartido()) return undefined;
      var modo = modoSel.value;
      var pagador = pagadorSel.value || currentAutor();
      if(modo === 'personalizado'){
        var partes = {};
        partesBox.querySelectorAll('.gasSplitParteInput').forEach(function(inp){
          var v = parseMoneyValue(inp.value);
          partes[inp.getAttribute('data-user')] = isNaN(v) ? 0 : v;
        });
        return {modo:'personalizado', pagador:pagador, partes:partes};
      }
      if(modo === 'personal') return {modo:'personal', pagador:pagador};
      return {modo:'igual', pagador:pagador};
    }
  };

  wrap.style.display = esLibroCompartido() ? '' : 'none';
  poblarSelects();
  sync();
})();

/* ===== Liquidación: cuánto le debe cada miembro a cada otro ===== */
function calcularLiquidacion(){
  var miembros = gastosMiembrosUsernames();
  if(miembros.length < 2) return null;
  var balances = {}; miembros.forEach(function(u){ balances[u] = 0; });
  var sinAsignar = 0;
  DATA.gastos.forEach(function(g){
    var sp = g.split;
    if(sp && sp.modo === 'personal') return;
    var monto = +g.monto || 0;
    if(!monto) return;
    var pagador = (sp && sp.pagador) || g.autor;
    if(!pagador || miembros.indexOf(pagador) === -1){ sinAsignar++; return; }
    var partes;
    if(sp && sp.modo === 'personalizado' && sp.partes){
      partes = sp.partes;
    } else {
      partes = {};
      var cada = Math.round((monto/miembros.length)*100)/100;
      var acumulado = 0;
      miembros.forEach(function(u, i){
        if(i === miembros.length-1) partes[u] = Math.round((monto-acumulado)*100)/100;
        else { partes[u] = cada; acumulado += cada; }
      });
    }
    balances[pagador] = (balances[pagador]||0) + monto;
    Object.keys(partes).forEach(function(u){
      if(balances[u]===undefined) balances[u] = 0;
      balances[u] -= (+partes[u] || 0);
    });
  });
  return {balances: balances, sinAsignar: sinAsignar};
}
function simplificarDeudas(balances){
  var deudores = [], acreedores = [];
  Object.keys(balances).forEach(function(u){
    var v = Math.round(balances[u]*100)/100;
    if(v < -0.005) deudores.push({u:u, v:-v});
    else if(v > 0.005) acreedores.push({u:u, v:v});
  });
  deudores.sort(function(a,b){return b.v-a.v;});
  acreedores.sort(function(a,b){return b.v-a.v;});
  var movimientos = [], i=0, j=0;
  while(i<deudores.length && j<acreedores.length){
    var pago = Math.round(Math.min(deudores[i].v, acreedores[j].v)*100)/100;
    if(pago > 0.005) movimientos.push({de:deudores[i].u, a:acreedores[j].u, monto:pago});
    deudores[i].v -= pago; acreedores[j].v -= pago;
    if(deudores[i].v <= 0.005) i++;
    if(acreedores[j].v <= 0.005) j++;
  }
  return movimientos;
}
var ICON_LIQ_ARROW = '<svg class="icon liq-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
function renderLiquidacion(){
  var box = document.getElementById('shareLiqBox');
  var section = document.getElementById('shareLiqSection');
  if(!box || !section) return;
  var res = calcularLiquidacion();
  if(!res){ section.style.display = 'none'; return; }
  section.style.display = 'block';
  var movimientos = simplificarDeudas(res.balances);
  var html = '';
  if(!movimientos.length){
    html += '<div class="liq-empty">Todo está en cero — nadie le debe nada a nadie.</div>';
  } else {
    html += movimientos.map(function(m){
      return '<div class="liq-move-row"><strong>'+escapeHtml(m.de)+'</strong>'+ICON_LIQ_ARROW+'<span>'+escapeHtml(m.a)+'</span><span class="liq-monto">'+money(m.monto)+'</span></div>';
    }).join('');
  }
  html += Object.keys(res.balances).map(function(u){
    var v = Math.round(res.balances[u]*100)/100;
    var cls = v>0.005?'pos':(v<-0.005?'neg':'zero');
    var txt = v>0.005 ? 'le deben '+money(v) : (v<-0.005 ? 'debe '+money(-v) : 'está al día');
    return '<div class="liq-balance-row"><span>'+escapeHtml(u)+'</span><span class="liq-pill '+cls+'">'+txt+'</span></div>';
  }).join('');
  if(res.sinAsignar){
    html += '<p class="liq-note">'+res.sinAsignar+' gasto(s) sin autor asignado no se pudieron incluir en el cálculo.</p>';
  }
  html += '<p class="liq-note">Suma todos los gastos del ejercicio activo ('+STORE.activeEjercicio+'). Un gasto marcado "Personal" en Más opciones no entra acá.</p>';
  box.innerHTML = html;
}

var usdCant = document.getElementById('usdCant');
var usdValor = document.getElementById('usdValor');
var usdTotal = document.getElementById('usdTotal');
function autoCalcUsd(){
  var c = parseMoneyValue(usdCant.value), v = parseMoneyValue(usdValor.value);
  if(!isNaN(c) && !isNaN(v) && v!==0){
    setMoneyInputValue(usdTotal, c/v);
  }
}
usdCant.addEventListener('input', autoCalcUsd);
usdValor.addEventListener('input', autoCalcUsd);

document.getElementById('formDolar').addEventListener('submit', function(e){
  e.preventDefault();
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés cargar compras de dólar.'); return; }
  var fd = new FormData(e.target);
  var cantRaw = fd.get('cant'), valorRaw = fd.get('valor');
  var cant = cantRaw==='' ? null : parseMoneyValue(cantRaw);
  var valor = valorRaw==='' ? null : parseMoneyValue(valorRaw);
  var total = parseMoneyValue(fd.get('total'));
  if(isNaN(total)){
    if(cant!==null && valor){ total = cant/valor; } else { return; }
  }
  if(editingId.dolar){
    var item = DATA.dolar.filter(function(x){return x.id===editingId.dolar;})[0];
    if(item){ item.mes=fd.get('mes'); item.cant=cant; item.valor=valor; item.total=total; item.autor=currentAutor(); }
    editingId.dolar = null;
    setFormEditMode('dolar', false);
    toast('Compra actualizada');
  } else {
    DATA.dolar.push({id:uid('usd'), mes:fd.get('mes'), cant:cant, valor:valor, total:total, autor:currentAutor()});
    toast('Compra registrada');
  }
  saveData(); renderAll();
  document.getElementById('usdCant').value='';
  document.getElementById('usdValor').value='';
  document.getElementById('usdTotal').value='';
});


/* filters for gastos */
['filtMes','filtTipo','filtBusqueda'].forEach(function(id){
  document.getElementById(id).addEventListener('input', renderGastos);
  document.getElementById(id).addEventListener('change', renderGastos);
});
['filtIngMes','filtIngTipo'].forEach(function(id){
  document.getElementById(id).addEventListener('change', renderIngresos);
});
document.getElementById('filtUsdMes').addEventListener('change', renderDolar);
document.getElementById('toggleUsdEquiv').addEventListener('change', renderGraficos);
document.getElementById('toggleUsdFijoVar').addEventListener('change', renderGraficos);
document.getElementById('fijoVarChartMode').addEventListener('change', renderGraficos);
document.getElementById('toggleUsdDonut').addEventListener('change', renderGraficos);
document.getElementById('toggleUsdRestante').addEventListener('change', renderGraficos);
['hormigaMes','hormigaUmbral','hormigaMinOcurrencias'].forEach(function(id){
  document.getElementById(id).addEventListener('input', renderHormiga);
  document.getElementById(id).addEventListener('change', renderHormiga);
});
document.getElementById('presuChartMes').addEventListener('change', renderPresupuestoChart);
['input','change'].forEach(function(ev){
  document.getElementById('ahorroMeta').addEventListener(ev, renderAhorroChart);
});

/* ===================== EXPORTAR / IMPRIMIR RESUMEN ===================== */
/* ===================== EXPORTAR CSV (Resumen) ===================== */
function sortedCatsByTotal(cats, months, valuesFn){
  return cats.map(function(cat){
    var tot = months.reduce(function(s,m){ return s + valuesFn(m, cat); }, 0);
    return {cat:cat, tot:tot};
  }).sort(function(a,b){ return b.tot - a.tot; }).map(function(x){ return x.cat; });
}
function exportResumenCSV(){
  var months = MESES.map(computeMonth);
  var rows = [['Categoría'].concat(MESES).concat(['Total'])];

  function addRow(label, valuesFn){
    var vals = months.map(valuesFn);
    var tot = vals.reduce(function(a,b){return a+b;},0);
    rows.push([label].concat(vals).concat([tot]));
  }

  addRow('Total Ingresos', function(m){return m.totalIngresos;});
  if(months.some(function(m){return m.arrastre!==0;})) addRow('Saldo del mes anterior', function(m){return m.arrastre;});

  sortedCatsByTotal(catsFor('Fijo'), months, function(m,cat){return m.fijosPorCat[cat]||0;}).forEach(function(cat){
    addRow(cat, function(m){return m.fijosPorCat[cat]||0;});
  });
  addRow('Total Gastos Fijos', function(m){return m.totalFijos;});

  sortedCatsByTotal(catsFor('Variable'), months, function(m,cat){return m.variablesPorCat[cat]||0;}).forEach(function(cat){
    addRow(cat, function(m){return m.variablesPorCat[cat]||0;});
  });
  addRow('Total Gastos Variables', function(m){return m.totalVariables;});
  addRow('Gastos Totales', function(m){return m.totalGastos;});
  addRow('$ Gastados (pesos)', function(m){return m.pesosGastadosUsd;});
  addRow('USD Totales', function(m){return m.totalUsd;});
  addRow('Total Gastado', function(m){return m.totalGastado;});
  addRow('Total Restante', function(m){return m.totalRestante;});

  var csv = rows.map(function(r){
    return r.map(function(cell){
      var s = String(cell);
      if(s.indexOf(',')!==-1 || s.indexOf('"')!==-1 || s.indexOf('\n')!==-1){ s = '"'+s.replace(/"/g,'""')+'"'; }
      return s;
    }).join(',');
  }).join('\r\n');

  var blob = new Blob(['\uFEFF'+csv], {type:'text/csv;charset=utf-8;'});
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'resumen-'+String(STORE.activeEjercicio).replace(/[^a-z0-9-_]/gi,'_')+'.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 500);
  toast('CSV descargado');
}
document.getElementById('btnExportCsv').addEventListener('click', exportResumenCSV);

document.getElementById('btnPrintResumen').addEventListener('click', function(){
  var resumenBtn = document.querySelector('.nav-btn[data-tab="resumen"]');
  if(resumenBtn && !resumenBtn.classList.contains('active')) resumenBtn.click();
  var printHeader = document.getElementById('printHeader');
  var ahora = new Date();
  var fechaTxt = ahora.toLocaleDateString('es-AR', {day:'2-digit', month:'2-digit', year:'numeric'});
  var horaTxt = ahora.toLocaleTimeString('es-AR', {hour:'2-digit', minute:'2-digit'});
  printHeader.innerHTML =
    '<div class="print-title">Ejercicio '+escapeHtml(STORE.activeEjercicio)+'</div>'+
    '<div class="print-sub">Generado el '+fechaTxt+' a las '+horaTxt+'</div>';
  setTimeout(function(){ window.print(); }, 60);
});

/* ===================== PRESUPUESTOS POR CATEGORÍA ===================== */
/* Vive inline en la pestaña "Presupuestos" (antes era un modal aparte). */
function presuKey(tipo, cat){ return tipo+'|'+cat; }
/* Resumen arriba de Presupuestos: cuánto de los topes ya se usó este mes, en una mirada */
function renderPresuResumen(){
  var el = document.getElementById('presuResumen'); if(!el) return;
  var keys = Object.keys(DATA.presupuestos||{}).filter(function(k){ return +DATA.presupuestos[k]>0; });
  if(!keys.length){
    el.innerHTML = '<div class="pr-card pr-empty"><div><b>Todavía no pusiste topes.</b><br>Elegí las categorías que querés controlar y te avisamos cuando te acerques al límite.</div><button type="button" class="btn btn-accent-fijo" data-pr-edit>Poner topes</button></div>';
    return;
  }
  var mi = mvMesDefault(), mes = MESES[mi], m = computeMonth(mes);
  var p = null; try{ p = projectMonth(); }catch(_e){}
  var tot = 0, usado = 0, over = 0, riesgo = 0, cerca = 0;
  keys.forEach(function(k){
    var i = k.indexOf('|'), tipo = k.slice(0,i), cat = k.slice(i+1), tope = +DATA.presupuestos[k];
    var real = ((tipo==='Fijo'?m.fijosPorCat:m.variablesPorCat)||{})[cat] || 0;
    tot += tope; usado += Math.min(real, tope*3);
    if(real>tope) over++;
    else if(p && p.mes===mes && p.confiable && tipo==='Variable' && p.catProy[cat]>tope) riesgo++;
    else if(real>=tope*0.8) cerca++;
  });
  var pct = tot>0 ? Math.round(usado/tot*100) : 0;
  var col = over ? 'var(--neg)' : (riesgo||cerca) ? 'var(--fijo)' : 'var(--ingreso)';
  var partes = [];
  if(over) partes.push(over===1?'una ya se pasó':over+' ya se pasaron');
  if(riesgo) partes.push(riesgo===1?'otra va camino a pasarse':riesgo+' van camino a pasarse');
  if(cerca) partes.push(cerca===1?'una está cerca del tope':cerca+' están cerca del tope');
  var frase = partes.length ? partes.join(', ').replace(/^./,function(c){return c.toUpperCase();})+'.' : 'Todas vienen bien.';
  var p2 = p && p.mes===mes ? ' · faltan '+(p.dias-p.hoy)+' días' : '';
  el.innerHTML = '<div class="pr-card">'+
    '<div class="pr-ring" style="--p:'+Math.min(100,pct)+';--c:'+col+'" role="img" aria-label="'+pct+'% de tus topes usado"><span>'+pct+'%</span></div>'+
    '<div class="pr-txt"><div class="pr-title">Usaste '+money(usado)+' de '+money(tot)+'</div>'+
    '<div class="pr-sub">'+mes+p2+' · '+keys.length+' '+(keys.length===1?'categoría':'categorías')+' con tope. '+frase+'</div></div>'+
    '<button type="button" class="ghost-btn pr-edit" data-pr-edit>Editar topes</button></div>';
}
function renderPresupuestos(){
  try{ renderPresuResumen(); }catch(_e){ console.error(_e); }
  var fijoList = document.getElementById('presupuestosFijoList');
  if(!fijoList) return; // la vista puede no existir en versiones viejas cacheadas
  function listHtml(tipo){
    return catsFor(tipo).map(function(cat){
      var key = presuKey(tipo, cat);
      var val = DATA.presupuestos[key];
      return '<div class="presu-row">'+
        '<span class="presu-name">'+escapeHtml(cat)+'</span>'+
        '<input type="text" inputmode="decimal" class="money-input presu-input" data-key="'+escapeHtml(key)+'" placeholder="Sin tope" value="'+(val?fmt.format(val):'')+'">'+
      '</div>';
    }).join('');
  }
  fijoList.innerHTML = listHtml('Fijo');
  document.getElementById('presupuestosVariableList').innerHTML = listHtml('Variable');
  document.querySelectorAll('#view-presupuestos .presu-input').forEach(function(inp){
    attachMoneyInput(inp);
    inp.addEventListener('change', function(){
      var key = inp.getAttribute('data-key');
      var num = parseMoneyValue(inp.value);
      if(!inp.value.trim() || isNaN(num) || num<=0){
        delete DATA.presupuestos[key];
      } else {
        DATA.presupuestos[key] = num;
      }
      saveData();
      renderAll();
    });
  });
}

/* ===================== REGLAS: MODAL Y ENGANCHES ===================== */
var reglasOverlay = document.getElementById('reglasOverlay');
function fillReglaCats(){
  var tipo = document.getElementById('reglaTipo').value;
  var sel = document.getElementById('reglaCat');
  var prev = sel.value;
  var list = catsFor(tipo);
  sel.innerHTML = list.map(function(c){ return '<option value="'+escapeHtml(c)+'">'+escapeHtml(c)+'</option>'; }).join('');
  if(prev && list.indexOf(prev)!==-1) sel.value = prev;
}
function renderReglasModal(){
  fillReglaCats();
  var rs = getReglas().slice().sort(function(a,b){ return a.texto.localeCompare(b.texto,'es'); });
  document.getElementById('reglasList').innerHTML = rs.length ? rs.map(function(r){
    var label = '«'+r.texto+'» → '+r.cat+' ('+r.tipo+')';
    return '<div class="presu-row"><span class="presu-name" title="'+escapeHtml(label)+'">'+escapeHtml(label)+'</span>'+
      '<button type="button" class="ghost-btn regla-del" data-id="'+escapeHtml(r.id)+'" aria-label="Eliminar regla" title="Eliminar regla">✕</button></div>';
  }).join('') : '<div class="empty-state">Todavía no hay reglas.</div>';
}
function openReglasModal(){ renderReglasModal(); reglasOverlay.classList.add('open'); setTimeout(function(){ document.getElementById('reglaTexto').focus(); }, 50); }
function closeReglasModal(){ reglasOverlay.classList.remove('open'); }
document.getElementById('btnReglas').addEventListener('click', openReglasModal);

/* ===================== IMPORTAR EXTRACTO (CSV de banco o tarjeta) =====================
   Se lee en el navegador (el archivo no se sube a ningún lado). Propone las columnas, muestra una vista previa
   editable, marca los posibles duplicados contra lo ya cargado y recién al confirmar agrega los gastos.
   Antes de agregar se guarda una copia para poder "Deshacer". Solo entran los movimientos del año del ejercicio
   activo; las acreditaciones y pagos (importes de signo contrario) se omiten. Las Reglas de categorización se aplican solas. */
var IMP_MAX_BYTES = 3*1024*1024, IMP_MAX_FILAS = 600;
function impPad(n){ return String(n).padStart(2,'0'); }
function impDecode(buf){   // UTF-8 estricto; si falla, Windows-1252 (típico de los CSV de bancos argentinos)
  var txt;
  try{ txt = new TextDecoder('utf-8', {fatal:true}).decode(buf); }
  catch(e){ txt = new TextDecoder('windows-1252').decode(buf); }
  return txt.replace(/^\uFEFF/, '');
}
function impDetectDelim(text){   // elige el separador que aparece más seguido y con la misma cantidad en cada fila (las comas decimales no engañan)
  var cands = [';', ',', '\t', '|'], perLine = [], cur = {';':0, ',':0, '\t':0, '|':0}, inQ = false;
  for(var i=0; i<text.length && perLine.length<30; i++){
    var ch = text[i];
    if(ch==='"') inQ = !inQ;
    else if(!inQ){
      if(ch==='\n'){ perLine.push(cur); cur = {';':0, ',':0, '\t':0, '|':0}; }
      else if(cur[ch]!==undefined) cur[ch]++;
    }
  }
  perLine.push(cur);
  var best = ',', bestScore = 0;
  cands.forEach(function(c){
    var freq = {}, top = 0, topCount = 0;
    perLine.forEach(function(l){ if(l[c]>0){ freq[l[c]] = (freq[l[c]]||0)+1; } });
    Object.keys(freq).forEach(function(k){ var sc = freq[k]*(+k); if(sc>top){ top = sc; topCount = +k; } });
    if(top>bestScore){ bestScore = top; best = c; }
  });
  return best;
}
function impParseCSV(text){
  var delim = impDetectDelim(text), rows = [], row = [], cell = '', inQ = false;
  for(var i=0; i<text.length; i++){
    var ch = text[i];
    if(inQ){
      if(ch==='"'){ if(text[i+1]==='"'){ cell += '"'; i++; } else inQ = false; }
      else cell += ch;
    } else if(ch==='"' && cell===''){ inQ = true; }
    else if(ch===delim){ row.push(cell); cell = ''; }
    else if(ch==='\r'){ /* se ignora: el salto lo marca \n */ }
    else if(ch==='\n'){ row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if(cell!=='' || row.length){ row.push(cell); rows.push(row); }
  return rows.filter(function(r){ return r.some(function(c){ return String(c).trim()!==''; }); });
}
var IMP_MESES_TXT = {ene:1,jan:1,feb:2,mar:3,abr:4,apr:4,may:5,jun:6,jul:7,ago:8,aug:8,sep:9,set:9,oct:10,nov:11,dic:12,dec:12};
function impMkDate(y, m, d){
  if(m<1 || m>12 || d<1 || d>31) return null;
  var dt = new Date(y, m-1, d);
  if(dt.getMonth()!==m-1) return null;
  return y+'-'+impPad(m)+'-'+impPad(d);
}
function impParseDate(s){
  s = String(s==null ? '' : s).trim(); if(!s) return null;
  var m;
  if((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) return impMkDate(+m[1], +m[2], +m[3]);
  if((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/.exec(s))){
    var y = +m[3]; if(y<100) y += 2000;
    var a = +m[1], b = +m[2];
    if(b>12 && a<=12) return impMkDate(y, a, b);   // m/d/a (el 2º número no puede ser mes)
    return impMkDate(y, b, a);                      // d/m/a, lo normal en Argentina
  }
  if((m = /^(\d{1,2})[\s\-\/]+([A-Za-zÁÉÍÓÚáéíóú]{3,})\.?[\s\-\/,]+(\d{2,4})/.exec(s))){
    var mm = IMP_MESES_TXT[normalizeSearchText(m[2]).slice(0,3)], yy = +m[3]; if(yy<100) yy += 2000;
    return mm ? impMkDate(yy, mm, +m[1]) : null;
  }
  return null;
}
function impParseAmount(s){
  s = String(s==null ? '' : s).trim(); if(!s) return null;
  var neg = /-/.test(s) || /^\(.*\)$/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if(!s) return null;
  var hasDot = s.indexOf('.')!==-1, hasCom = s.indexOf(',')!==-1;
  if(hasDot && hasCom){
    if(s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g,'').replace(',', '.');   // 1.234,56
    else s = s.replace(/,/g,'');                                                              // 1,234.56
  } else if(hasCom){
    if(/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g,''); else s = s.replace(',', '.');
  } else if(hasDot){
    if(/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g,'');                                // 1.234 = mil doscientos treinta y cuatro
  }
  var v = parseFloat(s);
  if(!isFinite(v)) return null;
  return neg ? -v : v;
}
function impHeaderKind(h){
  var t = normalizeSearchText(h||'').trim(); if(!t) return null;
  if(/(debito|\bdebe\b|egreso|retiro|cargo|consumo|gasto)/.test(t)) return 'debito';
  if(/(credito|\bhaber\b|ingreso|deposito|abono|acreditacion)/.test(t)) return 'credito';
  if(/^(fecha|date|dia\b|f\.? ?(oper|mov|contab|compra|valor))/.test(t)) return 'fecha';
  if(/(importe|monto|amount|valor|pesos)/.test(t)) return 'monto';
  if(/(descrip|concepto|detalle|comercio|establec|movimiento|referencia|leyenda|nombre|merchant|payee|memo)/.test(t)) return 'desc';
  return null;
}
function impGuessDescCol(rows, start, used){
  var ncol = 0, best = -1, bestLen = 0;
  rows.slice(start, start+30).forEach(function(r){ ncol = Math.max(ncol, r.length); });
  for(var j=0; j<ncol; j++){
    if(used.indexOf(j)!==-1) continue;
    var n = 0, len = 0, nums = 0;
    rows.slice(start, start+30).forEach(function(r){ var c = String(r[j]==null?'':r[j]).trim(); if(!c) return; n++; len += c.length; if(impParseAmount(c)!==null && /^[\s$\d.,()\-+]+$/.test(c)) nums++; });
    if(!n || nums/n>0.5) continue;
    if(len/n > bestLen){ bestLen = len/n; best = j; }
  }
  return best;
}
function impDetectLayout(rows){
  var lim = Math.min(rows.length, 40), i;
  for(i=0; i<lim; i++){
    var map = {fecha:-1, desc:-1, monto:-1, debito:-1, credito:-1};
    rows[i].forEach(function(c, j){ var k = impHeaderKind(c); if(k && map[k]===-1) map[k] = j; });
    if(map.fecha!==-1 && (map.monto!==-1 || map.debito!==-1)){
      if(map.desc===-1) map.desc = impGuessDescCol(rows, i+1, [map.fecha, map.monto, map.debito, map.credito]);
      return {headerIdx:i, map:map};
    }
  }
  // Sin encabezado reconocible: se deduce por el contenido de las primeras filas
  var sample = rows.slice(0, 30), ncol = 0, map2 = {fecha:-1, desc:-1, monto:-1, debito:-1, credito:-1};
  sample.forEach(function(r){ ncol = Math.max(ncol, r.length); });
  for(var j=0; j<ncol; j++){
    var n = 0, dates = 0, nums = 0;
    sample.forEach(function(r){ var c = String(r[j]==null?'':r[j]).trim(); if(!c) return; n++; if(impParseDate(c)) dates++; else if(impParseAmount(c)!==null && /^[\s$\d.,()\-+]+$/.test(c)) nums++; });
    if(!n) continue;
    if(map2.fecha===-1 && dates/n>=0.7) map2.fecha = j;
    else if(map2.monto===-1 && nums/n>=0.7) map2.monto = j;
  }
  map2.desc = impGuessDescCol(rows, 0, [map2.fecha, map2.monto]);
  return {headerIdx:-1, map:map2};
}
function impDetectSign(rows, start, map){   // ¿los gastos vienen negativos o positivos? Gana el signo más frecuente
  if(map.monto===-1) return 'neg';
  var neg = 0, pos = 0;
  for(var i=start; i<rows.length; i++){
    var v = impParseAmount(rows[i][map.monto]); if(v===null || v===0) continue;
    if(v<0) neg++; else pos++;
  }
  if(!neg) return 'pos';
  if(!pos) return 'neg';
  return neg>=pos ? 'neg' : 'pos';
}
function impBuild(S){
  var year = +STORE.activeEjercicio, items = [], sk = {leidas:0, invalidas:0, otroAnio:0, creditos:0, truncadas:0}, map = S.map;
  for(var i=S.headerIdx+1; i<S.rows.length; i++){
    var r = S.rows[i]; sk.leidas++;
    var fecha = map.fecha>=0 ? impParseDate(r[map.fecha]) : null, gasto = null, esCredito = false;
    if(map.debito>=0){
      var d = impParseAmount(r[map.debito]), c = map.credito>=0 ? impParseAmount(r[map.credito]) : null;
      if(d!==null && d!==0) gasto = Math.abs(d); else if(c!==null && c!==0) esCredito = true;
    } else if(map.monto>=0){
      var v = impParseAmount(r[map.monto]);
      if(v!==null && v!==0){ var esGasto = S.sign==='neg' ? v<0 : v>0; if(esGasto) gasto = Math.abs(v); else esCredito = true; }
    }
    if(!fecha || (gasto===null && !esCredito)){ sk.invalidas++; continue; }
    if(+fecha.slice(0,4)!==year){ sk.otroAnio++; continue; }
    if(esCredito){ sk.creditos++; continue; }
    if(items.length>=IMP_MAX_FILAS){ sk.truncadas++; continue; }
    var desc = map.desc>=0 ? String(r[map.desc]==null?'':r[map.desc]).replace(/\s+/g,' ').trim().slice(0,80) : '';
    items.push({i:i, fecha:fecha, mes:MESES[+fecha.slice(5,7)-1], desc:desc, monto:Math.round(gasto*100)/100});
  }
  return {items:items, sk:sk};
}
// Marca como "posible duplicado" lo que ya está cargado: mismo monto y misma fecha (o, si el gasto cargado no tiene fecha,
// mismo mes y descripción parecida). Cada gasto existente se empareja una sola vez, así dos compras iguales el mismo día
// no se confunden entre sí pero reimportar el mismo archivo marca todo.
function impMarkDuplicates(items){
  var byMonto = {}, used = {};
  DATA.gastos.forEach(function(g){ var k = Math.round((+g.monto||0)*100); (byMonto[k] = byMonto[k] || []).push(g); });
  function similar(a, b){
    var x = normalizeSearchText(a||'').trim(), y = normalizeSearchText(b||'').trim();
    return !!x && !!y && (x.indexOf(y)!==-1 || y.indexOf(x)!==-1);
  }
  items.forEach(function(it){
    it.dup = null;
    var cands = (byMonto[Math.round(it.monto*100)] || []).filter(function(g){ return !used[g.id]; }), pick = null;
    var porFecha = cands.filter(function(g){ return g.fecha && g.fecha===it.fecha; });
    if(porFecha.length) pick = porFecha.filter(function(g){ return similar(g.desc, it.desc); })[0] || porFecha[0];
    else pick = cands.filter(function(g){ return !g.fecha && g.mes===it.mes && similar(g.desc, it.desc); })[0] || null;
    if(pick){ used[pick.id] = 1; it.dup = pick; }
  });
}
function impDefaultCatKey(){
  var v = catsFor('Variable'), f = catsFor('Fijo');
  var pref = v.filter(function(c){ return /^(otros?|varios?|sin categor|miscel|general)/i.test(c); })[0];
  if(pref) return 'Variable|'+pref;
  if(v.length) return 'Variable|'+v[0];
  if(f.length) return 'Fijo|'+f[0];
  return null;
}
function impOpen(fileName, rows){
  var lay = impDetectLayout(rows), prev = document.activeElement;
  var S = {rows:rows, headerIdx:lay.headerIdx, map:lay.map, sign:impDetectSign(rows, lay.headerIdx+1, lay.map), over:{}, tag:'', defCat:impDefaultCatKey(), items:[]};
  if(!S.defCat){ toast('Primero creá al menos una categoría de gastos.'); return; }
  var ov = document.createElement('div'); ov.className = 'account-overlay open';
  var box = document.createElement('div'); box.className = 'account-box import-box';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'impTitle');
  box.innerHTML =
    '<h3 id="impTitle">Importar extracto</h3><p class="reco-note imp-file"></p>'+
    '<div class="imp-controls">'+
      '<label>Fecha <select data-map="fecha"></select></label>'+
      '<label>Descripción <select data-map="desc"></select></label>'+
      '<label>Importe <select data-map="monto"></select></label>'+
      '<label>Débito <select data-map="debito"></select></label>'+
      '<label>Crédito <select data-map="credito"></select></label>'+
      '<label>Los gastos vienen como <select id="impSign"><option value="neg">Valores negativos</option><option value="pos">Valores positivos</option></select></label>'+
      '<label>Categoría por defecto <select id="impDefCat"></select></label>'+
      '<label>Etiqueta para todo (opcional) <input type="text" id="impTag" maxlength="60" placeholder="Ej.: extracto-octubre" autocomplete="off"></label>'+
    '</div>'+
    '<div class="imp-summary" role="status"></div><div class="imp-warn" role="alert"></div>'+
    '<div class="imp-scroll"><table class="imp-table"><thead><tr>'+
      '<th><input type="checkbox" id="impAll" aria-label="Marcar o desmarcar todas" checked></th><th>Fecha</th><th>Descripción</th><th>Categoría</th><th>Monto</th><th>Estado</th>'+
    '</tr></thead><tbody></tbody></table></div>'+
    '<p class="reco-note">Revisá las categorías antes de importar. Si algo sale mal, vas a tener "Deshacer" unos segundos y la copia de seguridad en el menú Datos.</p>'+
    '<div class="confirm-actions"><button type="button" class="ghost-btn" data-act="cancel">Cancelar</button><button type="button" class="btn" data-act="go" id="impGo">Importar</button></div>';
  ov.appendChild(box); document.body.appendChild(ov);
  box.querySelector('.imp-file').textContent = fileName;
  var maxCol = 0; rows.slice(0, 60).forEach(function(r){ maxCol = Math.max(maxCol, r.length); });
  var firstData = rows[S.headerIdx+1] || [];
  function colOpts(allowNone){
    var h = '<option value="-1">'+(allowNone ? 'No usar' : '—')+'</option>';
    for(var j=0; j<maxCol; j++){
      var lab = (S.headerIdx>=0 && rows[S.headerIdx][j]) ? String(rows[S.headerIdx][j]).trim() : '', ej = String(firstData[j]==null ? '' : firstData[j]).trim().slice(0,22);
      h += '<option value="'+j+'">'+(j+1)+'. '+escapeHtml((lab || 'Columna '+(j+1)).slice(0,28))+(ej ? ' — '+escapeHtml(ej) : '')+'</option>';
    }
    return h;
  }
  ['fecha','desc','monto','debito','credito'].forEach(function(k){
    var sel = box.querySelector('[data-map="'+k+'"]'); sel.innerHTML = colOpts(k!=='fecha'); sel.value = String(S.map[k]);
  });
  var selSign = box.querySelector('#impSign'), selDef = box.querySelector('#impDefCat'), tagIn = box.querySelector('#impTag'), tbody = box.querySelector('tbody');
  selSign.value = S.sign;
  function catGroups(selKey){
    var h = '';
    ['Fijo','Variable'].forEach(function(t){
      var cs = catsFor(t); if(!cs.length) return;
      h += '<optgroup label="'+t+'">'+cs.map(function(c){ var key = t+'|'+c; return '<option value="'+escapeHtml(key)+'"'+(key===selKey?' selected':'')+'>'+escapeHtml(c)+'</option>'; }).join('')+'</optgroup>';
    });
    return h;
  }
  selDef.innerHTML = catGroups(S.defCat);
  function refresh(){
    var warn = box.querySelector('.imp-warn'), go = box.querySelector('#impGo'), sum = box.querySelector('.imp-summary');
    selSign.disabled = S.map.debito>=0;
    if(S.map.fecha<0 || (S.map.monto<0 && S.map.debito<0)){
      warn.textContent = 'Elegí al menos la columna de Fecha y la de Importe (o Débito).';
      tbody.innerHTML = ''; sum.innerHTML = ''; S.items = []; go.disabled = true; go.textContent = 'Importar'; return;
    }
    warn.textContent = '';
    var res = impBuild(S); S.items = res.items; impMarkDuplicates(S.items);
    var base = catGroups(null), nDup = 0, html = '';
    S.items.forEach(function(it){
      var ov2 = S.over[it.i] || {}, reg = matchRegla(it.desc);
      it.catKey = ov2.cat || (reg ? reg.tipo+'|'+reg.cat : S.defCat);
      it.include = ov2.inc!==undefined ? ov2.inc : !it.dup;
      if(it.dup) nDup++;
      var needle = 'value="'+escapeHtml(it.catKey)+'"', opts = base.replace(needle, function(){ return needle+' selected'; });
      var estado = it.dup ? '<span class="imp-badge imp-dup" title="'+escapeHtml('Coincide con: '+(it.dup.desc||it.dup.cat)+(it.dup.fecha?' · '+formatFechaCorta(it.dup.fecha):'')+' · '+money(it.dup.monto))+'">Posible duplicado</span>'
                 : ((!ov2.cat && reg) ? '<span class="imp-badge">Regla</span>' : '');
      html += '<tr class="imp-row'+(it.dup?' is-dup':'')+'"><td><input type="checkbox" data-inc="'+it.i+'" aria-label="'+escapeHtml('Importar: '+(it.desc||'sin descripción'))+'"'+(it.include?' checked':'')+'></td>'+
        '<td>'+it.fecha.split('-').reverse().join('/')+'</td><td class="imp-desc" title="'+escapeHtml(it.desc)+'">'+escapeHtml(it.desc||'—')+'</td>'+
        '<td><select data-cat="'+it.i+'" aria-label="'+escapeHtml('Categoría de '+(it.desc||'este movimiento'))+'">'+opts+'</select></td>'+
        '<td class="imp-amt">'+money(it.monto)+'</td><td class="imp-state">'+estado+'</td></tr>';
    });
    tbody.innerHTML = html;
    var sel = S.items.filter(function(it){ return it.include; }).length, sk = res.sk;
    var pieces = ['Filas leídas: '+sk.leidas, 'Para importar: '+sel];
    if(nDup) pieces.push('Posibles duplicados (desmarcados): '+nDup);
    if(sk.otroAnio) pieces.push('De otro año (se omiten): '+sk.otroAnio);
    if(sk.creditos) pieces.push('Acreditaciones o pagos (se omiten): '+sk.creditos);
    if(sk.invalidas) pieces.push('Sin fecha o importe válido (se omiten): '+sk.invalidas);
    if(sk.truncadas) pieces.push('Pasan el máximo de '+IMP_MAX_FILAS+' (se omiten): '+sk.truncadas);
    sum.innerHTML = pieces.map(function(p){ return '<span>'+escapeHtml(p)+'</span>'; }).join('');
    updateGo();
  }
  function updateGo(){
    var go = box.querySelector('#impGo'), n = S.items.filter(function(it){ return it.include; }).length;
    go.disabled = n===0; go.textContent = n ? (n===1 ? 'Importar 1 gasto' : 'Importar '+n+' gastos') : 'Importar';
    var all = box.querySelector('#impAll'); all.checked = S.items.length>0 && n===S.items.length;
    var span = box.querySelector('.imp-summary span:nth-child(2)'); if(span) span.textContent = 'Para importar: '+n;
  }
  box.addEventListener('change', function(e){
    var t = e.target;
    if(t.hasAttribute('data-map')){ S.map[t.getAttribute('data-map')] = +t.value; S.over = {}; if(S.map.monto>=0 && S.map.debito<0) S.sign = impDetectSign(rows, S.headerIdx+1, S.map); selSign.value = S.sign; refresh(); }
    else if(t===selSign){ S.sign = t.value; S.over = {}; refresh(); }
    else if(t===selDef){ S.defCat = t.value; refresh(); }
    else if(t.hasAttribute('data-inc')){
      var it = S.items.filter(function(x){ return String(x.i)===t.getAttribute('data-inc'); })[0]; if(!it) return;
      it.include = t.checked; (S.over[it.i] = S.over[it.i] || {}).inc = t.checked; updateGo();
    }
    else if(t.hasAttribute('data-cat')){
      var i2 = t.getAttribute('data-cat'); (S.over[i2] = S.over[i2] || {}).cat = t.value;
      var it2 = S.items.filter(function(x){ return String(x.i)===i2; })[0]; if(it2) it2.catKey = t.value;
      var badge = t.closest('tr').querySelector('.imp-state .imp-badge:not(.imp-dup)'); if(badge) badge.remove();
    }
    else if(t.id==='impAll'){
      S.items.forEach(function(it){ it.include = t.checked; (S.over[it.i] = S.over[it.i] || {}).inc = t.checked; });
      tbody.querySelectorAll('[data-inc]').forEach(function(cb){ cb.checked = t.checked; }); updateGo();
    }
  });
  tagIn.addEventListener('input', function(){ S.tag = tagIn.value; });
  function close(){
    document.removeEventListener('keydown', onKey, true); ov.remove();
    if(prev && prev.focus) try{ prev.focus(); }catch(e){}
  }
  function onKey(e){
    if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(); return; }
    if(e.key==='Tab'){
      var f = [].filter.call(box.querySelectorAll('button, select, input'), function(x){ return !x.disabled && x.offsetParent!==null; });
      if(!f.length) return;
      var first = f[0], last = f[f.length-1];
      if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); }
    }
  }
  document.addEventListener('keydown', onKey, true);
  box.addEventListener('click', function(e){
    var b = e.target.closest('[data-act]'); if(!b) return;
    if(b.getAttribute('data-act')==='cancel'){ close(); return; }
    var sel = S.items.filter(function(it){ return it.include; });
    if(!sel.length){ toast('No hay gastos marcados para importar.'); return; }
    var tags = parseTags(S.tag), snap = takeSnapshot('Importar extracto');
    sel.forEach(function(it){
      var p = it.catKey.indexOf('|');
      var g = {id:uid('gas'), mes:it.mes, fecha:it.fecha, tipo:it.catKey.slice(0,p), cat:it.catKey.slice(p+1), desc:it.desc, monto:it.monto, autor:currentAutor()};
      setTags(g, tags); DATA.gastos.push(g);
    });
    saveData(); updateDescDatalist(); renderAll(); close();
    toast('Gastos importados: '+sel.length, { action: undoFromSnapshot(snap, 'Importación deshecha'), duration: 12000 });
  });
  refresh();
  var first = box.querySelector('select, input, button'); if(first) first.focus();
}
(function setupImportarExtracto(){
  var btn = document.getElementById('btnImportCsv'), fileIn = document.getElementById('fileImportCsv');
  if(!btn || !fileIn) return;
  btn.addEventListener('click', function(){
    if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés importar.'); return; }
    fileIn.value = ''; fileIn.click();
  });
  fileIn.addEventListener('change', function(){
    var f = fileIn.files && fileIn.files[0]; if(!f) return;
    if(f.size > IMP_MAX_BYTES){ toast('El archivo es muy grande (máx. 3 MB).'); return; }
    var fr = new FileReader();
    fr.onload = function(){
      var rows = []; try{ rows = impParseCSV(impDecode(fr.result)); }catch(e){}
      if(rows.length < 2){ toast('No se pudo leer el archivo: no parece un CSV con filas de datos.'); return; }
      impOpen(f.name, rows);
    };
    fr.onerror = function(){ toast('No se pudo leer el archivo.'); };
    fr.readAsArrayBuffer(f);
  });
})();

document.getElementById('reglasClose').addEventListener('click', closeReglasModal);
reglasOverlay.addEventListener('click', function(e){ if(e.target===reglasOverlay) closeReglasModal(); });
document.addEventListener('keydown', function(e){ if(e.key==='Escape' && reglasOverlay.classList.contains('open')) closeReglasModal(); });
document.getElementById('reglaTipo').addEventListener('change', fillReglaCats);

function agregarRegla(){
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
  var inp = document.getElementById('reglaTexto');
  var texto = inp.value.trim();
  var tipo = document.getElementById('reglaTipo').value;
  var cat = document.getElementById('reglaCat').value;
  if(texto.length < 2){ toast('Escribí al menos 2 letras para la regla.'); inp.focus(); return; }
  if(!cat){ toast('Elegí una categoría.'); return; }
  var key = normalizeSearchText(texto).trim();
  var existente = getReglas().filter(function(r){ return normalizeSearchText(r.texto).trim()===key; })[0];
  if(existente){ existente.tipo = tipo; existente.cat = cat; existente.texto = texto; toast('Regla actualizada'); }
  else { getReglas().push({id:uid('reg'), texto:texto, tipo:tipo, cat:cat}); toast('Regla agregada'); }
  saveData(); inp.value = ''; renderReglasModal(); inp.focus();
}
document.getElementById('reglaAdd').addEventListener('click', agregarRegla);
document.getElementById('reglaTexto').addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); agregarRegla(); } });
document.getElementById('reglasList').addEventListener('click', function(e){
  var b = e.target.closest('.regla-del'); if(!b) return;
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
  STORE.reglas = getReglas().filter(function(r){ return r.id!==b.getAttribute('data-id'); });
  saveData(); renderReglasModal(); toast('Regla eliminada');
});

/* Aplicar las reglas a los gastos ya cargados del ejercicio activo (con copia automática y Deshacer) */
function reglasCambios(soloOtros){
  var out = [];
  DATA.gastos.forEach(function(g){
    var r = matchRegla(g.desc);
    if(!r || (g.tipo===r.tipo && g.cat===r.cat)) return;
    if(soloOtros && g.cat!=='Otros' && g.cat!=='Otros egresos') return;
    out.push({g:g, r:r});
  });
  return out;
}
document.getElementById('reglasApply').addEventListener('click', async function(){
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
  var todos = reglasCambios(false), otros = reglasCambios(true);
  if(!todos.length){ toast('Ningún gasto del ejercicio necesita cambios con estas reglas.'); return; }
  var res = await askConfirm({
    title: 'Aplicar reglas a gastos existentes',
    paragraphs: ['Se van a recategorizar gastos del ejercicio '+STORE.activeEjercicio+' según sus reglas. Esto pisa la categoría que tengan hoy. Antes se guarda una copia automática y vas a poder deshacerlo.'],
    stats: [['Gastos que cambiarían', String(todos.length)], ['De ellos, hoy en «Otros»', String(otros.length)]],
    confirmLabel: 'Aplicar a todos',
    altLabel: 'Solo los de «Otros»',
    danger: false
  });
  if(!res) return;
  var lista = res==='alt' ? otros : todos;
  if(!lista.length){ toast('No hay gastos para cambiar.'); return; }
  var snap = takeSnapshot('Antes de aplicar reglas de categorización');
  lista.forEach(function(x){ x.g.tipo = x.r.tipo; x.g.cat = x.r.cat; });
  saveData(); updateDescDatalist(); renderAll(); fillCatSelect(true);
  toast(lista.length+' gasto(s) recategorizado(s)', { action: undoFromSnapshot(snap, 'Cambio deshecho'), duration: 12000 });
});

/* Formulario "Agregar gasto": al escribir la descripción se completan tipo y categoría,
   salvo que ya los hayas elegido a mano para este gasto o estés editando uno existente. */
(function(){
  var manual = false;
  var tSel = document.getElementById('gasTipo'), cSel = document.getElementById('gasCat');
  var hint = document.createElement('small');
  hint.id = 'gasRuleHint';
  hint.style.cssText = 'display:none;margin-top:6px;color:var(--text-faint);font-size:12px;';
  gasDescSuggestEl.parentNode.appendChild(hint);
  function hideHint(){ hint.style.display = 'none'; }
  function aplicar(){
    if(editingId.gastos){ hideHint(); return; }
    var desc = gasDescInput.value;
    if(!desc.trim()){ manual = false; hideHint(); return; }
    if(manual) return;
    var r = matchRegla(desc);
    if(!r){ hideHint(); return; }
    var changed = false;
    if(tSel.value !== r.tipo){ tSel.value = r.tipo; fillCatSelect(false); changed = true; }
    if(cSel.value !== r.cat){ cSel.value = r.cat; changed = true; }
    if(changed){ updateDelCatButton(); updateDescSuggestSource(); }
    hint.textContent = 'Regla automática: «'+r.texto+'» → '+r.cat;
    hint.style.display = 'block';
  }
  ['input','change','blur'].forEach(function(ev){ gasDescInput.addEventListener(ev, aplicar); });
  [tSel, cSel].forEach(function(el){ el.addEventListener('change', function(){ manual = true; hideHint(); }); });
  document.getElementById('formGasto').addEventListener('submit', function(){ manual = false; hideHint(); }, true);
})();

/* ===================== RECORDATORIOS DE VENCIMIENTO ===================== */
/* STORE.recordatorios: [{id, nombre, tipo, cat, texto, dia, antes, pagados:{'AAAA-MM':true}}]
   Vencen un día fijo de cada mes. Se avisa desde `antes` días antes hasta pagar (o hasta 10 días después).
   Se considera pagado si el usuario lo marca o si hay un gasto (no repetido/en cuotas) de esa categoría ese mes. */
function getRecordatorios(){ if(!Array.isArray(STORE.recordatorios)) STORE.recordatorios = []; return STORE.recordatorios; }
function recoPad(n){ return String(n).padStart(2,'0'); }
function recoMesKey(y,m0){ return y+'-'+recoPad(m0+1); }
function recoIso(d){ return d.getFullYear()+'-'+recoPad(d.getMonth()+1)+'-'+recoPad(d.getDate()); }
function recoDueDate(y,m0,dia){ var last = new Date(y,m0+1,0).getDate(); return new Date(y,m0,Math.min(+dia||1,last)); }
function recoPagado(r,y,m0){
  if(r.pagados && r.pagados[recoMesKey(y,m0)]) return true;
  if(!r.cat) return false;
  var ej = STORE.ejercicios[String(y)]; if(!ej || !ej.gastos) return false;
  var mes = MESES[m0], tx = r.texto ? normalizeSearchText(r.texto) : '', hoyIso = recoIso(new Date());
  return ej.gastos.some(function(g){
    if(g.recurrente || g.cuotaGrupoId) return false;           // cargados por adelantado: no prueban que se pagó
    if(g.mes!==mes || g.tipo!==r.tipo || g.cat!==r.cat) return false;
    if(g.fecha && g.fecha>hoyIso) return false;
    return !tx || normalizeSearchText(g.desc||'').indexOf(tx)!==-1;
  });
}
function recoPendientes(hoy){
  hoy = hoy || new Date();
  var h0 = new Date(hoy.getFullYear(),hoy.getMonth(),hoy.getDate()), out = [];
  getRecordatorios().forEach(function(r){
    if(r.activo===false) return;                               // pausado por el usuario
    for(var k=0;k<2;k++){
      var d0 = new Date(h0.getFullYear(),h0.getMonth()+k,1), y = d0.getFullYear(), m = d0.getMonth();
      var due = recoDueDate(y,m,r.dia), left = Math.round((due-h0)/86400000);
      if(left > (+r.antes||0) || left < -10) continue;
      if(recoPagado(r,y,m)) continue;
      out.push({r:r, y:y, m:m, due:due, left:left, key:recoMesKey(y,m)});
      break;
    }
  });
  return out.sort(function(a,b){ return a.left-b.left; });
}
function recoCuando(left){
  if(left<0) return 'Venció hace '+(-left)+(left===-1?' día':' días');
  if(left===0) return 'Vence hoy';
  if(left===1) return 'Vence mañana';
  return 'Vence en '+left+' días';
}
function recoFechaCorta(d){ return recoPad(d.getDate())+'/'+recoPad(d.getMonth()+1); }

/* Notificaciones (a través del service worker, que es lo que permite mostrarlas en celular) */
function recoMostrarNotif(title, body, tag){
  var opts = {body:body, tag:tag, data:{url:'./'}};
  if('serviceWorker' in navigator && navigator.serviceWorker.getRegistration){
    navigator.serviceWorker.getRegistration().then(function(reg){
      if(reg && reg.showNotification) reg.showNotification(title, opts);
      else { try{ new Notification(title, opts); }catch(e){} }
    }).catch(function(){ try{ new Notification(title, opts); }catch(e){} });
  } else { try{ new Notification(title, opts); }catch(e){} }
}
function recoNotificar(){
  if(!('Notification' in window) || Notification.permission!=='granted') return;
  var hoy = recoIso(new Date()), done = {};
  try{ done = JSON.parse(localStorage.getItem('libroGastos_recoNotif')||'{}'); }catch(e){ done = {}; }
  var cambio = false;
  recoPendientes().forEach(function(x){
    var tag = 'reco-'+x.r.id+'-'+x.key;
    if(done[tag]===hoy) return;
    recoMostrarNotif('Acordate de pagar: '+x.r.nombre, recoCuando(x.left)+' (día '+recoFechaCorta(x.due)+')', tag);
    done[tag] = hoy; cambio = true;
  });
  if(cambio){
    var ks = Object.keys(done); if(ks.length>150){ ks.slice(0,ks.length-150).forEach(function(k){ delete done[k]; }); }
    try{ localStorage.setItem('libroGastos_recoNotif', JSON.stringify(done)); }catch(e){}
  }
}
/* Copia mínima para que el service worker pueda avisar aunque la app esté cerrada (Periodic Background Sync, solo Chrome/Android) */
var _recoSnapTimer = null;
function recoGuardarSnapshot(){
  if(!('caches' in window)) return;
  clearTimeout(_recoSnapTimer);
  _recoSnapTimer = setTimeout(function(){
    var hoy = new Date();
    var items = getRecordatorios().filter(function(r){ return r.activo!==false; }).map(function(r){
      var paid = {};
      for(var k=0;k<3;k++){
        var d0 = new Date(hoy.getFullYear(),hoy.getMonth()+k,1);
        paid[recoMesKey(d0.getFullYear(),d0.getMonth())] = recoPagado(r,d0.getFullYear(),d0.getMonth());
      }
      return {id:r.id, nombre:r.nombre, dia:+r.dia, antes:+r.antes||0, paid:paid};
    });
    caches.open('libro-gastos-data').then(function(c){
      return c.put('__reco.json', new Response(JSON.stringify({items:items, ts:Date.now()}), {headers:{'Content-Type':'application/json'}}));
    }).catch(function(){});
  }, 800);
}
function recoRegistrarPeriodic(){
  if(!('serviceWorker' in navigator) || !('Notification' in window) || Notification.permission!=='granted') return;
  navigator.serviceWorker.ready.then(function(reg){
    if(!reg.periodicSync || !navigator.permissions) return;
    return navigator.permissions.query({name:'periodic-background-sync'}).then(function(st){
      if(st.state==='granted') return reg.periodicSync.register('reco-check', {minInterval:12*60*60*1000});
    });
  }).catch(function(){});
}

/* Cartel al abrir la app */
function renderRecoBanner(){
  var el = document.getElementById('recoBanner'); if(!el) return;
  var p = recoPendientes();
  var cnt = document.getElementById('recoBtnCount'); if(cnt) cnt.textContent = p.length ? ' ('+p.length+')' : '';
  var snooze = ''; try{ snooze = localStorage.getItem('libroGastos_recoSnooze')||''; }catch(e){}
  if(!p.length || snooze===recoIso(new Date())){ el.style.display = 'none'; el.innerHTML = ''; }
  else {
    el.innerHTML = '<div class="reco-head"><strong>Recordatorios de pago</strong><span class="reco-actions">'+
      '<button type="button" class="ghost-btn" data-reco-open>Ver</button>'+
      '<button type="button" class="ghost-btn" data-reco-snooze aria-label="Ocultar por hoy" title="Ocultar por hoy">✕</button></span></div>'+
      p.slice(0,4).map(function(x){
        return '<div class="reco-row"><span class="reco-txt"><strong>'+escapeHtml(x.r.nombre)+'</strong> — '+escapeHtml(recoCuando(x.left))+' ('+recoFechaCorta(x.due)+')</span>'+
          '<button type="button" class="ghost-btn" data-reco-paid="'+escapeHtml(x.r.id)+'" data-key="'+x.key+'">Ya pagué</button></div>';
      }).join('')+(p.length>4 ? '<div class="reco-row"><span class="reco-txt">+ '+(p.length-4)+' más</span></div>' : '');
    el.style.display = '';
  }
  recoGuardarSnapshot();
  clearTimeout(renderRecoBanner._t);
  renderRecoBanner._t = setTimeout(recoNotificar, 1200);
}
document.getElementById('recoBanner').addEventListener('click', function(e){
  if(e.target.closest('[data-reco-open]')){ openRecoModal(); return; }
  if(e.target.closest('[data-reco-snooze]')){ try{ localStorage.setItem('libroGastos_recoSnooze', recoIso(new Date())); }catch(_e){} renderRecoBanner(); return; }
  var b = e.target.closest('[data-reco-paid]'); if(!b) return;
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
  var r = getRecordatorios().filter(function(x){ return x.id===b.getAttribute('data-reco-paid'); })[0]; if(!r) return;
  var key = b.getAttribute('data-key');
  if(!r.pagados) r.pagados = {};
  r.pagados[key] = true;
  saveData(); renderRecoBanner(); if(recoOverlay.classList.contains('open')) renderRecoModal();
  toast('«'+r.nombre+'» marcado como pagado', { action: function(){ delete r.pagados[key]; saveData(); renderRecoBanner(); }, duration: 8000 });
});

/* Ventana de gestión */
var recoOverlay = document.getElementById('recoOverlay');
function recoFillGastos(){
  var sel = document.getElementById('recoGasto'), prev = sel.value;
  var html = '<option value="">(Sin gasto asociado)</option>';
  ['Fijo','Variable'].forEach(function(t){
    html += '<optgroup label="'+t+'">'+catsFor(t).map(function(c){ return '<option value="'+escapeHtml(t+'|'+c)+'">'+escapeHtml(c)+'</option>'; }).join('')+'</optgroup>';
  });
  sel.innerHTML = html;
  if(prev) sel.value = prev;
}
function recoEstadoPermiso(){
  var st = document.getElementById('recoPermStatus'), btn = document.getElementById('recoPermBtn'), test = document.getElementById('recoTestBtn');
  var msg, canAsk = false, granted = false;
  if(!('Notification' in window)){ msg = 'Este navegador no permite notificaciones (en iPhone, abrí la app instalada desde el ícono de inicio). Igual vas a ver el cartel al abrirla.'; }
  else if(Notification.permission==='granted'){ msg = 'Notificaciones activadas en este dispositivo.'; granted = true; }
  else if(Notification.permission==='denied'){ msg = 'Las notificaciones están bloqueadas para este sitio. Podés habilitarlas desde los ajustes del navegador o de la app instalada.'; }
  else { msg = 'Todavía no activaste las notificaciones en este dispositivo.'; canAsk = true; }
  st.textContent = msg; btn.style.display = canAsk ? '' : 'none'; test.style.display = granted ? '' : 'none';
}
function renderRecoModal(){
  recoFillGastos(); recoEstadoPermiso();
  var hoy = new Date();
  var rs = getRecordatorios().slice().sort(function(a,b){ return (+a.dia)-(+b.dia); });
  document.getElementById('recoList').innerHTML = rs.length ? rs.map(function(r){
    var pag = recoPagado(r, hoy.getFullYear(), hoy.getMonth());
    var pausado = r.activo===false;
    var det = 'día '+r.dia+' · avisa '+(+r.antes||0)+' día(s) antes'+(r.cat ? ' · '+r.tipo+' › '+r.cat : '')+(pausado ? ' · en pausa' : (pag ? ' · ✓ pagado este mes' : ''));
    var id = escapeHtml(r.id);
    return '<div class="presu-row"'+(pausado ? ' style="opacity:.6;"' : '')+'><span class="presu-name" title="'+escapeHtml(r.nombre+' — '+det)+'"><strong>'+escapeHtml(r.nombre)+'</strong> — '+escapeHtml(det)+'</span>'+
      '<button type="button" class="ghost-btn reco-edit" data-id="'+id+'" aria-label="Editar recordatorio '+escapeHtml(r.nombre)+'">Editar</button>'+
      '<button type="button" class="ghost-btn reco-toggle" data-id="'+id+'" aria-pressed="'+(pausado?'true':'false')+'" aria-label="'+(pausado?'Reactivar':'Pausar')+' recordatorio '+escapeHtml(r.nombre)+'">'+(pausado?'Activar':'Pausar')+'</button>'+
      '<button type="button" class="ghost-btn reco-del" data-id="'+id+'" aria-label="Eliminar recordatorio '+escapeHtml(r.nombre)+'" title="Eliminar recordatorio">✕</button></div>';
  }).join('') : '<div class="empty-state">Todavía no hay recordatorios.</div>';
}
var recoEditId = null;
function recoResetForm(){
  recoEditId = null;
  ['recoNombre','recoDia','recoTexto'].forEach(function(id){ document.getElementById(id).value = ''; });
  document.getElementById('recoGasto').value = ''; document.getElementById('recoAntes').value = '3';
  document.getElementById('recoAdd').textContent = 'Agregar recordatorio';
  var c = document.getElementById('recoCancelEdit'); if(c) c.style.display = 'none';
}
function openRecoModal(){ recoResetForm(); renderRecoModal(); recoOverlay.classList.add('open'); }
function closeRecoModal(){ recoOverlay.classList.remove('open'); recoResetForm(); }
document.getElementById('btnReco').addEventListener('click', openRecoModal);
document.getElementById('recoClose').addEventListener('click', closeRecoModal);
recoOverlay.addEventListener('click', function(e){ if(e.target===recoOverlay) closeRecoModal(); });
document.addEventListener('keydown', function(e){ if(e.key==='Escape' && recoOverlay.classList.contains('open')) closeRecoModal(); });
document.getElementById('recoGasto').addEventListener('change', function(){
  var n = document.getElementById('recoNombre');
  if(this.value && !n.value.trim()) n.value = this.value.split('|')[1];
});
document.getElementById('recoAdd').addEventListener('click', function(){
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
  var nombre = document.getElementById('recoNombre').value.trim();
  var dia = parseInt(document.getElementById('recoDia').value,10);
  var antes = parseInt(document.getElementById('recoAntes').value,10);
  var g = document.getElementById('recoGasto').value.split('|');
  if(!nombre){ toast('Escribí un nombre para el recordatorio.'); return; }
  if(!(dia>=1 && dia<=31)){ toast('El día del mes tiene que estar entre 1 y 31.'); return; }
  if(isNaN(antes) || antes<0 || antes>14) antes = 3;
  var texto = document.getElementById('recoTexto').value.trim();
  var editando = recoEditId ? getRecordatorios().filter(function(x){ return x.id===recoEditId; })[0] : null;
  if(editando){
    editando.nombre = nombre; editando.tipo = g[0]||''; editando.cat = g[1]||''; editando.texto = texto; editando.dia = dia; editando.antes = antes;
  } else {
    getRecordatorios().push({id:uid('rec'), nombre:nombre, tipo:g[0]||'', cat:g[1]||'', texto:texto, dia:dia, antes:antes, pagados:{}});
  }
  saveData();
  recoResetForm();
  renderRecoModal(); renderRecoBanner(); toast(editando ? 'Recordatorio actualizado' : 'Recordatorio agregado');
});
document.getElementById('recoCancelEdit').addEventListener('click', recoResetForm);
document.getElementById('recoList').addEventListener('click', function(e){
  var be = e.target.closest('.reco-edit'), bt = e.target.closest('.reco-toggle');
  if(be || bt){
    var rid = (be||bt).getAttribute('data-id');
    var r = getRecordatorios().filter(function(x){ return x.id===rid; })[0]; if(!r) return;
    if(bt){
      if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
      r.activo = (r.activo===false); saveData(); renderRecoModal(); renderRecoBanner();
      toast(r.activo===false ? '«'+r.nombre+'» en pausa' : '«'+r.nombre+'» reactivado');
      return;
    }
    recoEditId = r.id;
    document.getElementById('recoNombre').value = r.nombre;
    document.getElementById('recoGasto').value = r.cat ? r.tipo+'|'+r.cat : '';
    document.getElementById('recoDia').value = r.dia;
    document.getElementById('recoAntes').value = (+r.antes||0);
    document.getElementById('recoTexto').value = r.texto||'';
    document.getElementById('recoAdd').textContent = 'Guardar cambios';
    var c = document.getElementById('recoCancelEdit'); if(c) c.style.display = '';
    document.getElementById('recoNombre').focus();
    return;
  }
  var b = e.target.closest('.reco-del'); if(!b) return;
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
  if(recoEditId===b.getAttribute('data-id')) recoResetForm();
  STORE.recordatorios = getRecordatorios().filter(function(r){ return r.id!==b.getAttribute('data-id'); });
  saveData(); renderRecoModal(); renderRecoBanner(); toast('Recordatorio eliminado');
});
document.getElementById('recoPermBtn').addEventListener('click', function(){
  if(!('Notification' in window)){ recoEstadoPermiso(); return; }
  Notification.requestPermission().then(function(){ recoEstadoPermiso(); recoRegistrarPeriodic(); recoNotificar(); });
});
document.getElementById('recoTestBtn').addEventListener('click', function(){
  recoMostrarNotif('Acordate de pagar: Luz (prueba)', 'Así se va a ver el aviso de un vencimiento.', 'reco-test');
});
/* Re-chequeo al volver a la app y cada media hora mientras está abierta */
document.addEventListener('visibilitychange', function(){ if(document.visibilityState==='visible') renderRecoBanner(); });
setInterval(function(){ if(document.visibilityState==='visible') renderRecoBanner(); }, 30*60*1000);
window.addEventListener('load', recoRegistrarPeriodic);

/* ===================== AVISOS DE PRESUPUESTO =====================
   Calcula, para el mes en curso, qué categorías con tope están en riesgo y lo muestra en un cartel.
   Niveles (de mayor a menor): "over" te pasaste, "proj" a este ritmo te pasás, "warn" llevás 80% o más.
   Además: "rojo" = a este ritmo cerrás el mes en negativo.
   - Con la app visible: cartel + aviso breve al cargar un gasto.
   - Con la app en segundo plano (y permiso de notificaciones): notificación, una sola vez por nivel y mes. */
var ALERT_CFG_KEY = 'libroGastos_alertCfg', ALERT_DONE_KEY = 'libroGastos_alertNotif', ALERT_SNOOZE_KEY = 'libroGastos_alertSnooze';
function alertCfg(){
  var c = {}; try{ c = JSON.parse(localStorage.getItem(ALERT_CFG_KEY)||'{}') || {}; }catch(_e){}
  return {tope: c.tope!==false, ritmo: c.ritmo!==false};
}
function alertCfgGuardar(c){ try{ localStorage.setItem(ALERT_CFG_KEY, JSON.stringify(c)); }catch(_e){} }
function alertDoneLeer(){ try{ return JSON.parse(localStorage.getItem(ALERT_DONE_KEY)||'{}') || {}; }catch(_e){ return {}; } }
function alertDoneGuardar(d){
  var ks = Object.keys(d); if(ks.length>200){ ks.slice(0,ks.length-200).forEach(function(k){ delete d[k]; }); }
  try{ localStorage.setItem(ALERT_DONE_KEY, JSON.stringify(d)); }catch(_e){}
}
function alertasCalcular(){
  var out = [];
  if(!isActiveYearCurrent()) return out;
  var cfg = alertCfg(); if(!cfg.tope && !cfg.ritmo) return out;
  var now = new Date(), mes = MESES[now.getMonth()], anio = String(STORE.activeEjercicio);
  var m = computeMonth(mes), pres = DATA.presupuestos || {};
  var proj = null; try{ proj = projectMonth(); }catch(_e){}
  var projOk = !!(proj && proj.confiable && proj.mes===mes && proj.hoy<proj.dias);
  Object.keys(pres).forEach(function(k){
    var tope = +pres[k]; if(!(tope>0)) return;
    var p = k.indexOf('|'); if(p<0) return;
    var tipo = k.slice(0,p), cat = k.slice(p+1);
    var porCat = tipo==='Fijo' ? m.fijosPorCat : m.variablesPorCat;
    var real = (porCat && porCat[cat]) || 0;
    var pct = real/tope*100, base = 'pres-'+anio+'-'+mes+'-'+k+'-';
    if(cfg.tope && real>tope){
      var extra = Math.max(1, Math.round(pct-100));
      out.push({sev:3, tipo:tipo, cat:cat, tag:base+'over', title:'Te pasaste del tope de '+cat,
        text:'Te pasaste del tope de '+cat+' por '+extra+'% ('+money(real)+' de '+money(tope)+')'});
      return;
    }
    if(cfg.ritmo && projOk && tipo==='Variable' && proj.catProy[cat]!==undefined && proj.catProy[cat]>tope){
      var pp = proj.catProy[cat];
      out.push({sev:2, tipo:tipo, cat:cat, tag:base+'proj', title:'A este ritmo te pasás del tope de '+cat,
        text:'A este ritmo te pasás del tope de '+cat+': proyectás '+money(pp)+' ('+Math.round(pp/tope*100)+'% del tope de '+money(tope)+')'});
      return;
    }
    if(cfg.tope && pct>=80){
      out.push({sev:1, tipo:tipo, cat:cat, tag:base+'warn', title:'Cerca del tope de '+cat,
        text:'Ya llevás '+Math.round(pct)+'% del tope de '+cat+' ('+money(real)+' de '+money(tope)+')'});
    }
  });
  if(cfg.ritmo && projOk && proj.ingresos>0 && proj.restanteProy<0){
    out.push({sev:3, tipo:'', cat:'', tag:'pres-'+anio+'-'+mes+'-rojo', title:'Cierre de '+mes+' en rojo',
      text:'A este ritmo cerrás '+mes+' '+money(-proj.restanteProy)+' en rojo'});
  }
  return out.sort(function(a,b){ return b.sev-a.sev; });
}
function alertasRenderBanner(list){
  var el = document.getElementById('alertBanner'); if(!el) return;
  // puntito rojo en la pestaña Presupuestos si hay un tope pasado (el aviso ya no se repite en todas las vistas)
  document.body.classList.toggle('presu-alert', list.some(function(a){ return a.sev>=3; }));
  var snooze = ''; try{ snooze = localStorage.getItem(ALERT_SNOOZE_KEY)||''; }catch(_e){}
  if(!list.length || snooze===recoIso(new Date())){ el.style.display = 'none'; el.innerHTML = ''; return; }
  var peor = list[0].sev>=3;
  el.className = 'reco-banner alert-banner no-print'+(peor?' sev-over':'');
  el.innerHTML = '<div class="reco-head"><strong>Avisos de presupuesto</strong><span class="reco-actions">'+
    '<button type="button" class="ghost-btn" data-alert-open>Ver presupuestos</button>'+
    '<button type="button" class="ghost-btn" data-alert-snooze aria-label="Ocultar por hoy" title="Ocultar por hoy">✕</button></span></div>'+
    list.slice(0,4).map(function(a){
      var t = escapeHtml(a.text).replace(/-?\$[\d.,]+/g,'<span class="alert-amt">$&</span>');
      return '<div class="reco-row"><span class="reco-txt"><span class="alert-dot'+(a.sev>=3?' sev-over':'')+'" aria-hidden="true"></span><span>'+t+'</span></span></div>';
    }).join('')+(list.length>4 ? '<div class="reco-row"><span class="reco-txt">+ '+(list.length-4)+' más</span></div>' : '');
  el.style.display = '';
}
function alertasRevisar(){
  var list = alertasCalcular();
  alertasRenderBanner(list);
  if(!list.length) return;
  var done = alertDoneLeer(), fresh = list.filter(function(a){ return !done[a.tag]; });
  if(!fresh.length) return;
  // Con la app visible el cartel ya informa (se da por visto, para no repetirlo como notificación después);
  // solo se notifica cuando la página está en segundo plano.
  if(document.visibilityState==='visible'){ fresh.forEach(function(a){ done[a.tag] = 1; }); alertDoneGuardar(done); return; }
  if(!('Notification' in window) || Notification.permission!=='granted') return;
  fresh.slice(0,3).forEach(function(a){ recoMostrarNotif(a.title, a.text, a.tag); });
  if(fresh.length>3) recoMostrarNotif('Avisos de presupuesto', 'Y '+(fresh.length-3)+' avisos más. Abrí la app para verlos.', 'pres-mas');
  fresh.forEach(function(a){ done[a.tag] = 1; });
  alertDoneGuardar(done);
}
/* Aviso breve al guardar un gasto: dice cómo quedó esa categoría (cada vez que se carga algo en una que ya está en riesgo) */
function alertasAvisoAlGuardar(tipo, cat, mes){
  var hoy = new Date();
  if(!isActiveYearCurrent() || mes!==MESES[hoy.getMonth()]) return false;
  var a = alertasCalcular().filter(function(x){ return x.tipo===tipo && x.cat===cat; })[0];
  var done = alertDoneLeer();
  if(a){ setTimeout(function(){ toast(a.text); }, 1800); done[a.tag] = 1; alertDoneGuardar(done); }
  alertasRevisar();
  return true;
}
window.__alertas = {revisar: alertasRevisar, alGuardar: alertasAvisoAlGuardar};
(function(){
  var banner = document.getElementById('alertBanner');
  if(banner) banner.addEventListener('click', function(e){
    if(e.target.closest('[data-alert-open]')){ activarTab('presupuestos'); return; }
    if(e.target.closest('[data-alert-snooze]')){ try{ localStorage.setItem(ALERT_SNOOZE_KEY, recoIso(new Date())); }catch(_e){} alertasRevisar(); }
  });
  var t = document.getElementById('alertCfgTope'), r = document.getElementById('alertCfgRitmo');
  function pintar(){ var c = alertCfg(); if(t) t.checked = c.tope; if(r) r.checked = c.ritmo; }
  function cambio(){ alertCfgGuardar({tope: !t || t.checked, ritmo: !r || r.checked}); try{ localStorage.removeItem(ALERT_SNOOZE_KEY); }catch(_e){} alertasRevisar(); }
  if(t) t.addEventListener('change', cambio); if(r) r.addEventListener('change', cambio);
  var btn = document.getElementById('btnReco'); if(btn) btn.addEventListener('click', pintar);
  pintar();
  document.addEventListener('visibilitychange', function(){ alertasRevisar(); });
})();

/* ===================== BACKUP ===================== */
document.getElementById('btnExport').addEventListener('click', function(){
  downloadBackupFile();
  toast('Backup descargado (todos los ejercicios)');
});
document.getElementById('btnImport').addEventListener('click', function(){
  document.getElementById('fileImport').click();
});
document.getElementById('fileImport').addEventListener('change', function(e){
  var file = e.target.files[0];
  var input = e.target;
  if(!file) return;
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés importar backups.'); input.value = ''; return; }
  var reader = new FileReader();
  reader.onload = function(){
    var incoming = null, scope = null;
    try{
      var parsed = JSON.parse(reader.result);
      if(parsed && parsed.ejercicios && Object.keys(parsed.ejercicios).length){
        incoming = normalizeStoreObj(parsed); scope = 'all';   // backup completo (multi-ejercicio)
      } else if(parsed && parsed.ingresos && parsed.gastos && parsed.dolar){
        incoming = normalizeExercise(parsed); scope = 'one';   // un solo ejercicio: va sobre el activo
      }
    }catch(err){ incoming = null; }
    if(!incoming){ toast('No se pudo leer el archivo'); return; }
    var year = STORE.activeEjercicio;
    var cfg = scope === 'all'
      ? { paragraphs: ['Esto reemplaza TODOS los ejercicios actuales por los del archivo.'],
          stats: [['Ahora en la app', statsText(storeStats(STORE))], ['El archivo trae', statsText(storeStats(incoming))]] }
      : { paragraphs: ['Esto reemplaza solo el ejercicio ' + year + ' por el contenido del archivo. Los demás años no se tocan.'],
          stats: [['Ejercicio ' + year + ' ahora', exerciseRecords(DATA) + ' registros'], ['El archivo trae', exerciseRecords(incoming) + ' registros']] };
    askConfirm({
      title: 'Importar backup',
      paragraphs: cfg.paragraphs.concat(['Antes se guarda una copia automática y vas a poder deshacerlo.']),
      stats: cfg.stats,
      confirmLabel: 'Reemplazar',
      altLabel: 'Descargar copia actual y reemplazar',
      level: 'danger'
    }).then(function(res){
      if(!res) return;
      if(res === 'alt') downloadBackupFile();
      var snap = takeSnapshot('Antes de importar un backup');
      if(scope === 'all'){
        var _reglasPrev = getReglas(), _recoPrev = getRecordatorios(), _arrPrev = STORE.arrastre, _metasPrev = STORE.metas, _iconosPrev = STORE.catIconos;
        STORE = incoming;
        if(!getReglas().length) STORE.reglas = _reglasPrev; // backups viejos no traen reglas: se conservan las actuales
        if(!getRecordatorios().length) STORE.recordatorios = _recoPrev;
        if(!STORE.arrastre && _arrPrev) STORE.arrastre = _arrPrev;
        if((!STORE.metas || !STORE.metas.length) && _metasPrev && _metasPrev.length) STORE.metas = _metasPrev; // backups viejos no traen metas de ahorro
        if((!STORE.catIconos || !Object.keys(STORE.catIconos).length) && _iconosPrev) STORE.catIconos = _iconosPrev; // ni íconos elegidos
        DATA = STORE.ejercicios[STORE.activeEjercicio];
        saveData(); resetCollapsedForActiveYear(); fillCatSelect(false); updateDescDatalist(); renderEjercicioSelect(); renderAll();
        toast('Backup importado (todos los ejercicios)', { action: undoFromSnapshot(snap, 'Importación deshecha'), duration: 12000 });
      } else {
        STORE.ejercicios[year] = incoming;
        DATA = STORE.ejercicios[year];
        saveData(); fillCatSelect(false); updateDescDatalist(); renderAll();
        toast('Backup importado en el ejercicio ' + year, { action: undoFromSnapshot(snap, 'Importación deshecha'), duration: 12000 });
      }
    });
  };
  reader.readAsText(file);
  input.value = '';
});
document.getElementById('btnReset').addEventListener('click', function(){
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés restaurar datos.'); return; }
  var year = STORE.activeEjercicio;
  var esAnioOriginal = year === DEFAULT_YEAR;
  var nuevaData = esAnioOriginal ? JSON.parse(JSON.stringify(seed)) : {};
  var nuevaN = exerciseRecords(normalizeExercise(JSON.parse(JSON.stringify(nuevaData))));
  askConfirm({
    title: esAnioOriginal ? 'Restaurar datos originales' : 'Vaciar el ejercicio ' + year,
    paragraphs: [esAnioOriginal
      ? 'Esto reemplaza los datos del ejercicio '+year+' por los datos originales del Excel.'
      : 'El ejercicio '+year+' no tiene datos originales de fábrica: esto lo vacía por completo.',
      'Antes se guarda una copia automática y vas a poder deshacerlo.'],
    stats: [['Ejercicio ' + year + ' ahora', exerciseRecords(DATA) + ' registros'], ['Quedaría con', nuevaN + ' registros']],
    confirmLabel: esAnioOriginal ? 'Restaurar' : 'Vaciar',
    altLabel: 'Descargar copia y continuar',
    level: 'danger'
  }).then(function(res){
    if(!res) return;
    if(res === 'alt') downloadBackupFile();
    var snap = takeSnapshot('Antes de ' + (esAnioOriginal ? 'restaurar datos originales' : 'vaciar el ejercicio ' + year));
    DATA = normalizeExercise(nuevaData);
    STORE.ejercicios[year] = DATA;
    saveData(); fillCatSelect(false); updateDescDatalist(); renderAll();
    toast(esAnioOriginal ? 'Datos originales restaurados' : 'Ejercicio vaciado', { action: undoFromSnapshot(snap, 'Cambio deshecho'), duration: 12000 });
  });
});

/* Recuperar la última copia automática (guardada antes de importar / restaurar / eliminar) */
document.getElementById('btnRecoverSnapshot').addEventListener('click', function(){
  if(esSoloLectura()){ toast('Estás en modo solo lectura: no podés recuperar copias.'); return; }
  var snaps = readSnaps();
  if(!snaps.length){ toast('No hay copias automáticas guardadas'); updateSnapshotButton(); return; }
  var sn = snaps[0];
  var snStore = normalizeStoreObj(sn.json);
  if(!snStore){ toast('La copia guardada está dañada'); return; }
  askConfirm({
    title: 'Recuperar copia automática',
    paragraphs: ['Vas a volver al estado que tenía la app antes de la última operación riesgosa. El estado actual también se guarda como copia, así que podés volver a él.'],
    stats: [
      ['Copia', new Date(sn.ts).toLocaleString('es-AR', {dateStyle:'short', timeStyle:'short'}) + ' · ' + sn.reason],
      ['La copia contiene', statsText(storeStats(snStore))],
      ['Ahora en la app', statsText(storeStats(STORE))]
    ],
    confirmLabel: 'Recuperar',
    danger: false
  }).then(function(ok){
    if(!ok) return;
    var cur = takeSnapshot('Antes de recuperar una copia');
    if(restoreFromJson(sn.json)) toast('Copia recuperada', { action: undoFromSnapshot(cur, 'Recuperación deshecha'), duration: 12000 });
  });
});
updateSnapshotButton();

/* ===================== CHARTS ===================== */
var CHART_COLORS = {
  ingreso:'#6EDCB0', fijo:'#E9B85C', variable:'#A98BF2', dolar:'#6FA8F5',
  neg:'#F27B7B', warn:'#F59E6B', grid:'#2A2F35', textDim:'#A3AAB1', textFaint:'#8A929A'
};
// Ancho lógico de los gráficos SVG: en celular se dibujan más angostos para que,
// al escalarse a la pantalla, los textos de los ejes no queden diminutos.
function chartW(){ return (window.innerWidth || 1024) < 640 ? 420 : 860; }
var DONUT_PALETTE = ['#E9B85C','#A98BF2','#6FA8F5','#4FC79A','#EC7FA9','#F59E6B','#8A929A'];
cargarUsdOficialCache();

function niceCeil(v){
  if(v<=0) return 1;
  var exp = Math.floor(Math.log10(v));
  var base = Math.pow(10,exp);
  var frac = v/base;
  var niceFrac = frac<=1?1:(frac<=2?2:(frac<=5?5:10));
  return niceFrac*base;
}
function compactMoney(v){
  var sign = v<0 ? '-' : '';
  v = Math.abs(v);
  if(v>=1e6) return sign+'$'+(v/1e6).toFixed(1).replace('.',',')+'M';
  if(v>=1e3) return sign+'$'+Math.round(v/1e3)+'K';
  return sign+'$'+Math.round(v);
}
function compactUsd(v){
  var sign = v<0 ? '-' : '';
  v = Math.abs(v);
  if(v>=1e3) return sign+'US$'+(v/1e3).toFixed(1).replace('.',',')+'K';
  return sign+'US$'+Math.round(v);
}

function buildBarChart(series, mode, opts){
  opts = opts || {};
  var axisFmt = opts.usd ? compactUsd : compactMoney;
  var tipFmt = opts.usd ? usd : money;
  var W=chartW(), H=300, padL=(opts.usd?70:58), padR=14, padT=14, padB=40;
  var innerW=W-padL-padR, innerH=H-padT-padB;
  var n=MESES.length;
  var maxVal;
  if(mode==='stacked'){
    var sums = MESES.map(function(_,i){ return series.reduce(function(s,se){return s+(se.data[i]||0);},0); });
    maxVal = Math.max.apply(null, sums.concat([1]));
  } else {
    var allVals = [];
    series.forEach(function(se){ allVals = allVals.concat(se.data); });
    maxVal = Math.max.apply(null, allVals.concat([1]));
  }
  var niceMax = niceCeil(maxVal);
  function gradId(color){ return 'gBar_'+color.replace(/[^a-zA-Z0-9]/g,''); }
  var defs = series.map(function(se){
    var id = gradId(se.color);
    return '<linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1">'+
      '<stop offset="0%" stop-color="'+se.color+'"/>'+
      '<stop offset="100%" stop-color="'+se.color+'" stop-opacity="0.88"/>'+
    '</linearGradient>';
  }).join('');
  var ticks=4, gridLines='', yLabels='';
  for(var t=0;t<=ticks;t++){
    var v=niceMax*t/ticks;
    var y=padT+innerH-innerH*t/ticks;
    gridLines += '<line x1="'+padL+'" y1="'+y+'" x2="'+(W-padR)+'" y2="'+y+'" stroke="'+CHART_COLORS.grid+'" stroke-width="1"/>';
    yLabels += '<text x="'+(padL-8)+'" y="'+(y+4)+'" text-anchor="end" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+axisFmt(v)+'</text>';
  }
  var groupW = innerW/n, bars='', xlabels='';
  var curIdx = currentMonthIdxForDisplay();
  MESES.forEach(function(mes,i){
    var cx = padL+groupW*i+groupW/2;
    var isCurrent = i===curIdx;
    xlabels += '<text x="'+cx+'" y="'+(H-padB+18)+'" text-anchor="middle" font-size="11" fill="'+(isCurrent?CHART_COLORS.textDim:CHART_COLORS.textFaint)+'">'+mes.slice(0,3)+'</text>';
    if(mode==='stacked'){
      var yBase = padT+innerH;
      var barW = Math.min(30, groupW*0.56);
      series.forEach(function(se){
        var v = se.data[i]||0;
        if(v<=0) return;
        var bh = innerH*v/niceMax;
        yBase -= bh;
        bars += '<rect x="'+(cx-barW/2)+'" y="'+yBase+'" width="'+barW+'" height="'+bh+'" fill="url(#'+gradId(se.color)+')" rx="3" data-tip="'+escapeHtml(mes+' · '+se.label+': '+tipFmt(v))+'"/>';
      });
    } else {
      var count = series.length, barW = Math.min(14, groupW*0.28), gap=4;
      var totalW = barW*count+gap*(count-1), startX = cx-totalW/2;
      series.forEach(function(se,si){
        var v = se.data[i]||0;
        var bh = innerH*v/niceMax;
        var x = startX+si*(barW+gap), y=padT+innerH-bh;
        bars += '<rect x="'+x+'" y="'+y+'" width="'+barW+'" height="'+Math.max(bh,0)+'" fill="url(#'+gradId(se.color)+')" rx="3" data-tip="'+escapeHtml(mes+' · '+se.label+': '+tipFmt(v))+'"/>';
      });
    }
  });
  var legend = series.map(function(se,i){
    return '<g transform="translate('+(padL+i*150)+','+(H-8)+')"><rect width="10" height="10" fill="'+se.color+'" rx="2"/><text x="14" y="9" font-size="11" fill="'+CHART_COLORS.textDim+'">'+escapeHtml(se.label)+'</text></g>';
  }).join('');
  return '<svg viewBox="0 0 '+W+' '+(H+8)+'" style="width:100%;height:auto"><defs>'+defs+'</defs>'+gridLines+yLabels+bars+xlabels+legend+'</svg>';
}

function polarXY(cx,cy,r,deg){
  var rad = deg*Math.PI/180;
  return {x: cx+r*Math.cos(rad), y: cy+r*Math.sin(rad)};
}
function donutSlice(cx,cy,rOut,rIn,a0,a1,color,label,val,total,clickable,fmtFull){
  if(a1-a0>=359.99) a1=a0+359.98;
  var largeArc = (a1-a0)>180 ? 1 : 0;
  var p1=polarXY(cx,cy,rOut,a0), p2=polarXY(cx,cy,rOut,a1);
  var p3=polarXY(cx,cy,rIn,a1), p4=polarXY(cx,cy,rIn,a0);
  var d = ['M',p1.x,p1.y,'A',rOut,rOut,0,largeArc,1,p2.x,p2.y,'L',p3.x,p3.y,'A',rIn,rIn,0,largeArc,0,p4.x,p4.y,'Z'].join(' ');
  var pct = total>0 ? (val/total*100).toFixed(1) : 0;
  var tip = escapeHtml(label+': '+(fmtFull||money)(val)+' ('+pct+'%)');
  var extra = clickable ? ' class="donut-slice" data-cat="'+escapeHtml(label)+'"' : '';
  return '<path d="'+d+'"'+extra+' data-tip="'+tip+'" fill="'+color+'"/>';
}
/* Entró vs. salió: barras = gastos de cada mes, línea = ingresos.
   La distancia entre la línea y la barra es lo que se ahorró ese mes. */
function buildFlowChart(ing, gas, opts){
  opts = opts || {};
  var axisFmt = opts.usd ? compactUsd : compactMoney;
  var tipFmt = opts.usd ? usd : money;
  var W=chartW(), H=290, padL=(opts.usd?70:58), padR=14, padT=14, padB=46;
  var innerW=W-padL-padR, innerH=H-padT-padB, n=MESES.length, step=innerW/n;
  var maxVal = Math.max.apply(null, ing.concat(gas).concat([1]));
  // escala ajustada (1 · 1,25 · 1,5 · 2 · 2,5 · 3 · 4 · 5 · 6 · 8 · 10): no deja medio gráfico vacío
  var exp = Math.pow(10, Math.floor(Math.log10(maxVal*1.08)));
  var niceMax = [1,1.25,1.5,2,2.5,3,4,5,6,8,10].map(function(k){return k*exp;}).filter(function(v){return v>=maxVal*1.08;})[0] || niceCeil(maxVal);
  var cs = getComputedStyle(document.documentElement);
  var barCol = (cs.getPropertyValue('--chart-bar')||'').trim() || '#424A52';
  var cutoff = lastRealMonthIdx();
  var maxGasIdx = -1, maxGas = -1;
  gas.forEach(function(v,i){ if((cutoff<0 || i<=cutoff) && v>maxGas){ maxGas=v; maxGasIdx=i; } });
  function y(v){ return padT + innerH - (v/niceMax)*innerH; }
  var out = '';
  for(var g=0; g<=4; g++){
    var gv = niceMax*g/4, gy = y(gv);
    out += '<line x1="'+padL+'" x2="'+(W-padR)+'" y1="'+gy+'" y2="'+gy+'" stroke="'+CHART_COLORS.grid+'" stroke-width="1"/>';
    out += '<text x="'+(padL-8)+'" y="'+(gy+4)+'" text-anchor="end" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+axisFmt(gv)+'</text>';
  }
  var barW = Math.max(6, Math.min(26, step*0.52));
  var pts = [], dots = '';
  MESES.forEach(function(mes,i){
    var cx = padL + step*i + step/2;
    var futuro = cutoff>=0 && i>cutoff;
    var tip = escapeHtml(mes+' · Entró '+tipFmt(ing[i])+' · Salió '+tipFmt(gas[i])+' · Ahorro '+tipFmt(ing[i]-gas[i]));
    var bh = Math.max(0, innerH*(gas[i]/niceMax));
    if(gas[i]>0) out += '<rect x="'+(cx-barW/2)+'" y="'+(padT+innerH-bh)+'" width="'+barW+'" height="'+bh+'" rx="4" fill="'+(i===maxGasIdx?CHART_COLORS.fijo:barCol)+'"'+(futuro?' opacity=".45"':'')+' data-tip="'+tip+'"/>';
    if(!futuro && (ing[i]>0 || i<=cutoff)){
      pts.push(cx+','+y(ing[i]));
      dots += '<circle cx="'+cx+'" cy="'+y(ing[i])+'" r="3.5" fill="'+CHART_COLORS.ingreso+'" data-tip="'+tip+'"/>';
    }
    var isCur = i===currentMonthIdxForDisplay();
    out += '<text x="'+cx+'" y="'+(H-padB+18)+'" text-anchor="middle" font-size="11" fill="'+(isCur?CHART_COLORS.textDim:CHART_COLORS.textFaint)+'"'+(isCur?' font-weight="600"':'')+'>'+mes.slice(0,3)+'</text>';
  });
  if(pts.length>1) out += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+CHART_COLORS.ingreso+'" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
  out += dots;
  var ly = H-10;
  out += '<g transform="translate('+padL+','+ly+')"><line x1="0" x2="16" y1="-4" y2="-4" stroke="'+CHART_COLORS.ingreso+'" stroke-width="2.5"/><text x="22" y="0" font-size="11" fill="'+CHART_COLORS.textDim+'">Entró</text>'+
    '<rect x="78" y="-10" width="10" height="10" rx="2" fill="'+barCol+'"/><text x="94" y="0" font-size="11" fill="'+CHART_COLORS.textDim+'">Salió</text>'+
    (maxGasIdx>=0?'<rect x="146" y="-10" width="10" height="10" rx="2" fill="'+CHART_COLORS.fijo+'"/><text x="162" y="0" font-size="11" fill="'+CHART_COLORS.textDim+'">Mes más caro</text>':'')+'</g>';
  return '<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto">'+out+'</svg>';
}

function buildDonutChart(catTotals, opts){
  // Se mantiene el nombre por compatibilidad: ahora dibuja un ranking de barras
  // horizontales, que se lee mucho mejor que una torta (sobre todo en celular).
  opts = opts || {};
  var fmtFull = opts.usd ? usd : money;
  var entries = Object.keys(catTotals).map(function(c){return {cat:c, val:catTotals[c]};}).filter(function(e){return e.val>0;});
  if(!entries.length){
    return '<div class="empty-state compact">Todavía no hay gastos cargados.<button type="button" class="empty-link" data-goto-tab="gastos">Ir a Gastos</button></div>';
  }
  entries.sort(function(a,b){return b.val-a.val;});
  var top = entries.slice(0,8);
  var rest = entries.slice(8);
  var restSum = rest.reduce(function(s,e){return s+e.val;},0);
  if(restSum>0) top.push({cat:'Otras '+rest.length, val:restSum, otras:true});
  var total = entries.reduce(function(s,e){return s+e.val;},0) || 1;
  var max = top[0].val || 1;
  var fijas = {};
  CAT_FIJAS.concat((DATA.customCategorias && DATA.customCategorias.Fijo) || []).forEach(function(c){ fijas[c]=1; });
  return '<div class="rank-list">'+top.map(function(e){
    var pct = Math.round(e.val/total*100);
    var col = e.otras ? 'var(--text-faint)' : (fijas[e.cat] ? 'var(--fijo)' : 'var(--variable)');
    var attrs = e.otras ? '' : ' data-cat="'+escapeHtml(e.cat)+'" role="button" tabindex="0" title="Ver los gastos de '+escapeHtml(e.cat)+'"';
    return '<div class="rank-row'+(e.otras?'':' clickable')+'"'+attrs+'>'+
      '<span class="rank-name">'+catMiniIco(e.cat, e.otras ? 'otras' : (fijas[e.cat] ? 'fijo' : 'var'))+escapeHtml(e.cat)+'</span>'+
      '<span class="rank-track"><span class="rank-fill" style="width:'+Math.max(2,Math.round(e.val/max*100))+'%;background:'+col+'"></span></span>'+
      '<span class="rank-amt">'+fmtFull(e.val)+'</span><span class="rank-pct">'+pct+'%</span></div>';
  }).join('')+'</div>'+
  '<div class="chart-legend-row"><span class="chart-legend-item"><span class="chart-legend-swatch" style="background:var(--fijo)"></span>Fijo</span><span class="chart-legend-item"><span class="chart-legend-swatch" style="background:var(--variable)"></span>Variable</span><span class="chart-legend-item">Tocá una categoría para ver sus gastos</span></div>';
}

function buildLineChart(data, opts){
  opts = opts || {};
  var tipFmt = opts.usd ? usd : money;
  var W=chartW(),H=260,padL=58,padR=14,padT=14,padB=40;
  var innerW=W-padL-padR, innerH=H-padT-padB;
  var maxVal=Math.max.apply(null, data.concat([0]));
  var minVal=Math.min.apply(null, data.concat([0]));
  var range=(maxVal-minVal)||1, n=data.length;
  var stepX=innerW/(n-1);
  function xFor(i){return padL+stepX*i;}
  function yFor(v){return padT+innerH-(v-minVal)/range*innerH;}
  var zeroY=yFor(0);
  // cutoffIdx = último índice con dato real (resto del array todavía no
  // transcurrió). Sin esto, los meses futuros se dibujaban como si el
  // saldo cayera a $0, lo cual es engañoso. -1 = ningún mes con datos aún.
  var cutoff = (opts.cutoffIdx===undefined || opts.cutoffIdx===null) ? n-1 : Math.max(-1, Math.min(n-1, opts.cutoffIdx));
  var gridLines='<line x1="'+padL+'" y1="'+zeroY+'" x2="'+(W-padR)+'" y2="'+zeroY+'" stroke="'+CHART_COLORS.textFaint+'" stroke-width="1" stroke-dasharray="3,3"/>';
  var realPts = cutoff>=0 ? data.slice(0,cutoff+1).map(function(v,i){return xFor(i)+','+yFor(v);}).join(' ') : '';
  var futurePts = (cutoff>=0 && cutoff<n-1) ? data.slice(cutoff).map(function(v,i){return xFor(cutoff+i)+','+yFor(v);}).join(' ') : '';
  var areaPts = cutoff>=0 ? ('M'+xFor(0)+','+zeroY+' '+data.slice(0,cutoff+1).map(function(v,i){return 'L'+xFor(i)+','+yFor(v);}).join(' ')+' L'+xFor(cutoff)+','+zeroY+' Z') : '';
  var dots=data.map(function(v,i){
    if(i>cutoff) return ''; // mes todavía no transcurrido: sin punto, para no sugerir un dato real
    return '<circle cx="'+xFor(i)+'" cy="'+yFor(v)+'" r="3.5" fill="'+(v>=0?CHART_COLORS.ingreso:CHART_COLORS.neg)+'" data-tip="'+escapeHtml(MESES[i]+': '+tipFmt(v))+'"/>';
  }).join('');
  var xlabels=MESES.map(function(m,i){
    return '<text x="'+xFor(i)+'" y="'+(H-padB+18)+'" text-anchor="middle" font-size="11" fill="'+CHART_COLORS.textFaint+'"'+(i>cutoff?' opacity="0.45"':'')+'>'+m.slice(0,3)+'</text>';
  }).join('');
  return '<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto">'+
    '<defs><linearGradient id="gRestArea" x1="0" y1="0" x2="0" y2="1">'+
      '<stop offset="0%" stop-color="'+CHART_COLORS.dolar+'" stop-opacity="0.32"/>'+
      '<stop offset="100%" stop-color="'+CHART_COLORS.dolar+'" stop-opacity="0"/>'+
    '</linearGradient></defs>'+
    (areaPts ? '<path d="'+areaPts+'" fill="url(#gRestArea)"/>' : '')+
    gridLines+
    (futurePts ? '<polyline points="'+futurePts+'" fill="none" stroke="'+CHART_COLORS.textFaint+'" stroke-width="1.5" stroke-dasharray="4,4" opacity="0.55"/>' : '')+
    (realPts ? '<polyline points="'+realPts+'" fill="none" stroke="'+CHART_COLORS.dolar+'" stroke-width="2"/>' : '')+
    dots+xlabels+'</svg>';
}

/* ----- Referencia dólar / conversión USD equivalente ----- */
function dolarValorMensual(){
  // Valor promedio de cambio registrado en "Compra Dólar" para cada mes (null si no hay datos)
  return MESES.map(function(mes){
    var ops = DATA.dolar.filter(function(x){return x.mes===mes && (+x.valor||0)>0;});
    if(!ops.length) return null;
    var sum = ops.reduce(function(s,x){return s+(+x.valor||0);},0);
    return sum/ops.length;
  });
}
function dolarValorConCarry(valores){
  // Para poder convertir meses sin cotización propia, arrastra la última conocida
  var last=null;
  return valores.map(function(v){ if(v!==null && v!==undefined){ last=v; return v; } return last; });
}
function buildDolarRefChart(valores, fuentes){
  fuentes = fuentes || valores.map(function(v){ return (v===null||v===undefined) ? null : 'compra'; });
  var known = valores.filter(function(v){return v!==null && v!==undefined;});
  if(!known.length){
    return '<div class="empty-state compact">Todavía no registraste compras de dólares ni se pudo traer la cotización del dólar (necesitás conexión a internet al menos una vez).<button type="button" class="empty-link" data-goto-tab="dolar">Ir a Dólar</button></div>';
  }
  var W=chartW(),H=260,padL=58,padR=14,padT=14,padB=40;
  var innerW=W-padL-padR, innerH=H-padT-padB;
  var maxVal=Math.max.apply(null, known), minVal=Math.min.apply(null, known);
  if(maxVal===minVal){ maxVal+=maxVal*0.1+1; minVal-=minVal*0.1; }
  var range=(maxVal-minVal)||1, n=valores.length;
  var stepX=innerW/(n-1);
  function xFor(i){return padL+stepX*i;}
  function yFor(v){return padT+innerH-(v-minVal)/range*innerH;}
  var ticks=4, gridLines='', yLabels='';
  for(var t=0;t<=ticks;t++){
    var v=minVal+range*t/ticks;
    var y=yFor(v);
    gridLines += '<line x1="'+padL+'" y1="'+y+'" x2="'+(W-padR)+'" y2="'+y+'" stroke="'+CHART_COLORS.grid+'" stroke-width="1"/>';
    yLabels += '<text x="'+(padL-8)+'" y="'+(y+4)+'" text-anchor="end" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+money(v)+'</text>';
  }
  var segs=[], curSeg=[];
  valores.forEach(function(v,i){
    if(v===null || v===undefined){ if(curSeg.length){segs.push(curSeg); curSeg=[];} return; }
    curSeg.push(xFor(i)+','+yFor(v));
  });
  if(curSeg.length) segs.push(curSeg);
  var lines = segs.map(function(seg){
    return '<polyline points="'+seg.join(' ')+'" fill="none" stroke="'+CHART_COLORS.dolar+'" stroke-width="2"/>';
  }).join('');
  var areas = segs.map(function(seg){
    var pts = seg.map(function(p){return p;});
    var firstX = pts[0].split(',')[0], lastX = pts[pts.length-1].split(',')[0];
    var floorY = padT+innerH;
    return '<path d="M'+firstX+','+floorY+' L'+pts.join(' L')+' L'+lastX+','+floorY+' Z" fill="url(#gDolarRefArea)"/>';
  }).join('');
  var dots = valores.map(function(v,i){
    if(v===null||v===undefined) return '';
    var esOficial = fuentes[i]==='oficial';
    var tip = esOficial ? (MESES[i]+': '+money(v)+' /USD (promedio '+usdNombre()+' del mes)') : (MESES[i]+': '+money(v)+' /USD (tu compra registrada, sin cotización '+usdNombre()+' disponible)');
    return esOficial
      ? '<circle cx="'+xFor(i)+'" cy="'+yFor(v)+'" r="3.5" fill="'+CHART_COLORS.dolar+'" data-tip="'+escapeHtml(tip)+'"/>'
      : '<circle cx="'+xFor(i)+'" cy="'+yFor(v)+'" r="3.5" fill="var(--surface)" stroke="'+CHART_COLORS.dolar+'" stroke-width="2" data-tip="'+escapeHtml(tip)+'"/>';
  }).join('');
  var xlabels=MESES.map(function(m,i){
    return '<text x="'+xFor(i)+'" y="'+(H-padB+18)+'" text-anchor="middle" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+m.slice(0,3)+'</text>';
  }).join('');
  var svg = '<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto">'+
    '<defs><linearGradient id="gDolarRefArea" x1="0" y1="0" x2="0" y2="1">'+
      '<stop offset="0%" stop-color="'+CHART_COLORS.dolar+'" stop-opacity="0.28"/>'+
      '<stop offset="100%" stop-color="'+CHART_COLORS.dolar+'" stop-opacity="0"/>'+
    '</linearGradient></defs>'+
    gridLines+yLabels+areas+lines+dots+xlabels+'</svg>';
  var legend = '<div class="chart-legend-row">'+
      '<div class="chart-legend-item"><span style="width:9px;height:9px;border-radius:50%;background:'+CHART_COLORS.dolar+';display:inline-block;"></span>Promedio '+usdNombre()+' del mes</div>'+
      '<div class="chart-legend-item"><span style="width:9px;height:9px;border-radius:50%;background:var(--surface);border:2px solid '+CHART_COLORS.dolar+';display:inline-block;"></span>Tu compra (sin cotización '+usdNombre()+' disponible)</div>'+
    '</div>';
  return svg+legend;
}

/* ----- Presupuesto vs. Real por categoría ----- */
function buildPresupuestoChart(mesSel){
  var m = computeMonth(mesSel);
  var rows = [];
  function collect(tipo, porCat){
    Object.keys(porCat).forEach(function(cat){
      var presu = DATA.presupuestos[presuKey(tipo, cat)];
      if(!presu || presu<=0) return;
      rows.push({tipo:tipo, cat:cat, real:porCat[cat]||0, presu:presu});
    });
  }
  collect('Fijo', m.fijosPorCat);
  collect('Variable', m.variablesPorCat);
  var proj = null; try{ proj = projectMonth(); }catch(_e){}
  var usaProy = !!(proj && proj.confiable && proj.mes===mesSel && proj.hoy<proj.dias);
  rows.forEach(function(r){
    r.proy = (usaProy && r.tipo==='Variable' && proj.catProy[r.cat]!==undefined) ? proj.catProy[r.cat] : r.real;
  });
  if(!rows.length){
    return '<div class="empty-state compact">No hay presupuestos definidos todavía.<button type="button" class="empty-link" onclick="document.querySelector(\'[data-tab=presupuestos]\').click()">Configurar presupuestos</button></div>';
  }
  rows.sort(function(a,b){ return (b.real/b.presu) - (a.real/a.presu); });
  var rowsHtml = rows.map(function(r){
    var pct = r.presu>0 ? (r.real/r.presu*100) : 0;
    var hayProy = usaProy && r.tipo==='Variable' && r.proy>r.real+0.5;
    var barMax = Math.max(r.real, r.presu, hayProy?r.proy:0, 1);
    var wReal = Math.min(100, r.real/barMax*100);
    var wProy = hayProy ? Math.min(100, r.proy/barMax*100) : wReal;
    var pctProy = r.presu>0 ? r.proy/r.presu*100 : 0;
    var proyTxt = hayProy ? '<div class="pchart-proj-line pchart-proj-amt'+(pctProy>100?' over':'')+'">Proyección: '+money(r.proy)+' ('+Math.round(pctProy)+'% del tope)</div>' : '';
    var wPresu = Math.min(100, r.presu/barMax*100);
    var color = pct>100 ? CHART_COLORS.neg : (pct>=80 ? CHART_COLORS.warn : CHART_COLORS.ingreso);
    var badgeClass = pct>100 ? 'var-bad' : (pct>=80 ? 'var-warn' : 'var-good');
    var badgeTxt = Math.round(pct) + '% usado';
    return '<div class="pchart-row">'+
      '<div class="pchart-top"><span class="pchart-cat">'+catMiniIco(r.cat, r.tipo==='Fijo' ? 'fijo' : 'var')+escapeHtml(r.cat)+' <span style="opacity:.55;font-size:12px;">('+r.tipo+')</span></span>'+
      '<span class="pchart-vals">'+money(r.real)+' / '+money(r.presu)+' <span class="var-badge '+badgeClass+'">'+badgeTxt+'</span></span></div>'+
      '<div class="pchart-track" data-tip="'+escapeHtml(r.cat+': '+money(r.real)+' de '+money(r.presu)+' presupuestados ('+Math.round(pct)+'%)')+'">'+
        (hayProy ? '<div class="pchart-proj" style="left:'+wReal+'%;width:'+Math.max(0,wProy-wReal)+'%;"></div>' : '')+
        '<div class="pchart-fill" style="width:'+wReal+'%;background:'+color+';"></div>'+
        '<div class="pchart-marker" style="left:'+wPresu+'%;"></div>'+
      '</div>'+proyTxt+'</div>';
  }).join('');
  var legend = '<div class="chart-legend-row">'+
      '<div class="chart-legend-item"><span class="chart-legend-swatch" style="background:'+CHART_COLORS.ingreso+';"></span>Bajo control (&lt;80%)</div>'+
      '<div class="chart-legend-item"><span class="chart-legend-swatch" style="background:'+CHART_COLORS.warn+';"></span>Cerca del límite (80–100%)</div>'+
      '<div class="chart-legend-item"><span class="chart-legend-swatch" style="background:'+CHART_COLORS.neg+';"></span>Excedido (&gt;100%)</div>'+
      '<div class="chart-legend-item"><span style="width:2px;height:12px;background:var(--text-faint);display:inline-block;"></span>Tope del presupuesto</div>'+
      (usaProy ? '<div class="chart-legend-item"><span class="chart-legend-swatch pchart-proj-swatch"></span>Proyección a fin de mes (ritmo actual)</div>' : '')+
    '</div>';
  return rowsHtml+legend;
}
function renderPresupuestoChart(){
  var sel = document.getElementById('presuChartMes');
  document.getElementById('chartPresupuesto').innerHTML = buildPresupuestoChart(sel.value || MESES[0]);
}

/* ----- Gastos por etiqueta (corte transversal a las categorías) ----- */
function renderEtiquetasChart(){
  var host = document.getElementById('chartEtiquetas'), sel = document.getElementById('etiquetasChartMes');
  if(!host || !sel) return;
  if(!sel.options.length){
    sel.innerHTML = '<option value="">Todo el año</option>'+MESES.map(function(m){ return '<option>'+m+'</option>'; }).join('');
  }
  var mes = sel.value, anio = STORE.activeEjercicio, conConst = constantesOn(), porTag = {}, sinTag = {total:0, n:0};
  DATA.gastos.forEach(function(g){
    if(mes && g.mes!==mes) return;
    var m = +g.monto || 0;
    if(conConst){ var f = ipcFactorMes(anio, MESES.indexOf(g.mes)); if(f) m = m*f; }
    if(!g.etiquetas || !g.etiquetas.length){ sinTag.total += m; sinTag.n++; return; }
    g.etiquetas.forEach(function(t){
      var k = tagKey(t), o = porTag[k] || (porTag[k] = {nombre:t, total:0, n:0});
      o.total += m; o.n++;
    });
  });
  var rows = Object.keys(porTag).map(function(k){ return porTag[k]; }).sort(function(a,b){ return b.total-a.total; });
  if(!rows.length){
    host.innerHTML = '<div class="empty-state compact">Todavía no etiquetaste ningún gasto'+(mes?' en '+mes:'')+'.<button type="button" class="empty-link" data-goto-tab="gastos">Ir a Gastos</button></div>';
    return;
  }
  var max = Math.max.apply(null, rows.map(function(r){ return r.total; }).concat([1]));
  host.innerHTML = rows.map(function(r){
    var w = Math.max(2, Math.round(Math.abs(r.total)/max*100));
    var tip = '#'+r.nombre+': '+money(r.total)+' en '+r.n+' gasto(s)';
    return '<div class="pchart-row"><div class="pchart-top"><span class="pchart-cat">#'+escapeHtml(r.nombre)+' <span style="opacity:.55;font-size:12px;">('+r.n+')</span></span>'+
      '<span class="pchart-vals">'+money(r.total)+'</span></div>'+
      '<div class="pchart-track" data-tip="'+escapeHtml(tip)+'"><div class="pchart-fill" style="width:'+w+'%;background:'+CHART_COLORS.variable+';"></div></div></div>';
  }).join('') +
  '<div class="reco-note">Un gasto con varias etiquetas suma en cada una, por eso los totales pueden superar el gasto real.'+
  (sinTag.n ? ' Sin etiqueta: '+money(sinTag.total)+' en '+sinTag.n+' gasto(s).' : '')+(conConst ? ' Valores en pesos constantes.' : '')+'</div>';
}
document.getElementById('etiquetasChartMes').addEventListener('change', renderEtiquetasChart);

/* ----- Tasa de ahorro mensual ----- */
function buildSavingsRateChart(months, metaPct){
  var data = months.map(function(m){
    return m.totalIngresos>0 ? (m.restanteMes/m.totalIngresos*100) : null;
  });
  var W=chartW(),H=280,padL=50,padR=14,padT=14,padB=40;
  var innerW=W-padL-padR, innerH=H-padT-padB;
  var known = data.filter(function(v){return v!==null;});
  var hasNeg = known.some(function(v){return v<0;});
  var yFor, zeroY, niceMax, metaOffScale, ticks=4, gridLines='', yLabels='';
  if(!hasNeg){
    // Sin meses negativos: usamos escala de 0 hacia arriba basada en los datos reales
    // (ignorando la meta), así un ahorro chico se sigue viendo con buena altura de barra.
    var maxKnown = known.length ? Math.max.apply(null, known) : 0;
    niceMax = niceCeil(Math.max(maxKnown*1.35, 3));
    metaOffScale = metaPct > niceMax;
    yFor = function(v){ return padT+innerH - (v/niceMax)*innerH; };
    zeroY = yFor(0);
    for(var t=0;t<=ticks;t++){
      var v = niceMax*t/ticks;
      var y = yFor(v);
      gridLines += '<line x1="'+padL+'" y1="'+y+'" x2="'+(W-padR)+'" y2="'+y+'" stroke="'+CHART_COLORS.grid+'" stroke-width="1"/>';
      yLabels += '<text x="'+(padL-8)+'" y="'+(y+4)+'" text-anchor="end" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+Math.round(v)+'%</text>';
    }
  } else {
    // Hay algún mes negativo: mantenemos la escala simétrica alrededor de 0.
    var maxAbs = Math.max.apply(null, known.map(Math.abs).concat([metaPct, 10]));
    niceMax = niceCeil(maxAbs*1.15);
    metaOffScale = false;
    yFor = function(v){ return padT+innerH/2 - (v/niceMax)*(innerH/2); };
    zeroY = yFor(0);
    for(var t=-ticks;t<=ticks;t+=2){
      var v = niceMax*t/ticks;
      var y = yFor(v);
      gridLines += '<line x1="'+padL+'" y1="'+y+'" x2="'+(W-padR)+'" y2="'+y+'" stroke="'+CHART_COLORS.grid+'" stroke-width="1"/>';
      yLabels += '<text x="'+(padL-8)+'" y="'+(y+4)+'" text-anchor="end" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+Math.round(v)+'%</text>';
    }
  }
  var metaY = metaOffScale ? padT : yFor(metaPct);
  var n=MESES.length, groupW=innerW/n, bars='', xlabels='';
  var curIdx = currentMonthIdxForDisplay();
  MESES.forEach(function(mes,i){
    var cx = padL+groupW*i+groupW/2;
    xlabels += '<text x="'+cx+'" y="'+(H-padB+18)+'" text-anchor="middle" font-size="11" fill="'+(i===curIdx?CHART_COLORS.textDim:CHART_COLORS.textFaint)+'">'+mes.slice(0,3)+'</text>';
    var v = data[i];
    if(v===null) return;
    var barW = Math.min(26, groupW*0.5);
    var y0 = yFor(Math.max(v,0)), y1 = yFor(Math.min(v,0));
    var h = Math.max(1, y1-y0);
    var color = v<0 ? CHART_COLORS.neg : (v>=metaPct ? CHART_COLORS.ingreso : CHART_COLORS.fijo);
    bars += '<rect x="'+(cx-barW/2)+'" y="'+y0+'" width="'+barW+'" height="'+h+'" fill="'+color+'" rx="3" data-tip="'+escapeHtml(mes+': '+v.toFixed(1)+'% ahorrado sobre el ingreso')+'"/>';
  });
  var metaLabel = metaOffScale ? ('Meta '+metaPct+'% ↑ (fuera de escala)') : ('Meta '+metaPct+'%');
  var metaLine = '<line x1="'+padL+'" y1="'+metaY+'" x2="'+(W-padR)+'" y2="'+metaY+'" stroke="'+CHART_COLORS.dolar+'" stroke-width="1.4" stroke-dasharray="5,4"/>'+
    '<text x="'+(W-padR)+'" y="'+(metaY-5)+'" text-anchor="end" font-size="11" fill="'+CHART_COLORS.dolar+'">'+metaLabel+'</text>';
  var zeroLine = '<line x1="'+padL+'" y1="'+zeroY+'" x2="'+(W-padR)+'" y2="'+zeroY+'" stroke="'+CHART_COLORS.textFaint+'" stroke-width="1"/>';
  var svg = '<svg viewBox="0 0 '+W+' '+(H+8)+'" style="width:100%;height:auto">'+gridLines+yLabels+zeroLine+bars+metaLine+xlabels+'</svg>';
  var legend = '<div class="chart-legend-row">'+
      '<div class="chart-legend-item"><span class="chart-legend-swatch" style="background:'+CHART_COLORS.ingreso+';"></span>Meta cumplida</div>'+
      '<div class="chart-legend-item"><span class="chart-legend-swatch" style="background:'+CHART_COLORS.fijo+';"></span>Ahorró, pero bajo la meta</div>'+
      '<div class="chart-legend-item"><span class="chart-legend-swatch" style="background:'+CHART_COLORS.neg+';"></span>Mes negativo</div>'+
      '<div class="chart-legend-item"><span class="chart-legend-line"></span>Meta configurada</div>'+
    '</div>';
  return svg+legend;
}
function renderAhorroChart(){
  var months = MESES.map(computeMonth);
  var meta = parseFloat(document.getElementById('ahorroMeta').value);
  if(isNaN(meta)) meta = 20;
  document.getElementById('chartAhorro').innerHTML = buildSavingsRateChart(months, meta);
}

/* ----- Dólar de referencia elegible (oficial / blue / MEP) y pesos constantes (inflación) — ArgentinaDatos -----
   A diferencia de "Evolución del dólar (referencia)" (que usa TU precio de compra cargado
   a mano), esto usa la cotización de mercado real de cada mes, así que sirve para ver si
   perdiste o ganaste poder adquisitivo en dólares, más allá de a cuánto compraste vos.
   Todo se guarda en caché local y se pide una vez por sesión. Los accesos son "perezosos" (leen de
   localStorage cuando hace falta) para no depender del orden en que se ejecuta el resto del archivo. */
var USD_CACHE_KEY = 'libroGastos_usdCache_v2';               // {oficial:{'2026-03':1032.5,…}, blue:{…}, bolsa:{…}}
var USD_OFICIAL_CACHE_KEY = 'libroGastos_usdOficialCache_v1'; // versión anterior (solo oficial): se migra sola
var USD_TIPO_KEY = 'libroGastos_usdTipo';
var CONST_KEY = 'libroGastos_pesosConstantes';
var USD_TIPOS = {oficial:{nombre:'oficial'}, blue:{nombre:'blue'}, bolsa:{nombre:'MEP'}};
var _usdCacheAll = null, _usdStates = null;
function usdCacheAll(){
  if(_usdCacheAll) return _usdCacheAll;
  var all = {oficial:{}, blue:{}, bolsa:{}};
  try{
    var raw = localStorage.getItem(USD_CACHE_KEY);
    if(raw){
      var p = JSON.parse(raw) || {};
      Object.keys(all).forEach(function(t){ if(p[t] && typeof p[t]==='object') all[t] = p[t]; });
    } else {
      var old = localStorage.getItem(USD_OFICIAL_CACHE_KEY);
      if(old) all.oficial = JSON.parse(old) || {};
    }
  }catch(e){}
  _usdCacheAll = all;
  return all;
}
function usdTipoActual(){
  var t = 'oficial';
  try{ t = localStorage.getItem(USD_TIPO_KEY) || 'oficial'; }catch(e){}
  return USD_TIPOS[t] ? t : 'oficial';
}
function usdNombre(){ return USD_TIPOS[usdTipoActual()].nombre; }
function usdFetchState(tipo){ _usdStates = _usdStates || {}; return _usdStates[tipo || usdTipoActual()] || 'idle'; }
function usdSetFetchState(tipo, st){ _usdStates = _usdStates || {}; _usdStates[tipo] = st; }
function cargarUsdOficialCache(){ usdCacheAll(); }
function guardarUsdOficialCache(){
  try{ localStorage.setItem(USD_CACHE_KEY, JSON.stringify(usdCacheAll())); }catch(e){}
}
function usdOficialKey(anio, mesIdx){ return anio+'-'+String(mesIdx+1).padStart(2,'0'); }
function usdOficialPromedioMes(anio, mesIdx){   // promedio mensual (venta) del dólar elegido
  var v = usdCacheAll()[usdTipoActual()][usdOficialKey(anio, mesIdx)];
  return (v===undefined) ? null : v;
}
function fetchUsdOficialHistorico(onDone){
  var tipo = usdTipoActual();
  if(usdFetchState(tipo)==='loading') return;
  usdSetFetchState(tipo, 'loading');
  fetch('https://api.argentinadatos.com/v1/cotizaciones/dolares/'+tipo)
    .then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
    .then(function(rows){
      var sums={}, counts={};
      (rows||[]).forEach(function(r){
        if(!r || !r.fecha || !(+r.venta>0)) return;
        var key = String(r.fecha).slice(0,7); // "YYYY-MM"
        sums[key] = (sums[key]||0) + (+r.venta);
        counts[key] = (counts[key]||0) + 1;
      });
      var cache = usdCacheAll()[tipo];
      Object.keys(sums).forEach(function(key){ cache[key] = sums[key]/counts[key]; });
      guardarUsdOficialCache();
      usdSetFetchState(tipo, 'done');
      if(onDone) onDone(null);
    })
    .catch(function(err){
      usdSetFetchState(tipo, 'error');
      if(onDone) onDone(err);
    });
}

/* Pesos constantes: se llevan los montos de cada mes a pesos del último mes con inflación publicada.
   Índice encadenado con la inflación mensual (%); un mes sin dato en el medio cuenta como 0 %. */
var IPC_CACHE_KEY = 'libroGastos_ipcCache_v1';
var _ipcData = null, _ipcState = 'idle', _ipcMemo = null;
function ipcData(){
  if(_ipcData) return _ipcData;
  var d = {};
  try{ var raw = localStorage.getItem(IPC_CACHE_KEY); if(raw) d = JSON.parse(raw) || {}; }catch(e){}
  _ipcData = d;
  return d;
}
function constantesOn(){ try{ return localStorage.getItem(CONST_KEY)==='1'; }catch(e){ return false; } }
function fetchIpc(onDone){
  if(_ipcState==='loading') return;
  _ipcState = 'loading';
  fetch('https://api.argentinadatos.com/v1/finanzas/indices/inflacion')
    .then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
    .then(function(rows){
      var tmp = {}, maxAbs = 0;
      (rows||[]).forEach(function(r){
        if(!r || !r.fecha) return;
        var v = +r.valor; if(!isFinite(v)) return;
        tmp[String(r.fecha).slice(0,7)] = v;
        maxAbs = Math.max(maxAbs, Math.abs(v));
      });
      // Por si la API entregara fracciones (0,025) en vez de porcentajes (2,5): ninguna serie argentina real tiene todos los meses por debajo de 1 %.
      if(maxAbs>0 && maxAbs<1) Object.keys(tmp).forEach(function(k){ tmp[k] = tmp[k]*100; });
      if(!Object.keys(tmp).length) throw new Error('sin datos');
      _ipcData = tmp; _ipcMemo = null;
      try{ localStorage.setItem(IPC_CACHE_KEY, JSON.stringify(tmp)); }catch(e){}
      _ipcState = 'done';
      if(onDone) onDone(null);
    })
    .catch(function(err){ _ipcState = 'error'; if(onDone) onDone(err); });
}
function ipcIndice(){
  if(_ipcMemo) return _ipcMemo;
  var d = ipcData(), keys = Object.keys(d).sort();
  if(!keys.length) return null;
  var first = keys[0], last = keys[keys.length-1], idx = {}, y = +first.slice(0,4), m = +first.slice(5,7), acum = 1, k = first;
  for(var guard=0; guard<1200; guard++){
    acum *= 1 + (+d[k]||0)/100; idx[k] = acum;
    if(k===last) break;
    m++; if(m>12){ m = 1; y++; }
    k = y+'-'+String(m).padStart(2,'0');
  }
  _ipcMemo = {idx:idx, first:first, last:last};
  return _ipcMemo;
}
// Factor para llevar un monto de ese mes a pesos del último mes con dato. null = sin dato (mes anterior a la serie o sin cargar).
function ipcFactorMes(anio, mesIdx){
  var t = ipcIndice(); if(!t) return null;
  var key = usdOficialKey(anio, mesIdx);
  if(key < t.first) return null;
  var base = t.idx[t.last], i = key > t.last ? base : t.idx[key];   // meses todavía sin inflación publicada: sin ajuste
  return base/i;
}
function ipcBaseLabel(){ var t = ipcIndice(); return t ? MESES[+t.last.slice(5,7)-1]+' '+t.last.slice(0,4) : ''; }

function buildUsdOficialChart(gastosPesos, usdEquivArr){
  var known = usdEquivArr.filter(function(v){return v!==null && v!==undefined;});
  if(!known.length){
    return '<div class="empty-state">Todavía no se pudo traer la cotización histórica (necesitás conexión a internet al menos una vez).</div>';
  }
  var W=chartW(),H=260,padL=58,padR=64,padT=14,padB=40;
  var innerW=W-padL-padR, innerH=H-padT-padB;
  var n=MESES.length;
  var maxPesos = Math.max.apply(null, gastosPesos.concat([1]));
  var maxUsd = Math.max.apply(null, known.concat([1]));
  var stepX = innerW/(n-1);
  function xFor(i){return padL+stepX*i;}
  function yForPesos(v){return padT+innerH-(v/maxPesos)*innerH;}
  function yForUsd(v){return padT+innerH-(v/maxUsd)*innerH;}
  var ticks=4, gridLines='', yLabelsL='', yLabelsR='';
  for(var t=0;t<=ticks;t++){
    var y = padT+innerH-innerH*t/ticks;
    gridLines += '<line x1="'+padL+'" y1="'+y+'" x2="'+(W-padR)+'" y2="'+y+'" stroke="'+CHART_COLORS.grid+'" stroke-width="1"/>';
    yLabelsL += '<text x="'+(padL-8)+'" y="'+(y+4)+'" text-anchor="end" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+compactMoney(maxPesos*t/ticks)+'</text>';
    yLabelsR += '<text x="'+(W-padR+8)+'" y="'+(y+4)+'" text-anchor="start" font-size="11" fill="'+CHART_COLORS.dolar+'">'+compactUsd(maxUsd*t/ticks)+'</text>';
  }
  var pesosPts = gastosPesos.map(function(v,i){return xFor(i)+','+yForPesos(v);}).join(' ');
  var pesosDots = gastosPesos.map(function(v,i){
    return '<circle cx="'+xFor(i)+'" cy="'+yForPesos(v)+'" r="3" fill="'+CHART_COLORS.neg+'" data-tip="'+escapeHtml(MESES[i]+': '+money(v)+' de gasto')+'"/>';
  }).join('');
  var segs=[], curSeg=[];
  usdEquivArr.forEach(function(v,i){
    if(v===null||v===undefined){ if(curSeg.length){segs.push(curSeg); curSeg=[];} return; }
    curSeg.push(xFor(i)+','+yForUsd(v));
  });
  if(curSeg.length) segs.push(curSeg);
  var usdLines = segs.map(function(seg){
    return '<polyline points="'+seg.join(' ')+'" fill="none" stroke="'+CHART_COLORS.dolar+'" stroke-width="2"/>';
  }).join('');
  var usdDots = usdEquivArr.map(function(v,i){
    if(v===null||v===undefined) return '';
    return '<circle cx="'+xFor(i)+'" cy="'+yForUsd(v)+'" r="3.5" fill="'+CHART_COLORS.dolar+'" data-tip="'+escapeHtml(MESES[i]+': '+usd(v)+' equivalentes (dólar '+usdNombre()+')')+'"/>';
  }).join('');
  var xlabels = MESES.map(function(mes,i){
    return '<text x="'+xFor(i)+'" y="'+(H-padB+18)+'" text-anchor="middle" font-size="11" fill="'+CHART_COLORS.textFaint+'">'+mes.slice(0,3)+'</text>';
  }).join('');
  var legend = '<g transform="translate('+padL+','+(H-8)+')">'+
      '<rect width="10" height="10" fill="'+CHART_COLORS.neg+'" rx="2"/><text x="14" y="9" font-size="11" fill="'+CHART_COLORS.textDim+'">Gasto en pesos</text>'+
    '</g><g transform="translate('+(padL+150)+','+(H-8)+')">'+
      '<rect width="10" height="10" fill="'+CHART_COLORS.dolar+'" rx="2"/><text x="14" y="9" font-size="11" fill="'+CHART_COLORS.textDim+'">Gasto en USD '+usdNombre()+' (eje der.)</text>'+
    '</g>';
  return '<svg viewBox="0 0 '+W+' '+(H+8)+'" style="width:100%;height:auto">'+gridLines+yLabelsL+yLabelsR+
    '<polyline points="'+pesosPts+'" fill="none" stroke="'+CHART_COLORS.neg+'" stroke-width="2"/>'+
    usdLines+pesosDots+usdDots+xlabels+legend+'</svg>';
}

/* ----- Gasto hormiga ----- */
function renderHormiga(){
  var mesSel = document.getElementById('hormigaMes').value;
  var umbral = parseMoneyValue(document.getElementById('hormigaUmbral').value);
  if(isNaN(umbral) || umbral<=0) umbral = 10000;
  var minOc = parseInt(document.getElementById('hormigaMinOcurrencias').value, 10);
  if(isNaN(minOc) || minOc<2) minOc = 3;

  var arr = DATA.gastos.filter(function(g){
    return (!mesSel || g.mes===mesSel) && (+g.monto||0) > 0 && (+g.monto||0) < umbral;
  });

  var groups = {};
  arr.forEach(function(g){
    var key = (g.desc && g.desc.trim()) ? (g.cat+' · '+g.desc.trim()) : g.cat;
    if(!groups[key]) groups[key] = {name:key, count:0, total:0};
    groups[key].count += 1;
    groups[key].total += (+g.monto||0);
  });
  var hormigas = Object.keys(groups).map(function(k){return groups[k];}).filter(function(g){return g.count>=minOc;});
  hormigas.sort(function(a,b){return b.total-a.total;});

  var container = document.getElementById('hormigaContent');
  if(!hormigas.length){
    container.innerHTML = '<div class="empty-state">No se detectaron gastos hormiga con estos filtros ('+money(umbral)+', mín. '+minOc+' veces).</div>';
    return;
  }
  var totalGastado = hormigas.reduce(function(s,g){return s+g.total;},0);
  var totalOcurrencias = hormigas.reduce(function(s,g){return s+g.count;},0);
  var periodo = mesSel ? mesSel : 'el año';
  var summary = '<div class="hormiga-summary">Gastaste <b>'+money(totalGastado)+'</b> en <b>'+totalOcurrencias+'</b> compras chicas durante '+periodo+' — repartidas en '+hormigas.length+' '+(hormigas.length===1?'concepto':'conceptos')+' recurrentes.</div>';
  var list = '<div class="hormiga-list">'+hormigas.map(function(g){
    return '<div class="hormiga-row"><span class="hr-name">'+escapeHtml(g.name)+'</span><span class="hr-count">×'+g.count+'</span><span class="hr-total">'+money(g.total)+'</span></div>';
  }).join('')+'</div>';
  container.innerHTML = summary+list;
}

function refreshChartThemeColors(){
  // Los charts se dibujan como SVG con colores fijos en JS; los releemos
  // de las variables CSS activas para que respeten el tema claro/oscuro.
  var cs = getComputedStyle(document.documentElement);
  function v(name, fallback){ var val = cs.getPropertyValue(name).trim(); return val || fallback; }
  CHART_COLORS.ingreso = v('--ingreso', CHART_COLORS.ingreso);
  CHART_COLORS.fijo = v('--fijo', CHART_COLORS.fijo);
  CHART_COLORS.variable = v('--variable', CHART_COLORS.variable);
  CHART_COLORS.dolar = v('--dolar', CHART_COLORS.dolar);
  CHART_COLORS.neg = v('--neg', CHART_COLORS.neg);
  CHART_COLORS.warn = v('--warn', CHART_COLORS.warn);
  CHART_COLORS.grid = v('--line', CHART_COLORS.grid);
  CHART_COLORS.textDim = v('--text-dim', CHART_COLORS.textDim);
  CHART_COLORS.textFaint = v('--text-faint', CHART_COLORS.textFaint);
}

function computeMonthForYear(year, mes){
  var ex = STORE.ejercicios[String(year)];
  if(!ex) return null;
  var prevDATA = DATA;
  try{ DATA = ex; return computeMonthBase(mes); } finally { DATA = prevDATA; }
}
function renderComparacionInteranual(){
  var card = document.getElementById('chartCardComparacion');
  var yearSel = document.getElementById('compYearSel');
  var metricSel = document.getElementById('compMetricSel');
  var chartEl = document.getElementById('chartComparacion');
  var noteEl = document.getElementById('compMesNote');
  if(!card || !yearSel || !metricSel || !chartEl || !noteEl) return;
  var anioActivo = STORE.activeEjercicio;
  var otros = ejercicioYears().filter(function(y){ return y !== String(anioActivo); }).sort().reverse();
  var optsKey = otros.join(',');
  if(yearSel.getAttribute('data-opts') !== optsKey){
    var prevVal = yearSel.value;
    yearSel.innerHTML = otros.map(function(y){ return '<option value="'+y+'">Año '+y+'</option>'; }).join('');
    yearSel.setAttribute('data-opts', optsKey);
    if(otros.indexOf(prevVal)!==-1) yearSel.value = prevVal;
  }
  var _secH = card.previousElementSibling;
  card.classList.toggle('sec-off', !otros.length);
  if(_secH && _secH.matches && _secH.matches('h2.chart-section')) _secH.classList.toggle('sec-off', !otros.length);
  if(window.__chartIndexRefresh) window.__chartIndexRefresh();
  if(!otros.length){
    chartEl.innerHTML = '<div class="empty-state compact">Todavía no tenés otro ejercicio cargado para comparar. Creá un año anterior o posterior para habilitar esta comparación.<button type="button" class="empty-link" data-click-sel="#btnNuevoEjercicio">Crear ejercicio</button></div>';
    noteEl.textContent = '';
    return;
  }
  var compYear = yearSel.value || otros[0];
  var metric = metricSel.value || 'gastos';
  var metricKey = metric==='ingresos' ? 'totalIngresos' : metric==='restante' ? 'totalRestante' : 'totalGastos';
  var dataActivo = MESES.map(function(m){ return computeMonthBase(m)[metricKey]; });
  var dataComp = MESES.map(function(m){ var r = computeMonthForYear(compYear, m); return r ? r[metricKey] : 0; });
  var colorActivo = metric==='ingresos' ? CHART_COLORS.ingreso : (metric==='restante' ? CHART_COLORS.dolar : CHART_COLORS.neg);
  chartEl.innerHTML = buildBarChart([
    {label:'Año '+anioActivo, color:colorActivo, data:dataActivo},
    {label:'Año '+compYear, color:CHART_COLORS.textFaint, data:dataComp}
  ], 'grouped');
  var curIdx = currentMonthIdxForDisplay();
  if(curIdx === -1){
    noteEl.textContent = '';
  } else {
    var vActivo = dataActivo[curIdx], vComp = dataComp[curIdx];
    var metricLabel = metric==='ingresos' ? 'de ingresos' : (metric==='restante' ? 'de restante' : 'de gastos');
    var txt = MESES[curIdx]+' '+anioActivo+': '+money(vActivo)+'  ·  '+MESES[curIdx]+' '+compYear+': '+money(vComp);
    if(vComp !== 0){
      var delta = (vActivo-vComp)/Math.abs(vComp)*100;
      txt += '  ('+(delta>=0?'+':'')+delta.toFixed(1)+'% '+metricLabel+' interanual)';
    }
    noteEl.textContent = txt;
  }
}
(function setupComparacionInteranual(){
  var yearSel = document.getElementById('compYearSel');
  var metricSel = document.getElementById('compMetricSel');
  if(!yearSel || !metricSel) return;
  yearSel.addEventListener('change', renderComparacionInteranual);
  metricSel.addEventListener('change', renderComparacionInteranual);
})();
/* ===== Metas de ahorro por objetivo (independiente de la meta de tasa de ahorro) ===== */
function getMetas(){ if(!Array.isArray(STORE.metas)) STORE.metas = []; return STORE.metas; }
function metaAportado(m){ return (m.aportes||[]).reduce(function(s,a){ return s+(+a.monto||0); },0); }
function moneyMeta(v, moneda){ return moneda==='USD' ? usd(v) : money(v); }
var ICON_META_PLUS = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
var ICON_META_ARCHIVE = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>';

function metaCardHtml(m){
  var aportado = metaAportado(m);
  var objetivo = +m.objetivo || 0;
  var pct = objetivo>0 ? Math.min(100, Math.round(aportado/objetivo*100)) : 0;
  var cumplida = objetivo>0 && aportado>=objetivo;
  var falta = Math.max(0, objetivo-aportado);
  var aportesOrdenados = (m.aportes||[]).slice().sort(function(a,b){ return (b.fecha||'').localeCompare(a.fecha||''); });
  var aportesHtml = aportesOrdenados.slice(0,5).map(function(a){
    return '<div class="meta-aporte-row"><span>'+(a.fecha?formatFechaCorta(a.fecha):'')+(a.nota?(' · '+escapeHtml(a.nota)):'')+'</span><span class="meta-aporte-monto">'+moneyMeta(a.monto, m.moneda)+'</span><button type="button" class="meta-aporte-del" data-del-aporte="'+escapeHtml(a.id)+'" data-meta="'+escapeHtml(m.id)+'" title="Quitar este aporte" aria-label="Quitar aporte">'+ICON_DEL+'</button></div>';
  }).join('');
  var masAportes = aportesOrdenados.length>5 ? '<div class="meta-note">+ '+(aportesOrdenados.length-5)+' aporte(s) más</div>' : '';
  return '<div class="meta-card'+(cumplida?' is-cumplida':'')+'" data-meta-id="'+escapeHtml(m.id)+'">'+
    '<div class="meta-head"><div><div class="meta-nombre">'+escapeHtml(m.nombre)+'</div><div class="meta-nombre-sub">'+(cumplida?'🎉 Meta cumplida':'Objetivo: '+moneyMeta(objetivo, m.moneda))+'</div></div>'+
    '<div class="meta-actions">'+
      '<button type="button" class="meta-icon-btn" data-aporte="'+escapeHtml(m.id)+'" title="Agregar aporte" aria-label="Agregar aporte">'+ICON_META_PLUS+'</button>'+
      '<button type="button" class="meta-icon-btn" data-edit-meta="'+escapeHtml(m.id)+'" title="Editar" aria-label="Editar meta">'+ICON_EDIT+'</button>'+
      '<button type="button" class="meta-icon-btn" data-arch-meta="'+escapeHtml(m.id)+'" title="'+(m.archivada?'Reactivar':'Archivar')+'" aria-label="'+(m.archivada?'Reactivar meta':'Archivar meta')+'">'+ICON_META_ARCHIVE+'</button>'+
      '<button type="button" class="meta-icon-btn meta-del" data-del-meta="'+escapeHtml(m.id)+'" title="Eliminar" aria-label="Eliminar meta">'+ICON_DEL+'</button>'+
    '</div></div>'+
    '<div class="meta-bar-track"><div class="meta-bar-fill" style="width:'+pct+'%"></div></div>'+
    '<div class="meta-sub-row"><span>'+moneyMeta(aportado, m.moneda)+' de '+moneyMeta(objetivo, m.moneda)+'</span><span class="meta-pct">'+pct+'%</span></div>'+
    (cumplida ? '' : (falta>0 ? '<div class="meta-note">Falta '+moneyMeta(falta, m.moneda)+'</div>' : ''))+
    (aportesHtml ? '<div class="meta-aportes-list">'+aportesHtml+masAportes+'</div>' : '')+
  '</div>';
}
function renderMetas(){
  var box = document.getElementById('metasBox');
  if(!box) return;
  var metas = getMetas();
  if(!metas.length){
    box.innerHTML = '<div class="empty-state">Todavía no armaste ninguna meta. Usá "+ Nueva meta" para arrancar (ej. "Vacaciones: $500.000").</div>';
  } else {
    var showArchived = box.getAttribute('data-show-arch')==='1';
    var activas = metas.filter(function(m){ return !m.archivada; });
    var archivadas = metas.filter(function(m){ return m.archivada; });
    var lista = showArchived ? metas : activas;
    var html = lista.map(metaCardHtml).join('');
    if(!lista.length) html = '<div class="empty-state compact">No tenés metas activas.</div>';
    if(archivadas.length){
      html += '<button type="button" class="ghost-btn" id="btnToggleMetasArch" style="margin-top:4px;">'+(showArchived?'Ocultar archivadas':'Ver archivadas ('+archivadas.length+')')+'</button>';
    }
    box.innerHTML = html;
  }
  try{ renderMetasResumen(); }catch(_e){}
}
/* ----- Progreso de metas (solo lectura) para la pestaña Gráficos ----- */
function metaResumenCardHtml(m){
  var aportado = metaAportado(m);
  var objetivo = +m.objetivo || 0;
  var pct = objetivo>0 ? Math.min(100, Math.round(aportado/objetivo*100)) : 0;
  var cumplida = objetivo>0 && aportado>=objetivo;
  return '<div class="meta-card'+(cumplida?' is-cumplida':'')+'">'+
    '<div class="meta-head"><div><div class="meta-nombre">'+escapeHtml(m.nombre)+'</div><div class="meta-nombre-sub">'+(cumplida?'🎉 Meta cumplida':'Objetivo: '+moneyMeta(objetivo, m.moneda))+'</div></div></div>'+
    '<div class="meta-bar-track"><div class="meta-bar-fill" style="width:'+pct+'%"></div></div>'+
    '<div class="meta-sub-row"><span>'+moneyMeta(aportado, m.moneda)+' de '+moneyMeta(objetivo, m.moneda)+'</span><span class="meta-pct">'+pct+'%</span></div>'+
  '</div>';
}
function renderMetasResumen(){
  var box = document.getElementById('metasResumenBox');
  if(!box) return;
  var activas = getMetas().filter(function(m){ return !m.archivada; });
  var gestionarBtn = '<button type="button" class="ghost-btn" style="margin-top:8px;" onclick="activarTab(\'presupuestos\')">Gestionar metas →</button>';
  if(!activas.length){
    box.innerHTML = '<div class="empty-state compact">Todavía no tenés metas de ahorro activas.</div>'+gestionarBtn;
    return;
  }
  box.innerHTML = activas.map(metaResumenCardHtml).join('') + gestionarBtn;
}
function openMetaForm(existing){
  return new Promise(function(resolve){
    var prev=document.activeElement, ov=document.createElement('div'); ov.className='account-overlay open';
    var box=document.createElement('div'); box.className='account-box confirm-box'; box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
    box.innerHTML = '<h3 style="margin-bottom:10px">'+(existing?'Editar meta':'Nueva meta')+'</h3>'+
      '<form id="metaForm"><div class="meta-form-grid">'+
      '<div class="field field-wide"><label>Nombre</label><input type="text" id="metaNombre" placeholder="Ej. Vacaciones" required maxlength="40" autocomplete="off"></div>'+
      '<div class="field"><label>Objetivo</label><input type="text" inputmode="decimal" id="metaObjetivo" class="money-input" placeholder="500000" required></div>'+
      '<div class="field"><label>Moneda</label><select id="metaMoneda"><option value="ARS">Pesos (ARS)</option><option value="USD">Dólares (USD)</option></select></div>'+
      '</div><div class="confirm-actions"><button type="button" class="ghost-btn" id="metaCancel">Cancelar</button><button type="submit" class="btn btn-accent-ingreso">Guardar</button></div></form>';
    ov.appendChild(box); document.body.appendChild(ov);
    var nombreInp=box.querySelector('#metaNombre'), objInp=box.querySelector('#metaObjetivo'), monInp=box.querySelector('#metaMoneda');
    nombreInp.value = existing ? existing.nombre : '';
    if(existing){ setMoneyInputValue(objInp, existing.objetivo); monInp.value = existing.moneda||'ARS'; }
    function done(v){ document.removeEventListener('keydown',onKey,true); ov.remove(); if(prev&&prev.focus) prev.focus(); resolve(v); }
    function onKey(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); done(null); } }
    document.addEventListener('keydown',onKey,true);
    box.querySelector('#metaCancel').addEventListener('click',function(){ done(null); });
    ov.addEventListener('click',function(e){ if(e.target===ov) done(null); });
    box.querySelector('#metaForm').addEventListener('submit',function(e){
      e.preventDefault();
      var nombre=nombreInp.value.trim();
      var objetivo=parseMoneyValue(objInp.value);
      if(!nombre || isNaN(objetivo) || objetivo<=0){ toast('Revisá el nombre y el objetivo.'); return; }
      done({nombre:nombre, objetivo:objetivo, moneda:monInp.value});
    });
    nombreInp.focus();
  });
}
function openAporteForm(){
  return new Promise(function(resolve){
    var prev=document.activeElement, ov=document.createElement('div'); ov.className='account-overlay open';
    var box=document.createElement('div'); box.className='account-box confirm-box'; box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
    box.innerHTML = '<h3 style="margin-bottom:10px">Agregar aporte</h3>'+
      '<form id="aporteForm"><div class="meta-form-grid">'+
      '<div class="field"><label>Monto</label><input type="text" inputmode="decimal" id="aporteMonto" class="money-input" placeholder="0" required></div>'+
      '<div class="field"><label>Fecha</label><input type="date" id="aporteFecha"></div>'+
      '<div class="field field-wide"><label>Nota (opcional)</label><input type="text" id="aporteNota" maxlength="40" placeholder="Ej. aguinaldo" autocomplete="off"></div>'+
      '</div><div class="confirm-actions"><button type="button" class="ghost-btn" id="aporteCancel">Cancelar</button><button type="submit" class="btn btn-accent-ingreso">Agregar</button></div></form>';
    ov.appendChild(box); document.body.appendChild(ov);
    var montoInp=box.querySelector('#aporteMonto'), fechaInp=box.querySelector('#aporteFecha'), notaInp=box.querySelector('#aporteNota');
    fechaInp.value = formatFechaISO(new Date());
    function done(v){ document.removeEventListener('keydown',onKey,true); ov.remove(); if(prev&&prev.focus) prev.focus(); resolve(v); }
    function onKey(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); done(null); } }
    document.addEventListener('keydown',onKey,true);
    box.querySelector('#aporteCancel').addEventListener('click',function(){ done(null); });
    ov.addEventListener('click',function(e){ if(e.target===ov) done(null); });
    box.querySelector('#aporteForm').addEventListener('submit',function(e){
      e.preventDefault();
      var monto=parseMoneyValue(montoInp.value);
      if(isNaN(monto) || monto<=0){ toast('Revisá el monto.'); return; }
      done({monto:monto, fecha:fechaInp.value||formatFechaISO(new Date()), nota:notaInp.value.trim()});
    });
    montoInp.focus();
  });
}
(function setupMetas(){
  var btnNueva = document.getElementById('btnNuevaMeta');
  var box = document.getElementById('metasBox');
  if(!btnNueva || !box) return;
  btnNueva.addEventListener('click', async function(e){
    e.stopPropagation();
    if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
    var r = await openMetaForm(null);
    if(!r) return;
    getMetas().push({id:uid('meta'), nombre:r.nombre, objetivo:r.objetivo, moneda:r.moneda, creada:formatFechaISO(new Date()), aportes:[]});
    saveData(); renderMetas();
    toast('Meta creada');
  });
  box.addEventListener('click', async function(e){
    var t = e.target;
    if(t.closest('#btnToggleMetasArch')){
      box.setAttribute('data-show-arch', box.getAttribute('data-show-arch')==='1' ? '0' : '1');
      renderMetas();
      return;
    }
    var bAporte = t.closest('[data-aporte]');
    if(bAporte){
      if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
      var m = getMetas().filter(function(x){return x.id===bAporte.getAttribute('data-aporte');})[0]; if(!m) return;
      var r1 = await openAporteForm();
      if(!r1) return;
      if(!Array.isArray(m.aportes)) m.aportes=[];
      m.aportes.push({id:uid('apt'), monto:r1.monto, fecha:r1.fecha, nota:r1.nota});
      saveData(); renderMetas();
      toast(metaAportado(m) >= (+m.objetivo||0) ? '¡Meta "'+m.nombre+'" cumplida!' : 'Aporte agregado');
      return;
    }
    var bEdit = t.closest('[data-edit-meta]');
    if(bEdit){
      if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
      var m2 = getMetas().filter(function(x){return x.id===bEdit.getAttribute('data-edit-meta');})[0]; if(!m2) return;
      var r2 = await openMetaForm(m2);
      if(!r2) return;
      m2.nombre=r2.nombre; m2.objetivo=r2.objetivo; m2.moneda=r2.moneda;
      saveData(); renderMetas();
      toast('Meta actualizada');
      return;
    }
    var bArch = t.closest('[data-arch-meta]');
    if(bArch){
      if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
      var m3 = getMetas().filter(function(x){return x.id===bArch.getAttribute('data-arch-meta');})[0]; if(!m3) return;
      m3.archivada = !m3.archivada;
      saveData(); renderMetas();
      toast(m3.archivada ? 'Meta archivada' : 'Meta reactivada');
      return;
    }
    var bDel = t.closest('[data-del-meta]');
    if(bDel){
      if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
      var m4 = getMetas().filter(function(x){return x.id===bDel.getAttribute('data-del-meta');})[0]; if(!m4) return;
      var ok = await askConfirm({title:'Eliminar meta', paragraphs:['Se borra "'+m4.nombre+'" junto con los '+(m4.aportes||[]).length+' aporte(s) registrados. No hay forma de deshacerlo.'], confirmLabel:'Eliminar', level:'danger'});
      if(!ok) return;
      STORE.metas = getMetas().filter(function(x){return x.id!==m4.id;});
      saveData(); renderMetas();
      toast('Meta eliminada');
      return;
    }
    var bDelApt = t.closest('[data-del-aporte]');
    if(bDelApt){
      if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
      var m5 = getMetas().filter(function(x){return x.id===bDelApt.getAttribute('data-meta');})[0]; if(!m5) return;
      m5.aportes = (m5.aportes||[]).filter(function(a){return a.id!==bDelApt.getAttribute('data-del-aporte');});
      saveData(); renderMetas();
      toast('Aporte quitado');
      return;
    }
  });
})();

var _chartNarrow = chartW() < 860;
window.addEventListener('resize', function(){
  var narrow = chartW() < 860;
  if(narrow === _chartNarrow) return;
  _chartNarrow = narrow;
  if(document.body.getAttribute('data-tab') === 'graficos') renderGraficos();
});
/* Conclusiones del año arriba de Gráficos: los números que importan, en palabras. */
function renderChartInsights(months){
  var box = document.getElementById('chartInsights'); if(!box) return;
  var cut = lastRealMonthIdx();
  if(cut<0){ box.innerHTML=''; return; }
  var real = months.slice(0, cut+1);
  var ing = real.reduce(function(s,m){return s+m.totalIngresos;},0);
  var gas = real.reduce(function(s,m){return s+m.totalGastos;},0);
  if(ing<=0 && gas<=0){ box.innerHTML=''; return; }
  var ahorro = ing-gas, pctAh = ing>0 ? Math.round(ahorro/ing*100) : 0;
  var conGasto = real.map(function(m,i){return {m:m,i:i};}).filter(function(x){return x.m.totalGastos>0;});
  var caro = conGasto.slice().sort(function(a,b){return b.m.totalGastos-a.m.totalGastos;})[0];
  var caroCats = caro ? Object.keys(caro.m.variablesPorCat).sort(function(a,b){return caro.m.variablesPorCat[b]-caro.m.variablesPorCat[a];}).slice(0,2) : [];
  var fijosMeses = real.filter(function(m){return m.totalFijos>0;});
  var fIni = fijosMeses.length ? fijosMeses[0].totalFijos : 0, fFin = fijosMeses.length ? fijosMeses[fijosMeses.length-1].totalFijos : 0;
  var fPct = (fIni>0 && fijosMeses.length>1) ? Math.round((fFin-fIni)/fIni*100) : null;
  var prom = conGasto.length ? gas/conGasto.length : 0;
  function card(lbl, val, sub, cls){
    return '<div class="insight"><div class="insight-lbl">'+lbl+'</div><div class="insight-val'+(cls?' '+cls:'')+'">'+val+'</div><div class="insight-sub">'+sub+'</div></div>';
  }
  var html = card(ahorro>=0?'Ahorraste en el año':'Gastaste de más en el año', money(Math.abs(ahorro)), ing>0 ? Math.abs(pctAh)+'% de lo que entró' : 'Sin ingresos cargados', ahorro>=0?'pos':'neg');
  if(caro) html += card('Mes más caro', MESES[caro.i], money(caro.m.totalGastos)+(caroCats.length?' · '+caroCats.join(' y '):''), '');
  if(fPct!==null) html += card(fPct>=0?'Tus fijos subieron':'Tus fijos bajaron', (fPct>=0?'+':'−')+Math.abs(fPct)+'%', 'de '+compactMoney(fIni)+' a '+compactMoney(fFin)+' por mes', 'fijo');
  html += card('Gasto promedio por mes', money(prom), conGasto.length+' '+(conGasto.length===1?'mes':'meses')+' con gastos', '');
  var frase = '';
  var cur = currentMonthIdxForDisplay();
  if(cur>=0 && months[cur].totalGastos>0 && prom>0 && conGasto.length>1){
    var dif = Math.round((months[cur].totalGastos-prom)/prom*100);
    frase = 'En '+MESES[cur]+' llevás '+money(months[cur].totalGastos)+': '+(Math.abs(dif)<3 ? 'en línea con tu promedio.' : (Math.abs(dif)+'% '+(dif>0?'más':'menos')+' que tu promedio mensual.'));
  }
  box.innerHTML = '<div class="insight-grid">'+html+'</div>'+(frase?'<p class="insight-note">'+frase+'</p>':'');
}

function renderGraficos(){
  refreshChartThemeColors();
  try{ renderComparacionInteranual(); }catch(_e){}
  try{ renderMetas(); }catch(_e){}
  var months = MESES.map(computeMonth);
  var enUsd = document.getElementById('toggleUsdEquiv').checked;
  var anioActivo = STORE.activeEjercicio;
  var constOn = constantesOn();
  var valores = dolarValorMensual();
  var valoresConv = dolarValorConCarry(valores);
  // Siempre preferimos el promedio oficial de ese mes (API ArgentinaDatos);
  // solo si todavía no lo tenemos, usamos como respaldo la cotización de
  // compra propia (con arrastre) para no dejar el mes en cero.
  function convUsd(v, i, on){
    if(!on){
      if(!constOn) return v;
      var f = ipcFactorMes(anioActivo, i);        // pesos constantes (solo donde no se eligió USD)
      return (f===null || f===undefined) ? v : v*f;
    }
    var rate = usdOficialPromedioMes(anioActivo, i);
    if(rate===null || rate===undefined) rate = valoresConv[i];
    return rate ? v/rate : 0;
  }
  document.getElementById('chartIngGas').innerHTML = buildFlowChart(
    months.map(function(m,i){return convUsd(m.totalIngresos,i,enUsd);}),
    months.map(function(m,i){return convUsd(m.totalGastos,i,enUsd);}),
    {usd:enUsd});
  try{ renderChartInsights(months); }catch(_e){}

  var fijoVarMode = document.getElementById('fijoVarChartMode').value;
  var fijoVarUsdLabel = document.getElementById('fijoVarUsdLabel');
  var noteEl = document.getElementById('usdOficialNote');
  if(fijoVarMode==='usdoficial'){
    fijoVarUsdLabel.style.display = 'none';
    var usdOfEquivArr = months.map(function(m,i){
      var rate = usdOficialPromedioMes(anioActivo, i);
      return rate ? (m.totalGastos/rate) : null;
    });
    document.getElementById('chartFijoVar').innerHTML = buildUsdOficialChart(
      months.map(function(m){return m.totalGastos;}), usdOfEquivArr
    );
    var hasAnyUsdOf = usdOfEquivArr.some(function(v){return v!==null;});
    var usdSt = usdFetchState();
    if(usdSt==='loading'){
      noteEl.textContent = 'Actualizando cotización histórica del dólar '+usdNombre()+'...';
    } else if(usdSt==='error' && !hasAnyUsdOf){
      noteEl.textContent = 'No se pudo traer la cotización (sin conexión) y todavía no hay datos guardados.';
    } else if(usdSt==='error'){
      noteEl.textContent = 'No se pudo actualizar recién (sin conexión) — mostrando la última cotización guardada.';
    } else if(!hasAnyUsdOf){
      noteEl.textContent = 'Necesitás conexión a internet al menos una vez para traer la cotización histórica.';
    } else {
      noteEl.textContent = 'Fuente: promedio mensual del dólar '+usdNombre()+' (venta), vía ArgentinaDatos.';
    }
  } else {
    fijoVarUsdLabel.style.display = '';
    var enUsdFijoVar = document.getElementById('toggleUsdFijoVar').checked;
    noteEl.textContent = '';
    document.getElementById('chartFijoVar').innerHTML = buildBarChart([
      {label:'Fijos', color:CHART_COLORS.fijo, data:months.map(function(m,i){return convUsd(m.totalFijos,i,enUsdFijoVar);})},
      {label:'Variables', color:CHART_COLORS.variable, data:months.map(function(m,i){return convUsd(m.totalVariables,i,enUsdFijoVar);})}
    ], 'stacked', {usd:enUsdFijoVar});
  }

  var enUsdDonut = document.getElementById('toggleUsdDonut').checked;
  var catTotals = {};
  months.forEach(function(m,i){
    Object.keys(m.fijosPorCat).forEach(function(c){ catTotals[c]=(catTotals[c]||0)+convUsd(m.fijosPorCat[c],i,enUsdDonut); });
    Object.keys(m.variablesPorCat).forEach(function(c){ catTotals[c]=(catTotals[c]||0)+convUsd(m.variablesPorCat[c],i,enUsdDonut); });
  });
  document.getElementById('chartDonut').innerHTML = buildDonutChart(catTotals, {usd:enUsdDonut});

  var enUsdRestante = document.getElementById('toggleUsdRestante').checked;
  document.getElementById('chartRestante').innerHTML = buildLineChart(
    months.map(function(m,i){return convUsd(m.totalRestante,i,enUsdRestante);}), {usd:enUsdRestante, cutoffIdx: lastRealMonthIdx()}
  );

  // "Evolución del dólar (referencia)": siempre usa el promedio oficial
  // histórico (ArgentinaDatos) para cada mes, haya o no compra propia
  // registrada. Si por algún motivo todavía no está la cotización oficial
  // de ese mes (ej: sin conexión), se completa con la compra propia para
  // no dejar huecos en la línea.
  var valoresRef = [], fuentesRef = [];
  MESES.forEach(function(mes, i){
    var oficial = usdOficialPromedioMes(anioActivo, i);
    if(oficial!==null && oficial!==undefined){ valoresRef.push(oficial); fuentesRef.push('oficial'); return; }
    var v = valores[i];
    if(v!==null && v!==undefined){ valoresRef.push(v); fuentesRef.push('compra'); }
    else { valoresRef.push(null); fuentesRef.push(null); }
  });
  document.getElementById('chartDolarRef').innerHTML = buildDolarRefChart(valoresRef, fuentesRef);


  renderPresupuestoChart();
  try{ renderEtiquetasChart(); }catch(_e){}
  renderAhorroChart();

  if(usdFetchState()==='idle'){
    fetchUsdOficialHistorico(function(){ renderGraficos(); });
  }
  if(constOn && _ipcState==='idle'){
    fetchIpc(function(){ renderGraficos(); });
  }
  renderChartPrefsNote(constOn);

  renderHormiga();
}

/* Aviso bajo los controles de moneda (pesos constantes) */
function renderChartPrefsNote(constOn){
  var el = document.getElementById('chartPrefsNote'); if(!el) return;
  if(!constOn){ el.textContent = ''; return; }
  var t = ipcIndice();
  if(_ipcState==='loading' && !t) el.textContent = 'Trayendo la inflación mensual...';
  else if(!t) el.textContent = 'No se pudo traer la inflación (sin conexión) y todavía no hay datos guardados.';
  else el.textContent = 'Pesos constantes de '+ipcBaseLabel()+', último mes con inflación publicada (vía ArgentinaDatos). Los meses sin dato publicado quedan sin ajustar, y donde elegís USD se usa el dólar sin ajuste por inflación.';
}
(function setupMonedaGraficos(){
  var sel = document.getElementById('usdTipoSel'), tg = document.getElementById('toggleConstantes');
  if(!sel || !tg) return;
  sel.value = usdTipoActual(); tg.checked = constantesOn();
  sel.addEventListener('change', function(){
    try{ localStorage.setItem(USD_TIPO_KEY, sel.value); }catch(e){}
    if(usdFetchState()==='error') usdSetFetchState(usdTipoActual(), 'idle');   // reintenta si la última vez falló
    renderGraficos();
  });
  tg.addEventListener('change', function(){
    try{ localStorage.setItem(CONST_KEY, tg.checked ? '1' : '0'); }catch(e){}
    if(_ipcState==='error') _ipcState = 'idle';
    renderGraficos();
  });
})();

/* ----- Tarjetas colapsables (Gráficos y Presupuestos), con estado guardado por tarjeta -----
   Cada tarjeta con id recuerda si el usuario la dejó abierta o cerrada (localStorage),
   para que "ocultar" un gráfico sea una preferencia real y no algo que se resetea
   cada vez que se recarga la página. Las tarjetas sin id (poco frecuentes) solo
   colapsan/expanden durante la sesión, como antes. */
var CHART_COLLAPSE_PREFIX = 'libroGastos_chartCollapse_';
/* "Topes por categoría" era dos tarjetas (fijos y variables); ahora es una. Si el usuario tenía alguna abierta, queda abierta. */
(function migrateTopesCollapse(){
  try{
    if(localStorage.getItem(CHART_COLLAPSE_PREFIX+'chartCardTopes')!==null) return;
    var a = localStorage.getItem(CHART_COLLAPSE_PREFIX+'chartCardTopesFijo'), b = localStorage.getItem(CHART_COLLAPSE_PREFIX+'chartCardTopesVariable');
    if(a===null && b===null) return;
    localStorage.setItem(CHART_COLLAPSE_PREFIX+'chartCardTopes', (a!=='0' && b!=='0') ? '1' : '0');
  }catch(e){}
})();
(function restoreChartCollapseState(){
  document.querySelectorAll('.chart-grid .chart-card[id]').forEach(function(card){
    var saved = null;
    try{ saved = localStorage.getItem(CHART_COLLAPSE_PREFIX+card.id); }catch(e){}
    if(saved === null) return; // sin preferencia guardada: se respeta el default del HTML
    var collapsed = saved === '1';
    card.classList.toggle('collapsed', collapsed);
    var chevron = card.querySelector('.grp-chevron');
    if(chevron) chevron.classList.toggle('is-collapsed', collapsed);
  });
})();
(function setupChartCollapse(){
  document.querySelectorAll('.chart-grid').forEach(function(grid){
    grid.addEventListener('click', function(e){
      var head = e.target.closest('[data-chart-toggle]');
      if(!head) return;
      var card = head.closest('.chart-card');
      if(!card) return;
      card.classList.toggle('collapsed');
      var collapsed = card.classList.contains('collapsed');
      var chevron = head.querySelector('.grp-chevron');
      if(chevron) chevron.classList.toggle('is-collapsed', collapsed);
      if(card.id){
        try{ localStorage.setItem(CHART_COLLAPSE_PREFIX+card.id, collapsed ? '1' : '0'); }catch(err){}
      }
    });
  });
})();

/* ----- Tooltip propio para los gráficos (reemplaza el title nativo del navegador) ----- */
(function setupChartTooltips(){
  var tipEl = document.createElement('div');
  tipEl.className = 'chart-tooltip';
  document.body.appendChild(tipEl);
  function showTip(x, y, text){
    tipEl.textContent = text;
    tipEl.style.left = x+'px';
    tipEl.style.top = (y-10)+'px';
    tipEl.classList.add('show');
  }
  function hideTip(){ tipEl.classList.remove('show'); }
  var graficosView = document.getElementById('view-graficos');
  if(!graficosView) return;
  graficosView.addEventListener('pointermove', function(e){
    var target = e.target.closest('[data-tip]');
    if(target) showTip(e.clientX, e.clientY, target.getAttribute('data-tip'));
    else hideTip();
  });
  graficosView.addEventListener('pointerdown', function(e){
    var target = e.target.closest('[data-tip]');
    if(target) showTip(e.clientX, e.clientY, target.getAttribute('data-tip'));
  });
  graficosView.addEventListener('pointerleave', hideTip);
  document.addEventListener('pointerdown', function(e){
    if(!e.target.closest('[data-tip]')) hideTip();
  });
})();

/* ----- Click en el donut (porción o leyenda): abre la búsqueda filtrada por esa categoría ----- */
function openCategorySearch(cat){
  openSearch();
  searchInput.value = cat;
  renderSearchResults();
  setTimeout(function(){ searchInput.focus(); searchInput.select(); }, 10);
}
(function setupPresuResumen(){
  var el = document.getElementById('presuResumen'); if(!el) return;
  el.addEventListener('click', function(e){
    if(!e.target.closest('[data-pr-edit]')) return;
    var card = document.getElementById('chartCardTopes'); if(!card) return;
    card.classList.remove('collapsed');
    var ch = card.querySelector('.grp-chevron'); if(ch) ch.classList.remove('is-collapsed');
    card.scrollIntoView({behavior:'smooth', block:'start'});
    var inp = card.querySelector('input'); if(inp) setTimeout(function(){ inp.focus({preventScroll:true}); }, 400);
  });
})();
(function setupInicio(){
  var grid = document.getElementById('inicioGrid');
  if(grid){
    function go(e){ var t = e.target.closest('[data-cat]'); if(t) openCategorySearch(t.getAttribute('data-cat')); }
    grid.addEventListener('click', go);
    grid.addEventListener('keydown', function(e){ if(e.key==='Enter'||e.key===' '){ var t=e.target.closest('[data-cat]'); if(t){ e.preventDefault(); go(e); } } });
  }
  var btn = document.getElementById('btnToggleTabla'), view = document.getElementById('view-resumen');
  if(btn && view) btn.addEventListener('click', function(){
    var on = !view.classList.contains('show-tabla');
    view.classList.toggle('show-tabla', on);
    btn.setAttribute('aria-expanded', on?'true':'false');
    btn.textContent = on ? 'Ocultar la tabla del año' : 'Ver la tabla del año, mes a mes';
  });
})();
(function setupDonutClick(){
  var chartDonut = document.getElementById('chartDonut');
  if(!chartDonut) return;
  chartDonut.addEventListener('click', function(e){
    var target = e.target.closest('[data-cat]');
    if(!target) return;
    openCategorySearch(target.getAttribute('data-cat'));
  });
  chartDonut.addEventListener('keydown', function(e){
    if(e.key!=='Enter' && e.key!==' ') return;
    var target = e.target.closest('[data-cat]'); if(!target) return;
    e.preventDefault(); openCategorySearch(target.getAttribute('data-cat'));
  });
})();

/* ===================== RENDER ALL ===================== */
/* ===================== RESUMEN LATERAL (sidebar) ===================== */
function renderSidebarSummary(){
  var box = document.getElementById('sideSummary');
  if(!box) return;
  var idx = currentMonthIdxForDisplay();
  if(idx < 0){
    var yearMonths = MESES.map(computeMonth);
    var gastado = yearMonths.reduce(function(s,m){return s+m.totalGastado;},0);
    var restante = yearMonths.reduce(function(s,m){return s+m.restanteMes;},0);
    box.innerHTML =
      '<div class="ss-title">Ejercicio '+escapeHtml(STORE.activeEjercicio)+'</div>'+
      '<div class="ss-row"><span class="ss-label">Gastado</span><span class="ss-value">'+moneyDec(gastado)+'</span></div>'+
      '<div class="ss-divider"></div>'+
      '<div class="ss-row"><span class="ss-label">Saldo</span><span class="ss-value '+(restante<0?'neg':'pos')+'">'+moneyDec(restante)+'</span></div>';
    return;
  }
  var m = computeMonth(MESES[idx]);
  box.innerHTML =
    '<div class="ss-title">'+MESES[idx]+'</div>'+
    '<div class="ss-row"><span class="ss-label">Gastado</span><span class="ss-value">'+moneyDec(m.totalGastado)+'</span></div>'+
    '<div class="ss-divider"></div>'+
    '<div class="ss-row"><span class="ss-label">Saldo</span><span class="ss-value '+(m.totalRestante<0?'neg':'pos')+'">'+moneyDec(m.totalRestante)+'</span></div>';
}


/* ----- Arrastre de saldo: controles en la vista Ingresos ----- */
function renderArrastreCfg(){
  var box = document.getElementById('arrastreBox'); if(!box) return;
  var cfg = arrastreCfg();
  var chk = document.getElementById('arrastreOn'), selM = document.getElementById('arrastreMes'), selY = document.getElementById('arrastreAnio');
  if(!selM.options.length){
    selM.innerHTML = MESES.map(function(m,i){return '<option value="'+String(i+1).padStart(2,'0')+'">'+m+'</option>';}).join('');
  }
  var years = ejercicioYears().slice(); var cy = cfg.desde.slice(0,4);
  if(years.indexOf(cy)===-1) years.push(cy);
  years.sort();
  selY.innerHTML = years.map(function(y){return '<option value="'+y+'">'+y+'</option>';}).join('');
  chk.checked = cfg.activo; selM.value = cfg.desde.slice(5,7); selY.value = cy;
  selM.disabled = selY.disabled = !cfg.activo;
  var ro = esSoloLectura(); chk.disabled = ro; if(ro) selM.disabled = selY.disabled = true;
  var mi = parseInt(cfg.desde.slice(5,7),10)-1;
  document.getElementById('arrastreHelp').textContent = cfg.activo
    ? 'El saldo restante de cada mes se suma solo al mes siguiente, desde '+MESES[mi]+' '+cy+'. Los meses anteriores no cambian: si ya cargaste ese saldo a mano como ingreso Extra, no lo repitas desde la fecha elegida.'
    : 'Desactivado: cada mes empieza de cero, salvo que cargues el saldo a mano como ingreso Extra.';
}
function guardarArrastreCfg(){
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); renderArrastreCfg(); return; }
  STORE.arrastre = {
    activo: document.getElementById('arrastreOn').checked,
    desde: document.getElementById('arrastreAnio').value+'-'+document.getElementById('arrastreMes').value
  };
  saveData(); renderAll();
}
['arrastreOn','arrastreMes','arrastreAnio'].forEach(function(id){ document.getElementById(id).addEventListener('change', guardarArrastreCfg); });

function renderAll(){
  renderResumen();
  renderGraficos();
  renderPresupuestos();
  renderIngresos();
  renderArrastreCfg();
  renderGastos();
  renderDolar();
  try{ renderMovimientos(); }catch(_e){ console.error(_e); }
  renderSidebarSummary();
  try{ renderRecoBanner(); }catch(_e){}
  try{ if(window.__alertas) window.__alertas.revisar(); }catch(_e){}
  try{
    var _so = document.getElementById('shareOverlay');
    if(_so && _so.classList.contains('open')) renderLiquidacion();
  }catch(_e){}
}
renderAll();

/* ===================== BUSCADOR GLOBAL ===================== */
var searchOverlay = document.getElementById('searchOverlay');
var searchInput = document.getElementById('searchInput');
var searchResultsEl = document.getElementById('searchResults');
var searchActiveIndex = -1;
var searchCurrentResults = [];

function normalizeSearchText(s){
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}
function buildSearchIndex(){
  var idx = [];
  DATA.ingresos.forEach(function(x){
    idx.push({kind:'ingresos', id:x.id, mes:x.mes, title:x.tipo, sub:'Ingreso',
      amountText:money(x.monto),
      searchText:normalizeSearchText(x.mes+' '+x.tipo+' ingreso '+x.monto+' '+(x.fecha||''))});
  });
  DATA.gastos.forEach(function(x){
    idx.push({kind:'gastos', id:x.id, mes:x.mes, title:x.cat, sub:(x.desc?x.desc+' · ':'')+x.tipo,
      amountText:money(x.monto),
      searchText:normalizeSearchText(x.mes+' '+x.cat+' '+(x.desc||'')+' '+x.tipo+' gasto '+x.monto+' '+(x.fecha||''))});
  });
  DATA.dolar.forEach(function(x){
    var subtxt = (x.cant!==null && x.cant!==undefined) ? (money(x.cant)+' gastados · cotización '+fmtCot(x.valor)) : 'Carga manual';
    idx.push({kind:'dolar', id:x.id, mes:x.mes, title:'Compra USD', sub:subtxt,
      amountText:usd(x.total),
      searchText:normalizeSearchText(x.mes+' dolar usd compra '+subtxt+' '+x.total)});
  });
  return idx;
}

function runSearch(query){
  var idx = buildSearchIndex();
  query = normalizeSearchText(query.trim());
  if(!query) return [];
  var terms = query.split(/\s+/).filter(Boolean);
  return idx.filter(function(item){
    return terms.every(function(t){ return item.searchText.indexOf(t)!==-1; });
  }).slice(0,50);
}

function renderSearchResults(){
  var q = searchInput.value;
  var results = runSearch(q);
  searchCurrentResults = results;
  searchActiveIndex = results.length ? 0 : -1;
  if(!q.trim()){
    searchResultsEl.innerHTML = '<div class="search-empty">Empezá a escribir para buscar en ingresos, gastos y dólar.</div>';
    return;
  }
  if(!results.length){
    searchResultsEl.innerHTML = '<div class="search-empty">Sin resultados para "'+escapeHtml(q)+'".</div>';
    return;
  }
  searchResultsEl.innerHTML = results.map(function(r, i){
    return '<div class="search-result'+(i===0?' active':'')+'" data-idx="'+i+'">'+
      '<span class="search-result-mes">'+r.mes.slice(0,3)+'</span>'+
      '<span class="search-result-main"><span class="search-result-title">'+escapeHtml(r.title)+'</span>'+(r.sub?('<div class="search-result-sub">'+escapeHtml(r.sub)+'</div>'):'')+'</span>'+
      '<span class="search-result-amt">'+r.amountText+'</span>'+
    '</div>';
  }).join('');
}

function setActiveResult(i){
  var rows = searchResultsEl.querySelectorAll('.search-result');
  rows.forEach(function(r){ r.classList.remove('active'); });
  if(rows[i]){ rows[i].classList.add('active'); rows[i].scrollIntoView({block:'nearest'}); }
  searchActiveIndex = i;
}

function goToSearchResult(r){
  closeSearch();
  var navBtn = document.querySelector('.nav-btn[data-tab="'+r.kind+'"]');
  if(navBtn) navBtn.click();
  var key = r.kind+'-'+r.mes;
  collapsedGroups.delete(key);
  renderAll();
  setTimeout(function(){
    var delBtn = document.querySelector('.entry-del[data-kind="'+r.kind+'"][data-id="'+(window.CSS&&CSS.escape?CSS.escape(String(r.id)):String(r.id).replace(/["\\]/g,""))+'"]');
    if(delBtn){
      var row = delBtn.closest('.entry-row');
      row.scrollIntoView({behavior:'smooth', block:'center'});
      row.classList.add('flash-highlight');
      setTimeout(function(){ row.classList.remove('flash-highlight'); }, 1600);
    }
  }, 60);
}

function openSearch(){
  var mobileSidebar = document.querySelector('.sidebar.mobile-open');
  if(mobileSidebar){
    mobileSidebar.classList.remove('mobile-open');
    var backdropEl = document.getElementById('mobileSidebarBackdrop');
    if(backdropEl) backdropEl.classList.remove('open');
    var menuBtn = document.getElementById('btnMobileMenu');
    if(menuBtn) menuBtn.setAttribute('aria-expanded','false');
  }
  searchOverlay.classList.add('open');
  searchInput.value = '';
  renderSearchResults();
  setTimeout(function(){ searchInput.focus(); }, 10);
}
function closeSearch(){
  searchOverlay.classList.remove('open');
}
document.getElementById('btnOpenSearch').addEventListener('click', openSearch);
var btnMobileSearch = document.getElementById('btnMobileSearch');
if(btnMobileSearch){ btnMobileSearch.addEventListener('click', openSearch); }
document.getElementById('btnCloseSearch').addEventListener('click', closeSearch);
searchOverlay.addEventListener('click', function(e){ if(e.target===searchOverlay) closeSearch(); });
searchInput.addEventListener('input', renderSearchResults);
searchResultsEl.addEventListener('click', function(e){
  var row = e.target.closest('.search-result');
  if(!row) return;
  var r = searchCurrentResults[+row.dataset.idx];
  if(r) goToSearchResult(r);
});
document.addEventListener('keydown', function(e){
  var isMac = navigator.platform.toUpperCase().indexOf('MAC')>=0;
  var mod = isMac ? e.metaKey : e.ctrlKey;
  if(mod && (e.key==='k' || e.key==='K')){
    e.preventDefault();
    if(searchOverlay.classList.contains('open')) closeSearch(); else openSearch();
    return;
  }
  if(!searchOverlay.classList.contains('open')) return;
  if(e.key==='Escape'){ closeSearch(); return; }
  if(e.key==='ArrowDown'){
    e.preventDefault();
    if(searchCurrentResults.length) setActiveResult(Math.min(searchActiveIndex+1, searchCurrentResults.length-1));
    return;
  }
  if(e.key==='ArrowUp'){
    e.preventDefault();
    if(searchCurrentResults.length) setActiveResult(Math.max(searchActiveIndex-1,0));
    return;
  }
  if(e.key==='Enter'){
    e.preventDefault();
    var r = searchCurrentResults[searchActiveIndex];
    if(r) goToSearchResult(r);
    return;
  }
});

// Permite que la capa de sincronización (fuera de este closure, ver más abajo "libros/{id}"
// con un documento por ejercicio) leer el STORE actual para armar los diffs de guardado.
window.__gastosGetStore = function(){ return STORE; };

// Permite que la capa de sincronización (fuera de este closure) aplique
// cambios guardados por otra persona del mismo libro compartido, en vivo.
window.__gastosApplyRemoteStore = function(json){
  var incoming = normalizeStoreObj(json);
  if(!incoming) return;
  var activeYearStillExists = incoming.ejercicios[STORE.activeEjercicio];
  STORE = incoming;
  STORE.activeEjercicio = activeYearStillExists ? STORE.activeEjercicio : Object.keys(STORE.ejercicios).sort()[0];
  DATA = STORE.ejercicios[STORE.activeEjercicio];
  if(typeof invalidateArrastreCache === 'function') invalidateArrastreCache(); // llegaron datos nuevos de otra persona del libro
  if(cloudMode){ localStorage.setItem(cloudCacheKey(), JSON.stringify(STORE)); }
  renderEjercicioSelect();
  renderAll();
  ensureEjercicioActual();
};

/* ===== Revisión UI/UX: helpers ===== */
function flashEntry(kind, antes, editadoId, mesPref){
  var target = editadoId;
  if(!target){
    var arr = DATA[kind] || [], nuevos = [];
    for(var i=0;i<arr.length;i++){ if(!antes.has(arr[i].id)) nuevos.push(arr[i]); }
    if(!nuevos.length) return;
    var pref = nuevos.filter(function(x){ return x.mes===mesPref; })[0] || nuevos[0];
    target = pref.id;
  }
  var it = (DATA[kind]||[]).filter(function(x){return x.id===target;})[0];
  if(it && collapsedGroups.has(kind+'-'+it.mes)){ collapsedGroups.delete(kind+'-'+it.mes); renderAll(); }
  setTimeout(function(){
    var btn = document.querySelector('.entry-edit[data-kind="'+kind+'"][data-id="'+(window.CSS&&CSS.escape?CSS.escape(String(target)):String(target).replace(/["\\]/g,""))+'"]');
    var row = btn && btn.closest('.entry-row');
    if(!row) return;
    row.scrollIntoView({behavior:'smooth', block:'center'});
    row.classList.add('flash-highlight');
    setTimeout(function(){ row.classList.remove('flash-highlight'); }, 1900);
  }, 80);
}
(function(){
  var card = document.getElementById('gasFormCard');
  var head = document.getElementById('gasFormHead');
  if(card && head && !head.__fcBound){
    head.__fcBound = true;
    var setOpen = function(o){ card.classList.toggle('open', o); head.setAttribute('aria-expanded', o ? 'true' : 'false'); };
    window.setGasFormOpen = setOpen;
    setOpen(window.innerWidth > 860);
    head.addEventListener('click', function(){ setOpen(!card.classList.contains('open')); });
    head.addEventListener('keydown', function(e){
      if(e.key==='Enter' || e.key===' '){ e.preventDefault(); setOpen(!card.classList.contains('open')); }
    });
  }
  if(window.__ctaBound) return;
  window.__ctaBound = true;
  document.addEventListener('click', function(e){
    var clickLink = e.target.closest('.empty-link[data-click-sel]');
    if(clickLink){ var tgt = document.querySelector(clickLink.getAttribute('data-click-sel')); if(tgt) tgt.click(); return; }
    var tabLink = e.target.closest('.empty-link[data-goto-tab], .sc-link[data-goto-tab]');
    if(tabLink){ activarTab(tabLink.getAttribute('data-goto-tab')); return; }
    var b = e.target.closest('.empty-cta');
    if(!b) return;
    var f = document.getElementById(b.getAttribute('data-focus'));
    if(!f) return;
    var fc = f.closest('.form-card');
    if(fc && fc.classList.contains('collapsible') && window.setGasFormOpen) window.setGasFormOpen(true);
    if(fc) fc.scrollIntoView({behavior:'smooth', block:'start'});
    setTimeout(function(){ try{ f.focus(); }catch(err){} }, 350);
  });
})();

checkBackupReminder();


/* ===== Mejoras (movidas dentro de startApp para acceder a DATA, toast, renderGastos, etc.) ===== */
/* ===== Mejoras: modal de texto, carga rápida, duplicar, alerta de tope, fecha→mes ===== */
var ICON_DUP='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
function askConfirmSimple(msg, level){ return askConfirm({title:'Confirmar', paragraphs:[msg], confirmLabel:'Aceptar', level: level || 'neutral'}); }
window.askConfirmSimple = askConfirmSimple; /* lo usa también el módulo de cuenta, fuera de startApp */
function askPrompt(o){
  return new Promise(function(resolve){
    var prev=document.activeElement, ov=document.createElement('div');
    ov.className='account-overlay open';
    var box=document.createElement('div'); box.className='account-box confirm-box';
    box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
    var h=document.createElement('h3'); h.textContent=o.title; h.style.marginBottom='10px'; box.appendChild(h);
    var f=document.createElement('form'); var l=document.createElement('label'); l.textContent=o.label||'';
    var inp=document.createElement('input'); inp.type='text'; inp.className='prompt-input'; inp.value=o.value||'';
    if(o.inputMode) inp.inputMode=o.inputMode; inp.autocomplete='off';
    l.appendChild(inp); f.appendChild(l);
    var act=document.createElement('div'); act.className='confirm-actions';
    var c=document.createElement('button'); c.type='button'; c.className='ghost-btn'; c.textContent='Cancelar';
    var ok=document.createElement('button'); ok.type='submit'; ok.className='btn'; ok.textContent=o.confirmLabel||'Aceptar';
    act.appendChild(c); act.appendChild(ok); f.appendChild(act); box.appendChild(f); ov.appendChild(box); document.body.appendChild(ov);
    function done(v){ document.removeEventListener('keydown',onKey,true); ov.remove(); if(prev&&prev.focus) prev.focus(); resolve(v); }
    function onKey(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); done(null); } }
    document.addEventListener('keydown',onKey,true);
    c.addEventListener('click',function(){ done(null); });
    ov.addEventListener('click',function(e){ if(e.target===ov) done(null); });
    f.addEventListener('submit',function(e){ e.preventDefault(); done(inp.value.trim()||null); });
    inp.focus(); inp.select();
  });
}
function budgetAlert(tipo,cat,mes){
  try{ if(window.__alertas && window.__alertas.alGuardar(tipo,cat,mes)) return; }catch(_e){}
  var tope=DATA.presupuestos && DATA.presupuestos[presuKey(tipo,cat)];
  if(!tope) return;
  var gastado=DATA.gastos.filter(function(g){return g.mes===mes&&g.tipo===tipo&&g.cat===cat;}).reduce(function(a,g){return a+(+g.monto||0);},0);
  var pct=Math.round(gastado/tope*100);
  if(pct>=80) setTimeout(function(){ toast(pct>100 ? 'Te pasaste del tope de '+cat+' por '+Math.max(1,pct-100)+'%' : 'Ya llevás '+pct+'% del tope de '+cat); },1800);
}
/* La fecha manda: define el mes (en Ingresos y Gastos) */
function syncMesFromFecha(form){
  var f=form.querySelector('input[name=fecha]'), m=form.querySelector('select[name=mes]');
  if(!f||!m||!f.value) return;
  var d=parseFechaLocal(f.value); if(!d||isNaN(d)) return;
  m.value=MESES[d.getMonth()];
}
['formIngreso','formGasto'].forEach(function(id){
  var form=document.getElementById(id); if(!form) return;
  var f=form.querySelector('input[name=fecha]');
  if(f) f.addEventListener('change',function(){ syncMesFromFecha(form); });
});
document.addEventListener('submit',function(e){
  if(e.target&&(e.target.id==='formIngreso'||e.target.id==='formGasto')) syncMesFromFecha(e.target);
},true);
/* Clic en una etiqueta del listado: filtra por ella (otro clic en la misma la quita) */
document.getElementById('listGastos').addEventListener('click',function(e){
  var c=e.target.closest('.tag-chip[data-tag]'); if(!c) return;
  var se=document.getElementById('filtEtiqueta'); if(!se) return;
  var k=c.getAttribute('data-tag');
  se.value = (se.value===k) ? '' : k;
  se.dispatchEvent(new Event('change',{bubbles:true}));
  toast(se.value ? 'Mostrando solo #'+c.textContent.replace(/^#/,'') : 'Filtro de etiqueta quitado');
});
/* Duplicar gasto */
document.getElementById('listGastos').addEventListener('click',function(e){
  var b=e.target.closest('[data-dup]'); if(!b) return;
  duplicarGasto(b.getAttribute('data-dup'));
});
function duplicarGasto(dupId){
  if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
  var it=DATA.gastos.filter(function(x){return x.id===dupId;})[0]; if(!it) return;
  var _dup={id:uid('gas'),mes:it.mes,fecha:it.fecha||'',tipo:it.tipo,cat:it.cat,desc:it.desc||'',monto:it.monto,autor:currentAutor()};
  if(it.split){ _dup.split = Object.assign({}, it.split, {pagador: currentAutor() || it.split.pagador}); }
  var _monedaCopia = it.monedaOrig || it.monedaOrigTotal;
  if(_monedaCopia) _dup.monedaOrig = Object.assign({}, _monedaCopia);
  setTags(_dup,it.etiquetas); DATA.gastos.push(_dup);
  saveData(); renderAll(); toast('Gasto duplicado');
}

/* ===================== MOVIMIENTOS =====================
   Ingresos, gastos y dólares en una sola lista, por mes y agrupados por día.
   Editar/borrar/duplicar reutilizan exactamente la lógica de cada sección. */
var mvState = { mes:null, tipo:'todo' };
var DIAS_SEM = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
var MESES_CORTOS = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function mvMesDefault(){
  var now = new Date();
  if(String(STORE.activeEjercicio)===String(now.getFullYear())) return now.getMonth();
  for(var i=11;i>=0;i--){ var m=MESES[i]; if(DATA.gastos.some(function(g){return g.mes===m;}) || DATA.ingresos.some(function(g){return g.mes===m;})) return i; }
  return 0;
}
function mvItems(){
  var out = [], t = mvState.tipo, mes = mvState.mes==='all' ? null : MESES[mvState.mes];
  function ok(x){ return !mes || x.mes===mes; }
  if(t==='todo' || t==='gastos') DATA.gastos.filter(ok).forEach(function(g){
    var sub = ((g.desc && g.desc!==g.cat) ? g.cat+(g.tipo==='Fijo'?' · fijo':'') : (g.tipo==='Fijo'?'Gasto fijo':'Gasto variable'))+((g.etiquetas&&g.etiquetas.length)?' · #'+g.etiquetas.join(' #'):'')+(g.cuotaGrupoId&&g.cuotaN?' · cuota '+g.cuotaN+(g.cuotaTotal?'/'+g.cuotaTotal:''):'')+(g.recurrente&&!g.cuotaGrupoId?' · se repite':'');
    out.push({kind:'gastos', id:g.id, mes:g.mes, fecha:g.fecha||'', title:g.desc||g.cat, sub:sub, amt:-(+g.monto||0), txt:'−'+moneyDec(+g.monto||0), cls:g.tipo==='Fijo'?'k-fijo':'k-var', ico:catIconSvg(g.cat, 'mv-svg')});
  });
  if(t==='todo' || t==='ingresos') DATA.ingresos.filter(ok).forEach(function(g){
    out.push({kind:'ingresos', id:g.id, mes:g.mes, fecha:g.fecha||'', title:g.tipo, sub:'Ingreso'+(g.recurrente?' · se repite':''), amt:+g.monto||0, txt:'+'+moneyDec(+g.monto||0), cls:'k-ing', ico:ingIconSvg(g.tipo, 'mv-svg')});
  });
  if(t==='todo' || t==='dolar') DATA.dolar.filter(ok).forEach(function(g){
    out.push({kind:'dolar', id:g.id, mes:g.mes, fecha:g.fecha||'', title:'Compra de '+usd(+g.total||0), sub:(g.valor?'a '+money(+g.valor)+' · ':'')+money(+g.cant||0)+' en pesos', amt:0, txt:usd(+g.total||0), cls:'k-usd', ico:iconSvgById('dolar', 'mv-svg')});
  });
  return out;
}
function mvDayLabel(iso){
  var d = parseFechaLocal(iso); if(!d) return iso;
  var hoy = new Date(); hoy.setHours(0,0,0,0);
  var diff = Math.round((hoy - d)/86400000);
  var base = DIAS_SEM[d.getDay()]+' '+d.getDate()+(mvState.mes==='all' || d.getMonth()!==mvState.mes ? ' de '+MESES[d.getMonth()].toLowerCase() : '');
  if(diff===0) return 'Hoy · '+base;
  if(diff===1) return 'Ayer · '+base;
  return base.charAt(0).toUpperCase()+base.slice(1);
}
function renderMovimientos(){
  var list = document.getElementById('mvList'); if(!list || !mvState) return; // aún no inicializado (primer render)
  if(mvState.mes===null) mvState.mes = mvMesDefault();
  // meses
  var mb = document.getElementById('mvMonths');
  var chips = MESES.map(function(m,i){ return '<button type="button" role="tab" class="mv-chip'+(mvState.mes===i?' active':'')+'" aria-selected="'+(mvState.mes===i)+'" data-mv-mes="'+i+'">'+m+'</button>'; });
  chips.push('<button type="button" role="tab" class="mv-chip'+(mvState.mes==='all'?' active':'')+'" aria-selected="'+(mvState.mes==='all')+'" data-mv-mes="all">Todo el año</button>');
  mb.innerHTML = chips.join('');
  var act = mb.querySelector('.active'); if(act && mb.scrollWidth>mb.clientWidth) mb.scrollLeft = act.offsetLeft - mb.clientWidth/2 + act.offsetWidth/2;
  document.getElementById('mvTipos').innerHTML = [['todo','Todo'],['gastos','Gastos'],['ingresos','Ingresos'],['dolar','Dólar']].map(function(x){
    return '<button type="button" role="tab" class="'+(mvState.tipo===x[0]?'active':'')+'" aria-selected="'+(mvState.tipo===x[0])+'" data-mv-tipo="'+x[0]+'">'+x[1]+'</button>';
  }).join('');
  var items = mvItems();
  // totales
  var tot = document.getElementById('mvTotals');
  if(mvState.tipo==='dolar'){
    var u = items.reduce(function(s,x){ var g=DATA.dolar.filter(function(d){return d.id===x.id;})[0]; return {usd:s.usd+(+g.total||0), ars:s.ars+(+g.cant||0)}; },{usd:0,ars:0});
    tot.innerHTML = '<div><span>Compraste</span><b class="c-usd">'+usd(u.usd)+'</b></div><div><span>Pagaste</span><b>'+compactMoney(u.ars)+'</b></div><div><span>Promedio</span><b>'+(u.usd>0?money(u.ars/u.usd):'—')+'</b></div>';
  } else {
    var entro = items.filter(function(x){return x.kind==='ingresos';}).reduce(function(s,x){return s+x.amt;},0);
    var salio = -items.filter(function(x){return x.kind==='gastos';}).reduce(function(s,x){return s+x.amt;},0);
    var neto = entro - salio;
    tot.innerHTML = '<div><span>Entró</span><b class="c-ing">'+compactMoney(entro)+'</b></div><div><span>Salió</span><b>'+compactMoney(salio)+'</b></div><div><span>Neto</span><b class="'+(neto<0?'c-neg':'')+'">'+(neto>=0?'+':'−')+compactMoney(Math.abs(neto))+'</b></div>';
  }
  if(!items.length){
    list.innerHTML = '<div class="empty-state">No hay movimientos '+(mvState.mes==='all'?'en el año':'en '+MESES[mvState.mes])+(mvState.tipo!=='todo'?' de este tipo':'')+'.<button type="button" class="btn btn-accent-fijo empty-cta-mv" data-open-carga>Cargar uno</button></div>';
    return;
  }
  // agrupar por día (los que no tienen fecha van al final de su mes)
  var groups = {}, order = [];
  items.forEach(function(x){
    var key = x.fecha ? 'd:'+x.fecha : 'm:'+String(MESES.indexOf(x.mes)).padStart(2,'0');
    if(!groups[key]){ groups[key] = []; order.push(key); }
    groups[key].push(x);
  });
  order.sort(function(a,b){
    function rank(k){ return k.charAt(0)==='d' ? k.slice(2) : (STORE.activeEjercicio+'-'+String(+k.slice(2)+1).padStart(2,'0')+'-00'); }
    return rank(a)<rank(b) ? 1 : rank(a)>rank(b) ? -1 : 0;
  });
  list.innerHTML = order.map(function(k){
    var g = groups[k];
    var label = k.charAt(0)==='d' ? mvDayLabel(k.slice(2)) : ('Sin fecha · '+MESES[+k.slice(2)]);
    var net = g.reduce(function(s,x){return s+x.amt;},0);
    return '<div class="mv-day"><div class="mv-day-head"><span>'+escapeHtml(label)+'</span>'+(net?'<span>'+(net>0?'+':'−')+moneyDec(Math.abs(net))+'</span>':'')+'</div><div class="mv-card">'+
      g.map(function(x){
        var id = escapeHtml(x.id);
        return '<div class="mv-row '+x.cls+'" data-kind="'+x.kind+'" data-id="'+id+'">'+
          '<div class="mv-main" role="button" tabindex="0" aria-expanded="false" aria-label="'+escapeHtml(x.title+', '+x.txt+'. Ver acciones')+'">'+
            '<span class="mv-ico" aria-hidden="true">'+x.ico+'</span>'+
            '<span class="mv-txt"><span class="mv-title">'+escapeHtml(x.title)+'</span><span class="mv-sub">'+escapeHtml(x.sub)+'</span></span>'+
            '<span class="mv-amt">'+x.txt+'</span></div>'+
          '<div class="mv-actions">'+
            (x.kind==='gastos'?'<button type="button" class="entry-dup" data-dup="'+id+'">'+(ICON_DUP||'')+'<span>Duplicar</span></button>':'')+
            '<button type="button" class="entry-edit" data-kind="'+x.kind+'" data-id="'+id+'">'+ICON_EDIT+'<span>Editar</span></button>'+
            '<button type="button" class="entry-del" data-kind="'+x.kind+'" data-id="'+id+'">'+ICON_DEL+'<span>Borrar</span></button>'+
          '</div></div>';
      }).join('')+'</div></div>';
  }).join('');
}
(function setupMovimientos(){
  var view = document.getElementById('view-movimientos'); if(!view) return;
  function closeAll(except){ view.querySelectorAll('.mv-row.open').forEach(function(r){ if(r!==except){ r.classList.remove('open'); var m=r.querySelector('.mv-main'); if(m) m.setAttribute('aria-expanded','false'); } }); }
  function toggle(row, on){ closeAll(row); row.classList.toggle('open', on); var m=row.querySelector('.mv-main'); if(m) m.setAttribute('aria-expanded', on?'true':'false'); }
  view.addEventListener('click', function(e){
    var mesB = e.target.closest('[data-mv-mes]');
    if(mesB){ var v = mesB.getAttribute('data-mv-mes'); mvState.mes = v==='all' ? 'all' : +v; renderMovimientos(); return; }
    var tipoB = e.target.closest('[data-mv-tipo]');
    if(tipoB){ mvState.tipo = tipoB.getAttribute('data-mv-tipo'); renderMovimientos(); return; }
    if(e.target.closest('#btnMovBuscar')){ var bs=document.getElementById('btnOpenSearch'); if(bs) bs.click(); return; }
    if(e.target.closest('[data-open-carga]')){ if(window.abrirCarga) window.abrirCarga(); return; }
    var ed = e.target.closest('.entry-edit');
    if(ed){ var k = ed.dataset.kind, id = ed.dataset.id; activarTab(k); setTimeout(function(){ startEdit(k, id); }, 60); return; }
    if(e.target.closest('.entry-del')){ onDelClick(e); return; }
    var dp = e.target.closest('[data-dup]');
    if(dp){ duplicarGasto(dp.getAttribute('data-dup')); return; }
    var main = e.target.closest('.mv-main');
    if(main){ var row = main.parentNode; toggle(row, !row.classList.contains('open')); }
  });
  view.addEventListener('keydown', function(e){
    var main = e.target.closest && e.target.closest('.mv-main');
    if(main && (e.key==='Enter'||e.key===' ')){ e.preventDefault(); var row=main.parentNode; toggle(row, !row.classList.contains('open')); }
    if(e.key==='Escape') closeAll(null);
  });
  // Deslizar a la izquierda muestra las acciones; a la derecha las esconde
  var sx=0, sy=0, row=null;
  view.addEventListener('touchstart', function(e){ var m=e.target.closest('.mv-main'); row = m ? m.parentNode : null; if(row){ sx=e.touches[0].clientX; sy=e.touches[0].clientY; } }, {passive:true});
  view.addEventListener('touchend', function(e){
    if(!row) return; var t=e.changedTouches[0], dx=t.clientX-sx, dy=t.clientY-sy;
    if(Math.abs(dx)>40 && Math.abs(dx)>Math.abs(dy)*1.5){ toggle(row, dx<0); }
    row=null;
  }, {passive:true});
  renderMovimientos();
})();

/* ===================== CARGAR MOVIMIENTO (panel único) =====================
   Un solo lugar para cargar gasto, ingreso o compra de dólares, con la fecha de hoy
   ya puesta. Lo avanzado (repetir, cuotas, dividir…) sigue en el formulario completo. */
(function setupCarga(){
  var st = null;
  function hoyIso(){ var now=new Date(); return String(now.getFullYear())===String(STORE.activeEjercicio) ? formatFechaISO(now) : fechaAutoParaMes(MESES[new Date().getMonth()]); }
  function topCats(){
    var cnt = {};
    DATA.gastos.forEach(function(g){ var k=g.tipo+'|'+g.cat; cnt[k]=(cnt[k]||0)+1; });
    var keys = Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a];});
    var valid = keys.filter(function(k){ var p=k.indexOf('|'); return catsFor(k.slice(0,p)).indexOf(k.slice(p+1))>=0; });
    if(valid.length<7){ ['Variable|Alimentación','Variable|Salidas / Entretenimiento','Fijo|Alquiler','Fijo|Luz','Variable|Compras','Variable|Bebidas','Fijo|Expensas'].forEach(function(k){ if(valid.indexOf(k)<0 && valid.length<7){ var p=k.indexOf('|'); if(catsFor(k.slice(0,p)).indexOf(k.slice(p+1))>=0) valid.push(k); } }); }
    return valid.slice(0,7);
  }
  function ingTipos(){ var s=document.getElementById('ingTipo'); return s ? Array.prototype.map.call(s.options,function(o){return o.value;}) : ['Sueldo','Extra']; }
  function lastValor(){ for(var i=DATA.dolar.length-1;i>=0;i--){ if(+DATA.dolar[i].valor>0) return +DATA.dolar[i].valor; } return ''; }
  function render(){
    var b = st.box, t = st.tipo;
    var head = '<div class="cg-grab" aria-hidden="true"></div><div class="cg-head"><h3>Nuevo movimiento</h3><button type="button" class="account-close" data-cg-close aria-label="Cerrar"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button></div>';
    var seg = '<div class="mv-seg cg-seg" role="tablist" aria-label="Tipo">'+[['gasto','Gasto'],['ingreso','Ingreso'],['dolar','Dólar']].map(function(x){return '<button type="button" role="tab" data-cg-tipo="'+x[0]+'" class="'+(t===x[0]?'active':'')+'" aria-selected="'+(t===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>';
    var amt = '<label class="cg-amt"><span>'+(t==='dolar'?'Dólares comprados (US$)':'Monto')+'</span><input type="text" inputmode="decimal" class="money-input" id="cgMonto" placeholder="0" autocomplete="off" value="'+escapeHtml(st.monto||'')+'"><small>Podés escribir 15000+2800 y se suma solo</small><div class="money-preview" id="cgPrev"></div></label>';
    var body = '';
    if(t==='gasto'){
      var tops = topCats();
      if(!st.cat) st.cat = tops[0] || '';
      var chips = tops.map(function(k){ var p=k.indexOf('|'), c=k.slice(p+1); return '<button type="button" class="cg-cat'+(st.cat===k?' active':'')+' '+(k.slice(0,p)==='Fijo'?'k-fijo':'k-var')+'" data-cg-cat="'+escapeHtml(k)+'"><span class="cg-cat-ico" aria-hidden="true">'+catIconSvg(c, 'cg-svg')+'</span><span class="cg-cat-name">'+escapeHtml(c)+'</span></button>'; }).join('');
      var otra = '<select id="cgOtra" class="cg-otra" aria-label="Otra categoría"><option value="">Otra…</option>'+['Variable','Fijo'].map(function(tp){ return '<optgroup label="'+(tp==='Fijo'?'Fijos':'Variables')+'">'+catsFor(tp).map(function(c){ var k=tp+'|'+c; return '<option value="'+escapeHtml(k)+'"'+(st.cat===k && tops.indexOf(k)<0?' selected':'')+'>'+escapeHtml(c)+'</option>'; }).join('')+'</optgroup>'; }).join('')+'</select>';
      body = '<div class="field"><label for="cgDesc">Descripción</label><input type="text" id="cgDesc" autocomplete="off" placeholder="Ej.: Supermercado" value="'+escapeHtml(st.desc||'')+'"></div>'+
        '<div class="cg-block"><div class="cg-lbl">Categoría · las que más usás primero</div><div class="cg-cats">'+chips+otra+'</div></div>';
    } else if(t==='ingreso'){
      var tipos = ingTipos(); if(!st.ingTipo) st.ingTipo = tipos[0];
      body = '<div class="cg-block"><div class="cg-lbl">Tipo de ingreso</div><div class="cg-cats">'+tipos.map(function(x){ return '<button type="button" class="cg-cat k-ing'+(st.ingTipo===x?' active':'')+'" data-cg-ing="'+escapeHtml(x)+'"><span class="cg-cat-ico" aria-hidden="true">'+ingIconSvg(x, 'cg-svg')+'</span><span class="cg-cat-name">'+escapeHtml(x)+'</span></button>'; }).join('')+'</div></div>';
    } else {
      body = '<div class="field"><label for="cgValor">Cotización (pesos por dólar)</label><input type="text" inputmode="decimal" class="money-input" id="cgValor" placeholder="$ por USD" value="'+escapeHtml(st.valor!==undefined?st.valor:String(lastValor()).replace('.',','))+'"></div><div class="cg-calc" id="cgCalc"></div>';
    }
    var fecha = '<div class="cg-row"><div class="field cg-fecha"><label for="cgFecha">Fecha</label><input type="date" id="cgFecha" value="'+escapeHtml(st.fecha)+'"></div>'+
      (t!=='dolar'?'<button type="button" class="ghost-btn cg-more" data-cg-more>Repetir, cuotas, etiquetas…</button>':'')+'</div>';
    b.innerHTML = head+'<form id="cgForm" novalidate>'+seg+amt+body+fecha+'<div class="cg-err" id="cgErr" role="alert"></div><button type="submit" class="btn cg-save cg-'+t+'">'+(t==='gasto'?'Guardar gasto':t==='ingreso'?'Guardar ingreso':'Guardar compra')+'</button></form>';
    attachMoneyInput(b.querySelector('#cgMonto'), b.querySelector('#cgPrev'));
    var v = b.querySelector('#cgValor'); if(v){ attachMoneyInput(v); }
    calc();
  }
  function calc(){
    var c = st.box.querySelector('#cgCalc'); if(!c) return;
    var u = parseMoneyValue(st.box.querySelector('#cgMonto').value), v = parseMoneyValue(st.box.querySelector('#cgValor').value);
    c.textContent = (!isNaN(u) && !isNaN(v) && u>0 && v>0) ? 'Pagaste '+money(u*v)+' en pesos' : '';
  }
  function grab(){
    var b = st.box;
    var m = b.querySelector('#cgMonto'); if(m) st.monto = m.value;
    var d = b.querySelector('#cgDesc'); if(d) st.desc = d.value;
    var f = b.querySelector('#cgFecha'); if(f) st.fecha = f.value;
    var v = b.querySelector('#cgValor'); if(v) st.valor = v.value;
  }
  function close(){ if(!st) return; document.removeEventListener('keydown', st.onKey, true); st.ov.remove(); var prev = st.prev; st = null; if(prev && prev.focus) prev.focus(); }
  function err(msg){ var e = st.box.querySelector('#cgErr'); e.textContent = msg; }
  function save(){
    grab();
    var monto = parseMoneyValue(st.monto);
    if(isNaN(monto) || monto<=0){ err('Escribí un monto mayor a cero.'); st.box.querySelector('#cgMonto').focus(); return; }
    var f = st.fecha || hoyIso(), d = parseFechaLocal(f);
    if(!d){ err('La fecha no es válida.'); return; }
    var mes = MESES[d.getMonth()];
    if(String(d.getFullYear())!==String(STORE.activeEjercicio)){ err('La fecha tiene que ser del ejercicio '+STORE.activeEjercicio+'.'); return; }
    if(st.tipo==='gasto'){
      if(!st.cat){ err('Elegí una categoría.'); return; }
      var p = st.cat.indexOf('|');
      DATA.gastos.push({id:uid('gas'), mes:mes, fecha:f, tipo:st.cat.slice(0,p), cat:st.cat.slice(p+1), desc:(st.desc||'').trim(), monto:monto, autor:currentAutor()});
      saveData(); updateDescDatalist(); renderAll(); close(); toast('Gasto agregado');
    } else if(st.tipo==='ingreso'){
      DATA.ingresos.push({id:uid('ing'), mes:mes, fecha:f, tipo:st.ingTipo || 'Sueldo', monto:monto, autor:currentAutor()});
      saveData(); renderAll(); close(); toast('Ingreso agregado');
    } else {
      var valor = parseMoneyValue(st.valor);
      if(isNaN(valor) || valor<=0){ err('Escribí la cotización del dólar.'); st.box.querySelector('#cgValor').focus(); return; }
      DATA.dolar.push({id:uid('usd'), mes:mes, cant:Math.round(monto*valor*100)/100, valor:valor, total:monto, autor:currentAutor()});
      saveData(); renderAll(); close(); toast('Compra registrada');
    }
  }
  function masOpciones(){
    grab();
    var t = st.tipo, s = Object.assign({}, st);
    close();
    if(t==='gasto'){
      activarTab('gastos');
      setTimeout(function(){
        if(window.setGasFormOpen) window.setGasFormOpen(true);
        var d = s.fecha ? parseFechaLocal(s.fecha) : null;
        if(d) document.getElementById('gasMes').value = MESES[d.getMonth()];
        if(s.cat){ var p=s.cat.indexOf('|'); document.getElementById('gasTipo').value = s.cat.slice(0,p); fillCatSelect(false); document.getElementById('gasCat').value = s.cat.slice(p+1); }
        document.getElementById('gasDesc').value = s.desc||'';
        document.getElementById('gasMonto').value = s.monto||'';
        document.getElementById('gasFecha').value = s.fecha||'';
        var gm = document.getElementById('gasMore'); if(gm) gm.open = true;
        var card = document.getElementById('formGasto').closest('.form-card'); if(card) card.scrollIntoView({behavior:'smooth', block:'start'});
      }, 80);
    } else {
      activarTab('ingresos');
      setTimeout(function(){
        var d = s.fecha ? parseFechaLocal(s.fecha) : null;
        if(d) document.getElementById('ingMes').value = MESES[d.getMonth()];
        if(s.ingTipo) document.getElementById('ingTipo').value = s.ingTipo;
        document.getElementById('ingMonto').value = s.monto||'';
        document.getElementById('ingFecha').value = s.fecha||'';
        var im = document.getElementById('ingMore'); if(im) im.open = true;
        var card = document.getElementById('formIngreso').closest('.form-card'); if(card) card.scrollIntoView({behavior:'smooth', block:'start'});
      }, 80);
    }
  }
  window.abrirCarga = function(tipo){
    if(esSoloLectura()){ toast('Estás en modo solo lectura.'); return; }
    if(st) return;
    var ov = document.createElement('div'); ov.className = 'account-overlay open carga-overlay';
    var box = document.createElement('div'); box.className = 'account-box carga-box'; box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label','Nuevo movimiento');
    ov.appendChild(box); document.body.appendChild(ov);
    st = {ov:ov, box:box, tipo:tipo||'gasto', fecha:hoyIso(), prev:document.activeElement};
    render();
    st.onKey = function(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(); } };
    document.addEventListener('keydown', st.onKey, true);
    ov.addEventListener('click', function(e){ if(e.target===ov) close(); });
    box.addEventListener('click', function(e){
      if(e.target.closest('[data-cg-close]')){ close(); return; }
      var tb = e.target.closest('[data-cg-tipo]'); if(tb){ grab(); st.tipo = tb.getAttribute('data-cg-tipo'); render(); return; }
      var cb = e.target.closest('[data-cg-cat]'); if(cb){ grab(); st.cat = cb.getAttribute('data-cg-cat'); st.catManual = true; render(); return; }
      var ib = e.target.closest('[data-cg-ing]'); if(ib){ grab(); st.ingTipo = ib.getAttribute('data-cg-ing'); render(); return; }
      if(e.target.closest('[data-cg-more]')){ masOpciones(); return; }
    });
    box.addEventListener('change', function(e){ if(e.target.id==='cgOtra' && e.target.value){ grab(); st.cat = e.target.value; st.catManual = true; render(); } });
    box.addEventListener('input', function(e){
      if(e.target.id==='cgMonto' || e.target.id==='cgValor'){ calc(); var er=st.box.querySelector('#cgErr'); if(er) er.textContent=''; }
      if(e.target.id==='cgDesc' && !st.catManual && window.categorizarGasto){
        var r = window.categorizarGasto(e.target.value);
        if(r){ var k = r.tipo+'|'+r.cat; if(k!==st.cat){ grab(); st.cat = k; var pos=e.target.selectionStart; render(); var nd=st.box.querySelector('#cgDesc'); nd.focus(); try{ nd.setSelectionRange(pos,pos); }catch(_e){} } }
      }
    });
    box.addEventListener('submit', function(e){ e.preventDefault(); save(); });
    setTimeout(function(){ var m = box.querySelector('#cgMonto'); if(m) m.focus(); }, 30);
  };
  ['btnNavAdd','btnCargarSide'].forEach(function(id){ var b=document.getElementById(id); if(b) b.addEventListener('click', function(){ window.abrirCarga(); }); });
  // En PC, la tecla N abre el panel (si no estás escribiendo en un campo)
  document.addEventListener('keydown', function(e){
    if(e.key!=='n' && e.key!=='N') return;
    if(e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement;
    if(a && (/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) || a.isContentEditable)) return;
    if(document.querySelector('.account-overlay.open,.search-overlay.open')) return;
    e.preventDefault(); window.abrirCarga();
  });
})();
/* Carga rápida: botón flotante + */
(function(){
  var fab=document.getElementById('qaFab'); if(!fab) return;
  function visible(){ fab.classList.toggle('show', !esSoloLectura()); }
  setInterval(visible,1500); visible();
  fab.addEventListener('click',function(){
    var prev=document.activeElement, ov=document.createElement('div'); ov.className='account-overlay open';
    var box=document.createElement('div'); box.className='account-box confirm-box'; box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
    box.innerHTML='<h3 style="margin-bottom:10px">Gasto rápido</h3><form id="qaForm"><div class="qa-row">'+
      '<div class="field"><label>Monto</label><input type="text" inputmode="decimal" id="qaMonto" class="money-input" placeholder="0, o 45000/3" required><div class="money-preview" id="qaPrev"></div></div>'+
      '<div class="field"><label>Tipo</label><select id="qaTipo"><option>Variable</option><option>Fijo</option></select></div>'+
      '<div class="field"><label>Categoría</label><select id="qaCat"></select></div>'+
      '<div class="field"><label>Descripción</label><input type="text" id="qaDesc" placeholder="Opcional" autocomplete="off"></div>'+
      '</div><div class="confirm-actions"><button type="button" class="ghost-btn" id="qaCancel">Cancelar</button><button type="submit" class="btn btn-accent-fijo">Guardar</button></div></form>';
    ov.appendChild(box); document.body.appendChild(ov);
    var tipo=box.querySelector('#qaTipo'), cat=box.querySelector('#qaCat'), monto=box.querySelector('#qaMonto');
    function fill(){ cat.innerHTML=catsFor(tipo.value).map(function(c){return '<option>'+escapeHtml(c)+'</option>';}).join(''); }
    fill(); tipo.addEventListener('change',fill);
    var qaDesc=box.querySelector('#qaDesc'), qaManual=false;
    [tipo,cat].forEach(function(el){ el.addEventListener('change',function(){ qaManual=true; }); });
    qaDesc.addEventListener('input',function(){
      if(!qaDesc.value.trim()){ qaManual=false; return; }
      if(qaManual) return;
      var r=window.categorizarGasto(qaDesc.value); if(!r) return;
      if(tipo.value!==r.tipo){ tipo.value=r.tipo; fill(); }
      cat.value=r.cat;
    });
    attachMoneyInput(monto, box.querySelector('#qaPrev'));
    function close(){ document.removeEventListener('keydown',onKey,true); ov.remove(); if(prev&&prev.focus) prev.focus(); }
    function onKey(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(); } }
    document.addEventListener('keydown',onKey,true);
    box.querySelector('#qaCancel').addEventListener('click',close);
    ov.addEventListener('click',function(e){ if(e.target===ov) close(); });
    box.querySelector('#qaForm').addEventListener('submit',function(e){
      e.preventDefault();
      var v=parseMoneyValue(monto.value); if(isNaN(v)||!cat.value) return;
      var hoy=new Date(), mes=MESES[hoy.getMonth()];
      var y=String(hoy.getFullYear()), mm=String(hoy.getMonth()+1).padStart(2,'0'), dd=String(hoy.getDate()).padStart(2,'0');
      var fecha=(y===String(STORE.activeEjercicio))?(y+'-'+mm+'-'+dd):'';
      DATA.gastos.push({id:uid('gas'),mes:mes,fecha:fecha,tipo:tipo.value,cat:cat.value,desc:box.querySelector('#qaDesc').value.trim(),monto:v,autor:currentAutor()});
      saveData(); updateDescDatalist(); renderAll(); close(); toast('Gasto agregado');
      try{ budgetAlert(tipo.value,cat.value,mes); }catch(_e){}
    });
    monto.focus();
  });
})();

/* Índice de secciones de Gráficos.
   PC: chips fijos arriba que llevan a cada sección.
   Celular: funcionan como pestañas y se ve una sola sección por vez. */
(function(){
  var nav = document.getElementById('chartIndex'), view = document.getElementById('view-graficos');
  if(!nav || !view) return;
  var grid = nav.parentNode;
  var heads = Array.prototype.slice.call(view.querySelectorAll('h2.chart-section'));
  if(heads.length<2){ nav.hidden = true; return; }
  // cada tarjeta queda asociada a la sección (h2) que la precede
  heads.forEach(function(h,i){
    h.id = h.id || ('chart-sec-'+i);
    for(var el=h; el && (el===h || !el.matches('h2.chart-section')); el=el.nextElementSibling){ el.setAttribute('data-sec', i); }
  });
  var mq = window.matchMedia ? window.matchMedia('(max-width:860px)') : {matches:false};
  var current = 0;
  var btns = heads.map(function(h,i){
    var b = document.createElement('button'); b.type='button'; b.textContent = h.textContent.trim();
    b.setAttribute('aria-controls', h.id);
    b.addEventListener('click', function(){
      if(mq.matches){ show(i); window.scrollTo({top: Math.max(0, view.getBoundingClientRect().top + window.scrollY - 70), behavior:'smooth'}); }
      else h.scrollIntoView({behavior:'smooth', block:'start'});
    });
    nav.appendChild(b); return b;
  });
  function visibles(){ return heads.map(function(h,i){ return h.classList.contains('sec-off') ? -1 : i; }).filter(function(i){ return i>=0; }); }
  function setActive(i){ btns.forEach(function(b,j){ b.classList.toggle('active', i===j); b.setAttribute('aria-pressed', i===j?'true':'false'); }); if(btns[i] && nav.scrollWidth>nav.clientWidth){ nav.scrollLeft = btns[i].offsetLeft - 16; } }
  function show(i){
    current = i;
    var tabs = mq.matches;
    grid.querySelectorAll('[data-sec]').forEach(function(el){ el.classList.toggle('sec-hidden', tabs && +el.getAttribute('data-sec')!==i); });
    setActive(i);
  }
  window.__chartIndexRefresh = function(){
    btns.forEach(function(b,i){ b.hidden = heads[i].classList.contains('sec-off'); });
    var vis = visibles();
    if(vis.indexOf(current)<0) current = vis.length ? vis[0] : 0;
    show(current);
  };
  if(mq.addEventListener) mq.addEventListener('change', function(){ show(current); });
  window.__chartIndexRefresh();
  if('IntersectionObserver' in window){
    var vis = {};
    var io = new IntersectionObserver(function(entries){
      if(mq.matches) return;
      entries.forEach(function(en){ vis[heads.indexOf(en.target)] = en.isIntersecting; });
      var first = -1; heads.forEach(function(_,i){ if(first<0 && vis[i]) first = i; });
      if(first>=0){ current = first; setActive(first); }
    }, {rootMargin:'-10% 0px -70% 0px'});
    heads.forEach(function(h){ io.observe(h); });
  }
})();

/* Wizard mobile del formulario de Gastos: "Más opciones" pasa a ser un segundo paso.
   El <details id="gasMore"> ya es la única fuente de verdad del paso actual (ver CSS);
   acá solo conectamos los dos botones a su atributo open. */
(function(){
  var more = document.getElementById('gasMore');
  var btnMore = document.getElementById('gasWizardMoreBtn');
  var btnBack = document.getElementById('gasWizardBackBtn');
  var card = document.getElementById('gasFormCard');
  if(!more || !btnMore || !btnBack) return;
  function scrollCardIntoView(){
    if(card && card.scrollIntoView) card.scrollIntoView({block:'start', inline:'nearest'});
  }
  btnMore.addEventListener('click', function(){
    more.open = true;
    scrollCardIntoView();
  });
  btnBack.addEventListener('click', function(){
    more.open = false;
    scrollCardIntoView();
  });
})();

/* ===== Tour de bienvenida (onboarding) =====
   Se dispara solo la primera vez que se abre la app en este navegador (localStorage, no
   sincroniza entre dispositivos: es una preferencia de uso, no un dato financiero). También
   se puede volver a ver a mano con el botón "Cómo funciona" del costado. */
(function setupOnboarding(){
  var overlay = document.getElementById('onboardOverlay');
  var spot = document.getElementById('onboardSpot');
  var dotsEl = document.getElementById('onboardDots');
  var titleEl = document.getElementById('onboardTitle');
  var textEl = document.getElementById('onboardText');
  var btnNext = document.getElementById('onboardNext');
  var btnBack = document.getElementById('onboardBack');
  var btnSkip = document.getElementById('onboardSkip');
  var btnVerTour = document.getElementById('btnVerTour');
  if(!overlay || !spot || !dotsEl || !titleEl || !textEl || !btnNext || !btnBack || !btnSkip) return;
  var FLAG = 'mibudget_onboarding_v1';
  var sidebar = document.querySelector('.sidebar');
  var backdrop = document.getElementById('mobileSidebarBackdrop');
  function mob(){ return window.innerWidth <= 860; }
  function elVisible(el){
    if(!el) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function pick(selectors){
    for(var i=0;i<selectors.length;i++){
      var el = document.querySelector(selectors[i]);
      if(elVisible(el)) return el;
    }
    return document.querySelector(selectors[0]);
  }
  function goToResumen(){
    var btn = pick(['.sidebar nav [data-tab="resumen"]', '.bottom-nav [data-tab="resumen"]']);
    if(btn && typeof btn.click === 'function') btn.click();
  }
  function goToPresupuestos(){
    var btn = pick(['.sidebar nav [data-tab="presupuestos"]', '.bottom-nav [data-tab="presupuestos"]']);
    if(btn && typeof btn.click === 'function') btn.click();
  }
  function openSidebarIfMobile(){
    if(!mob() || !sidebar) return;
    sidebar.classList.add('mobile-open');
    if(backdrop) backdrop.classList.add('open');
  }
  function closeSidebarIfMobile(){
    if(!sidebar) return;
    sidebar.classList.remove('mobile-open');
    if(backdrop) backdrop.classList.remove('open');
  }

  var steps = [
    {
      title:'Ejercicios (años)',
      text:'Cada año es un ejercicio independiente — podés tener 2024, 2025, etc. cargados y moverte entre ellos sin mezclar los números, con este selector.',
      needsSidebar:true,
      target:function(){ return document.getElementById('ejercicioSelect'); }
    },
    {
      title:'Las vistas',
      text:'Resumen, Gráficos, Ingresos, Gastos, Presupuestos y Dólar — cada una lleva su propio registro del ejercicio activo.',
      needsSidebar:false,
      beforeShow:goToResumen,
      target:function(){ return mob() ? document.querySelector('.bottom-nav') : document.querySelector('.sidebar nav'); }
    },
    {
      title:'Presupuestos',
      text:'Definí acá un tope mensual por categoría, mirá cómo vas y cargá tus metas de ahorro — la app te avisa cuando te estés por pasar.',
      needsSidebar:false,
      beforeShow:goToPresupuestos,
      target:function(){ return pick(['.sidebar nav [data-tab="presupuestos"]', '.bottom-nav [data-tab="presupuestos"]']); }
    },
    {
      title:'Buscador y carga rápida',
      text:'Buscá cualquier movimiento con Ctrl+K (o tocando acá). El botón + flotante te deja cargar un gasto sin entrar a ningún formulario.',
      needsSidebar:true,
      target:function(){ return document.getElementById('btnOpenSearch'); }
    }
  ];
  var idx = 0;

  function renderDots(){
    dotsEl.innerHTML = steps.map(function(_, i){ return '<span class="'+(i===idx?'active':'')+'"></span>'; }).join('');
  }
  function positionSpot(el){
    if(!el){ spot.style.opacity = '0'; return; }
    var r = el.getBoundingClientRect();
    var pad = 6;
    spot.style.opacity = '1';
    spot.style.top = (r.top-pad)+'px';
    spot.style.left = (r.left-pad)+'px';
    spot.style.width = (r.width+pad*2)+'px';
    spot.style.height = (r.height+pad*2)+'px';
  }
  function showStep(i){
    idx = i;
    var step = steps[idx];
    if(step.beforeShow) step.beforeShow();
    if(step.needsSidebar) openSidebarIfMobile(); else closeSidebarIfMobile();
    titleEl.textContent = step.title;
    textEl.textContent = step.text;
    btnBack.style.display = idx===0 ? 'none' : '';
    btnNext.textContent = idx===steps.length-1 ? 'Listo' : 'Siguiente';
    renderDots();
    var delay = step.needsSidebar ? 300 : 60;
    setTimeout(function(){
      var el = step.target();
      if(el && el.scrollIntoView) el.scrollIntoView({block:'center', inline:'nearest'});
      requestAnimationFrame(function(){ positionSpot(el); });
    }, delay);
  }
  function finish(){
    overlay.classList.remove('open');
    closeSidebarIfMobile();
    try{ localStorage.setItem(FLAG, '1'); }catch(_e){}
  }
  function start(){
    overlay.classList.add('open');
    showStep(0);
  }

  btnNext.addEventListener('click', function(){
    if(idx >= steps.length-1){ finish(); return; }
    showStep(idx+1);
  });
  btnBack.addEventListener('click', function(){
    if(idx<=0) return;
    showStep(idx-1);
  });
  btnSkip.addEventListener('click', finish);
  window.addEventListener('resize', function(){
    if(overlay.classList.contains('open')) positionSpot(steps[idx].target());
  });
  if(btnVerTour) btnVerTour.addEventListener('click', function(){
    if(sidebar && sidebar.classList.contains('mobile-open') && mob()){
      // si lo abren desde el cajón mobile, lo cerramos para que el tour arranque desde un estado prolijo
      closeSidebarIfMobile();
    }
    start();
  });

  var yaVisto = false;
  try{ yaVisto = localStorage.getItem(FLAG) === '1'; }catch(_e){}
  if(!yaVisto) setTimeout(start, 900);
})();

/* ===== Recurrentes, filtros persistentes y orden ===== */
function ordenGasto(g){ return g.fecha ? parseFechaLocal(g.fecha).getTime() : new Date(+STORE.activeEjercicio, Math.max(0,MESES.indexOf(g.mes)), 1).getTime(); }
function gastosSiguientes(it){
  var ref=ordenGasto(it);
  if(it.cuotaGrupoId){
    return DATA.gastos.filter(function(g){ return g.id!==it.id && g.cuotaGrupoId===it.cuotaGrupoId && ordenGasto(g)>ref; });
  }
  var k=function(g){ return g.tipo+'|'+g.cat+'|'+(g.desc||''); }, key=k(it);
  return DATA.gastos.filter(function(g){ return g.id!==it.id && g.recurrente && !g.cuotaGrupoId && k(g)===key && ordenGasto(g)>ref; });
}
function ordenIngreso(g){ return g.fecha ? parseFechaLocal(g.fecha).getTime() : new Date(+STORE.activeEjercicio, Math.max(0,MESES.indexOf(g.mes)), 1).getTime(); }
function ingresosSiguientes(it){
  var ref=ordenIngreso(it);
  var key=it.tipo;
  return DATA.ingresos.filter(function(g){ return g.id!==it.id && g.recurrente && g.tipo===key && ordenIngreso(g)>ref; });
}
function montoComprometidoCuotas(){
  // Solo tiene sentido si estás parado en el ejercicio real en curso: suma las
  // cuotas de meses todavía no transcurridos. En ejercicios pasados o futuros no aplica.
  var hoy = new Date();
  if(String(STORE.activeEjercicio) !== String(hoy.getFullYear())) return null;
  var mesIdxHoy = hoy.getMonth();
  var total = 0, cuotas = 0;
  DATA.gastos.forEach(function(g){
    if(!g.cuotaGrupoId) return;
    var idx = MESES.indexOf(g.mes);
    if(idx > mesIdxHoy){ total += (+g.monto||0); cuotas++; }
  });
  return {total:total, cuotas:cuotas};
}
function gastoPasaFiltrosExtra(g){
  var cat=document.getElementById('filtCat').value, d=document.getElementById('filtDesde').value, h=document.getElementById('filtHasta').value;
  if(cat && g.cat!==cat) return false;
  var et=document.getElementById('filtEtiqueta').value; if(et && !gastoTieneTag(g,et)) return false;
  if(d||h){ if(!g.fecha) return false; if(d && g.fecha<d) return false; if(h && g.fecha>h) return false; }
  return true;
}
function ordenarGrupos(groups){
  var m=document.getElementById('filtOrden').value; if(!m) return;
  Object.keys(groups).forEach(function(mes){
    groups[mes].sort(function(a,b){
      if(m==='mayor') return (+b.monto||0)-(+a.monto||0);
      if(m==='menor') return (+a.monto||0)-(+b.monto||0);
      return (b.fecha||'').localeCompare(a.fecha||'');
    });
  });
}
function fillFiltCat(){
  var sel=document.getElementById('filtCat'), prev=sel.value, set={};
  DATA.gastos.forEach(function(g){ set[g.cat]=1; });
  ['Fijo','Variable'].forEach(function(t){ catsFor(t).forEach(function(c){ set[c]=1; }); });
  var cats=Object.keys(set).sort(function(a,b){return a.localeCompare(b);});
  sel.innerHTML='<option value="">Todas las categorías</option>'+cats.map(function(c){return '<option>'+escapeHtml(c)+'</option>';}).join('');
  sel.value=cats.indexOf(prev)!==-1?prev:'';
  var se=document.getElementById('filtEtiqueta');
  if(se){
    var prevE=se.value, cnt={}, nom={};
    DATA.gastos.forEach(function(g){ (g.etiquetas||[]).forEach(function(t){ var k=tagKey(t); cnt[k]=(cnt[k]||0)+1; if(!nom[k]) nom[k]=t; }); });
    var ks=Object.keys(cnt).sort(function(a,b){ return cnt[b]-cnt[a] || nom[a].localeCompare(nom[b]); });
    se.innerHTML='<option value="">Todas las etiquetas</option>'+ks.map(function(k){ return '<option value="'+escapeHtml(k)+'">#'+escapeHtml(nom[k])+' ('+cnt[k]+')</option>'; }).join('');
    se.value=cnt[prevE]?prevE:'';
    se.style.display=ks.length?'':'none';   // sin etiquetas todavía: el filtro no estorba
  }
}
var _renderGastosBase=renderGastos;
renderGastos=function(){ fillFiltCat(); _renderGastosBase(); };
/* Filtros que se recuerdan al cambiar de pestaña y al recargar */
(function(){
  var ids=['filtIngMes','filtIngTipo','filtMes','filtTipo','filtBusqueda','filtCat','filtEtiqueta','filtDesde','filtHasta','filtOrden','filtUsdMes'], KEY='lg_filtros_v1', mem={};
  function load(){ try{ return JSON.parse(localStorage.getItem(KEY)||'{}'); }catch(_e){ return mem; } }
  function save(){
    var o={}; ids.forEach(function(id){ var el=document.getElementById(id); if(el) o[id]=el.value; });
    mem=o; try{ localStorage.setItem(KEY,JSON.stringify(o)); }catch(_e){}
  }
  ids.forEach(function(id){
    var el=document.getElementById(id); if(!el) return;
    el.addEventListener('change',save); el.addEventListener('input',save);
    if(id==='filtCat'||id==='filtEtiqueta'||id==='filtDesde'||id==='filtHasta'||id==='filtOrden') el.addEventListener('change',function(){ renderGastos(); });
  });
  var o=load(); fillFiltCat();
  ids.forEach(function(id){ var el=document.getElementById(id); if(el && o[id]!==undefined) el.value=o[id]; });
  renderAll();
})();

} /* ===== fin de startApp() ===== */


/* =========================================================================
   AUTENTICACIÓN Y SINCRONIZACIÓN EN LA NUBE (Firebase, opcional)
   Si no se configuró Firebase (window.FIREBASE_CONFIG es null), la app
   arranca de inmediato en modo local, exactamente como antes.
   ========================================================================= */
(function(){
  var cfg = window.FIREBASE_CONFIG;
  var configured = !!(cfg && cfg.apiKey && cfg.projectId && cfg.apiKey.indexOf('TU_')!==0);

  if(!configured || typeof firebase === 'undefined'){
    // Sin Firebase configurado (o el SDK no cargó): app 100% local, sin login.
    // La pantalla de carga solo la oculta el flujo de login, así que acá hay que
    // ocultarla a mano; si no, tapa la app para siempre.
    var splashLocal = document.getElementById('authLoading');
    if(splashLocal){
      var _left = window.__introLeft ? window.__introLeft() : 0; // deja terminar la intro (si todavía corre)
      setTimeout(function(){
        splashLocal.classList.add('fade-out');
        setTimeout(function(){ splashLocal.style.display = 'none'; }, 350);
      }, _left);
    }
    startApp(null);
    return;
  }

  firebase.initializeApp(cfg);
  var auth = firebase.auth();
  var db = firebase.firestore();

  var toastEl2 = document.getElementById('toast');
  function toastEl_fallback(msg){
    if(!toastEl2) return;
    toastEl2.textContent = msg;
    toastEl2.classList.add('show');
    setTimeout(function(){ toastEl2.classList.remove('show'); }, 3200);
  }

  // Habilita caché offline: permite leer/escribir sin conexión (queda guardado
  // localmente en IndexedDB) y sincroniza solo apenas vuelve la señal.
  try{
    db.enablePersistence({synchronizeTabs:true}).catch(function(err){
      if(err.code==='failed-precondition'){
        console.warn('Persistencia offline: ya hay otra pestaña de esta app abierta.');
      } else if(err.code==='unimplemented'){
        console.warn('Este navegador no soporta guardado offline con Firestore.');
      }
    });
  }catch(e){ /* SDK viejo sin soporte, seguimos igual */ }

  var authGate = document.getElementById('authGate');
  var authLoading = document.getElementById('authLoading');
  var splashMsgEl = document.getElementById('splashMsg');
  var SPLASH_MIN_MS = 900;
  var splashShownAt = null;
  function showSplash(msg){
    if(splashMsgEl && msg) splashMsgEl.textContent = msg;
    if(splashShownAt === null) splashShownAt = Date.now();
    authLoading.classList.remove('fade-out');
    authLoading.style.display = 'flex';
  }
  function hideSplash(cb){
    var elapsed = splashShownAt ? (Date.now() - splashShownAt) : SPLASH_MIN_MS;
    var wait = Math.max(0, SPLASH_MIN_MS - elapsed);
    if(window.__introLeft) wait = window.__introLeft(); // la intro ya cubre el tiempo mínimo; no se suma espera
    setTimeout(function(){
      authLoading.classList.add('fade-out');
      setTimeout(function(){
        authLoading.style.display = 'none';
        splashShownAt = null;
        if(cb) cb();
      }, 350);
    }, wait);
  }
  var authForm = document.getElementById('authForm');
  var authEmail = document.getElementById('authEmail');
  var authRealEmailField = document.getElementById('authRealEmailField');
  var authRealEmail = document.getElementById('authRealEmail');
  var authPassword = document.getElementById('authPassword');
  var authError = document.getElementById('authError');
  var authSubmitBtn = document.getElementById('authSubmitBtn');
  var authTabLogin = document.getElementById('authTabLogin');
  var authTabSignup = document.getElementById('authTabSignup');
  var authForgotBtn = document.getElementById('authForgotBtn');
  var authIdLabel = document.getElementById('authIdLabel');
  var userBadge = document.getElementById('userBadge');
  var ubEmail = document.getElementById('ubEmail');
  var ubAvatar = document.getElementById('ubAvatar');
  var currentPhotoURL = null;
  function setUbPhoto(url){
    currentPhotoURL = url || null;
    var targets = [ubAvatar, document.getElementById('accAvatarPreview')];
    targets.forEach(function(el){
      if(!el) return;
      if(currentPhotoURL){
        el.style.backgroundImage = 'url("'+currentPhotoURL+'")';
        if(el.firstChild && el.firstChild.nodeType===3) el.firstChild.textContent = '';
      } else {
        el.style.backgroundImage = '';
      }
    });
    var btnRemove = document.getElementById('btnAccPhotoRemove');
    if(btnRemove) btnRemove.style.display = currentPhotoURL ? 'block' : 'none';
    if(!currentPhotoURL) setUbName(ubEmail.textContent);
  }
  function setUbName(txt){
    ubEmail.textContent = txt || '';
    if(!currentPhotoURL){
      var t = (txt||'').trim();
      var letter = (t && t.charAt(0) !== '(') ? t.charAt(0).toUpperCase() : '·';
      [ubAvatar, document.getElementById('accAvatarPreview')].forEach(function(el){
        if(!el) return;
        if(el.firstChild && el.firstChild.nodeType===3) el.firstChild.textContent = letter;
      });
    }
  }
  var syncDot = document.getElementById('syncDot');
  var btnLogout = document.getElementById('btnLogout');
  var btnAccount = document.getElementById('btnAccount');
  var accountOverlay = document.getElementById('accountOverlay');
  var accountClose = document.getElementById('accountClose');
  var accCurrentEmail = document.getElementById('accCurrentEmail');
  var accPhotoMsg = document.getElementById('accPhotoMsg');
  var accAvatarPreview = document.getElementById('accAvatarPreview');
  var accPhotoInput = document.getElementById('accPhotoInput');
  var btnAccPhotoRemove = document.getElementById('btnAccPhotoRemove');
  var accPassForm = document.getElementById('accPassForm');
  var accPassCurrent = document.getElementById('accPassCurrent');
  var accPassNew = document.getElementById('accPassNew');
  var accPassMsg = document.getElementById('accPassMsg');
  var accEmailForm = document.getElementById('accEmailForm');
  var accEmailNew = document.getElementById('accEmailNew');
  var accEmailPass = document.getElementById('accEmailPass');
  var accEmailMsg = document.getElementById('accEmailMsg');
  var accDelForm = document.getElementById('accDelForm');
  var accDelPass = document.getElementById('accDelPass');
  var accDelConfirm = document.getElementById('accDelConfirm');
  var accDelMsg = document.getElementById('accDelMsg');

  var btnShare = document.getElementById('btnShare');
  var shareOverlay = document.getElementById('shareOverlay');
  var shareClose = document.getElementById('shareClose');
  var shareMsg = document.getElementById('shareMsg');
  var shareMembersList = document.getElementById('shareMembersList');
  var shareInviteSection = document.getElementById('shareInviteSection');
  var shareInviteUsername = document.getElementById('shareInviteUsername');
  var shareInviteRole = document.getElementById('shareInviteRole');
  var btnShareInviteUsername = document.getElementById('btnShareInviteUsername');
  var shareCodeSection = document.getElementById('shareCodeSection');
  var shareCodeRole = document.getElementById('shareCodeRole');
  var btnShareGenCode = document.getElementById('btnShareGenCode');
  var shareCodeResult = document.getElementById('shareCodeResult');
  var shareJoinCode = document.getElementById('shareJoinCode');
  var btnShareJoinCode = document.getElementById('btnShareJoinCode');
  var shareLeaveSection = document.getElementById('shareLeaveSection');
  var btnShareLeave = document.getElementById('btnShareLeave');
  var inviteBanner = document.getElementById('inviteBanner');

  // 'username' = la persona escribe un nombre de usuario (sin @). Por dentro, la cuenta
  //              de Firebase usa su email real (que se pide solo al crear la cuenta y
  //              nunca se muestra en el login), y un mapeo usuario→email en Firestore
  //              (colección 'usernameIndex') permite resolver el login y la recuperación
  //              de contraseña sin que el usuario tenga que escribir su email nunca más.
  // 'email'    = login tradicional con email real, sin usuario.
  var AUTH_MODE = (window.AUTH_MODE === 'email') ? 'email' : 'username';

  function usernameIndexRef(username){
    return db.collection('usernameIndex').doc(username);
  }
  function normalizeUsername(raw){
    return String(raw||'').trim().toLowerCase().replace(/[^a-z0-9_.\-]/g,'');
  }

  if(AUTH_MODE === 'username'){
    authIdLabel.textContent = 'Usuario';
    authEmail.type = 'text';
  } else {
    authIdLabel.textContent = 'Email';
    authEmail.type = 'email';
    authEmail.removeAttribute('pattern');
    authEmail.setAttribute('autocomplete','email');
    authEmail.setAttribute('placeholder','');
  }


  var mode = 'login'; // 'login' | 'signup'
  function setMode(m){
    mode = m;
    authTabLogin.classList.toggle('active', m==='login');
    authTabSignup.classList.toggle('active', m==='signup');
    authSubmitBtn.textContent = m==='login' ? 'Iniciar sesión' : 'Crear cuenta';
    authError.style.display = 'none';
    if(AUTH_MODE === 'username'){
      authRealEmailField.style.display = (m==='signup') ? 'block' : 'none';
      authRealEmail.required = (m==='signup');
    }
  }
  authTabLogin.addEventListener('click', function(){ setMode('login'); });
  authTabSignup.addEventListener('click', function(){ setMode('signup'); });

  function showAuthError(msg){
    authError.textContent = msg;
    authError.style.display = 'block';
  }
  var ID_WORD = AUTH_MODE === 'username' ? 'usuario' : 'email';
  var FIREBASE_ERROR_ES = {
    'auth/invalid-email':'El '+ID_WORD+' tiene caracteres inválidos.',
    'auth/user-not-found':'No existe una cuenta con ese '+ID_WORD+'.',
    'auth/wrong-password':'Contraseña incorrecta.',
    'auth/invalid-credential':(AUTH_MODE==='username' ? 'Usuario o contraseña incorrectos.' : 'Email o contraseña incorrectos.'),
    'auth/email-already-in-use':'Ya existe una cuenta con ese '+ID_WORD+'. Probá iniciar sesión.',
    'auth/weak-password':'La contraseña debe tener al menos 6 caracteres.',
    'auth/too-many-requests':'Demasiados intentos. Esperá un momento y volvé a probar.',
    'auth/network-request-failed':'Sin conexión con el servidor. Revisá tu internet.'
  };
  function friendlyError(err){
    return FIREBASE_ERROR_ES[err.code] || ('Ocurrió un error: '+err.message);
  }

  authForm.addEventListener('submit', function(e){
    e.preventDefault();
    var rawId = authEmail.value.trim();
    var pass = authPassword.value;
    authError.style.display = 'none';

    if(AUTH_MODE !== 'username'){
      authSubmitBtn.disabled = true;
      var actionEmail = mode==='login'
        ? auth.signInWithEmailAndPassword(rawId, pass)
        : auth.createUserWithEmailAndPassword(rawId, pass);
      actionEmail.catch(function(err){ showAuthError(friendlyError(err)); })
        .finally(function(){ authSubmitBtn.disabled = false; });
      return;
    }

    var username = normalizeUsername(rawId);
    if(username.length < 3){
      showAuthError('El usuario debe tener al menos 3 caracteres.');
      return;
    }
    authSubmitBtn.disabled = true;

    if(mode === 'login'){
      usernameIndexRef(username).get().then(function(doc){
        if(!doc.exists){
          showAuthError('No existe una cuenta con ese usuario.');
          authSubmitBtn.disabled = false;
          return;
        }
        var realEmail = doc.data().email;
        auth.signInWithEmailAndPassword(realEmail, pass).catch(function(err){
          showAuthError(friendlyError(err));
        }).finally(function(){
          authSubmitBtn.disabled = false;
        });
      }).catch(function(err){
        showAuthError(friendlyError(err));
        authSubmitBtn.disabled = false;
      });
      return;
    }

    // Signup en modo username
    var realEmail = authRealEmail.value.trim();
    if(!realEmail){
      showAuthError('Escribí un email real: lo necesitamos solo para poder recuperar tu contraseña si la olvidás.');
      authSubmitBtn.disabled = false;
      return;
    }
    usernameIndexRef(username).get().then(function(doc){
      if(doc.exists){
        showAuthError('Ese usuario ya existe. Probá con otro.');
        authSubmitBtn.disabled = false;
        return;
      }
      return auth.createUserWithEmailAndPassword(realEmail, pass).then(function(cred){
        return Promise.all([
          usernameIndexRef(username).set({ email: realEmail, uid: cred.user.uid }),
          docRef(cred.user.uid).set({ username: username }, { merge: true })
        ]);
      });
    }).catch(function(err){
      showAuthError(friendlyError(err));
    }).finally(function(){
      authSubmitBtn.disabled = false;
    });
  });

  authForgotBtn.addEventListener('click', function(){
    var rawId = authEmail.value.trim();
    if(!rawId){
      showAuthError(AUTH_MODE==='username'
        ? 'Escribí tu usuario arriba y volvé a tocar "¿Olvidaste tu contraseña?".'
        : 'Escribí tu email arriba y volvé a tocar "¿Olvidaste tu contraseña?".');
      return;
    }
    if(AUTH_MODE !== 'username'){
      auth.sendPasswordResetEmail(rawId).then(function(){
        showAuthError('Te enviamos un email para restablecer tu contraseña. Si no lo ves en unos minutos, revisá la carpeta de spam/promociones.');
      }).catch(function(err){
        showAuthError(friendlyError(err));
      });
      return;
    }
    var username = normalizeUsername(rawId);
    usernameIndexRef(username).get().then(function(doc){
      if(!doc.exists){
        showAuthError('No existe una cuenta con ese usuario.');
        return;
      }
      return auth.sendPasswordResetEmail(doc.data().email).then(function(){
        showAuthError('Te enviamos un email para restablecer tu contraseña. Si no lo ves en unos minutos, revisá la carpeta de spam/promociones.');
      });
    }).catch(function(err){
      showAuthError(friendlyError(err));
    });
  });

  function docRef(uid){
    return db.collection('gastosUsuarios').doc(uid);
  }
  // escapeHtml propio: la función homónima de arriba vive dentro de startApp()
  // y no es visible desde este bloque de autenticación/compartir.
  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function libroRef(libroId){
    return db.collection('libros').doc(libroId);
  }
  // Cada ejercicio (año) vive en su propio documento, acá adentro — en vez de un solo campo
  // "store" con TODOS los años juntos, que con el tiempo choca contra el límite de 1 MB por
  // documento de Firestore. El documento principal (libroRef) se queda con lo que pesa poco y
  // no crece sin límite: miembros, y un campo "meta" con activeEjercicio/arrastre/reglas/
  // recordatorios/metas.
  function ejerciciosCol(libroId){
    return libroRef(libroId).collection('ejercicios');
  }
  function buildMetaJson(store){
    return JSON.stringify({
      activeEjercicio: store.activeEjercicio,
      arrastre: store.arrastre,
      reglas: store.reglas || [],
      recordatorios: store.recordatorios || [],
      metas: store.metas || [],
      catIconos: store.catIconos || {}
    });
  }
  function parseMetaField(raw){
    if(!raw) return {};
    try{ return JSON.parse(raw) || {}; }catch(e){ return {}; }
  }
  // Arma un STORE completo (la misma forma de siempre) a partir del documento principal
  // (campo "meta") y los documentos de la subcolección "ejercicios" (uno por año).
  function assembleStoreFromSnapshots(libroData, ejerciciosDocs){
    var store = parseMetaField(libroData && libroData.meta);
    store.ejercicios = {};
    ejerciciosDocs.forEach(function(doc){
      try{ store.ejercicios[doc.id] = JSON.parse(doc.data().data); }catch(e){ /* doc corrupto: se ignora */ }
    });
    return store;
  }
  // Migra un libro que todavía tiene todo en el campo viejo "store" al esquema nuevo
  // (un documento por año). Es seguro llamarla de más: si ya migró, no hace nada; si se
  // interrumpe a mitad de camino, el próximo arranque la reintenta desde cero sin problema
  // (volver a escribir los mismos años es inofensivo). El campo viejo recién se borra al final,
  // en un segundo paso, una vez confirmado que los años nuevos ya quedaron guardados.
  function migrarAEjerciciosSeparados(libroId, libroData, store){
    if(currentRol === 'lector') return; // solo lectura: no escribe
    if(!libroData || !libroData.store) return; // nada en el formato viejo: no hay nada que migrar
    if(libroData.migratedToPerYearDocsV1) return; // ya migrado (el campo store quedó huérfano, se ignora)
    var years = Object.keys(store.ejercicios || {});
    var batch = db.batch();
    years.forEach(function(y){
      batch.set(ejerciciosCol(libroId).doc(y), {
        data: JSON.stringify(store.ejercicios[y]),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    });
    batch.set(libroRef(libroId), {
      meta: buildMetaJson(store),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    batch.commit().then(function(){
      return libroRef(libroId).set({
        store: firebase.firestore.FieldValue.delete(),
        migratedToPerYearDocsV1: true
      }, { merge: true });
    }).then(function(){
      years.forEach(function(y){ lastSyncedYearJson[y] = JSON.stringify(store.ejercicios[y]); });
      lastSyncedMetaJson = buildMetaJson(store);
    }).catch(function(err){
      console.error('No se pudo migrar el libro al formato de un documento por ejercicio (se reintenta en el próximo arranque):', err);
    });
  }
  function invitacionRef(codigo){
    return db.collection('invitaciones').doc(codigo);
  }
  function generarCodigoInvitacion(){
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin caracteres ambiguos (0/O, 1/I)
    var out = '';
    var rnd = new Uint32Array(8);
    crypto.getRandomValues(rnd); // 32 caracteres divide justo 2^32: sin sesgo
    for(var i=0;i<8;i++){ out += chars[rnd[i] % chars.length]; }
    return out;
  }

  // ---- Sincronización con debounce (evita escribir en cada tecla) ----
  var syncTimer = null;
  var currentUid = null;
  var appStarted = false;
  var isSyncing = false;

  // ---- Estado del libro compartido ----
  var currentLibroId = null;     // id del libro (documento en la colección "libros") activo
  var currentUsername = null;
  var currentRol = 'owner';      // 'owner' | 'editor' | 'lector'
  var libroUnsub = null;         // array de 2 funciones para cancelar los listeners en tiempo real (meta + ejercicios) al cambiar de libro/salir
  var lastSyncedMetaJson = null;   // último JSON de "meta" (activeEjercicio/arrastre/reglas/recordatorios/metas) escrito con éxito
  var lastSyncedYearJson = {};     // año -> último JSON de ese ejercicio escrito con éxito; decide qué hace falta reescribir en cada guardado
  var lastLibroDocData = null;     // último doc.data() del documento principal, visto por el listener en vivo
  var lastEjerciciosDocs = null;   // último snapshot.docs de la subcolección "ejercicios", visto por el listener en vivo

  function updateConnStatus(){
    if(!syncDot || isSyncing) return;
    if(!navigator.onLine){
      syncDot.className = 'sync-dot offline';
      syncDot.title = 'Sin conexión — los cambios se guardan y se sincronizan solos cuando vuelva internet';
    } else {
      syncDot.className = 'sync-dot ok';
      syncDot.title = 'Sincronizado';
    }
  }
  window.addEventListener('online', updateConnStatus);
  window.addEventListener('offline', updateConnStatus);

  // Tocar el avatar (donde está el punto) muestra el estado de sincronización.
  // En el celular el tooltip (title) no aparece, por eso se avisa con el toast.
  if(ubAvatar){
    ubAvatar.addEventListener('click', function(){
      if(syncDot) toastEl_fallback(syncDot.title || 'Estado de sincronización');
    });
  }

  function scheduleSync(store){
    if(!currentUid || !currentLibroId) return;
    if(currentRol === 'lector') return; // solo lectura: no escribe en el libro compartido
    if(syncDot){
      isSyncing = true;
      syncDot.className = navigator.onLine ? 'sync-dot syncing' : 'sync-dot offline';
      syncDot.title = navigator.onLine ? 'Guardando…' : 'Sin conexión — se guardó localmente, se va a sincronizar solo';
    }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function(){
      // Solo se reescribe lo que de verdad cambió desde el último guardado con éxito: el
      // documento principal (meta) si cambiaron reglas/recordatorios/metas/arrastre/año activo,
      // y el documento de cada ejercicio (año) si cambiaron sus gastos/ingresos/etc. Un año que
      // ya no existe (se eliminó el ejercicio) se borra de Firestore también.
      var metaJson = buildMetaJson(store);
      var years = Object.keys(store.ejercicios || {});
      var nuevosYearJson = {};
      var batch = db.batch();
      var huboCambios = false;
      if(metaJson !== lastSyncedMetaJson){
        batch.set(libroRef(currentLibroId), {
          meta: metaJson,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          updatedByUid: currentUid,
          updatedByUsername: currentUsername || null
        }, { merge: true });
        huboCambios = true;
      }
      years.forEach(function(y){
        var yJson = JSON.stringify(store.ejercicios[y]);
        nuevosYearJson[y] = yJson;
        if(lastSyncedYearJson[y] !== yJson){
          batch.set(ejerciciosCol(currentLibroId).doc(y), {
            data: yJson,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
          huboCambios = true;
        }
      });
      Object.keys(lastSyncedYearJson).forEach(function(y){
        if(!(y in nuevosYearJson)){
          batch.delete(ejerciciosCol(currentLibroId).doc(y));
          huboCambios = true;
        }
      });
      if(!huboCambios){ isSyncing = false; updateConnStatus(); return; }
      batch.commit()
        .then(function(){
          lastSyncedMetaJson = metaJson;
          lastSyncedYearJson = nuevosYearJson;
          isSyncing = false; updateConnStatus();
        })
        .catch(function(err){
          isSyncing = false;
          if(syncDot){ syncDot.className = 'sync-dot err'; syncDot.title = 'Error al sincronizar'; }
          console.error('Error sincronizando con Firestore:', err);
        });
    }, 800);
  }

  function manejarErrorInicio(err){
    hideSplash();
    console.error('Error iniciando el libro compartido:', err);
    toastEl_fallback('No se pudo cargar tu libro. Reintentá más tarde.');
  }

  auth.onAuthStateChanged(function(user){
    if(user){
      currentUid = user.uid;
      authGate.classList.remove('show');
      userBadge.style.display = 'flex';
      if(AUTH_MODE !== 'username'){
        setUbName(user.email || '');
      }
      if(appStarted){
        window.__gastosCloudSync = scheduleSync;
        return;
      }
      showSplash('Cargando tu libro…');
      var gotDoc = docRef(user.uid).get();
      var timeoutFallback = new Promise(function(resolve){
        setTimeout(function(){ resolve({__timeout:true}); }, 7000);
      });
      Promise.race([gotDoc, timeoutFallback]).then(function(userDoc){
        if(userDoc && userDoc.__timeout){
          hideSplash();
          if(AUTH_MODE === 'username'){ setUbName('(usuario)'); }
          toastEl_fallback('Sin conexión: se muestran los últimos datos guardados en este dispositivo.');
          window.__gastosCloudSync = scheduleSync;
          appStarted = true;
          startApp(null, true, user.uid);
          updateConnStatus();
          return;
        }
        var userData = (userDoc.exists && userDoc.data()) ? userDoc.data() : {};
        setUbPhoto(userData.photoURL || null);

        function conUsernameResuelto(resolvedUsername){
          if(AUTH_MODE === 'username'){ setUbName(resolvedUsername || '(usuario)'); }

          function conLibro(libroId){
            currentLibroId = libroId;
            currentUsername = resolvedUsername;
            window.__gastosCurrentUsername = resolvedUsername;
            Promise.all([ libroRef(libroId).get(), ejerciciosCol(libroId).get() ]).then(function(res){
              var libroDoc = res[0], ejerciciosSnap = res[1];
              var libroData = (libroDoc.exists && libroDoc.data()) ? libroDoc.data() : {};
              var miembros = libroData.miembros || {};
              currentRol = (miembros[user.uid] && miembros[user.uid].rol) || 'owner';
              window.__gastosCurrentRol = currentRol;
              if(window.__gastosOnMiembros) window.__gastosOnMiembros(miembros);
              // Auto-reparo: libros creados antes de la función "Compartir" no tienen
              // el campo miembros, lo que hace que las reglas de Firestore les nieguen
              // el acceso a su propio libro. Si sos el dueño y falta, lo completamos una vez.
              if(libroId === user.uid && !miembros[user.uid]){
                var fix = {};
                fix['miembros.'+user.uid] = { username: resolvedUsername || null, rol: 'owner' };
                if(!libroData.ownerUid) fix.ownerUid = user.uid;
                libroRef(libroId).set(fix, { merge: true }).catch(function(err){
                  console.error('No se pudo reparar el campo miembros del libro:', err);
                });
              }
              var preloaded;
              if(ejerciciosSnap.size > 0 || libroData.migratedToPerYearDocsV1){
                // Formato nuevo: un documento de Firestore por ejercicio.
                preloaded = assembleStoreFromSnapshots(libroData, ejerciciosSnap.docs);
                ejerciciosSnap.docs.forEach(function(doc){ lastSyncedYearJson[doc.id] = doc.data().data; });
                lastSyncedMetaJson = libroData.meta || null;
              } else {
                // Todavía en el formato viejo (un solo campo "store" con todos los años
                // juntos). Arranca igual con eso — la migración al formato nuevo pasa sola,
                // en segundo plano, un poco más abajo.
                preloaded = libroData.store || null;
              }
              hideSplash();
              window.__gastosCloudSync = scheduleSync;
              appStarted = true;
              startApp(preloaded, true, user.uid);
              updateConnStatus();
              watchLibroChanges();
              checkPendingInvites();
              setTimeout(function(){
                var storeActual = window.__gastosGetStore ? window.__gastosGetStore() : null;
                if(storeActual) migrarAEjerciciosSeparados(libroId, libroData, storeActual);
              }, 1500);
            }).catch(function(err){
              if(libroId !== user.uid && err && err.code === 'permission-denied'){
                // Te quitaron del libro compartido: volvemos a tu libro personal
                docRef(user.uid).set({ libroId: user.uid }, { merge: true })
                  .then(function(){ location.reload(); })
                  .catch(manejarErrorInicio);
                return;
              }
              manejarErrorInicio(err);
            });
          }

          if(userData.libroId){
            conLibro(userData.libroId);
            return;
          }

          var libroIdNuevo = user.uid;
          var miembrosIniciales = {};
          miembrosIniciales[user.uid] = { username: resolvedUsername || null, rol: 'owner' };
          libroRef(libroIdNuevo).set({
            ownerUid: user.uid,
            ownerUsername: resolvedUsername || null,
            store: userData.store || null,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedByUid: user.uid,
            updatedByUsername: resolvedUsername || null,
            miembros: miembrosIniciales
          }, { merge: true }).then(function(){
            return docRef(user.uid).set({ libroId: libroIdNuevo }, { merge: true });
          }).then(function(){
            conLibro(libroIdNuevo);
          }).catch(manejarErrorInicio);
        }

        var savedUsername = userData.username || null;
        if(savedUsername || AUTH_MODE !== 'username'){
          conUsernameResuelto(savedUsername);
        } else {
          db.collection('usernameIndex').where('uid', '==', user.uid).limit(1).get().then(function(qs){
            var recovered = !qs.empty ? qs.docs[0].id : null;
            if(recovered){
              docRef(user.uid).set({ username: recovered }, { merge: true }).catch(function(e){
                console.error('No se pudo restaurar el username:', e);
              });
            }
            conUsernameResuelto(recovered);
          }).catch(function(e){
            console.error('No se pudo buscar el username en usernameIndex:', e);
            conUsernameResuelto(null);
          });
        }
      }).catch(function(err){
        hideSplash();
        if(AUTH_MODE === 'username'){ setUbName('(usuario)'); }
        console.error('No se pudo leer Firestore, arrancando en modo local:', err);
        window.__gastosCloudSync = null;
        appStarted = true;
        startApp(null, true, user.uid);
      });
    } else {
      currentUid = null;
      currentLibroId = null;
      currentUsername = null;
      currentRol = 'owner';
      setUbPhoto(null);
      if(libroUnsub){ libroUnsub.forEach(function(u){ u(); }); libroUnsub = null; }
      window.__gastosCloudSync = null;
      userBadge.style.display = 'none';
      if(inviteBanner){ inviteBanner.style.display = 'none'; }
      hideSplash(function(){
        if(!appStarted){
          authGate.classList.add('show');
          setTimeout(function(){ authEmail.focus(); }, 50);
        }
      });
    }
  });

  btnLogout.addEventListener('click', async function(){
    if(!(await askConfirmSimple('¿Cerrar sesión?'))) return;
    auth.signOut().then(function(){
      location.reload();
    });
  });

  var ROLE_LABEL = { owner:'Dueño/a', editor:'Puede editar', lector:'Solo puede ver' };

  // Compara lo último que llegó por los dos listeners (meta + ejercicios) contra lo que ya
  // tenemos en memoria, y solo si de verdad cambió algo lo aplica. Esto reemplaza la comparación
  // contra "lastAppliedStoreJson" de antes: ahora son dos documentos separados que pueden llegar
  // en momentos distintos, así que se arma el STORE completo recién cuando llegaron los dos, y se
  // compara contra la realidad actual (no contra una copia aparte) para no perder de vista nada.
  function handleRemoteSnapshotChange(){
    if(lastLibroDocData === null || lastEjerciciosDocs === null) return; // todavía no llegó alguno de los dos
    if(!lastLibroDocData.meta && !lastEjerciciosDocs.length) return; // libro viejo sin migrar: no hay nada nuevo que aplicar acá
    var storeActual = window.__gastosGetStore ? window.__gastosGetStore() : null;
    if(!storeActual) return;
    var incoming = assembleStoreFromSnapshots(lastLibroDocData, lastEjerciciosDocs);
    var metaCambio = buildMetaJson(incoming) !== buildMetaJson(storeActual);
    var ejerciciosCambiaron = false;
    var yearsIncoming = Object.keys(incoming.ejercicios);
    if(yearsIncoming.length !== Object.keys(storeActual.ejercicios).length){
      ejerciciosCambiaron = true;
    } else {
      for(var i=0;i<yearsIncoming.length;i++){
        var y = yearsIncoming[i];
        if(JSON.stringify(incoming.ejercicios[y]) !== JSON.stringify(storeActual.ejercicios[y]||null)){ ejerciciosCambiaron = true; break; }
      }
    }
    if(!metaCambio && !ejerciciosCambiaron) return; // eco de nuestro propio guardado: nada que hacer
    if(window.__gastosApplyRemoteStore) window.__gastosApplyRemoteStore(incoming);
  }

  // ---- Escucha en vivo los cambios que haga la otra persona en el mismo libro ----
  // Dos listeners: uno al documento principal (miembros + metadatos chicos) y otro a la
  // subcolección "ejercicios" (uno por año, para no repetir el límite de 1 MB que tenía el
  // campo único "store" de antes).
  function watchLibroChanges(){
    if(libroUnsub){ libroUnsub.forEach(function(u){ u(); }); libroUnsub = null; }
    if(!currentLibroId) return;
    lastLibroDocData = null;
    lastEjerciciosDocs = null;
    var unsubMeta = libroRef(currentLibroId).onSnapshot(function(doc){
      if(!doc.exists) return;
      var data = doc.data();
      var miembros = data.miembros || {};
      if(window.__gastosOnMiembros) window.__gastosOnMiembros(miembros);
      var nuevoRol = (miembros[currentUid] && miembros[currentUid].rol) || currentRol;
      if(nuevoRol !== currentRol){
        currentRol = nuevoRol;
        window.__gastosCurrentRol = currentRol;
      }
      lastLibroDocData = data;
      handleRemoteSnapshotChange();
      if(shareOverlay.classList.contains('open')) renderShareMembers(data);
      updateShareBadges(miembros);
    }, function(err){
      console.error('Error escuchando cambios del libro compartido:', err);
    });
    var unsubEjercicios = ejerciciosCol(currentLibroId).onSnapshot(function(snapshot){
      lastEjerciciosDocs = snapshot.docs;
      handleRemoteSnapshotChange();
    }, function(err){
      console.error('Error escuchando los ejercicios del libro compartido:', err);
    });
    libroUnsub = [unsubMeta, unsubEjercicios];
  }

  // ---- Invitaciones pendientes (recibidas por nombre de usuario) ----
  function checkPendingInvites(){
    if(!currentUid) return;
    db.collection('invitaciones')
      .where('destinoUid', '==', currentUid)
      .where('estado', '==', 'pendiente')
      .limit(1).get().then(function(qs){
        if(qs.empty){ inviteBanner.style.display = 'none'; return; }
        var doc = qs.docs[0];
        var inv = doc.data();
        inviteBanner.innerHTML =
          '<span>'+escapeHtml(inv.creadoPorUsername||'Alguien')+' te invitó a compartir su libro de gastos como <strong>'+escapeHtml(ROLE_LABEL[inv.rol]||inv.rol)+'</strong>.</span>'+
          '<span class="invite-banner-actions">'+
            '<button class="btn" id="btnInviteAceptar">Aceptar</button>'+
            '<button class="ghost-btn" id="btnInviteRechazar">Rechazar</button>'+
          '</span>';
        inviteBanner.style.display = 'flex';
        document.getElementById('btnInviteAceptar').addEventListener('click', function(){
          aceptarInvitacion(doc.id, inv);
        });
        document.getElementById('btnInviteRechazar').addEventListener('click', function(){
          invitacionRef(doc.id).set({estado:'rechazada'}, {merge:true}).then(function(){
            inviteBanner.style.display = 'none';
          });
        });
      }).catch(function(err){ console.error('No se pudieron revisar las invitaciones pendientes:', err); });
  }

  function unirseALibro(libroId, rol, invitacionId){
    if(!confirm('Al unirte vas a ver y compartir los datos de ese libro. Tu libro actual queda guardado y podés volver a él saliendo desde el mismo menú. ¿Continuar?')) return;
    var miembroUpdate = {};
    miembroUpdate['miembros.'+currentUid] = { username: currentUsername || null, rol: rol, invitacion: invitacionId || null };
    libroRef(libroId).set(miembroUpdate, { merge: true }).then(function(){
      return docRef(currentUid).set({ libroId: libroId }, { merge: true });
    }).then(function(){
      if(invitacionId){ return invitacionRef(invitacionId).set({estado:'aceptada'}, {merge:true}); }
    }).then(function(){
      location.reload();
    }).catch(function(err){
      toastEl_fallback('No se pudo unir al libro: '+(err.message||err));
    });
  }
  function aceptarInvitacion(invitacionId, inv){
    unirseALibro(inv.libroId, inv.rol, invitacionId);
  }

  // ---- Badge de "cuántas personas más" en los botones de compartir ----
  function updateShareBadges(miembros){
    var otros = Math.max(0, Object.keys(miembros||{}).length - 1);
    document.querySelectorAll('.share-badge').forEach(function(b){
      if(otros > 0){ b.textContent = otros; b.style.display = 'block'; }
      else { b.style.display = 'none'; }
    });
  }

  // ---- Modal "Compartir este libro" ----
  function renderShareMembers(libroData){
    var miembros = libroData.miembros || {};
    var esOwner = currentRol === 'owner';
    var html = Object.keys(miembros).map(function(uidM){
      var m = miembros[uidM];
      var esYo = uidM === currentUid;
      return '<div class="member-row">'+
        '<span>'+escapeHtml(m.username || '(usuario)')+(esYo?' (vos)':'')+'</span>'+
        '<span class="role-pill">'+escapeHtml(ROLE_LABEL[m.rol]||m.rol)+'</span>'+
        (esOwner && !esYo ? '<button class="ghost-btn member-remove" data-uid="'+escapeHtml(uidM)+'">Quitar</button>' : '')+
      '</div>';
    }).join('');
    shareMembersList.innerHTML = html || '<div class="empty-state">Sin miembros.</div>';
    shareMembersList.querySelectorAll('.member-remove').forEach(function(btn){
      btn.addEventListener('click', async function(){
        if(!(await askConfirmSimple('¿Quitar a esta persona del libro compartido?', 'danger'))) return;
        var upd = {}; upd['miembros.'+btn.dataset.uid] = firebase.firestore.FieldValue.delete();
        libroRef(currentLibroId).set(upd, {merge:true}).then(function(){
          return docRef(btn.dataset.uid).set({ libroId: btn.dataset.uid }, { merge: true });
        }).catch(function(err){ console.error('No se pudo quitar al miembro:', err); });
      });
    });
    shareInviteSection.style.display = esOwner ? 'block' : 'none';
    shareCodeSection.style.display = esOwner ? 'block' : 'none';
    shareLeaveSection.style.display = esOwner ? 'none' : 'block';
  }
  function openShareModal(){
    if(!currentLibroId) return;
    shareMsg.className = 'account-msg';
    shareMsg.textContent = '';
    shareCodeResult.style.display = 'none';
    shareMembersList.innerHTML = '<div class="empty-state">Cargando…</div>';
    libroRef(currentLibroId).get().then(function(doc){
      renderShareMembers(doc.exists ? doc.data() : {});
    }).catch(function(err){
      console.error('No se pudo abrir "Compartir este libro":', err);
      shareMembersList.innerHTML = '';
      shareMsg.className = 'account-msg err';
      shareMsg.textContent = 'No se pudo cargar la información para compartir (' + (err.message || err) + '). Si el problema persiste, puede ser un tema de permisos en Firestore.';
    });
    shareOverlay.classList.add('open');
    try{ renderLiquidacion(); }catch(_e){}
  }
  function closeShareModal(){ shareOverlay.classList.remove('open'); }
  document.querySelectorAll('.share-trigger-btn').forEach(function(b){
    b.addEventListener('click', openShareModal);
  });
  shareClose.addEventListener('click', closeShareModal);
  shareOverlay.addEventListener('click', function(e){ if(e.target===shareOverlay) closeShareModal(); });
  document.addEventListener('keydown', function(e){
    if(e.key==='Escape' && shareOverlay.classList.contains('open')) closeShareModal();
  });

  btnShareInviteUsername.addEventListener('click', function(){
    var username = normalizeUsername(shareInviteUsername.value);
    var rol = shareInviteRole.value;
    shareMsg.className = 'account-msg'; shareMsg.textContent = '';
    if(username.length < 3){ shareMsg.className='account-msg err'; shareMsg.textContent='Escribí un nombre de usuario válido.'; return; }
    usernameIndexRef(username).get().then(function(doc){
      if(!doc.exists){ shareMsg.className='account-msg err'; shareMsg.textContent='No existe una cuenta con ese usuario.'; return; }
      var destinoUid = doc.data().uid;
      if(destinoUid === currentUid){ shareMsg.className='account-msg err'; shareMsg.textContent='Ese sos vos.'; return; }
      var codigo = generarCodigoInvitacion();
      return invitacionRef(codigo).set({
        libroId: currentLibroId, rol: rol,
        creadoPorUid: currentUid, creadoPorUsername: currentUsername || null,
        destinoUid: destinoUid, destinoUsername: username,
        creadoEn: firebase.firestore.FieldValue.serverTimestamp(),
        estado: 'pendiente'
      }).then(function(){
        shareMsg.className='account-msg ok';
        shareMsg.textContent = 'Invitación enviada a '+username+'. La va a ver la próxima vez que entre.';
        shareInviteUsername.value = '';
      });
    }).catch(function(err){ shareMsg.className='account-msg err'; shareMsg.textContent = 'Ocurrió un error: '+(err.message||err); });
  });

  btnShareGenCode.addEventListener('click', function(){
    var rol = shareCodeRole.value;
    var codigo = generarCodigoInvitacion();
    invitacionRef(codigo).set({
      libroId: currentLibroId, rol: rol,
      creadoPorUid: currentUid, creadoPorUsername: currentUsername || null,
      destinoUid: null, destinoUsername: null,
      creadoEn: firebase.firestore.FieldValue.serverTimestamp(),
      estado: 'pendiente'
    }).then(function(){
      shareCodeResult.style.display = 'block';
      shareCodeResult.innerHTML = 'Código: <strong style="letter-spacing:2px;">'+codigo+'</strong><br><small style="color:var(--text-faint);">Compartíselo a quien quieras invitar como '+(ROLE_LABEL[rol]||rol).toLowerCase()+'. Lo usa en "Unirme con un código".</small>';
    }).catch(function(err){ shareMsg.className='account-msg err'; shareMsg.textContent = 'No se pudo generar el código: '+(err.message||err); });
  });

  btnShareJoinCode.addEventListener('click', function(){
    var codigo = (shareJoinCode.value||'').trim().toUpperCase();
    shareMsg.className = 'account-msg'; shareMsg.textContent = '';
    if(!codigo){ shareMsg.className='account-msg err'; shareMsg.textContent='Escribí un código.'; return; }
    invitacionRef(codigo).get().then(function(doc){
      if(!doc.exists || doc.data().estado !== 'pendiente'){
        shareMsg.className='account-msg err'; shareMsg.textContent='Ese código no es válido o ya se usó.';
        return;
      }
      var inv = doc.data();
      if(inv.destinoUid && inv.destinoUid !== currentUid){
        shareMsg.className='account-msg err'; shareMsg.textContent='Ese código es para otra cuenta.';
        return;
      }
      closeShareModal();
      unirseALibro(inv.libroId, inv.rol, doc.id);
    }).catch(function(err){ shareMsg.className='account-msg err'; shareMsg.textContent = 'Ocurrió un error: '+(err.message||err); });
  });

  btnShareLeave.addEventListener('click', async function(){
    if(!(await askConfirmSimple('¿Salir de este libro compartido? Vas a volver a ver tu propio libro personal.'))) return;
    var upd = {}; upd['miembros.'+currentUid] = firebase.firestore.FieldValue.delete();
    libroRef(currentLibroId).set(upd, {merge:true}).then(function(){
      return docRef(currentUid).set({ libroId: currentUid }, { merge: true });
    }).then(function(){
      location.reload();
    }).catch(function(err){ shareMsg.className='account-msg err'; shareMsg.textContent = 'No se pudo salir: '+(err.message||err); });
  });

  // ---- Modal de Cuenta (cambiar contraseña / email / eliminar cuenta) ----
  function clearAccountMsgs(){
    [accPassMsg, accEmailMsg, accDelMsg, accPhotoMsg].forEach(function(el){
      el.className = 'account-msg';
      el.textContent = '';
    });
  }
  function openAccountModal(){
    if(!auth.currentUser) return;
    accCurrentEmail.textContent = auth.currentUser.email || '';
    accPassForm.reset();
    accEmailForm.reset();
    accDelForm.reset();
    clearAccountMsgs();
    accountOverlay.classList.add('open');
  }
  function closeAccountModal(){
    accountOverlay.classList.remove('open');
  }
  btnAccount.addEventListener('click', openAccountModal);
  accountClose.addEventListener('click', closeAccountModal);
  accountOverlay.addEventListener('click', function(e){ if(e.target===accountOverlay) closeAccountModal(); });
  document.addEventListener('keydown', function(e){
    if(e.key==='Escape' && accountOverlay.classList.contains('open')) closeAccountModal();
  });

  // ---- Foto de perfil: recorte cuadrado + compresión en canvas antes de guardar ----
  var ACC_PHOTO_SIZE = 256; // lado del cuadrado final, en px
  function recortarYComprimirImagen(file, cb){
    var reader = new FileReader();
    reader.onerror = function(){ cb(null, 'No se pudo leer el archivo.'); };
    reader.onload = function(){
      var img = new Image();
      img.onerror = function(){ cb(null, 'El archivo no parece ser una imagen válida.'); };
      img.onload = function(){
        var side = Math.min(img.naturalWidth, img.naturalHeight);
        var sx = (img.naturalWidth - side) / 2;
        var sy = (img.naturalHeight - side) / 2;
        var canvas = document.createElement('canvas');
        canvas.width = ACC_PHOTO_SIZE;
        canvas.height = ACC_PHOTO_SIZE;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, side, side, 0, 0, ACC_PHOTO_SIZE, ACC_PHOTO_SIZE);
        // Bajamos la calidad JPEG solo si hiciera falta, para no pasarnos del límite de Firestore.
        var quality = 0.9;
        var dataUrl = canvas.toDataURL('image/jpeg', quality);
        while(dataUrl.length > 350000 && quality > 0.4){
          quality -= 0.15;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        cb(dataUrl, null);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }
  if(accPhotoInput){
    accPhotoInput.addEventListener('change', function(){
      var file = accPhotoInput.files && accPhotoInput.files[0];
      accPhotoInput.value = '';
      if(!file) return;
      if(file.type.indexOf('image/') !== 0){
        accPhotoMsg.className = 'account-msg err';
        accPhotoMsg.textContent = 'Elegí un archivo de imagen (jpg, png, etc.).';
        return;
      }
      accPhotoMsg.className = 'account-msg';
      accPhotoMsg.textContent = 'Procesando imagen…';
      recortarYComprimirImagen(file, function(dataUrl, err){
        if(err || !dataUrl){
          accPhotoMsg.className = 'account-msg err';
          accPhotoMsg.textContent = err || 'No se pudo procesar la imagen.';
          return;
        }
        if(!currentUid){
          accPhotoMsg.className = 'account-msg err';
          accPhotoMsg.textContent = 'No se pudo identificar la cuenta actual.';
          return;
        }
        docRef(currentUid).set({ photoURL: dataUrl }, { merge: true }).then(function(){
          setUbPhoto(dataUrl);
          accPhotoMsg.className = 'account-msg ok';
          accPhotoMsg.textContent = 'Foto actualizada.';
        }).catch(function(err2){
          accPhotoMsg.className = 'account-msg err';
          accPhotoMsg.textContent = 'No se pudo guardar la foto: '+(err2.message||err2);
        });
      });
    });
  }
  if(btnAccPhotoRemove){
    btnAccPhotoRemove.addEventListener('click', function(){
      if(!currentUid) return;
      docRef(currentUid).set({ photoURL: null }, { merge: true }).then(function(){
        setUbPhoto(null);
        accPhotoMsg.className = 'account-msg ok';
        accPhotoMsg.textContent = 'Foto eliminada.';
      }).catch(function(err2){
        accPhotoMsg.className = 'account-msg err';
        accPhotoMsg.textContent = 'No se pudo quitar la foto: '+(err2.message||err2);
      });
    });
  }

  // Handlers de los formularios: se completan en los próximos pasos
  // (cambiar contraseña, cambiar email, eliminar cuenta).
  accPassForm.addEventListener('submit', function(e){
    e.preventDefault();
    var user = auth.currentUser;
    if(!user) return;
    var current = accPassCurrent.value;
    var nueva = accPassNew.value;
    accPassMsg.className = 'account-msg';
    accPassMsg.textContent = '';
    var submitBtn = accPassForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    var cred = firebase.auth.EmailAuthProvider.credential(user.email, current);
    user.reauthenticateWithCredential(cred).then(function(){
      return user.updatePassword(nueva);
    }).then(function(){
      accPassMsg.className = 'account-msg ok';
      accPassMsg.textContent = 'Contraseña actualizada correctamente.';
      accPassForm.reset();
    }).catch(function(err){
      accPassMsg.className = 'account-msg err';
      accPassMsg.textContent = friendlyError(err);
    }).finally(function(){
      submitBtn.disabled = false;
    });
  });
  accEmailForm.addEventListener('submit', function(e){
    e.preventDefault();
    var user = auth.currentUser;
    if(!user) return;
    var nuevoEmail = accEmailNew.value.trim();
    var current = accEmailPass.value;
    accEmailMsg.className = 'account-msg';
    accEmailMsg.textContent = '';
    if(nuevoEmail.toLowerCase() === (user.email||'').toLowerCase()){
      accEmailMsg.className = 'account-msg err';
      accEmailMsg.textContent = 'Ese ya es tu email actual.';
      return;
    }
    var submitBtn = accEmailForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    var cred = firebase.auth.EmailAuthProvider.credential(user.email, current);
    user.reauthenticateWithCredential(cred).then(function(){
      return user.verifyBeforeUpdateEmail(nuevoEmail);
    }).then(function(){
      accEmailMsg.className = 'account-msg ok';
      accEmailMsg.textContent = 'Te enviamos un link de confirmación a '+nuevoEmail+'. El email de tu cuenta cambia recién cuando lo confirmes desde ese correo. Si no lo ves en unos minutos, revisá la carpeta de spam/promociones.';
      accEmailForm.reset();
    }).catch(function(err){
      accEmailMsg.className = 'account-msg err';
      accEmailMsg.textContent = friendlyError(err);
    }).finally(function(){
      submitBtn.disabled = false;
    });
  });
  accDelForm.addEventListener('submit', async function(e){
    e.preventDefault();
    var user = auth.currentUser;
    if(!user) return;
    var current = accDelPass.value;
    var confirmEmail = accDelConfirm.value.trim();
    accDelMsg.className = 'account-msg';
    accDelMsg.textContent = '';
    if(confirmEmail.toLowerCase() !== (user.email||'').toLowerCase()){
      accDelMsg.className = 'account-msg err';
      accDelMsg.textContent = 'El email escrito no coincide con el de tu cuenta.';
      return;
    }
    if(!(await askConfirmSimple('Esto borra tu cuenta y todos tus datos guardados en la nube, sin vuelta atrás. No hay copia automática ni "deshacer" para esto.', 'severe'))) return;
    var submitBtn = accDelForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    var cred = firebase.auth.EmailAuthProvider.credential(user.email, current);
    var uid = user.uid;
    user.reauthenticateWithCredential(cred).then(function(){
      return docRef(uid).delete();
    }).then(function(){
      return user.delete();
    }).then(function(){
      location.reload();
    }).catch(function(err){
      accDelMsg.className = 'account-msg err';
      accDelMsg.textContent = friendlyError(err);
      submitBtn.disabled = false;
    });
  });

  showSplash('Conectando…');
})();

})();

