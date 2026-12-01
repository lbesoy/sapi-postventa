/**
 * Eurorep SAPI - Módulo de Listados, Filtros, Menús de Ordenación y Tabla de Órdenes
 * Archivo: src/modules/ordenes_listado.js
 *
 * Contiene la lógica para renderizado de la tabla principal de órdenes,
 * filtros por estado, técnico, supervisor, búsqueda multifactorial, y ordenamiento dinámico.
 */

import { normStr, safeFormatDate, formatFechaHoraAmigable } from '../utils.js';

let filtroEstadoServicios = '';
let filtroTicketsV2 = 'todos';
let currentOrdSortCol = (typeof window !== 'undefined' && window.currentOrdSortCol) || 'id';
let currentOrdSortDir = (typeof window !== 'undefined' && window.currentOrdSortDir) || 'desc';
let ordenAntiguedadModo = (typeof window !== 'undefined' && window.ordenAntiguedadModo) || 'mod'; // 'mod' o 'crea'
let ordenAntiguedadRango = (typeof window !== 'undefined' && window.ordenAntiguedadRango) || ''; // '' (todas), '1_7', '8_15', 'gt_15'
let ordenTipoFiltro = (typeof window !== 'undefined' && window.ordenTipoFiltro) || '';
let ordenSupervisorFiltro = (typeof window !== 'undefined' && window.ordenSupervisorFiltro) || '';

function safeNormStr(s) {
  if (typeof normStr === 'function') return normStr(s);
  if (typeof window !== 'undefined' && typeof window.normStr === 'function') return window.normStr(s);
  return String(s || '').toLowerCase().trim();
}

function safeFormatFechaAmigable(f) {
  if (typeof window !== 'undefined' && typeof window.formatFechaAmigable === 'function') return window.formatFechaAmigable(f);
  if (typeof formatFechaHoraAmigable === 'function') return formatFechaHoraAmigable(f);
  if (typeof safeFormatDate === 'function') return safeFormatDate(f);
  return f || '';
}

function safeEscape(str) {
  if (!str && str !== 0) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function safeIsTestModeActive() {
  return typeof window !== 'undefined' && typeof window.isTestModeActive === 'function' ? window.isTestModeActive() : false;
}

function safeResolveTecnicoNombre(tecId) {
  if (!tecId) return '';
  if (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function') {
    return window.resolveTecnicoNombre(tecId);
  }
  const users = (typeof window !== 'undefined' && Array.isArray(window.usuarios))
    ? window.usuarios
    : ((typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : []);
  const tecs = (typeof window !== 'undefined' && Array.isArray(window.tecnicosDb))
    ? window.tecnicosDb
    : ((typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) ? tecnicosDb : []);
  const match = users.find(u => u && (u.id === tecId || u.nombre === tecId)) || tecs.find(t => t && (t.id === tecId || t.nombre === tecId));
  return match ? match.nombre : tecId;
}

function safeGetFilteredOrders() {
  let list = [];
  if (typeof window !== 'undefined' && typeof window.getFilteredOrders === 'function') {
    list = window.getFilteredOrders();
  } else if (typeof window !== 'undefined' && Array.isArray(window.ordenes) && window.ordenes.length > 0) {
    list = window.ordenes;
  } else if (typeof ordenes !== 'undefined' && Array.isArray(ordenes) && ordenes.length > 0) {
    list = ordenes;
  } else if (typeof safeGetJSON === 'function') {
    list = safeGetJSON('sapi_ordenes', []);
  } else if (typeof localStorage !== 'undefined') {
    try { list = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]'); } catch(e) { list = []; }
  }
  if (!Array.isArray(list)) return [];
  const seenIds = new Set();
  const seenFolios = new Set();
  return list.filter(o => {
    if (!o) return false;
    const oid = o.id ? String(o.id).trim() : null;
    const rawFolio = (o.folio || o.numero_orden) ? String(o.folio || o.numero_orden).trim() : '';
    const isGeneric = !rawFolio || ['-', 'n/a', 's/n', 'sin folio', 'null', 'undefined', 'por asignar'].includes(rawFolio.toLowerCase());
    if (oid && seenIds.has(oid)) return false;
    if (!isGeneric && seenFolios.has(rawFolio.toLowerCase())) return false;
    if (oid) seenIds.add(oid);
    if (!isGeneric) seenFolios.add(rawFolio.toLowerCase());
    return true;
  });
}

function setFiltroEstadoServiciosChip(estado, btn) {
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.mobile-status-chips-scroll .status-chip').forEach(c => c.classList.remove('active'));
    if (btn) btn.classList.add('active');
  }
  setFiltroEstadoServicios(estado);
}

function setFiltroEstadoServicios(estado) {
  filtroEstadoServicios = estado;
  if (typeof window !== 'undefined') {
    window.filtroEstadoServicios = estado;
    window.ordenPageLimit = 50;
  }
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.mobile-status-chips-scroll .status-chip').forEach(c => {
      const chipEstado = c.getAttribute('data-estado') || '';
      c.classList.toggle('active', chipEstado === (estado || ''));
    });
  }
  filtrarOrdenes('servicios');
}

function setFiltroTicketsV2(estado) {
  filtroTicketsV2 = estado;
  if (typeof window !== 'undefined') window.filtroTicketsV2 = estado;
  if (typeof renderTickets === 'function') {
    renderTickets('v2');
  } else if (typeof window !== 'undefined' && typeof window.renderTickets === 'function') {
    window.renderTickets('v2');
  }
}

function toggleSortOrdenes(col) {
  const targetCol = (col === 'folio') ? 'id' : col;
  if (currentOrdSortCol === targetCol) {
    currentOrdSortDir = currentOrdSortDir === 'asc' ? 'desc' : 'asc';
  } else {
    currentOrdSortCol = targetCol;
    currentOrdSortDir = (['id', 'folio', 'fecha', 'fecha-mod', 'fecha-modificacion'].includes(targetCol)) ? 'desc' : 'asc';
  }
  if (typeof window !== 'undefined') {
    window.currentOrdSortCol = currentOrdSortCol;
    window.currentOrdSortDir = currentOrdSortDir;
  }
  actualizarUIOrdenSortMenu();
  filtrarOrdenes('servicios');
  filtrarOrdenes();
}

// ===== FILTRO DE TIPO DE SERVICIO (ÓRDENES) =====
function toggleOrdenTipoFilterMenu(e) {
  if (typeof document === 'undefined') return;
  if (e) e.stopPropagation();
  const menu = document.getElementById('menu-ord-tipo-filter');
  if (!menu) return;
  const isOpen = menu.style.display === 'block';
  const mSup = document.getElementById('menu-ord-sup-filter');
  const mAnt = document.getElementById('menu-ord-antiguedad-filter');
  const mSort = document.getElementById('menu-ord-sort');
  if (mSup) mSup.style.display = 'none';
  if (mAnt) mAnt.style.display = 'none';
  if (mSort) mSort.style.display = 'none';

  menu.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    actualizarUIOrdenTipoFilter();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

function setOrdenTipoFilter(val) {
  ordenTipoFiltro = val || '';
  if (typeof window !== 'undefined') window.ordenTipoFiltro = ordenTipoFiltro;
  if (typeof document !== 'undefined') {
    const sel = document.getElementById('filter-ord-tipo');
    if (sel) {
      if (val && !Array.from(sel.options).some(o => o.value === val)) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        sel.appendChild(opt);
      }
      sel.value = val || '';
    }
    actualizarUIOrdenTipoFilter();
    const menu = document.getElementById('menu-ord-tipo-filter');
    if (menu) menu.style.display = 'none';
  }
  filtrarOrdenes('servicios');
  filtrarOrdenes();
}

function actualizarUIOrdenTipoFilter(tiposList) {
  if (typeof document === 'undefined') return;
  const sel = document.getElementById('filter-ord-tipo');
  const currentVal = (sel ? sel.value : '') || ordenTipoFiltro;
  const btn = document.getElementById('btn-ord-tipo-filter');
  const label = document.getElementById('label-ord-tipo-filter');
  const listContainer = document.getElementById('ord-tipo-filter-options-list');

  if (label) {
    label.textContent = currentVal ? currentVal : 'Todos los Tipos';
  }
  if (btn) {
    if (currentVal) {
      btn.style.background = 'var(--accent-light)';
      btn.style.color = 'var(--accent)';
      btn.style.borderColor = 'var(--accent)';
    } else {
      btn.style.background = 'var(--bg-card)';
      btn.style.color = 'var(--text-secondary)';
      btn.style.borderColor = 'var(--border)';
    }
  }

  let options = [];
  if (Array.isArray(tiposList) && tiposList.length > 0) {
    options = tiposList;
  } else if (sel && sel.options && sel.options.length > 1) {
    options = Array.from(sel.options).map(o => o.value).filter(Boolean);
  } else {
    const baseTipos = [
      'Servicio preventivo',
      'Servicio correctivo',
      'Servicio',
      'Garantía',
      'Inspección',
      'Entrega y puesta en marcha',
      'Pre-entrega',
      'Entrega Refacciones'
    ];
    const allTipos = new Set(baseTipos);
    const ords = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes : ((typeof window !== 'undefined' && Array.isArray(window.ordenes)) ? window.ordenes : []);
    ords.forEach(o => {
      if (o && o.tipo) {
        const t = String(o.tipo).trim();
        if (t && t !== '-') allTipos.add(t);
      }
    });
    options = Array.from(allTipos).filter(Boolean).sort((a,b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
    if (sel) {
      sel.innerHTML = '<option value="">Todos los Tipos</option>' + options.map(t => `<option value="${t}">${t}</option>`).join('');
      if (currentVal) sel.value = currentVal;
    }
  }

  if (listContainer) {
    const iconForTipo = (tipo) => {
      const t = String(tipo || '').toLowerCase();
      if (t.includes('refacc')) return 'package';
      if (t.includes('preventiv')) return 'calendar';
      if (t.includes('servici') || t.includes('manten')) return 'wrench';
      if (t.includes('garant')) return 'shield-check';
      if (t.includes('inspecc')) return 'search';
      if (t.includes('entrega') || t.includes('puesta') || t.includes('marcha')) return 'truck';
      if (t.includes('correctiv') || t.includes('falla')) return 'alert-triangle';
      return 'tag';
    };

    let html = `
      <button type="button" class="tipo-opt-row" onclick="window.setOrdenTipoFilter('')" style="display: flex; justify-content: space-between; align-items: center; padding: 0.45rem 0.6rem; border-radius: 6px; border: none; background: ${!currentVal ? 'var(--bg-hover)' : 'transparent'}; color: ${!currentVal ? 'var(--accent)' : 'var(--text-primary)'}; font-size: 0.8rem; font-weight: ${!currentVal ? '600' : '500'}; cursor: pointer; text-align: left; transition: all 0.15s;">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <i data-lucide="tags" style="width: 14px; height: 14px; opacity: 0.8;"></i>
          <span>Todos los Tipos</span>
        </div>
        <i data-lucide="check" style="width: 13px; height: 13px; display: ${!currentVal ? 'inline-block' : 'none'};"></i>
      </button>
    `;

    options.forEach(tipo => {
      const isAct = (tipo === currentVal);
      const icon = iconForTipo(tipo);
      html += `
        <button type="button" class="tipo-opt-row" onclick="window.setOrdenTipoFilter('${tipo.replace(/'/g, "\\'")}')" style="display: flex; justify-content: space-between; align-items: center; padding: 0.45rem 0.6rem; border-radius: 6px; border: none; background: ${isAct ? 'var(--bg-hover)' : 'transparent'}; color: ${isAct ? 'var(--accent)' : 'var(--text-primary)'}; font-size: 0.8rem; font-weight: ${isAct ? '600' : '500'}; cursor: pointer; text-align: left; transition: all 0.15s;">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <i data-lucide="${icon}" style="width: 14px; height: 14px; opacity: 0.8;"></i>
            <span>${tipo}</span>
          </div>
          <i data-lucide="check" style="width: 13px; height: 13px; display: ${isAct ? 'inline-block' : 'none'};"></i>
        </button>
      `;
    });

    listContainer.innerHTML = html;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

// ===== FILTRO DE SUPERVISOR / RESPONSABLE (ÓRDENES) =====
function toggleOrdenSupervisorFilterMenu(e) {
  if (typeof document === 'undefined') return;
  if (e) e.stopPropagation();
  const menu = document.getElementById('menu-ord-sup-filter');
  if (!menu) return;
  const isOpen = menu.style.display === 'block';
  const mTipo = document.getElementById('menu-ord-tipo-filter');
  const mAnt = document.getElementById('menu-ord-antiguedad-filter');
  const mSort = document.getElementById('menu-ord-sort');
  if (mTipo) mTipo.style.display = 'none';
  if (mAnt) mAnt.style.display = 'none';
  if (mSort) mSort.style.display = 'none';

  menu.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    actualizarUIOrdenSupervisorFilter();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

function setOrdenSupervisorFilter(val) {
  ordenSupervisorFiltro = val || '';
  if (typeof window !== 'undefined') window.ordenSupervisorFiltro = ordenSupervisorFiltro;
  if (typeof document !== 'undefined') {
    const sel = document.getElementById('filter-ord-supervisor');
    if (sel) {
      if (val && !Array.from(sel.options).some(o => o.value === val)) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        sel.appendChild(opt);
      }
      sel.value = val || '';
    }
    actualizarUIOrdenSupervisorFilter();
    const menu = document.getElementById('menu-ord-sup-filter');
    if (menu) menu.style.display = 'none';
  }
  filtrarOrdenes('servicios');
  filtrarOrdenes();
}

function actualizarUIOrdenSupervisorFilter() {
  if (typeof document === 'undefined') return;
  const sel = document.getElementById('filter-ord-supervisor');
  const currentVal = (sel ? sel.value : '') || ordenSupervisorFiltro;
  const btn = document.getElementById('btn-ord-sup-filter');
  const label = document.getElementById('label-ord-sup-filter');
  const listContainer = document.getElementById('ord-sup-filter-options-list');

  if (label) {
    label.textContent = currentVal ? currentVal : 'Cualquier Supervisor';
  }
  if (btn) {
    if (currentVal) {
      btn.style.background = 'var(--accent-light)';
      btn.style.color = 'var(--accent)';
      btn.style.borderColor = 'var(--accent)';
    } else {
      btn.style.background = 'var(--bg-card)';
      btn.style.color = 'var(--text-secondary)';
      btn.style.borderColor = 'var(--border)';
    }
  }

  if (listContainer && sel && sel.options) {
    const options = Array.from(sel.options).map(o => o.value).filter(Boolean);
    let html = `
      <button type="button" class="sup-opt-row" onclick="window.setOrdenSupervisorFilter('')" style="display: flex; justify-content: space-between; align-items: center; padding: 0.45rem 0.6rem; border-radius: 6px; border: none; background: ${!currentVal ? 'var(--bg-hover)' : 'transparent'}; color: ${!currentVal ? 'var(--accent)' : 'var(--text-primary)'}; font-size: 0.8rem; font-weight: ${!currentVal ? '600' : '500'}; cursor: pointer; text-align: left; transition: all 0.15s;">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <i data-lucide="users" style="width: 14px; height: 14px; opacity: 0.8;"></i>
          <span>Cualquier Supervisor</span>
        </div>
        <i data-lucide="check" style="width: 13px; height: 13px; display: ${!currentVal ? 'inline-block' : 'none'};"></i>
      </button>
    `;

    options.forEach(sup => {
      const isAct = (sup === currentVal);
      html += `
        <button type="button" class="sup-opt-row" onclick="window.setOrdenSupervisorFilter('${sup.replace(/'/g, "\\'")}')" style="display: flex; justify-content: space-between; align-items: center; padding: 0.45rem 0.6rem; border-radius: 6px; border: none; background: ${isAct ? 'var(--bg-hover)' : 'transparent'}; color: ${isAct ? 'var(--accent)' : 'var(--text-primary)'}; font-size: 0.8rem; font-weight: ${isAct ? '600' : '500'}; cursor: pointer; text-align: left; transition: all 0.15s;">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <i data-lucide="user" style="width: 14px; height: 14px; opacity: 0.8;"></i>
            <span>${sup}</span>
          </div>
          <i data-lucide="check" style="width: 13px; height: 13px; display: ${isAct ? 'inline-block' : 'none'};"></i>
        </button>
      `;
    });

    listContainer.innerHTML = html;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

// ===== FILTRO DE ANTIGÜEDAD (ÓRDENES) =====
function toggleOrdenAntiguedadFilterMenu(e) {
  if (typeof document === 'undefined') return;
  if (e) e.stopPropagation();
  const menu = document.getElementById('menu-ord-antiguedad-filter');
  if (!menu) return;
  const isOpen = menu.style.display === 'block';
  const mTipo = document.getElementById('menu-ord-tipo-filter');
  const mSup = document.getElementById('menu-ord-sup-filter');
  const mSort = document.getElementById('menu-ord-sort');
  if (mTipo) mTipo.style.display = 'none';
  if (mSup) mSup.style.display = 'none';
  if (mSort) mSort.style.display = 'none';

  menu.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    actualizarUIOrdenAntiguedadFilter();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

function cambiarModoOrdenAntiguedad(modo) {
  ordenAntiguedadModo = modo;
  if (typeof window !== 'undefined') window.ordenAntiguedadModo = modo;
  if (typeof document !== 'undefined') {
    const tabMod = document.getElementById('tab-ord-antiguedad-mod');
    const tabCrea = document.getElementById('tab-ord-antiguedad-crea');
    if (tabMod && tabCrea) {
      if (modo === 'mod') {
        tabMod.style.background = 'var(--bg-card)';
        tabMod.style.color = 'var(--accent)';
        tabMod.style.boxShadow = 'var(--shadow-sm)';
        tabCrea.style.background = 'transparent';
        tabCrea.style.color = 'var(--text-muted)';
        tabCrea.style.boxShadow = 'none';
      } else {
        tabCrea.style.background = 'var(--bg-card)';
        tabCrea.style.color = 'var(--accent)';
        tabCrea.style.boxShadow = 'var(--shadow-sm)';
        tabMod.style.background = 'transparent';
        tabMod.style.color = 'var(--text-muted)';
        tabMod.style.boxShadow = 'none';
      }
    }
  }
  if (ordenAntiguedadRango) {
    actualizarUIOrdenAntiguedadFilter();
    filtrarOrdenes('servicios');
    filtrarOrdenes();
  }
}

function setOrdenAntiguedadRango(rango) {
  ordenAntiguedadRango = rango;
  if (typeof window !== 'undefined') window.ordenAntiguedadRango = rango;
  actualizarUIOrdenAntiguedadFilter();
  if (typeof document !== 'undefined') {
    const menu = document.getElementById('menu-ord-antiguedad-filter');
    if (menu) menu.style.display = 'none';
  }
  filtrarOrdenes('servicios');
  filtrarOrdenes();
}

function setOrdenAntiguedadFilter(val) {
  setOrdenAntiguedadRango(val);
}

function actualizarUIOrdenAntiguedadFilter() {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btn-ord-antiguedad-filter');
  const label = document.getElementById('label-ord-antiguedad-filter');
  const rows = document.querySelectorAll('.ord-antiguedad-opt-row');
  
  rows.forEach(r => {
    const isAct = r.dataset.rango === (ordenAntiguedadRango || '');
    r.style.background = isAct ? 'var(--bg-hover)' : 'transparent';
    r.style.color = isAct ? 'var(--accent)' : 'var(--text-primary)';
    r.style.fontWeight = isAct ? '600' : '500';
    const check = r.querySelector('.ord-antiguedad-check');
    if (check) check.style.display = isAct ? 'inline-block' : 'none';
  });

  if (!ordenAntiguedadRango) {
    if (label) label.textContent = 'Antigüedad';
    if (btn) {
      btn.style.background = 'var(--bg-card)';
      btn.style.color = 'var(--text-secondary)';
      btn.style.borderColor = 'var(--border)';
    }
  } else {
    const modoName = ordenAntiguedadModo === 'mod' ? 'Modif' : 'Creación';
    const rangoNames = { '1_7': '1 a 7 d', '8_15': '8 a 15 d', 'gt_15': '+15 d' };
    const text = `${modoName}: ${rangoNames[ordenAntiguedadRango] || ordenAntiguedadRango}`;
    if (label) label.textContent = text;
    if (btn) {
      btn.style.background = 'var(--accent-light)';
      btn.style.color = 'var(--accent)';
      btn.style.borderColor = 'var(--accent)';
    }
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// ===== ORDENAMIENTO (ÓRDENES) =====
function toggleOrdenSortMenu(e) {
  if (typeof document === 'undefined') return;
  if (e) e.stopPropagation();
  const menu = document.getElementById('menu-ord-sort');
  if (!menu) return;
  const isOpen = menu.style.display === 'block';
  const mTipo = document.getElementById('menu-ord-tipo-filter');
  const mSup = document.getElementById('menu-ord-sup-filter');
  const mAnt = document.getElementById('menu-ord-antiguedad-filter');
  if (mTipo) mTipo.style.display = 'none';
  if (mSup) mSup.style.display = 'none';
  if (mAnt) mAnt.style.display = 'none';

  menu.style.display = isOpen ? 'none' : 'block';
  if (!isOpen) {
    actualizarUIOrdenSortMenu();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

function setOrdenSortDirection(dir) {
  if (dir !== 'asc' && dir !== 'desc') return;
  currentOrdSortDir = dir;
  if (typeof window !== 'undefined') window.currentOrdSortDir = dir;
  actualizarUIOrdenSortMenu();
  filtrarOrdenes('servicios');
  filtrarOrdenes();
}

function seleccionarColumnaOrdenServicio(col) {
  const colNorm = (col === 'fecha-mod') ? 'fecha-mod' : col;
  const currentNorm = (currentOrdSortCol === 'id' || currentOrdSortCol === 'folio') ? 'id' : 
                      (currentOrdSortCol === 'fecha-modificacion' || currentOrdSortCol === 'fecha-mod') ? 'fecha-mod' : currentOrdSortCol;
  if (currentNorm === colNorm) {
    currentOrdSortDir = currentOrdSortDir === 'asc' ? 'desc' : 'asc';
  } else {
    currentOrdSortCol = col;
    if (['id', 'folio', 'fecha', 'fecha-mod', 'fecha-modificacion'].includes(col)) {
      currentOrdSortDir = 'desc';
    } else {
      currentOrdSortDir = 'asc';
    }
  }
  if (typeof window !== 'undefined') {
    window.currentOrdSortCol = currentOrdSortCol;
    window.currentOrdSortDir = currentOrdSortDir;
  }
  actualizarUIOrdenSortMenu();
  if (typeof document !== 'undefined') {
    const menu = document.getElementById('menu-ord-sort');
    if (menu) menu.style.display = 'none';
  }
  filtrarOrdenes('servicios');
  filtrarOrdenes();
}

function actualizarUIOrdenSortMenu() {
  if (typeof document === 'undefined') return;
  const colNorm = (currentOrdSortCol === 'id' || currentOrdSortCol === 'folio') ? 'id' : 
                  (currentOrdSortCol === 'fecha-modificacion' || currentOrdSortCol === 'fecha-mod') ? 'fecha-mod' :
                  (currentOrdSortCol === 'reciente') ? 'id' : currentOrdSortCol;
  const isAsc = currentOrdSortDir === 'asc';

  // Botones de dirección en popover
  const btnDesc = document.getElementById('btn-ord-sort-dir-desc');
  const btnAsc = document.getElementById('btn-ord-sort-dir-asc');
  if (btnDesc && btnAsc) {
    if (!isAsc) {
      btnDesc.style.background = 'var(--bg-card)';
      btnDesc.style.color = 'var(--accent)';
      btnDesc.style.boxShadow = 'var(--shadow-sm)';
      btnAsc.style.background = 'transparent';
      btnAsc.style.color = 'var(--text-muted)';
      btnAsc.style.boxShadow = 'none';
    } else {
      btnAsc.style.background = 'var(--bg-card)';
      btnAsc.style.color = 'var(--accent)';
      btnAsc.style.boxShadow = 'var(--shadow-sm)';
      btnDesc.style.background = 'transparent';
      btnDesc.style.color = 'var(--text-muted)';
      btnDesc.style.boxShadow = 'none';
    }
  }

  const colMeta = {
    'id': { name: 'Folio', descLabel: 'Mayor a Menor', ascLabel: 'Menor a Mayor', shortDesc: 'Mayor', shortAsc: 'Menor' },
    'folio': { name: 'Folio', descLabel: 'Mayor a Menor', ascLabel: 'Menor a Mayor', shortDesc: 'Mayor', shortAsc: 'Menor' },
    'fecha-mod': { name: 'Última Modif.', descLabel: 'Más reciente', ascLabel: 'Más antigua', shortDesc: 'Reciente', shortAsc: 'Antigua' },
    'fecha': { name: 'Fecha Creación', descLabel: 'Más reciente', ascLabel: 'Más antigua', shortDesc: 'Reciente', shortAsc: 'Antigua' },
    'cliente': { name: 'Cliente', descLabel: 'Z → A', ascLabel: 'A → Z', shortDesc: 'Z-A', shortAsc: 'A-Z' },
    'tecnico': { name: 'Responsables', descLabel: 'Z → A', ascLabel: 'A → Z', shortDesc: 'Z-A', shortAsc: 'A-Z' },
    'tipo': { name: 'Tipo', descLabel: 'Z → A', ascLabel: 'A → Z', shortDesc: 'Z-A', shortAsc: 'A-Z' },
    'estado': { name: 'Estado', descLabel: 'Z → A', ascLabel: 'A → Z', shortDesc: 'Z-A', shortAsc: 'A-Z' },
    'modelo': { name: 'Modelo', descLabel: 'Z → A', ascLabel: 'A → Z', shortDesc: 'Z-A', shortAsc: 'A-Z' },
    'ubicacion': { name: 'Ubicación', descLabel: 'Z → A', ascLabel: 'A → Z', shortDesc: 'Z-A', shortAsc: 'A-Z' }
  };

  const currentMeta = colMeta[colNorm] || { name: colNorm, descLabel: 'Desc', ascLabel: 'Asc', shortDesc: 'Desc', shortAsc: 'Asc' };

  // Actualizar texto del botón principal
  const labelBtn = document.getElementById('label-ord-sort');
  if (labelBtn) {
    const dirText = isAsc ? currentMeta.shortAsc : currentMeta.shortDesc;
    labelBtn.textContent = `${currentMeta.name} (${dirText})`;
  }

  // Actualizar filas de opciones del menú
  const rows = document.querySelectorAll('.ord-sort-opt-row');
  rows.forEach(r => {
    const col = r.dataset.col;
    const isAct = col === colNorm;
    r.style.background = isAct ? 'var(--bg-hover)' : 'transparent';
    r.style.color = isAct ? 'var(--accent)' : 'var(--text-primary)';
    r.style.fontWeight = isAct ? '600' : '500';

    const check = r.querySelector('.ord-sort-check');
    if (check) check.style.display = isAct ? 'inline-block' : 'none';

    const sub = r.querySelector('.ord-sort-opt-sublabel');
    if (sub && colMeta[col]) {
      sub.textContent = isAsc ? colMeta[col].ascLabel : colMeta[col].descLabel;
    }
  });

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', function(e) {
    const popovers = [
      { menu: document.getElementById('menu-ord-tipo-filter'), btn: document.getElementById('btn-ord-tipo-filter') },
      { menu: document.getElementById('menu-ord-sup-filter'), btn: document.getElementById('btn-ord-sup-filter') },
      { menu: document.getElementById('menu-ord-antiguedad-filter'), btn: document.getElementById('btn-ord-antiguedad-filter') },
      { menu: document.getElementById('menu-ord-sort'), btn: document.getElementById('btn-ord-sort') }
    ];

    popovers.forEach(p => {
      if (p.menu && p.menu.style.display === 'block') {
        if (!p.menu.contains(e.target) && (!p.btn || !p.btn.contains(e.target))) {
          p.menu.style.display = 'none';
        }
      }
    });
  });
}

function badgeEstado(estado) {
  if (estado === 'En Proceso') return 'badge-proceso';
  if ((estado === 'Completado' || estado === 'Cerrada' || estado === 'Cerrado')) return 'badge-completado';
  return 'badge-pendiente';
}

function filtrarOrdenes(ctx) {
  renderTabla(ctx);
}

function renderTabla(ctx) {
  if (typeof document === 'undefined') return;

  try {
    if (typeof actualizarFiltrosPersonal === 'function') actualizarFiltrosPersonal();
    else if (typeof window !== 'undefined' && typeof window.actualizarFiltrosPersonal === 'function') window.actualizarFiltrosPersonal();
  } catch (e) {}

  const isServiciosView = ctx === 'servicios' || (!ctx && typeof document !== 'undefined' && !!document.getElementById('tabla-body-servicios'));
  const currentSession = (typeof window !== 'undefined' && window.currentSession) ? window.currentSession : null;
  const usuarios = (typeof window !== 'undefined' && Array.isArray(window.usuarios)) ? window.usuarios : [];
  const tickets = (typeof window !== 'undefined' && Array.isArray(window.tickets)) ? window.tickets : [];
  const clientesDb = (typeof window !== 'undefined' && Array.isArray(window.clientesDb)) ? window.clientesDb : [];

  if (isServiciosView) {
    const btnExportOrd = document.getElementById('btn-exportar-ordenes-excel');
    if (btnExportOrd) {
      const isEmpresaUser = currentSession && ['empresa', 'cliente', 'cliente-consultor'].includes(String(currentSession.viewMode || '').toLowerCase().trim());
      btnExportOrd.style.display = isEmpresaUser ? 'none' : 'inline-flex';
    }
    const btnRegen = document.getElementById('btn-regenerar-ordenes');
    if (btnRegen) {
      const isAdmin = currentSession && ['superadmin', 'admin'].includes(currentSession.viewMode);
      btnRegen.style.display = isAdmin ? 'flex' : 'none';
    }
    const btnDepurar = document.getElementById('btn-depurar-ordenes-ref');
    if (btnDepurar) {
      const isSuperAdmin = currentSession && (currentSession.viewMode === 'superadmin' || currentSession.userId === 'superadmin');
      btnDepurar.style.display = isSuperAdmin ? 'flex' : 'none';
      if (isSuperAdmin && typeof window.actualizarBadgeDepuradorOrdenes === 'function') {
        window.actualizarBadgeDepuradorOrdenes();
      }
    }
  }

  const isV2 = ctx === 'v2';
  const bodyId = isServiciosView ? 'tabla-body-servicios' : (isV2 ? 'v2-tabla-body' : 'tabla-body');
  const searchId = isServiciosView ? 'search-servicios' : (isV2 ? 'v2-search-ordenes' : 'search-input');
  const q = (document.getElementById(searchId)?.value || '').toLowerCase();
  const qClean = q.trim();
  const qNorm = qClean.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const qNum = qClean.replace(/[^0-9]/g, '');
  
  let filtradas = safeGetFilteredOrders().filter(o => {
    if (!qClean) return true;
    const oFol = String(o.folio || o.numero_orden || o.id || '').toLowerCase();
    const oFolNorm = oFol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const oFolNum = oFol.replace(/[^0-9]/g, '');

    const matchFolio = oFol.includes(qClean) || 
                       (qNorm && oFolNorm.includes(qNorm)) || 
                       (qNorm && qNorm.includes(oFolNorm)) ||
                       (qNum.length >= 4 && oFolNum === qNum);
    const matchCliente = String(o.cliente || '').toLowerCase().includes(qClean);
    const matchTecnico = String(o.tecnico || '').toLowerCase().includes(qClean);
    const matchUbicacion = String(o.ubicacion || '').toLowerCase().includes(qClean);
    const matchModelo = String(o.modelo || '').toLowerCase().includes(qClean);
    const matchTipo = String(o.tipo || '').toLowerCase().includes(qClean);
    const matchEstado = String(o.estado || '').toLowerCase().includes(qClean);

    // Buscar por ticket origen (folio, id, asunto, solicitante)
    let matchTicket = false;
    const rawSoporte = String(o.soporte || o.ticket_id || o.ticket_folio || '').toLowerCase();
    const rawSoporteNorm = rawSoporte.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const rawSoporteNum = rawSoporte.replace(/[^0-9]/g, '');
    if (rawSoporte && (rawSoporte.includes(qClean) || (qNorm && rawSoporteNorm.includes(qNorm)) || (qNum.length >= 4 && rawSoporteNum === qNum))) {
      matchTicket = true;
    }

    if (!matchTicket && (o.soporte || o.ticket_id || o.ticket_folio)) {
      const targetTktId = o.soporte || o.ticket_id;
      const targetTktFolio = o.ticket_folio;
      const tk = tickets.find(x => x.id === targetTktId || x.folio === targetTktId || (targetTktFolio && x.folio === targetTktFolio));
      if (tk) {
        if (String(tk.folio || '').toLowerCase().includes(qClean)) matchTicket = true;
        if (String(tk.asunto || '').toLowerCase().includes(qClean)) matchTicket = true;
        if (String(tk.solicitante || '').toLowerCase().includes(qClean)) matchTicket = true;
      }
    }

    return matchCliente || matchTecnico || matchFolio || matchUbicacion || matchModelo || matchTipo || matchEstado || matchTicket;
  });

  if (isServiciosView && filtroEstadoServicios) {
    const fEst = filtroEstadoServicios.toLowerCase().trim();
    filtradas = filtradas.filter(o => {
      const oEst = String(o.estado || '').toLowerCase().trim();
      if (['completado', 'completada', 'completadas', 'cerrada', 'cerrado'].includes(fEst)) {
        return ['completado', 'completada', 'cerrada', 'cerrado'].includes(oEst);
      }
      return oEst === fEst;
    });
  }

  // Filtro por Tipo de Servicio
  const ordTipoFilter = (typeof document !== 'undefined' ? document.getElementById('filter-ord-tipo')?.value : '') || ordenTipoFiltro;
  if (ordTipoFilter) {
    const tfNorm = safeNormStr(ordTipoFilter);
    filtradas = filtradas.filter(o => {
      const oTipo = safeNormStr(o.tipo || '');
      return oTipo === tfNorm || oTipo.includes(tfNorm) || tfNorm.includes(oTipo);
    });
  }

  // Filtro por Antigüedad
  const activeAntRango = (typeof window !== 'undefined' && window.ordenAntiguedadRango) || ordenAntiguedadRango;
  if (activeAntRango) {
    const nowTime = new Date().getTime();
    const msPerDay = 1000 * 60 * 60 * 24;
    const modo = (typeof window !== 'undefined' && window.ordenAntiguedadModo) || ordenAntiguedadModo || 'mod';

    filtradas = filtradas.filter(o => {
      if (!o) return false;
      let targetDateStr = null;
      if (modo === 'mod') {
        let lastBitDate = null;
        if (o.bitacora && Array.isArray(o.bitacora) && o.bitacora.length > 0) {
          const bDates = o.bitacora.map(b => b && b.fecha).filter(Boolean);
          if (bDates.length > 0) lastBitDate = bDates[bDates.length - 1];
        }
        targetDateStr = o.updated_at || o.fecha_modificacion || o.fechaModificacion || lastBitDate || o.created_at || o.fechaCreacion || o.fecha;
      } else {
        targetDateStr = o.created_at || o.fechaCreacion || o.fecha;
      }

      if (!targetDateStr) return false;
      const targetTime = new Date(targetDateStr).getTime();
      if (isNaN(targetTime)) return false;

      const diffDays = (nowTime - targetTime) / msPerDay;
      if (activeAntRango === '1_7') return diffDays <= 7;
      if (activeAntRango === '8_15') return diffDays > 7 && diffDays <= 15;
      if (activeAntRango === 'gt_15') return diffDays > 15;
      return true;
    });
  }

    let tecFilter = document.getElementById('filter-ord-tecnico')?.value;
    let supFilter = document.getElementById('filter-ord-supervisor')?.value;
    
    const activeSession = (typeof currentSession !== 'undefined' && currentSession) ? currentSession : ((typeof window !== 'undefined' && window.currentSession) ? window.currentSession : null);
    const usersList = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : ((typeof window !== 'undefined' && Array.isArray(window.usuarios)) ? window.usuarios : []);
    const ticketsList = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets : ((typeof window !== 'undefined' && Array.isArray(window.tickets)) ? window.tickets : []);
    const clientesList = (typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) ? clientesDb : ((typeof window !== 'undefined' && Array.isArray(window.clientesDb)) ? window.clientesDb : []);

    const currentUser = activeSession ? usersList.find(u => u && u.id === activeSession.userId) : null;
    const isEmpresa = activeSession && ['empresa', 'cliente', 'cliente-consultor'].includes(String(activeSession.viewMode || '').toLowerCase().trim());
    
    if (isEmpresa) {
      let nombreEmpresaLogged = currentUser ? (currentUser.empresa || currentUser.nombre) : null;
      if (nombreEmpresaLogged) {
        nombreEmpresaLogged = String(nombreEmpresaLogged).toLowerCase().trim();
        filtradas = filtradas.filter(o => {
          const ocli = String(o.cliente || '').toLowerCase().trim();
          let fromTicket = false;
          if (o.soporte || o.ticket_id) {
            const targetTkId = o.soporte || o.ticket_id;
            const tick = ticketsList.find(t => t && (t.id === targetTkId || t.folio === targetTkId));
            if (tick) {
              const tcli = String(tick.cliente || '').toLowerCase().trim();
              const tsol = String(tick.solicitante || '').toLowerCase().trim();
              if (tcli === nombreEmpresaLogged || tsol === nombreEmpresaLogged) fromTicket = true;
            }
          }
          return ocli === nombreEmpresaLogged || fromTicket;
        });
      } else {
        filtradas = [];
      }
    }

    const userRole = activeSession ? (activeSession.viewMode || '') : '';
    if (userRole === 'tecnico') {
      if (safeIsTestModeActive()) {
        tecFilter = '';
      } else {
        tecFilter = currentUser ? currentUser.nombre : (activeSession.nombre || '');
      }
    }
    if (isServiciosView || userRole === 'supervisor') {
      supFilter = (typeof document !== 'undefined' ? document.getElementById('filter-ord-supervisor')?.value : '') || ordenSupervisorFiltro || '';
    }
    
    if (tecFilter || supFilter) {
      const tecNameLower = tecFilter ? safeNormStr(tecFilter) : '';
      const supNameLower = supFilter ? safeNormStr(supFilter) : '';
      const myUserId = activeSession ? activeSession.userId : null;
      
      filtradas = filtradas.filter(o => {
        let passTec = true;
        let passSup = true;
        
        if (tecFilter && tecNameLower) {
           let assigned = [];
           if (o.tecnicosAsignados && Array.isArray(o.tecnicosAsignados) && o.tecnicosAsignados.length > 0) {
             assigned = o.tecnicosAsignados.flatMap(raw => {
               const res = safeResolveTecnicoNombre(raw) || raw;
               return typeof res === 'string' ? res.split(',').map(s => s.trim()) : [];
             });
           }
           if (o.tecnico) {
             const oTecs = String(o.tecnico).split(',').flatMap(s => {
               const res = safeResolveTecnicoNombre(s.trim()) || s.trim();
               return typeof res === 'string' ? res.split(',').map(x => x.trim()) : [];
             });
             assigned = assigned.concat(oTecs);
           }
           const assignedLower = assigned.map(s => safeNormStr(s));
           const isDirectIdMatch = Boolean(myUserId && Array.isArray(o.tecnicosAsignados) && o.tecnicosAsignados.includes(myUserId));
           const isDirectNameMatch = assignedLower.some(a => a === tecNameLower || a.includes(tecNameLower) || tecNameLower.includes(a));
           let isCreator = false;
           let isTkAssigned = false;
           let isBitacoraAssigned = false;
           if (o.bitacora && Array.isArray(o.bitacora)) {
             isBitacoraAssigned = o.bitacora.some(b => {
               if (!b || !b.tecnico) return false;
               const bNorm = safeNormStr(b.tecnico);
               return bNorm === tecNameLower || 
                      bNorm.includes(tecNameLower) || 
                      tecNameLower.includes(bNorm) || 
                      (myUserId && (b.tecnico === myUserId || b.tecnicoId === myUserId));
             });
           }
           if (o.creadoPor && (safeNormStr(o.creadoPor) === tecNameLower || (myUserId && o.creadoPor === myUserId))) {
             isCreator = true;
           }
           if (o.soporte || o.ticket_id) {
              const targetTkId = o.soporte || o.ticket_id;
              const tk = ticketsList.find(x => x && (x.id === targetTkId || x.folio === targetTkId));
              if (tk) {
                 if ((tk.solicitante && safeNormStr(tk.solicitante) === tecNameLower) || 
                     (tk.creadoPor && (safeNormStr(tk.creadoPor) === tecNameLower || (myUserId && tk.creadoPor === myUserId)))) {
                   isCreator = true;
                 }
                 let tkAssigned = [];
                 if (tk.tecnicosAsignados && Array.isArray(tk.tecnicosAsignados) && tk.tecnicosAsignados.length > 0) {
                   tkAssigned = tk.tecnicosAsignados.map(safeResolveTecnicoNombre);
                 }
                 if (tk.asignado && tk.asignado !== 'Sin asignar') {
                   tkAssigned = tkAssigned.concat(String(tk.asignado).split(',').map(s=>s.trim()));
                 }
                 const tkAssignedLower = tkAssigned.map(s => safeNormStr(s));
                 if (tkAssignedLower.some(a => a === tecNameLower || a.includes(tecNameLower) || tecNameLower.includes(a)) || (myUserId && Array.isArray(tk.tecnicosAsignados) && tk.tecnicosAsignados.includes(myUserId))) {
                   isTkAssigned = true;
                 }
              }
           }
           passTec = isDirectIdMatch || isDirectNameMatch || isCreator || isTkAssigned || isBitacoraAssigned;
        }
        
        if (supFilter && supNameLower) {
           let passSupClient = false;
           const cli = clientesList.find(c => c && c.nombre === o.cliente);
           if (cli) {
              const supUser = usersList.find(u => u && ((u.nombre && safeNormStr(u.nombre) === supNameLower) || u.id === supFilter));
              const supId = supUser ? supUser.id : supFilter;
              passSupClient = (cli.supervisoresAsignados && cli.supervisoresAsignados.includes(supId)) || (cli.supervisorAsignado === supId) || (safeNormStr(cli.supervisorAsignado) === supNameLower) || (cli.supervisorAsignado === supFilter);
           }
           
           let assigned = [];
           if (o.tecnicosAsignados && Array.isArray(o.tecnicosAsignados) && o.tecnicosAsignados.length > 0) {
             assigned = o.tecnicosAsignados.map(safeResolveTecnicoNombre);
           }
           if (o.tecnico) {
             assigned = assigned.concat(String(o.tecnico).split(',').map(s=>s.trim()));
           }
           const assignedLower = assigned.map(s => safeNormStr(s));
           
           let passSupTicket = assignedLower.includes(supNameLower);
           let isCreator = false;
           if (o.soporte || o.ticket_id) {
              const targetTkId = o.soporte || o.ticket_id;
              const tk = ticketsList.find(x => x && (x.id === targetTkId || x.folio === targetTkId));
              if (tk) {
                 if ((tk.solicitante && safeNormStr(tk.solicitante) === supNameLower) || 
                     (tk.creadoPor && safeNormStr(tk.creadoPor) === supNameLower)) isCreator = true;
                 let tkAssigned = [];
                 if (tk.tecnicosAsignados && Array.isArray(tk.tecnicosAsignados) && tk.tecnicosAsignados.length > 0) {
                   tkAssigned = tk.tecnicosAsignados.map(safeResolveTecnicoNombre);
                 }
                 if (tk.asignado && tk.asignado !== 'Sin asignar') {
                   tkAssigned = tkAssigned.concat(String(tk.asignado).split(',').map(s=>s.trim()));
                 }
                 const tkAssignedLower = tkAssigned.map(s => safeNormStr(s));
                 if (tkAssignedLower.includes(supNameLower)) passSupTicket = true;
              }
           }
           let passBitacora = false;
           if (o.bitacora && Array.isArray(o.bitacora)) {
             passBitacora = o.bitacora.some(b => {
               if (!b || !b.tecnico) return false;
               const bNorm = safeNormStr(b.tecnico);
               return bNorm === supNameLower || bNorm.includes(supNameLower) || supNameLower.includes(bNorm);
             });
           }
           passSup = passSupClient || passSupTicket || isCreator || passBitacora;
        }
        
        return passTec && passSup;
      });
    }

    // Deduplicación estricta por ID y Folio no genérico
    const seenOrdIds = new Set();
    const seenOrdFolios = new Set();
    filtradas = filtradas.filter(o => {
      if (!o) return false;
      const oid = o.id ? String(o.id).trim() : null;
      const rawFolio = (o.folio || o.numero_orden) ? String(o.folio || o.numero_orden).trim() : '';
      const isGeneric = !rawFolio || ['-', 'n/a', 's/n', 'sin folio', 'null', 'undefined', 'por asignar'].includes(rawFolio.toLowerCase());
      if (oid && seenOrdIds.has(oid)) return false;
      if (!isGeneric && seenOrdFolios.has(rawFolio.toLowerCase())) return false;
      if (oid) seenOrdIds.add(oid);
      if (!isGeneric) seenOrdFolios.add(rawFolio.toLowerCase());
      return true;
    });

  // ORDENAMIENTO
  filtradas.sort((a, b) => {
    let valA = a[currentOrdSortCol] || '';
    let valB = b[currentOrdSortCol] || '';
    
    if (currentOrdSortCol === 'id' || currentOrdSortCol === 'folio') {
      const folA = a.folio || a.numero_orden || a.id || '';
      const folB = b.folio || b.numero_orden || b.id || '';
      const numA = parseInt(String(folA).replace(/\D/g, '')) || 0;
      const numB = parseInt(String(folB).replace(/\D/g, '')) || 0;
      if (numA !== numB) {
        return currentOrdSortDir === 'asc' ? numA - numB : numB - numA;
      }
      return currentOrdSortDir === 'asc' 
        ? String(folA).localeCompare(String(folB), 'es', { numeric: true })
        : String(folB).localeCompare(String(folA), 'es', { numeric: true });
    } else if (currentOrdSortCol === 'fecha' || currentOrdSortCol === 'fecha-creacion') {
      const dateA = new Date(a.created_at || a.fechaCreacion || a.fecha).getTime() || 0;
      const dateB = new Date(b.created_at || b.fechaCreacion || b.fecha).getTime() || 0;
      return currentOrdSortDir === 'asc' ? dateA - dateB : dateB - dateA;
    } else if (currentOrdSortCol === 'fecha-mod' || currentOrdSortCol === 'fecha-modificacion') {
      const getModTime = (item) => {
        let lastB = (item.bitacora && item.bitacora.length > 0) ? item.bitacora[item.bitacora.length - 1].fecha : null;
        let d = item.updated_at || item.fecha_modificacion || item.fechaModificacion || lastB || item.created_at || item.fecha;
        return new Date(d).getTime() || 0;
      };
      return currentOrdSortDir === 'asc' ? getModTime(a) - getModTime(b) : getModTime(b) - getModTime(a);
    } else if (currentOrdSortCol === 'tecnico') {
      let tecA = '';
      if (a.tecnicosAsignados && Array.isArray(a.tecnicosAsignados) && a.tecnicosAsignados.length > 0) tecA = a.tecnicosAsignados.map(safeResolveTecnicoNombre).filter(Boolean).join(', ');
      else if (a.tecnico) tecA = safeResolveTecnicoNombre(a.tecnico);
      let tecB = '';
      if (b.tecnicosAsignados && Array.isArray(b.tecnicosAsignados) && b.tecnicosAsignados.length > 0) tecB = b.tecnicosAsignados.map(safeResolveTecnicoNombre).filter(Boolean).join(', ');
      else if (b.tecnico) tecB = safeResolveTecnicoNombre(b.tecnico);
      valA = tecA.toLowerCase();
      valB = tecB.toLowerCase();
      if (valA < valB) return currentOrdSortDir === 'asc' ? -1 : 1;
      if (valA > valB) return currentOrdSortDir === 'asc' ? 1 : -1;
      return 0;
    } else if (currentOrdSortCol === 'reciente') {
      const dateA = new Date(a.fecha).getTime() || 0;
      const dateB = new Date(b.fecha).getTime() || 0;
      return currentOrdSortDir === 'asc' ? dateA - dateB : dateB - dateA;
    } else {
      valA = valA.toString().toLowerCase();
      valB = valB.toString().toLowerCase();
      if (valA < valB) return currentOrdSortDir === 'asc' ? -1 : 1;
      if (valA > valB) return currentOrdSortDir === 'asc' ? 1 : -1;
      return 0;
    }
  });

  // Actualizar iconos de ordenamiento en cabeceras de tabla
  ['id', 'cliente', 'ubicacion', 'modelo', 'tecnico', 'tipo', 'estado', 'fecha'].forEach(col => {
    const icon = document.getElementById('sort-icon-ord-' + col);
    if (icon) {
      const isCurrent = currentOrdSortCol === col || (currentOrdSortCol === 'folio' && col === 'id');
      const iconName = isCurrent ? (currentOrdSortDir === 'asc' ? 'arrow-up' : 'arrow-down') : 'arrow-up-down';
      const color = isCurrent ? 'var(--accent)' : 'var(--text-muted)';
      icon.outerHTML = `<i id="sort-icon-ord-${col}" data-lucide="${iconName}" style="width:14px;height:14px;vertical-align:middle;margin-left:4px;color:${color};"></i>`;
    }
  });

  if (isServiciosView) {
    if (typeof actualizarUIOrdenSupervisorFilter === 'function') actualizarUIOrdenSupervisorFilter();
    else if (typeof window !== 'undefined' && window.actualizarUIOrdenSupervisorFilter) window.actualizarUIOrdenSupervisorFilter();

    if (typeof actualizarUIOrdenTipoFilter === 'function') actualizarUIOrdenTipoFilter();
    else if (typeof window !== 'undefined' && window.actualizarUIOrdenTipoFilter) window.actualizarUIOrdenTipoFilter();

    if (typeof actualizarUIOrdenAntiguedadFilter === 'function') actualizarUIOrdenAntiguedadFilter();
    else if (typeof window !== 'undefined' && window.actualizarUIOrdenAntiguedadFilter) window.actualizarUIOrdenAntiguedadFilter();

    if (typeof actualizarUIOrdenSortMenu === 'function') actualizarUIOrdenSortMenu();
    else if (typeof window !== 'undefined' && window.actualizarUIOrdenSortMenu) window.actualizarUIOrdenSortMenu();
  }

  if (isServiciosView && typeof window !== 'undefined') {
    window._currentOrdenesFiltradas = filtradas;
  }

  const body = document.getElementById(bodyId);
  if (!body) return;
  const mobileContainer = document.getElementById('mobile-orders-cards-container');
  if (!filtradas.length) {
    body.innerHTML = `<tr><td colspan="11" class="empty-state">No hay órdenes${q ? ' que coincidan' : ' registradas'}.</td></tr>`;
    if (mobileContainer && (isServiciosView || bodyId === 'tabla-body-servicios')) {
      mobileContainer.innerHTML = `<div class="empty-state" style="text-align:center; padding:2rem; color:var(--text-muted);">No hay órdenes${q ? ' que coincidan' : ' registradas'}.</div>`;
    }
    return;
  }
  const isConsulta = currentSession && currentSession.viewMode === 'consulta';
  const isTecnico = currentSession && currentSession.viewMode === 'tecnico';
  const canEdit = !isConsulta && !isTecnico && !isEmpresa;
  const canDelete = currentSession && ['superadmin', 'admin'].includes(currentSession.viewMode);

  // Paginación progresiva para mantener el DOM ultra-rápido en listas extensas
  const currentQ = qClean || '';
  const currentCtx = ctx || 'default';
  if (typeof window !== 'undefined') {
    if (currentQ !== window._lastRenderOrdenesQuery || currentCtx !== window._lastRenderOrdenesCtx) {
      window.ordenPageLimit = 50;
      window._lastRenderOrdenesQuery = currentQ;
      window._lastRenderOrdenesCtx = currentCtx;
    }
  }
  const currentLimit = (typeof window !== 'undefined' && typeof window.ordenPageLimit === 'number') ? window.ordenPageLimit : 50;
  const totalMatching = filtradas.length;
  let paginatedOrdenes = filtradas;
  let hasMoreOrdenes = false;

  if (currentLimit > 0 && filtradas.length > currentLimit) {
    paginatedOrdenes = filtradas.slice(0, currentLimit);
    hasMoreOrdenes = true;
  }

  let htmlRows = '';
  let htmlMobileCards = '';

  if (filtradas.length === 0) {
    htmlRows = `<tr><td colspan="11" class="empty-state">Sin órdenes que coincidan.</td></tr>`;
    htmlMobileCards = `<div class="empty-state" style="text-align:center; padding:2rem; color:var(--text-muted);">Sin órdenes que coincidan.</div>`;
  } else {
    paginatedOrdenes.forEach(o => {
      let orderCanEdit = canEdit;
      if (((o.firma_tecnico_base64 && o.firma_tecnico_base64 !== '__DELETED__') || o.cierre_papel_pdf) && (!currentSession || !['superadmin', 'admin'].includes(currentSession.viewMode))) {
        orderCanEdit = false;
      }
      const targetVal = o.soporte || o.ticket_id || o.ticket_folio;
      const isUuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const ticketAsoc = targetVal
        ? tickets.find(x => x.id === targetVal || x.folio === targetVal || (o.ticket_id && x.id === o.ticket_id) || (o.ticket_folio && x.folio === o.ticket_folio) || (o.soporte && (x.id === o.soporte || x.folio === o.soporte)))
        : null;
      let ticketHtml = '-';
      let ticketCleanFolio = '';
      let ticketCallId = '';
      if (ticketAsoc) {
        ticketCleanFolio = ticketAsoc.folio || ticketAsoc.id || '';
        ticketCallId = ticketAsoc.id || ticketAsoc.folio || '';
        ticketHtml = `<a href="#" onclick="event.stopPropagation(); verDetalleTicket('${ticketCallId}'); return false;" style="color: var(--accent); font-weight: 600; text-decoration: underline;" title="${ticketAsoc.asunto || ''}">${ticketCleanFolio}</a>`;
      } else if (o.ticket_folio || (o.soporte && !isUuidRegex.test(o.soporte))) {
        const displayFolio = o.ticket_folio || o.soporte;
        const callId = o.ticket_id || o.soporte;
        ticketCleanFolio = displayFolio;
        ticketCallId = callId;
        ticketHtml = `<a href="#" onclick="event.stopPropagation(); verDetalleTicket('${callId}'); return false;" style="color: var(--accent); font-weight: 600; text-decoration: underline;" title="Ticket ${displayFolio}">${displayFolio}</a>`;
      } else if (o.soporte) {
        const knownFolio = (typeof window !== 'undefined' && window._ticketFolioMap) ? window._ticketFolioMap[o.soporte] : null;
        if (knownFolio) {
          ticketCleanFolio = knownFolio;
          ticketCallId = o.soporte;
          ticketHtml = `<a href="#" onclick="event.stopPropagation(); verDetalleTicket('${o.soporte}'); return false;" style="color: var(--accent); font-weight: 600; text-decoration: underline;" title="Ticket ${knownFolio}">${knownFolio}</a>`;
        } else {
          ticketHtml = `<span class="async-ticket-cell" data-tkt-id="${o.soporte}" style="color: var(--accent); font-weight: 600; font-size: 0.85rem;"><i data-lucide="loader" style="width:12px;height:12px;display:inline-block;animation:spin 1s linear infinite;vertical-align:middle;"></i> Ticket...</span>`;
        }
      }

      let tecDisplay = '';
      if (o.tecnicosAsignados && Array.isArray(o.tecnicosAsignados) && o.tecnicosAsignados.length > 0) {
        tecDisplay = o.tecnicosAsignados.map(safeResolveTecnicoNombre).filter(Boolean).join(', ');
      } else if (o.tecnico) {
        tecDisplay = safeResolveTecnicoNombre(o.tecnico);
      }
      if (!tecDisplay && ticketAsoc && ticketAsoc.asignado && ticketAsoc.asignado !== 'Sin asignar') {
        tecDisplay = ticketAsoc.asignado;
      }

      // Fila 100% limpia para Desktop (Tabla tradicional)
      htmlRows += `
      <tr>
        <td data-label="Acciones" style="white-space:nowrap; width:60px;">
          <div style="display:flex;gap:0.25rem;">
            <button class="action-btn" onclick="verDetalle('${o.id}')" title="Ver"><i data-lucide="eye"></i></button>
            ${orderCanEdit ? `<button class="action-btn" onclick="editarOrden('${o.id}')" title="Editar"><i data-lucide="pencil"></i></button>` : ''}
          </div>
        </td>
        <td data-label="Folio"><strong>${o.folio||'-'}</strong></td>
        <td data-label="Ticket">${ticketHtml}</td>
        <td data-label="Cliente">${o.cliente||'-'}</td>
        <td data-label="Ubicación">${o.ubicacion||'-'}</td>
        <td data-label="Modelo">${o.modelo||'-'}</td>
        <td data-label="Responsables" style="max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${safeEscape(tecDisplay || '-')}">${tecDisplay ? `<span style="display:inline-flex;align-items:center;gap:4px;"><i data-lucide="user" style="width:13px;height:13px;color:var(--accent);flex-shrink:0;"></i> ${safeEscape(tecDisplay)}</span>` : '<span style="color:var(--text-muted);">—</span>'}</td>
        <td data-label="Tipo"><span class="badge badge-${(o.tipo||'otro').toLowerCase().replace('é','e').replace('í','i')}">${o.tipo||'-'}</span></td>
        <td data-label="Estado"><span class="badge ${badgeEstado(o.estado)}">${o.estado||'-'}</span></td>
        <td data-label="Fecha">${safeFormatFechaAmigable(o.fecha)}</td>
        <td data-label="" style="width:40px; text-align:center;">
          ${canDelete ? `<button class="action-btn del" onclick="eliminarOrden('${o.id}')" title="Eliminar"><i data-lucide="trash-2"></i></button>` : ''}
        </td>
      </tr>
      `;

      // Determinación precisa de la clase de estado
      const estadoRaw = String(o.estado || 'Pendiente').trim();
      const estadoNorm = estadoRaw.toLowerCase();
      let statusClass = 'pendiente';
      if (estadoNorm.includes('proceso')) {
        statusClass = 'proceso';
      } else if (estadoNorm.includes('complet') || estadoNorm.includes('cerrad')) {
        statusClass = 'completado';
      } else if (estadoNorm.includes('refacc')) {
        statusClass = 'refacciones';
      } else if (estadoNorm.includes('cancel')) {
        statusClass = 'cancelado';
      }

      // Ficha Ultra-Ligera Móvil desde Cero - Mínima información, máxima fluidez y legibilidad
      const escFolio = safeEscape(o.folio || 'Sin Folio');
      const escCliente = safeEscape(o.cliente || 'Sin Cliente');
      const escUbicacion = safeEscape(String(o.ubicacion || o.ubicacion_sitio || o.sitio || '').trim());
      const escModelo = safeEscape(o.modelo || '');
      const escEstado = safeEscape(estadoRaw);
      const escFecha = safeFormatFechaAmigable(o.fecha);
      const subInfo = [escModelo, escFecha].filter(Boolean).join(' • ');

      htmlMobileCards += `
      <div class="order-card-mobile moc-card" onclick="verDetalle('${o.id}')">
        <div class="ocm-header">
          <span class="ocm-folio">${escFolio}</span>
          <span class="ocm-status status-${statusClass}">${escEstado}</span>
        </div>
        <div class="ocm-cliente">${escCliente}</div>
        <div class="ocm-location">
          <i data-lucide="map-pin" class="ocm-pin"></i>
          <span class="ocm-location-text">${escUbicacion || 'Sin ubicación registrada'}</span>
        </div>
        ${tecDisplay ? `
        <div class="ocm-assigned" style="display:flex; align-items:center; gap:5px; font-size:0.8rem; color:var(--text-secondary); margin-top:3px;">
          <i data-lucide="users" style="width:13px; height:13px; color:var(--accent); flex-shrink:0;"></i>
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${safeEscape(tecDisplay)}</span>
        </div>` : ''}
        <div class="ocm-footer">
          <span class="ocm-sub">${subInfo || 'Orden de Servicio'}</span>
          <i data-lucide="chevron-right" class="ocm-arrow"></i>
        </div>
      </div>
      `;
    });

    if (hasMoreOrdenes) {
      const escapedCtx = String(ctx || '').replace(/'/g, "\\'");
      htmlRows += `
        <tr id="ordenes-load-more-row">
          <td colspan="11" style="text-align:center; padding:14px; background:var(--bg-subtle, rgba(0,0,0,0.02)); border-top:1px solid var(--border-color);">
            <div style="display:flex; align-items:center; justify-content:center; gap:12px; font-size:0.85rem; color:var(--text-secondary); flex-wrap:wrap;">
              <span>Mostrando <strong>${paginatedOrdenes.length}</strong> de <strong>${totalMatching}</strong> órdenes</span>
              <button type="button" class="btn btn-sm btn-secondary" onclick="window.cargarMasOrdenes('${escapedCtx}')" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; padding:4px 12px; cursor:pointer;">
                <i data-lucide="chevron-down" style="width:14px;height:14px;"></i> Cargar más (+50)
              </button>
              <button type="button" class="btn btn-sm btn-link" onclick="window.mostrarTodasLasOrdenes('${escapedCtx}')" style="color:var(--accent); text-decoration:underline; font-weight:500; background:none; border:none; cursor:pointer;">
                Mostrar todas
              </button>
            </div>
          </td>
        </tr>
      `;

      htmlMobileCards += `
        <div id="mobile-ordenes-load-more" class="mobile-order-load-more" style="display:flex; flex-direction:column; align-items:center; gap:8px; padding:12px; background:rgba(255,255,255,0.04); border-radius:12px; border:1px solid rgba(255,255,255,0.08); margin-top:8px;">
          <span style="font-size:0.82rem; color:var(--text-secondary);">Mostrando <strong>${paginatedOrdenes.length}</strong> de <strong>${totalMatching}</strong> órdenes</span>
          <button type="button" class="btn btn-sm btn-secondary" onclick="window.cargarMasOrdenes('${escapedCtx}')" style="display:inline-flex; align-items:center; gap:5px; font-weight:600; padding:6px 16px; border-radius:8px;">
            <i data-lucide="chevron-down" style="width:14px;height:14px;"></i> Cargar más (+50)
          </button>
        </div>
      `;
    }
  }

  body.innerHTML = htmlRows;

  if (mobileContainer && (isServiciosView || bodyId === 'tabla-body-servicios')) {
    mobileContainer.innerHTML = htmlMobileCards;
  }

  if (!ctx) {
    if (typeof renderStats === 'function') renderStats();
    else if (typeof window !== 'undefined' && typeof window.renderStats === 'function') window.renderStats();
  }
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    lucide.createIcons();
  }
  resolvePendingAsyncTickets();
}

function resolvePendingAsyncTickets() {
  if (typeof document === 'undefined') return;
  const pending = document.querySelectorAll('.async-ticket-cell[data-tkt-id]');
  if (!pending || pending.length === 0) return;
  const ids = Array.from(new Set(Array.from(pending).map(el => el.getAttribute('data-tkt-id')).filter(Boolean)));
  if (ids.length === 0 || typeof window === 'undefined' || !window.supabaseClient) return;

  window.supabaseClient.from('tickets').select('id, folio').in('id', ids.slice(0, 50)).then(({ data, error }) => {
    if (error || !data) return;
    if (!window._ticketFolioMap) window._ticketFolioMap = {};
    data.forEach(t => {
      if (!t || !t.id || !t.folio) return;
      window._ticketFolioMap[t.id] = t.folio;
      const cells = document.querySelectorAll(`.async-ticket-cell[data-tkt-id="${t.id}"]`);
      cells.forEach(c => {
        c.outerHTML = `<a href="#" onclick="verDetalleTicket('${t.id}'); return false;" style="color: var(--accent); font-weight: 600; text-decoration: underline;" title="Ticket ${t.folio}">${t.folio}</a>`;
      });
    });
  }).catch(() => {});
}

function cargarMasOrdenes(ctx) {
  if (typeof window !== 'undefined') {
    window.ordenPageLimit = (window.ordenPageLimit || 50) + 50;
  }
  renderTabla(ctx);
}

function mostrarTodasLasOrdenes(ctx) {
  if (typeof window !== 'undefined') {
    window.ordenPageLimit = 999999;
  }
  renderTabla(ctx);
}

function resetOrdenPageLimit() {
  if (typeof window !== 'undefined') {
    window.ordenPageLimit = 50;
  }
}

// Exportar órdenes de servicio a archivo Excel (.xlsx)
function exportarOrdenesAExcel() {
  const currentSession = (typeof window !== 'undefined' && window.currentSession) ? window.currentSession : null;
  const isEmpresa = currentSession && ['empresa', 'cliente', 'cliente-consultor'].includes(String(currentSession.viewMode || '').toLowerCase().trim());
  if (isEmpresa) {
    if (typeof window !== 'undefined' && typeof window.mostrarNotificacion === 'function') {
      window.mostrarNotificacion('No tienes permisos para exportar la lista de órdenes.', 'error');
    } else if (typeof alert === 'function') {
      alert('No tienes permisos para exportar la lista de órdenes.');
    }
    return null;
  }

  let lista = (typeof window !== 'undefined' && Array.isArray(window._currentOrdenesFiltradas)) ? window._currentOrdenesFiltradas : null;
  if (!lista || lista.length === 0) {
    if (typeof safeGetFilteredOrders === 'function') {
      lista = safeGetFilteredOrders();
    } else if (typeof window !== 'undefined' && Array.isArray(window.ordenes)) {
      lista = window.ordenes;
    } else {
      lista = [];
    }
  }

  if (!lista || lista.length === 0) {
    if (typeof window !== 'undefined' && typeof window.mostrarNotificacion === 'function') {
      window.mostrarNotificacion('No hay órdenes de servicio en la lista para exportar.', 'warning');
    } else if (typeof alert === 'function') {
      alert('No hay órdenes de servicio en la lista para exportar.');
    }
    return [];
  }

  const ticketsList = (typeof window !== 'undefined' && Array.isArray(window.tickets)) ? window.tickets : [];

  const dataExport = lista.map((o, idx) => {
    const ticketAsoc = (o.soporte || o.ticket_id || o.ticket_folio)
      ? ticketsList.find(x => x && (x.id === o.soporte || x.folio === o.soporte || (o.ticket_id && x.id === o.ticket_id) || (o.ticket_folio && x.folio === o.ticket_folio)))
      : null;

    let tecnicoStr = '';
    if (o.tecnicosAsignados && Array.isArray(o.tecnicosAsignados) && o.tecnicosAsignados.length > 0) {
      tecnicoStr = o.tecnicosAsignados.map(safeResolveTecnicoNombre).filter(Boolean).join(', ');
    }
    if (!tecnicoStr && o.tecnico) {
      tecnicoStr = String(o.tecnico);
    }

    const folioTicket = ticketAsoc ? (ticketAsoc.folio || '') : (o.soporte || o.ticket_id || o.ticket_folio || '');
    const fechaOrdStr = safeFormatFechaAmigable(o.fecha);
    const fechaCreacionStr = safeFormatFechaAmigable(o.created_at || o.fechaCreacion || o.fecha);

    return {
      '#': idx + 1,
      'Folio': o.folio || o.numero_orden || o.id || ('OS-' + (idx + 1)),
      'Ticket Asociado': folioTicket,
      'Cliente': o.cliente || '',
      'Ubicación / Sitio': o.ubicacion || o.ubicacion_sitio || o.sitio || '',
      'Modelo': o.modelo || '',
      'No. Serie': o.serie || o.numero_serie || o.no_serie || '',
      'Tipo de Servicio': o.tipo || '',
      'Estado': o.estado || '',
      'Técnico Asignado': tecnicoStr,
      'Fecha de Orden': fechaOrdStr,
      'Fecha Creación': fechaCreacionStr,
      'Descripción / Falla': o.descripcion || o.falla_reportada || o.trabajo_solicitado || '',
      'Trabajos Realizados': o.trabajo_realizado || o.observaciones || '',
      'Horómetro': (o.horometro !== undefined && o.horometro !== null && o.horometro !== '') ? o.horometro : ''
    };
  });

  const fechaHoy = new Date().toISOString().split('T')[0];
  const filename = `Ordenes_Servicio_Eurorep_${fechaHoy}.xlsx`;

  if (typeof XLSX !== 'undefined') {
    const ws = XLSX.utils.json_to_sheet(dataExport);

    ws['!cols'] = [
      { wch: 6 },   // #
      { wch: 14 },  // Folio
      { wch: 16 },  // Ticket Asociado
      { wch: 28 },  // Cliente
      { wch: 22 },  // Ubicación / Sitio
      { wch: 18 },  // Modelo
      { wch: 18 },  // No. Serie
      { wch: 18 },  // Tipo de Servicio
      { wch: 16 },  // Estado
      { wch: 24 },  // Técnico Asignado
      { wch: 16 },  // Fecha de Orden
      { wch: 16 },  // Fecha Creación
      { wch: 35 },  // Descripción / Falla
      { wch: 35 },  // Trabajos Realizados
      { wch: 14 }   // Horómetro
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Órdenes de Servicio');
    XLSX.writeFile(wb, filename);

    if (typeof window !== 'undefined' && typeof window.mostrarNotificacion === 'function') {
      window.mostrarNotificacion(`Se exportaron ${lista.length} órdenes de servicio a Excel (${filename}).`, 'success');
    }
  } else {
    // Fallback a CSV UTF-8 con BOM
    const headers = Object.keys(dataExport[0]);
    let csv = '\uFEFF' + headers.join(',') + '\n';
    dataExport.forEach(row => {
      const line = headers.map(h => `"${String(row[h] !== undefined && row[h] !== null ? row[h] : '').replace(/"/g, '""')}"`).join(',');
      csv += line + '\n';
    });

    if (typeof Blob !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Ordenes_Servicio_Eurorep_${fechaHoy}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    if (typeof window !== 'undefined' && typeof window.mostrarNotificacion === 'function') {
      window.mostrarNotificacion(`Se exportaron ${lista.length} órdenes de servicio a CSV.`, 'success');
    }
  }

  return dataExport;
}

// Asignación al objeto global window para interoperabilidad en navegador clásico
if (typeof window !== 'undefined') {
  window.OrdenesListado = {
    filtroEstadoServicios,
    filtroTicketsV2,
    currentOrdSortCol,
    currentOrdSortDir,
    ordenAntiguedadModo,
    ordenAntiguedadRango,
    ordenTipoFiltro,
    ordenSupervisorFiltro,
    setFiltroEstadoServicios,
    setFiltroEstadoServiciosChip,
    setFiltroTicketsV2,
    toggleSortOrdenes,
    renderTabla,
    badgeEstado,
    filtrarOrdenes,
    exportarOrdenesAExcel,
    cargarMasOrdenes,
    mostrarTodasLasOrdenes,
    resetOrdenPageLimit,
    toggleOrdenTipoFilterMenu,
    setOrdenTipoFilter,
    actualizarUIOrdenTipoFilter,
    toggleOrdenSupervisorFilterMenu,
    setOrdenSupervisorFilter,
    actualizarUIOrdenSupervisorFilter,
    toggleOrdenAntiguedadFilterMenu,
    cambiarModoOrdenAntiguedad,
    setOrdenAntiguedadRango,
    setOrdenAntiguedadFilter,
    actualizarUIOrdenAntiguedadFilter,
    toggleOrdenSortMenu,
    setOrdenSortDirection,
    seleccionarColumnaOrdenServicio,
    actualizarUIOrdenSortMenu
  };
  window.filtroEstadoServicios = filtroEstadoServicios;
  window.filtroTicketsV2 = filtroTicketsV2;
  window.currentOrdSortCol = currentOrdSortCol;
  window.currentOrdSortDir = currentOrdSortDir;
  window.ordenAntiguedadModo = ordenAntiguedadModo;
  window.ordenAntiguedadRango = ordenAntiguedadRango;
  window.ordenTipoFiltro = ordenTipoFiltro;
  window.ordenSupervisorFiltro = ordenSupervisorFiltro;
  window.setFiltroEstadoServicios = setFiltroEstadoServicios;
  window.setFiltroEstadoServiciosChip = setFiltroEstadoServiciosChip;
  window.toggleSortOrdenes = toggleSortOrdenes;
  window.renderTabla = renderTabla;
  window.badgeEstado = badgeEstado;
  window.filtrarOrdenes = filtrarOrdenes;
  window.exportarOrdenesAExcel = exportarOrdenesAExcel;
  window.cargarMasOrdenes = cargarMasOrdenes;
  window.mostrarTodasLasOrdenes = mostrarTodasLasOrdenes;
  window.resetOrdenPageLimit = resetOrdenPageLimit;
  window.safeGetFilteredOrders = safeGetFilteredOrders;
  window.toggleOrdenTipoFilterMenu = toggleOrdenTipoFilterMenu;
  window.setOrdenTipoFilter = setOrdenTipoFilter;
  window.actualizarUIOrdenTipoFilter = actualizarUIOrdenTipoFilter;
  window.toggleOrdenSupervisorFilterMenu = toggleOrdenSupervisorFilterMenu;
  window.setOrdenSupervisorFilter = setOrdenSupervisorFilter;
  window.actualizarUIOrdenSupervisorFilter = actualizarUIOrdenSupervisorFilter;
  window.toggleOrdenAntiguedadFilterMenu = toggleOrdenAntiguedadFilterMenu;
  window.cambiarModoOrdenAntiguedad = cambiarModoOrdenAntiguedad;
  window.setOrdenAntiguedadRango = setOrdenAntiguedadRango;
  window.setOrdenAntiguedadFilter = setOrdenAntiguedadFilter;
  window.actualizarUIOrdenAntiguedadFilter = actualizarUIOrdenAntiguedadFilter;
  window.toggleOrdenSortMenu = toggleOrdenSortMenu;
  window.setOrdenSortDirection = setOrdenSortDirection;
  window.seleccionarColumnaOrdenServicio = seleccionarColumnaOrdenServicio;
  window.actualizarUIOrdenSortMenu = actualizarUIOrdenSortMenu;
}

export {
  filtroEstadoServicios,
  filtroTicketsV2,
  currentOrdSortCol,
  currentOrdSortDir,
  ordenAntiguedadModo,
  ordenAntiguedadRango,
  ordenTipoFiltro,
  ordenSupervisorFiltro,
  setFiltroEstadoServicios,
  setFiltroEstadoServiciosChip,
  setFiltroTicketsV2,
  toggleSortOrdenes,
  renderTabla,
  badgeEstado,
  filtrarOrdenes,
  exportarOrdenesAExcel,
  cargarMasOrdenes,
  mostrarTodasLasOrdenes,
  resetOrdenPageLimit,
  safeGetFilteredOrders,
  toggleOrdenTipoFilterMenu,
  setOrdenTipoFilter,
  actualizarUIOrdenTipoFilter,
  toggleOrdenSupervisorFilterMenu,
  setOrdenSupervisorFilter,
  actualizarUIOrdenSupervisorFilter,
  toggleOrdenAntiguedadFilterMenu,
  cambiarModoOrdenAntiguedad,
  setOrdenAntiguedadRango,
  setOrdenAntiguedadFilter,
  actualizarUIOrdenAntiguedadFilter,
  toggleOrdenSortMenu,
  setOrdenSortDirection,
  seleccionarColumnaOrdenServicio,
  actualizarUIOrdenSortMenu
};
