/**
 * Módulo de Levantamientos de Campo - Eurorep / SAPI
 * Diseñado como módulo ES con retrocompatibilidad global hacia window.
 */

import { cleanMojibake, normStr, safeFormatDate, formatFechaHoraAmigable, urlToDataUri } from '../utils.js';
import { supabaseClient } from '../supabaseClient.js';

let currentLevantamientosFilter = 'todos';

// Cálculo de estadísticas puras de levantamientos
export function calcularEstadisticasLevantamientos(list = []) {
  const arr = Array.isArray(list) ? list : [];
  return {
    total: arr.length,
    pendientes: arr.filter(l => l && l.estado !== 'Completado').length,
    completados: arr.filter(l => l && l.estado === 'Completado').length
  };
}

window.setFiltroEstadoLevantamientos = function(estado, btnEl) {
  currentLevantamientosFilter = estado || 'todos';

  // Actualizar estado activo en chips móviles
  const chips = document.querySelectorAll('#mobile-levantamientos-chips .status-chip');
  if (chips && chips.length > 0) {
    chips.forEach(chip => {
      const chipEstado = chip.getAttribute('data-estado');
      if (chipEstado === currentLevantamientosFilter) {
        chip.classList.add('active');
      } else {
        chip.classList.remove('active');
      }
    });
  }

  renderLevantamientos();
};

function syncSearchLevantamientos(val) {
  const deskInput = document.getElementById('search-levantamientos');
  const mobInput = document.getElementById('mobile-search-levantamientos');
  const clearBtn = document.getElementById('btn-clear-search-lev');

  if (deskInput && deskInput.value !== val) deskInput.value = val;
  if (mobInput && mobInput.value !== val) mobInput.value = val;
  if (clearBtn) {
    clearBtn.style.display = (val && val.length > 0) ? 'flex' : 'none';
  }

  if (typeof window !== 'undefined' && typeof window.debouncedRenderLevantamientos === 'function') {
    window.debouncedRenderLevantamientos();
  } else {
    renderLevantamientos();
  }
}

function clearSearchLevantamientos() {
  const deskInput = document.getElementById('search-levantamientos');
  const mobInput = document.getElementById('mobile-search-levantamientos');
  const clearBtn = document.getElementById('btn-clear-search-lev');

  if (mobInput) mobInput.value = '';
  if (deskInput) deskInput.value = '';
  if (clearBtn) clearBtn.style.display = 'none';

  renderLevantamientos();
}

if (typeof window !== 'undefined') {
  window.syncSearchLevantamientos = syncSearchLevantamientos;
  window.clearSearchLevantamientos = clearSearchLevantamientos;
}

function renderLevantamientos() {
  const tbody = document.getElementById('levantamientos-table-body');
  const mobContainer = document.getElementById('mobile-levantamientos-cards-container');
  if (!tbody && !mobContainer) return;
  
  if (tbody) tbody.innerHTML = '';
  
  const mobileSearchVal = document.getElementById('mobile-search-levantamientos')?.value || '';
  const desktopSearchVal = document.getElementById('search-levantamientos')?.value || '';
  const searchTerm = (mobileSearchVal || desktopSearchVal || '').toLowerCase().trim();
  
  const clearBtn = document.getElementById('btn-clear-search-lev');
  if (clearBtn) {
    clearBtn.style.display = (mobileSearchVal && mobileSearchVal.length > 0) ? 'flex' : 'none';
  }

  let list = (typeof window !== 'undefined' && Array.isArray(window.levantamientos) && window.levantamientos.length > 0)
    ? window.levantamientos
    : ((typeof levantamientos !== 'undefined' && Array.isArray(levantamientos) && levantamientos.length > 0)
      ? levantamientos
      : (typeof safeGetJSON === 'function' ? safeGetJSON('sapi_levantamientos', []) : []));
  
  // Filter by Sandbox mode
  if (typeof isTestModeActive === 'function' && typeof isTestData === 'function') {
    const activeSandbox = isTestModeActive();
    list = list.filter(l => isTestData(l) === activeSandbox);
  }

  // Filtrar por rol de técnico (solo ver levantamientos asignados a sí mismo)
  const activeSess = (typeof currentSession !== 'undefined' && currentSession) ? currentSession : ((typeof window !== 'undefined' && window.currentSession) ? window.currentSession : null);
  const isTecnico = activeSess && activeSess.viewMode === 'tecnico';
  const testMode = (typeof isTestModeActive === 'function' && isTestModeActive()) || (typeof window !== 'undefined' && typeof window.isTestModeActive === 'function' && window.isTestModeActive());
  
  if (isTecnico && !testMode && activeSess) {
    const myId = activeSess.userId;
    const usersArr = (typeof window !== 'undefined' && Array.isArray(window.usuarios)) ? window.usuarios : ((typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : []);
    const usr = usersArr.find(u => u && u.id === myId);
    const myName = (usr ? usr.nombre : activeSess.nombre) || '';
    const myNameLower = myName.trim().toLowerCase();

    list = list.filter(l => {
      if (!l) return false;
      if (myId && l.creado_por === myId) return true;
      if (myNameLower && l.creado_por && String(l.creado_por).trim().toLowerCase() === myNameLower) return true;
      
      let asignados = [];
      if (l.tecnicosAsignados && Array.isArray(l.tecnicosAsignados)) {
        if (myId && l.tecnicosAsignados.includes(myId)) return true;
        asignados = asignados.concat(l.tecnicosAsignados.map(t => {
          if (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function') return window.resolveTecnicoNombre(t);
          return t;
        }));
      }
      if (l.tecnico_asignado) {
        asignados = asignados.concat(String(l.tecnico_asignado).split(',').map(s => s.trim()));
      }
      const asignadosLower = asignados.map(s => String(s || '').trim().toLowerCase());
      return myNameLower ? asignadosLower.includes(myNameLower) : false;
    });
  }
  
  // Update stats before filtering (Desktop & Mobile)
  const total = list.length;
  const pendientes = list.filter(l => l.estado !== 'Completado').length;
  const completados = list.filter(l => l.estado === 'Completado').length;
  
  if (document.getElementById('stat-lev-total')) document.getElementById('stat-lev-total').textContent = total;
  if (document.getElementById('stat-lev-pendientes')) document.getElementById('stat-lev-pendientes').textContent = pendientes;
  if (document.getElementById('stat-lev-completados')) document.getElementById('stat-lev-completados').textContent = completados;

  if (document.getElementById('mob-lev-total')) document.getElementById('mob-lev-total').textContent = total;
  if (document.getElementById('mob-lev-pendientes')) document.getElementById('mob-lev-pendientes').textContent = pendientes;
  if (document.getElementById('mob-lev-completados')) document.getElementById('mob-lev-completados').textContent = completados;

  // Sincronizar estado de chips móviles
  document.querySelectorAll('#mobile-levantamientos-chips .status-chip').forEach(btn => {
    const e = btn.getAttribute('data-estado');
    if (e === currentLevantamientosFilter) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  if (currentLevantamientosFilter !== 'todos') {
    list = list.filter(l => l.estado === currentLevantamientosFilter || (currentLevantamientosFilter === 'Pendiente' && l.estado !== 'Completado'));
  }
  
  if (searchTerm) {
    list = list.filter(l => 
      (l.folio || '').toLowerCase().includes(searchTerm) ||
      (l.cliente || '').toLowerCase().includes(searchTerm) ||
      (l.sitio || '').toLowerCase().includes(searchTerm) ||
      (l.solicitante || '').toLowerCase().includes(searchTerm) ||
      (l.tecnico_asignado || '').toLowerCase().includes(searchTerm)
    );
  }
  
  list.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  
  if (list.length === 0) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding: 2rem; color: var(--text-muted);">No hay levantamientos que coincidan con la búsqueda.</td></tr>`;
    }
    if (mobContainer) {
      mobContainer.innerHTML = `
        <div class="empty-state" style="text-align:center; padding:3rem 1rem; color:var(--text-muted);">
          <i data-lucide="clipboard-list" style="width:40px; height:40px; margin-bottom:0.75rem; opacity:0.35; display:block; margin-left:auto; margin-right:auto;"></i>
          <div style="font-weight:600; font-size:0.95rem; margin-bottom:0.25rem;">No hay levantamientos</div>
          <div style="font-size:0.8rem; opacity:0.75;">No se encontraron registros con los filtros actuales.</div>
        </div>
      `;
    }
    if (window.lucide) window.lucide.createIcons();
    return;
  }
  
  // Cache de maquinarias para resolver modelos rápidamente
  let maquinasDb = [];
  try {
    maquinasDb = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
  } catch(e) {}

  let htmlMobileCards = '';

  list.forEach(l => {
    const isUnsynced = (l._synced === false);
    const syncIcon = isUnsynced ? '<i data-lucide="cloud-off" style="width:14px;height:14px;color:var(--warning);margin-left:0.5rem;" title="Pendiente de sincronizar"></i>' : '';
    
    let badgeClass = 'badge-pendiente';
    let statusColor = '#ef4444';
    let statusBg = 'rgba(239, 68, 68, 0.12)';
    let statusBorder = 'rgba(239, 68, 68, 0.3)';
    let statusLabel = l.estado || 'Pendiente';

    if (l.estado === 'Completado') {
      badgeClass = 'badge-completado';
      statusColor = '#10b981';
      statusBg = 'rgba(16, 185, 129, 0.12)';
      statusBorder = 'rgba(16, 185, 129, 0.3)';
    } else if (l.estado === 'Realizado') {
      badgeClass = 'badge-proceso';
      statusColor = '#f59e0b';
      statusBg = 'rgba(245, 158, 11, 0.12)';
      statusBorder = 'rgba(245, 158, 11, 0.3)';
    }

    // 1. Desktop Row
    if (tbody) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td data-label="Acciones" style="white-space:nowrap; width:60px;">
          <div style="display:flex;gap:0.25rem;">
            <button class="action-btn" onclick="verDetalleLevantamiento('${l.id}')" title="Ver Detalle"><i data-lucide="eye"></i></button>
          </div>
        </td>
        <td data-label="Folio"><strong>${l.folio || 'N/A'}</strong> ${syncIcon}</td>
        <td data-label="Cliente">${l.cliente || 'No especificado'}</td>
        <td data-label="Sitio">${l.sitio || 'No especificado'}</td>
        <td data-label="Solicitante">${l.solicitante || 'N/A'}</td>
        <td data-label="Asignado A">${l.tecnico_asignado || '-'}</td>
        <td data-label="Fecha Esperada">${l.fecha_esperada ? l.fecha_esperada.substring(0,10) : 'N/A'}</td>
        <td data-label="Estado"><span class="badge ${badgeClass}">${statusLabel}</span></td>
      `;
      tbody.appendChild(tr);
    }

    // 2. Mobile App Card
    let maqShort = '';
    if (l.maquina) {
      const mObj = maquinasDb.find(x => x && (x.id === l.maquina || x.serie === l.maquina || x.idInterno === l.maquina));
      if (mObj) {
        maqShort = `${mObj.marca || ''} ${mObj.modelo || ''}`.trim();
        if (mObj.serie && !maqShort.includes(mObj.serie)) {
          maqShort += ` (${mObj.serie})`;
        }
      }
    }

    const fechaFormateada = l.fecha_esperada ? l.fecha_esperada.substring(0, 10) : 'Sin fecha';
    const tecnicoNombre = l.tecnico_asignado || 'Sin asignar';
    const clienteNombre = l.cliente || 'Cliente no especificado';
    const sitioNombre = l.sitio || '';

    htmlMobileCards += `
      <div class="mlc-card" onclick="window.verDetalleLevantamiento('${l.id}')">
        <div class="mlc-accent" style="background-color:${statusColor};"></div>
        <div class="mlc-body">
          <div class="mlc-header">
            <div class="mlc-ids">
              <span class="mlc-folio">${l.folio || 'S/F'}</span>
              ${isUnsynced ? '<i data-lucide="cloud-off" class="mlc-sync-icon" title="Pendiente de sincronizar"></i>' : ''}
            </div>
            <span class="mlc-status" style="color:${statusColor}; background:${statusBg}; border-color:${statusBorder};">
              <span class="mlc-dot" style="background-color:${statusColor};"></span>
              ${statusLabel}
            </span>
          </div>

          <div class="mlc-client" title="${clienteNombre}">${clienteNombre}</div>

          <div class="mlc-details">
            ${sitioNombre ? `
            <span class="mlc-detail-item">
              <i data-lucide="map-pin"></i>
              <span>${sitioNombre}</span>
            </span>` : ''}
            ${maqShort ? `
            <span class="mlc-detail-item">
              <i data-lucide="wrench"></i>
              <span>${maqShort}</span>
            </span>` : (l.solicitante ? `
            <span class="mlc-detail-item">
              <i data-lucide="user"></i>
              <span>${l.solicitante}</span>
            </span>` : '')}
          </div>

          <div class="mlc-meta">
            <span class="mlc-meta-item">
              <i data-lucide="user-check"></i>
              <span>${tecnicoNombre}</span>
            </span>
            <span class="mlc-meta-dot">•</span>
            <span class="mlc-meta-item">
              <i data-lucide="calendar"></i>
              <span>${fechaFormateada}</span>
            </span>
            <span class="mlc-chevron">
              <i data-lucide="chevron-right"></i>
            </span>
          </div>
        </div>
      </div>
    `;
  });

  if (mobContainer) {
    mobContainer.innerHTML = htmlMobileCards;
  }
  
  if (window.lucide) {
    const viewLev = document.getElementById('view-levantamientos');
    window.lucide.createIcons({ root: viewLev || undefined });
  }
  
  // Update badge in sidebar
  if (typeof window.actualizarBadgeLevantamientos === 'function') {
    window.actualizarBadgeLevantamientos();
  }
}

function actualizarBadgeLevantamientos() {
  if (typeof document === 'undefined') return;
  const badge = document.getElementById('nav-badge-levantamientos');
  if (!badge) return;
  let list = (typeof levantamientos !== 'undefined' && Array.isArray(levantamientos) && levantamientos.length > 0)
    ? levantamientos
    : ((Array.isArray(window.levantamientos) && window.levantamientos.length > 0)
      ? window.levantamientos
      : ((typeof safeGetJSON === 'function' ? safeGetJSON('sapi_levantamientos', []) : (typeof window.safeGetJSON === 'function' ? window.safeGetJSON('sapi_levantamientos', []) : JSON.parse(localStorage.getItem('sapi_levantamientos') || '[]'))) || []));
  
  // Filter by Sandbox mode
  if (typeof isTestModeActive === 'function' && typeof isTestData === 'function') {
    const activeSandbox = isTestModeActive();
    list = list.filter(l => isTestData(l) === activeSandbox);
  }

  const sess = (typeof currentSession !== 'undefined' && currentSession)
    ? currentSession
    : (window.currentSession || (typeof safeGetJSON === 'function' ? safeGetJSON('eurorep_session', null) : null) || JSON.parse(localStorage.getItem('eurorep_session') || 'null'));

  // Filtrar por rol de técnico (solo ver levantamientos asignados a sí mismo)
  const isTecnico = sess && sess.viewMode === 'tecnico';
  let miNombreLower = '';
  if (isTecnico && sess) {
    let miNombre = sess.nombre || '';
    const userList = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : (window.usuarios || (typeof safeGetJSON === 'function' ? safeGetJSON('eurorep_usuarios', []) : []));
    if (!miNombre && userList) {
      const u = userList.find(usr => usr.id === sess.userId);
      if (u) miNombre = u.nombre || '';
    }
    miNombreLower = miNombre.trim().toLowerCase();
  }

  if (isTecnico && miNombreLower) {
    list = list.filter(l => {
      if (!l.tecnico_asignado) return false;
      const asignados = l.tecnico_asignado.split(',').map(s => s.trim().toLowerCase());
      return asignados.includes(miNombreLower);
    });
  }

  const isEmpresa = ['empresa', 'cliente', 'cliente-consultor'].includes(String(sess?.viewMode || '').toLowerCase().trim());
  if (isEmpresa && sess) {
    const userList = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : (window.usuarios || (typeof safeGetJSON === 'function' ? safeGetJSON('eurorep_usuarios', []) : []));
    const currentUser = userList.find(u => u.id === sess.userId);
    let nombreEmpresaLogged = currentUser ? (currentUser.empresa || currentUser.nombre) : (sess.empresa || sess.nombre || null);
    if (nombreEmpresaLogged) {
      nombreEmpresaLogged = String(nombreEmpresaLogged).toLowerCase().trim();
      list = list.filter(l => {
        const cli = String(l.cliente || '').toLowerCase().trim();
        return cli === nombreEmpresaLogged;
      });
    } else {
      list = [];
    }
  }

  const pendientes = list.filter(l => l.estado !== 'Completado' && l.estado !== 'Cancelado').length;
  if (pendientes > 0) {
    badge.textContent = pendientes;
    badge.classList.add('visible');
    badge.style.display = 'inline-flex';
  } else {
    badge.textContent = '';
    badge.classList.remove('visible');
    badge.style.display = 'none';
  }
}
if (typeof window !== 'undefined') {
  window.actualizarBadgeLevantamientos = actualizarBadgeLevantamientos;
}

function window_abrirModalNuevoLevantamiento() {
  const id = (typeof uuidv4 === 'function') ? uuidv4() : crypto.randomUUID();
  
  const isTest = (typeof isTestModeActive === 'function' && isTestModeActive());
  const yearStr = new Date().getFullYear().toString().slice(-2);
  const prefix = isTest ? `[PRUEBA] OL-${yearStr}` : `OL-${yearStr}`;
  
  const list = typeof levantamientos !== 'undefined' ? levantamientos : [];
  const levantamientosDelAnio = list.filter(l => l.folio && l.folio.startsWith(prefix));
  let maxConsecutivo = 0;
  levantamientosDelAnio.forEach(l => {
    const numStr = l.folio.substring(prefix.length);
    const num = parseInt(numStr, 10);
    if (!isNaN(num) && num > maxConsecutivo) maxConsecutivo = num;
  });
  const folio = `${prefix}${(maxConsecutivo + 1).toString().padStart(3, '0')}`;
  
  
  const m = document.createElement('div');
  m.id = 'modal-nuevo-levantamiento';
  m.className = 'modal-overlay modal-app-fullscreen modal-lev-fullscreen';
  m.style.position = 'fixed';
  m.style.top = '0'; m.style.left = '0'; m.style.width = '100vw'; m.style.height = '100vh';
  m.style.background = 'rgba(0,0,0,0.6)'; m.style.display = 'flex';
  m.style.alignItems = 'center'; m.style.justifyContent = 'center'; m.style.zIndex = '10005';
  
  m.innerHTML = `
    <div class="modal-nuevo-lev-content" style="background:var(--bg-card); padding:1.5rem; border-radius:12px; width:100%; max-width:500px; box-shadow:var(--shadow-lg); max-height:90vh; overflow-y:auto;">
      <h3 style="margin-top:0;">Nuevo Levantamiento</h3>
      <p style="color:var(--text-secondary); font-size:0.9rem; margin-bottom:1rem;">Folio: <strong>${folio}</strong></p>
      
      <div style="margin-bottom:1rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.25rem;">Cliente *</label>
        <select id="nl-cliente" style="width:100%; padding:0.5rem; border-radius:6px; border:1px solid var(--border);" required onchange="window.actualizarSitiosNuevoLevantamiento(this.value)">
          <option value="">Seleccione un cliente...</option>
          ${(typeof clientesDb !== 'undefined' ? clientesDb : []).map(c => '<option value="' + c.nombre + '">' + c.nombre + '</option>').join('')}
        </select>
      </div>
      
      <div style="margin-bottom:1rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.25rem;">Sitio</label>
        <select id="nl-sitio" style="width:100%; padding:0.5rem; border-radius:6px; border:1px solid var(--border);">
          <option value="">Seleccione o busque un sitio...</option>
        </select>
      </div>
      
      <div style="margin-bottom:1rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.25rem;">Máquina</label>
        <select id="nl-maquina" style="width:100%; padding:0.5rem; border-radius:6px; border:1px solid var(--border);">
          <option value="">Seleccione una máquina registrada...</option>
        </select>
      </div>
      
      <div style="margin-bottom:1rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.25rem;">Solicitante</label>
        <input type="text" id="nl-solicitante" style="width:100%; padding:0.5rem; border-radius:6px; border:1px solid var(--border);" placeholder="Nombre de quien solicita">
      </div>
      
      <div style="margin-bottom:1rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.25rem;">Descripción *</label>
        <textarea id="nl-descripcion" style="width:100%; padding:0.5rem; border-radius:6px; border:1px solid var(--border); min-height:80px;" required placeholder="Detalles de la inspección requerida..."></textarea>
      </div>
      
      <div style="margin-bottom:1.5rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.25rem;">Fecha Esperada</label>
        <input type="date" id="nl-fecha" style="width:100%; padding:0.5rem; border-radius:6px; border:1px solid var(--border);">
      </div>

      <div style="margin-bottom:1.5rem;">
        <label style="display:flex; justify-content:space-between; align-items:center; font-weight:600; margin-bottom:0.5rem;">
          Asignado A *
          <div style="position:relative; width:200px;">
            <i data-lucide="search" style="position:absolute; left:8px; top:50%; transform:translateY(-50%); width:14px; height:14px; color:var(--text-muted);"></i>
            <input type="text" placeholder="Buscar técnico..." style="width:100%; padding:0.25rem 0.5rem 0.25rem 1.75rem; border-radius:4px; border:1px solid var(--border); font-size:0.75rem;" onkeyup="
              const q = this.value.toLowerCase();
              const container = document.getElementById('nl-asignado');
              const labels = container.querySelectorAll('label');
              labels.forEach(lbl => {
                const text = lbl.textContent.toLowerCase();
                if(text.includes(q)) lbl.style.display = 'inline-flex';
                else lbl.style.display = 'none';
              });
            ">
          </div>
        </label>
        <div id="nl-asignado" style="display:flex; flex-wrap:wrap; gap:0.5rem; max-height:120px; overflow-y:auto; padding:0.25rem;">
          ${(typeof usuarios !== 'undefined' ? usuarios.filter(u => ['tecnico', 'supervisor'].includes(u.rol) && u.activo !== false && ((typeof isTestModeActive === 'function' && isTestModeActive()) || !(typeof isTestUser === 'function' && isTestUser(u)))) : []).map(u => `
            <label style="display:inline-flex; align-items:center; padding:0.4rem 0.8rem; background:var(--bg-body); border:1px solid var(--border); border-radius:99px; cursor:pointer; font-size:0.8rem; transition:all 0.2s;" onmouseover="if(!this.querySelector('input').checked) this.style.borderColor='var(--primary)'" onmouseout="if(!this.querySelector('input').checked) this.style.borderColor='var(--border)'">
              <input type="checkbox" value="${u.nombre}" class="nl-asignado-cb" style="display:none;" onchange="this.parentElement.style.borderColor = this.checked ? 'var(--primary)' : 'var(--border)'; this.parentElement.style.background = this.checked ? 'var(--primary-light, #e0e7ff)' : 'var(--bg-body)'; this.parentElement.style.color = this.checked ? 'var(--primary)' : 'inherit';">
              ${u.nombre}
            </label>
          `).join('')}
        </div>
      </div>
      
      <div style="display:flex; justify-content:flex-end; gap:0.5rem;">
        <button type="button" class="btn-secondary" onclick="document.getElementById('modal-nuevo-levantamiento').remove()">Cancelar</button>
        <button type="button" class="btn-primary" onclick="guardarNuevoLevantamiento('${id}', '${folio}')">Crear Levantamiento</button>
      </div>
    </div>
  `;
  document.body.appendChild(m);
  
  // Convert native select to custom searchable select
  if (typeof window.initSearchableSelect === 'function') {
    window.initSearchableSelect('nl-cliente', 'Buscar cliente...');
    window.initSearchableSelect('nl-sitio', 'Buscar sitio...', true);
    window.initSearchableSelect('nl-maquina', 'Buscar máquina...', true);
  }
}

window.actualizarSitiosNuevoLevantamiento = function(cliName) {
  const sitSelect = document.getElementById('nl-sitio');
  if (sitSelect) {
    sitSelect.innerHTML = '<option value="">Seleccione o busque un sitio...</option>';
    if (cliName && typeof sitiosDb !== 'undefined') {
      const cliObj = (typeof clientesDb !== 'undefined' ? clientesDb.find(c => c.nombre === cliName) : null);
      const cliId = cliObj ? cliObj.id : null;
      const sit = sitiosDb.filter(s => s.cliente === cliName || s.cliente === cliId);
      sit.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.nombre;
        opt.textContent = s.nombre;
        sitSelect.appendChild(opt);
      });
    }
    if (typeof window.initSearchableSelect === 'function') {
      window.initSearchableSelect('nl-sitio', 'Buscar sitio...', true);
    }
  }

  const maqSelect = document.getElementById('nl-maquina');
  if (maqSelect) {
    maqSelect.innerHTML = '<option value="">Seleccione una máquina registrada...</option>';
    if (cliName && typeof clientesDb !== 'undefined') {
      const cliObj = (typeof clientesDb !== 'undefined' ? clientesDb.find(c => c.nombre === cliName) : null);
      if (cliObj && cliObj.maquinas) {
        cliObj.maquinas.forEach(m => {
          const MARCAS_RENDER = {'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA','MTM':'MTM','MCNELIUS':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS','CNF':'CONFORMS','TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER','FIO':'FIORI','EVE':'EVERDIGM','POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL','MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG','HYU':'HYUNDAI EVERDIGM','HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'};
          const mFullName = MARCAS_RENDER[(m.marca || '').toUpperCase()] || m.marca || '';
          const cleanId = m.idInterno || m.id || '';
          const isUUID = cleanId && cleanId.length > 30 && cleanId.includes('-');
          const idDisplay = (cleanId && !isUUID) ? `[${cleanId}] ` : '';
          const mName = `${idDisplay}${mFullName} ${m.modelo || ''} (SN: ${m.serie || ''})`.trim();
          
          const opt = document.createElement('option');
          opt.value = m.id || m.serie || m.idInterno;
          opt.textContent = mName;
          maqSelect.appendChild(opt);
        });
      }
    }
    if (typeof window.initSearchableSelect === 'function') {
      window.initSearchableSelect('nl-maquina', 'Buscar máquina...', true);
    }
  }
};

function guardarNuevoLevantamiento(id, folio) {
  const cliente = document.getElementById('nl-cliente').value;
  const descripcion = document.getElementById('nl-descripcion').value;
  
  const checkboxes = Array.from(document.querySelectorAll('.nl-asignado-cb'));
  const asignados = checkboxes.filter(cb => cb.checked).map(cb => cb.value).join(', ');

  if (!cliente || !descripcion) {
    alert('Cliente y Descripción son obligatorios');
    return;
  }
  
  if (!asignados) {
    alert('Debes asignar el levantamiento a por lo menos un técnico o supervisor');
    return;
  }

  const lev = {
    id,
    folio,
    cliente,
    sitio: document.getElementById('nl-sitio').value,
    maquina: document.getElementById('nl-maquina').value,
    solicitante: document.getElementById('nl-solicitante').value,
    descripcion,
    fecha_esperada: document.getElementById('nl-fecha').value,
    tecnico_asignado: asignados,
    estado: 'Pendiente',
    created_at: new Date().toISOString(),
    _synced: false,
    esPrueba: (typeof isTestModeActive === 'function' ? isTestModeActive() : false)
  };
  
  if (typeof levantamientos === 'undefined') window.levantamientos = [];
  levantamientos.push(lev);
  if (typeof safeSetJSON === 'function') safeSetJSON('sapi_levantamientos', levantamientos);
  if (window.supabaseClient && window.pushToSupabase) {
    window.pushToSupabase('levantamientos', lev);
  }
  
  document.getElementById('modal-nuevo-levantamiento').remove();
  renderLevantamientos();
  if (window.lucide) window.lucide.createIcons();
  if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Levantamiento creado', 'success');
}

function verDetalleLevantamiento(id) {
  const lev = (typeof levantamientos !== 'undefined' ? levantamientos : []).find(l => l.id === id);
  if (!lev) return;
  
  const m = document.createElement('div');
  m.id = 'modal-detalle-levantamiento';
  m.className = 'modal-overlay modal-app-fullscreen modal-lev-fullscreen';
  m.style.position = 'fixed';
  m.style.top = '0'; m.style.left = '0'; m.style.width = '100vw'; m.style.height = '100vh';
  m.style.background = 'rgba(0,0,0,0.6)'; m.style.display = 'flex';
  m.style.alignItems = 'center'; m.style.justifyContent = 'center'; m.style.zIndex = '10005';
  
  const isCompleted = lev.estado === 'Completado';
  const isTecnico = (typeof currentSession !== 'undefined' && currentSession.viewMode === 'tecnico');
  const canEdit = !isCompleted && !(isTecnico && lev.estado === 'Realizado');

  // Resolver nombre completo de la máquina
  let maqName = '-';
  if (lev.maquina) {
    try {
      const maquinas = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
      const m = maquinas.find(x => x.id === lev.maquina || x.serie === lev.maquina || x.idInterno === lev.maquina);
      if (m) {
        const MARCAS_RENDER = {'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA','MTM':'MTM','MCNELIUS':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS','CNF':'CONFORMS','TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER','FIO':'FIORI','EVE':'EVERDIGM','POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL','MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG','HYU':'HYUNDAI EVERDIGM','HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'};
        const cleanId = m.idInterno || m.id || '';
        const isUUID = cleanId && cleanId.length > 30 && cleanId.includes('-');
        const idDisplay = (cleanId && !isUUID) ? `[${cleanId}] ` : '';
        const mFullName = MARCAS_RENDER[(m.marca || '').toUpperCase()] || m.marca || '';
        maqName = `${idDisplay}${mFullName} ${m.modelo || ''} (SN: ${m.serie || ''})`.trim();
      }
    } catch(e) {}
  }

  // Estilo del Estado
  let statusStyle = 'background:rgba(239, 68, 68, 0.1); color:#ef4444;';
  if (lev.estado === 'Completado') {
    statusStyle = 'background:rgba(16, 185, 129, 0.1); color:#10b981;';
  } else if (lev.estado === 'Realizado') {
    statusStyle = 'background:rgba(245, 158, 11, 0.1); color:#f59e0b;';
  }

  m.innerHTML = `
    <div class="modal-detalle-lev-content" style="background:var(--bg-card); border-radius:12px; width:100%; max-width:600px; box-shadow:var(--shadow-lg); max-height:90vh; display:flex; flex-direction:column; overflow:hidden;">
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border); padding:1.5rem 2rem;">
        <h2 style="margin:0;">Levantamiento ${lev.folio}</h2>
        <span style="font-size:0.8rem; font-weight:700; padding:0.25rem 0.6rem; border-radius:999px; ${statusStyle}">${lev.estado || 'Pendiente'}</span>
      </div>
      
      <div style="padding:1.5rem 2rem; overflow-y:auto; flex:1;">
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-bottom:1.5rem;">
        <div><strong style="color:var(--text-secondary);font-size:0.8rem;">Cliente</strong><br>${lev.cliente}</div>
        <div><strong style="color:var(--text-secondary);font-size:0.8rem;">Sitio</strong><br>${lev.sitio || '-'}</div>
        <div><strong style="color:var(--text-secondary);font-size:0.8rem;">Máquina</strong><br>${maqName}</div>
        <div><strong style="color:var(--text-secondary);font-size:0.8rem;">Solicitante</strong><br>${lev.solicitante || '-'}</div>
        <div><strong style="color:var(--text-secondary);font-size:0.8rem;">Fecha Esperada</strong><br>${lev.fecha_esperada || '-'}</div>
        <div style="grid-column: 1 / -1;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem;">
            <strong style="color:var(--text-secondary);font-size:0.8rem;">Asignado A</strong>
            ${canEdit ? `
            <div style="position:relative; width:150px;">
              <i data-lucide="search" style="position:absolute; left:6px; top:50%; transform:translateY(-50%); width:12px; height:12px; color:var(--text-muted);"></i>
              <input type="text" placeholder="Buscar..." style="width:100%; padding:0.2rem 0.5rem 0.2rem 1.5rem; border-radius:4px; border:1px solid var(--border); font-size:0.75rem;" onkeyup="
                const q = this.value.toLowerCase();
                const container = document.getElementById('det-lev-asignado-container');
                const labels = container.querySelectorAll('label');
                labels.forEach(lbl => {
                  const text = lbl.textContent.toLowerCase();
                  if(text.includes(q)) lbl.style.display = 'inline-flex';
                  else lbl.style.display = 'none';
                });
              ">
            </div>` : ''}
          </div>
          ${!canEdit ? (lev.tecnico_asignado || '-') : `
            <div id="det-lev-asignado-container" style="display:flex; flex-wrap:wrap; gap:0.5rem; max-height:120px; overflow-y:auto; padding:0.25rem;">
              ${(typeof usuarios !== 'undefined' ? usuarios.filter(u => ['tecnico', 'supervisor'].includes(u.rol) && u.activo !== false && ((typeof isTestModeActive === 'function' && isTestModeActive()) || !(typeof isTestUser === 'function' && isTestUser(u)))) : []).map(u => {
                const assignedList = (lev.tecnico_asignado || '').split(',').map(s => s.trim());
                const isChecked = assignedList.includes(u.nombre);
                return `
                <label style="display:inline-flex; align-items:center; padding:0.4rem 0.8rem; background:${isChecked ? 'var(--primary-light, #e0e7ff)' : 'var(--bg-body)'}; color:${isChecked ? 'var(--primary)' : 'inherit'}; border:1px solid ${isChecked ? 'var(--primary)' : 'var(--border)'}; border-radius:99px; cursor:pointer; font-size:0.8rem; transition:all 0.2s;" onmouseover="if(!this.querySelector('input').checked) this.style.borderColor='var(--primary)'" onmouseout="if(!this.querySelector('input').checked) this.style.borderColor='var(--border)'">
                  <input type="checkbox" value="${u.nombre}" class="det-lev-asignado-cb" ${isChecked ? 'checked' : ''} onchange="actualizarAsignadosLevantamiento('${id}'); this.parentElement.style.borderColor = this.checked ? 'var(--primary)' : 'var(--border)'; this.parentElement.style.background = this.checked ? 'var(--primary-light, #e0e7ff)' : 'var(--bg-body)'; this.parentElement.style.color = this.checked ? 'var(--primary)' : 'inherit';" style="display:none;"> 
                  ${u.nombre}
                </label>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>
      
      <div style="margin-bottom:1.5rem;">
        <strong style="color:var(--text-secondary);font-size:0.8rem;">Descripción</strong>
        <div style="background:var(--bg-body); padding:0.75rem; border-radius:6px; margin-top:0.25rem; white-space:pre-wrap;">${lev.descripcion}</div>
      </div>
      
      <div style="margin-bottom:1.5rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.25rem;">Notas del Técnico</label>
        <textarea id="det-lev-notas" style="width:100%; padding:0.5rem; border-radius:6px; border:1px solid var(--border); min-height:80px;" ${!canEdit ? 'disabled' : ''}>${lev.notas_tecnico || ''}</textarea>
      </div>

      <div style="margin-bottom:1.5rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
          <label style="font-weight:600; margin:0;">Evidencia Fotográfica</label>
          ${canEdit ? `
          <button type="button" class="btn-secondary" style="padding:0.25rem 0.5rem; font-size:0.75rem;" onclick="agregarEvidenciaLevantamiento()">
            <i data-lucide="plus" style="width:14px;height:14px;"></i> Añadir
          </button>
          ` : ''}
        </div>
        
        ${canEdit ? `
          <div id="det-lev-ev-grid" style="display:grid; grid-template-columns:repeat(3, 1fr); gap:1rem; margin-bottom:0.5rem;">
            ${[1, 2].map(i => `
              <div style="position:relative;">
                <label style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:1.5rem 1rem; border:2px dashed var(--border); border-radius:12px; cursor:pointer; background:var(--bg-body); transition:all 0.2s;" onmouseover="if(!this.style.backgroundImage) { this.style.borderColor='var(--primary)'; this.style.background='var(--primary-light, #f8fafc)'; }" onmouseout="if(!this.style.backgroundImage) { this.style.borderColor='var(--border)'; this.style.background='var(--bg-body)'; }">
                  <i data-lucide="upload-cloud" style="width:24px; height:24px; color:var(--text-muted); margin-bottom:0.5rem; transition:color 0.2s;"></i>
                  <span style="font-size:0.75rem; color:var(--text-secondary); text-align:center; font-weight:500; line-height:1.2;">Seleccionar<br>Archivo ${i}</span>
                  <input type="file" class="det-lev-ev-file" accept="image/*" style="display:none;" onchange="window.handleEvidenciaFileChange(this, '${i}')">
                </label>
              </div>
            `).join('')}
          </div>
          <small style="display:flex; align-items:center; gap:0.25rem; color:var(--text-muted); font-size:0.75rem; margin-top:0.5rem;">
            <i data-lucide="info" style="width:12px; height:12px;"></i> Las evidencias actuales se conservarán. Puedes añadir tantas fotografías como necesites.
          </small>
        ` : ''}
        ${lev.evidencias && Object.keys(lev.evidencias).length > 0 ? `
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-top:0.75rem;">
            ${Object.entries(lev.evidencias).map(([k, url]) => `
              <a href="${url}" target="_blank" style="display:block; width:80px; height:80px; border-radius:6px; overflow:hidden; border:1px solid var(--border);">
                <img src="${url}" style="width:100%; height:100%; object-fit:cover;" title="${k}" />
              </a>
            `).join('')}
          </div>
        ` : (!canEdit ? '<div style="font-size:0.8rem; color:var(--text-muted); margin-top:0.25rem;">No se adjuntaron evidencias.</div>' : '')}
      </div>

      <div style="margin-bottom:1.5rem;">
        <label style="display:block; font-weight:600; margin-bottom:0.5rem;">Refacciones Necesarias</label>
        <div id="det-lev-refacciones-list" style="display:flex; flex-direction:column; gap:0.5rem; margin-bottom:0.75rem;">
          ${(lev.refacciones || []).map((r, i) => `
            <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-body); padding:0.5rem 0.75rem; border:1px solid var(--border); border-radius:6px; font-size:0.8rem;">
              <div><strong>${r.cantidad}x</strong> [${r.refaccion}] ${r.descripcion}</div>
              ${canEdit ? `<button type="button" onclick="eliminarRefaccionLevantamiento('${id}', ${i})" style="color:var(--danger); background:none; border:none; cursor:pointer;"><i data-lucide="trash-2" style="width:14px;height:14px;"></i></button>` : ''}
            </div>
          `).join('')}
          ${(!lev.refacciones || lev.refacciones.length === 0) ? '<div style="font-size:0.8rem; color:var(--text-muted);">No se han agregado refacciones.</div>' : ''}
        </div>
        
        ${canEdit ? `
        <div style="display:flex; gap:0.5rem; align-items:center; background:var(--bg-body); padding:0.5rem; border-radius:6px; border:1px dashed var(--border);">
          <select id="det-lev-nueva-ref" style="flex:1; padding:0.4rem; border-radius:4px; border:1px solid var(--border); font-size:0.8rem;">
            <option value="">-- Seleccionar Refacción --</option>
            ${(typeof refaccionesDb !== 'undefined' ? refaccionesDb : []).map(r => '<option value="' + (r.material || r.id) + '|' + (r.descripcion_material || r.nombre || '') + '">' + (r.material || r.id) + ' - ' + (r.descripcion_material || r.nombre || '') + '</option>').join('')}
          </select>
          <input type="number" id="det-lev-nueva-ref-cant" placeholder="Cant." min="1" value="1" style="width:70px; padding:0.4rem; border-radius:4px; border:1px solid var(--border); font-size:0.8rem;">
          <button type="button" class="btn-secondary" onclick="agregarRefaccionLevantamiento('${id}')" style="padding:0.4rem 0.75rem; font-size:0.8rem;">Agregar</button>
        </div>
        ` : ''}
      </div>
      
      <div style="display:flex; justify-content:space-between; align-items:center; padding:1rem 2rem; border-top:1px solid var(--border); background:var(--bg-card);">
        <button type="button" class="btn-secondary" onclick="document.getElementById('modal-detalle-levantamiento').remove()">Cerrar</button>
        ${
          !isCompleted ? (
            isTecnico ? (
              lev.estado === 'Pendiente' ? `<button type="button" class="btn-primary" onclick="enviarARevisionLevantamiento('${id}')">Finalizar Levantamiento</button>` : ''
            ) : (
              lev.estado === 'Realizado' ? 
                `<button type="button" class="btn-primary" onclick="completarLevantamiento('${id}')">Validar y Crear Ticket</button>` : 
                `<button type="button" class="btn-primary" onclick="completarLevantamiento('${id}')">Completar y Generar Ticket</button>`
            )
          ) : ''
        }
      </div>
    </div>
  `;
  document.body.appendChild(m);
  
  if (canEdit && typeof window.initSearchableSelect === 'function') {
    window.initSearchableSelect('det-lev-nueva-ref', 'Buscar refacción...');
  }
}

window.agregarEvidenciaLevantamiento = function() {
  const grid = document.getElementById('det-lev-ev-grid');
  if (!grid) return;
  const newIndex = grid.children.length + 1;
  const newEv = document.createElement('div');
  newEv.style.position = 'relative';
  newEv.innerHTML = `
    <label style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:1.5rem 1rem; border:2px dashed var(--border); border-radius:12px; cursor:pointer; background:var(--bg-body); transition:all 0.2s; position:relative; overflow:hidden;" onmouseover="if(!this.style.backgroundImage) { this.style.borderColor='var(--primary)'; this.style.background='var(--primary-light, #f8fafc)'; }" onmouseout="if(!this.style.backgroundImage) { this.style.borderColor='var(--border)'; this.style.background='var(--bg-body)'; }">
      <i data-lucide="upload-cloud" style="width:24px; height:24px; color:var(--text-muted); margin-bottom:0.5rem; transition:color 0.2s;"></i>
      <span style="font-size:0.75rem; color:var(--text-secondary); text-align:center; font-weight:500; line-height:1.2;">Seleccionar<br>Archivo ${newIndex}</span>
      <input type="file" class="det-lev-ev-file" accept="image/*" style="display:none;" onchange="window.handleEvidenciaFileChange(this, '${newIndex}')">
    </label>
    <button type="button" onclick="this.parentElement.remove();" style="position:absolute; top:4px; right:4px; background:rgba(255,255,255,0.8); border-radius:4px; padding:2px; border:none; color:var(--danger); cursor:pointer; z-index:10;"><i data-lucide="x" style="width:14px; height:14px;"></i></button>
  `;
  grid.appendChild(newEv);
  if (window.lucide) window.lucide.createIcons();
};

window.handleEvidenciaFileChange = function(input, indexStr) {
  const file = input.files[0];
  const label = input.parentElement;
  const container = label.parentElement;
  
  // Encontrar el span y el icono
  let icon = null;
  let span = null;
  Array.from(label.children).forEach(c => {
    if (c.tagName === 'I' || c.tagName === 'svg') icon = c;
    if (c.tagName === 'SPAN') span = c;
  });

  // Borrar el botón de eliminar extra si ya lo habíamos creado
  const oldDel = container.querySelector('.ev-del-extra-btn');
  if (oldDel) oldDel.remove();

  if (file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      label.style.backgroundImage = `url(${e.target.result})`;
      label.style.backgroundSize = 'cover';
      label.style.backgroundPosition = 'center';
      label.style.borderColor = 'var(--border)';
      if (icon) icon.style.display = 'none';
      if (span) span.style.display = 'none';
      
      // Si el container NO tiene un botón de cerrar
      if (!container.querySelector('button')) {
        const delBtn = document.createElement('button');
        delBtn.className = 'ev-del-extra-btn';
        delBtn.type = 'button';
        delBtn.innerHTML = '<i data-lucide="trash-2" style="width:14px; height:14px;"></i>';
        delBtn.style.cssText = 'position:absolute; top:4px; right:4px; background:rgba(255,255,255,0.8); border-radius:4px; padding:2px; border:none; color:var(--danger); cursor:pointer; z-index:10;';
        delBtn.onclick = () => {
          input.value = '';
          label.style.backgroundImage = '';
          if (icon) icon.style.display = '';
          if (span) span.style.display = '';
          span.innerHTML = 'Seleccionar<br>Archivo ' + indexStr;
          delBtn.remove();
        };
        container.appendChild(delBtn);
        if (window.lucide) window.lucide.createIcons();
      }
    };
    reader.readAsDataURL(file);
  } else {
    label.style.backgroundImage = '';
    if (icon) icon.style.display = '';
    if (span) span.style.display = '';
    if (span) span.innerHTML = 'Seleccionar<br>Archivo ' + indexStr;
  }
};

window.renderRefaccionesLevantamientoList = function(id) {
  const lev = levantamientos.find(l => l.id === id);
  const container = document.getElementById('det-lev-refacciones-list');
  if (!container || !lev) return;
  
  const isCompleted = lev.estado === 'Completado';
  const isTecnico = (typeof currentSession !== 'undefined' && currentSession.viewMode === 'tecnico');
  const canEdit = !isCompleted && !(isTecnico && lev.estado === 'Realizado');

  container.innerHTML = (lev.refacciones || []).map((r, i) => `
    <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-body); padding:0.5rem 0.75rem; border:1px solid var(--border); border-radius:6px; font-size:0.8rem;">
      <div><strong>${r.cantidad}x</strong> [${r.refaccion}] ${r.descripcion}</div>
      ${canEdit ? `<button type="button" onclick="eliminarRefaccionLevantamiento('${id}', ${i})" style="color:var(--danger); background:none; border:none; cursor:pointer;"><i data-lucide="trash-2" style="width:14px;height:14px;"></i></button>` : ''}
    </div>
  `).join('') + ((!lev.refacciones || lev.refacciones.length === 0) ? '<div style="font-size:0.8rem; color:var(--text-muted);">No se han agregado refacciones.</div>' : '');
  
  if (window.lucide) window.lucide.createIcons();
};

window.agregarRefaccionLevantamiento = function(id) {
  const lev = levantamientos.find(l => l.id === id);
  if (!lev) return;
  
  const select = document.getElementById('det-lev-nueva-ref');
  const cantInput = document.getElementById('det-lev-nueva-ref-cant');
  
  if (!select.value) {
    alert('Por favor selecciona una refacción.');
    return;
  }
  
  const parts = select.value.split('|');
  const ref = {
    refaccion: parts[0],
    descripcion: parts[1] || '',
    cantidad: parseInt(cantInput.value) || 1
  };
  
  lev.refacciones = lev.refacciones || [];
  lev.refacciones.push(ref);
  
  if (typeof safeSetJSON === 'function') safeSetJSON('sapi_levantamientos', levantamientos);
  if (window.supabaseClient && window.pushToSupabase) {
    window.pushToSupabase('levantamientos', lev);
  }
  
  // Reset input fields in the DOM instead of re-rendering the whole modal
  if (select) select.value = '';
  if (cantInput) cantInput.value = '1';
  if (typeof window.initSearchableSelect === 'function') {
    window.initSearchableSelect('det-lev-nueva-ref', 'Buscar refacción...');
  }
  
  window.renderRefaccionesLevantamientoList(id);
};

window.eliminarRefaccionLevantamiento = function(id, index) {
  const lev = levantamientos.find(l => l.id === id);
  if (!lev || !lev.refacciones) return;
  
  lev.refacciones.splice(index, 1);
  if (typeof safeSetJSON === 'function') safeSetJSON('sapi_levantamientos', levantamientos);
  if (window.supabaseClient && window.pushToSupabase) {
    window.pushToSupabase('levantamientos', lev);
  }
  
  // Update refacciones list HTML in DOM instead of re-rendering the whole modal
  window.renderRefaccionesLevantamientoList(id);
};

function actualizarLevantamiento(id, campo, valor) {
  const lev = levantamientos.find(l => l.id === id);
  if (!lev) return;
  
  lev[campo] = valor;
  lev._synced = false;
  if (typeof safeSetJSON === 'function') safeSetJSON('sapi_levantamientos', levantamientos);
  if (window.supabaseClient && window.pushToSupabase) {
    window.pushToSupabase('levantamientos', lev);
  }
  // No re-render here to avoid losing focus/state if they are typing or checking multiple boxes
}

window.actualizarAsignadosLevantamiento = function(id) {
  const checkboxes = Array.from(document.querySelectorAll('.det-lev-asignado-cb:checked'));
  const asignados = checkboxes.map(cb => cb.value).join(', ');
  actualizarLevantamiento(id, 'tecnico_asignado', asignados);
};

async function completarLevantamiento(id) {
  const lev = (typeof levantamientos !== 'undefined' && Array.isArray(levantamientos)) ? levantamientos.find(l => l.id === id) : (window.levantamientos || []).find(l => l.id === id);
  if (!lev) return;
  
  if (!confirm('¿Estás seguro de completar este levantamiento? Se abrirá el formulario para crear un Ticket con la información precargada.')) return;
  
  lev.notas_tecnico = document.getElementById('det-lev-notas').value;
  
  // Read evidences if any
  let filePromises = [];
  const fileInputs = Array.from(document.querySelectorAll('.det-lev-ev-file'));
  
  if (!lev.evidencias) lev.evidencias = {};
  if (!lev.evidencias_base64) lev.evidencias_base64 = {};
  
  // Find the highest existing index to prevent overwriting
  let highestExistingIndex = 0;
  if (lev.evidencias) {
    Object.keys(lev.evidencias).forEach(k => {
      if (k.startsWith('foto_')) {
        const num = parseInt(k.replace('foto_', ''), 10);
        if (!isNaN(num) && num > highestExistingIndex) highestExistingIndex = num;
      }
    });
  }

  let nextIndex = highestExistingIndex + 1;

  fileInputs.forEach(input => {
    if (input.files && input.files.length > 0) {
      const idx = nextIndex++;
      filePromises.push(readFileAsBase64(input.files[0]).then(b64 => { 
        lev.evidencias_base64[`foto_${idx}`] = b64; 
      }));
    }
  });
  
  if (filePromises.length > 0) {
    try {
      await Promise.all(filePromises);
    } catch (e) {
      console.error("Error reading evidence files:", e);
    }
  }
  
  lev._synced = false;
  if (typeof safeSetJSON === 'function') safeSetJSON('sapi_levantamientos', levantamientos);
  if (window.pushToSupabase) {
    await window.pushToSupabase('levantamientos', lev);
  }
  
  window._levantamientoDeOrigen = lev;

  // Mapear refacciones para adaptarlas al formato que espera app.js (agregarFilaRefaccionTicket)
  const refaccionesDb = typeof window.refaccionesDb !== 'undefined' ? window.refaccionesDb : JSON.parse(localStorage.getItem('sapi_refacciones_db') || '[]');
  const refaccionesMapeadas = (lev.refacciones || []).map(r => {
    const dbRef = refaccionesDb.find(x => x.codigo === r.refaccion);
    return {
      marca: dbRef ? dbRef.marca : '',
      nombre: r.descripcion || '',
      codigo: r.refaccion,
      cantidad: r.cantidad || 1
    };
  });

  // Formatear datos para el ticket precargado
  const datosTicket = {
    cliente: lev.cliente,
    sitio: lev.sitio,
    solicitante: lev.solicitante || 'Sistema',
    asunto: 'Visita de Levantamiento - ' + lev.folio,
    descripcion: lev.descripcion,
    notas: 'Notas del técnico:\n' + lev.notas_tecnico,
    prioridad: 'Media',
    area: 'Refacciones',
    categoria: 'Refacción',
    refaccionesSeleccionadas: refaccionesMapeadas
  };

  // Resolver nombre completo de la máquina
  if (lev.maquina) {
    try {
      const maquinas = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
      const m = maquinas.find(x => x.id === lev.maquina || x.serie === lev.maquina || x.idInterno === lev.maquina);
      if (m) {
        const MARCAS_RENDER = {'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA','MTM':'MTM','MCN':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS','CNF':'CONFORMS','TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER','FIO':'FIORI','EVE':'EVERDIGM','POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL','MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG','HYU':'HYUNDAI EVERDIGM','HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'};
        const cleanId = m.idInterno || m.id || '';
        const isUUID = cleanId && cleanId.length > 30 && cleanId.includes('-');
        const idDisplay = (cleanId && !isUUID) ? `[${cleanId}] ` : '';
        const mFullName = MARCAS_RENDER[(m.marca || '').toUpperCase()] || m.marca || '';
        datosTicket.equipo = `${idDisplay}${mFullName} ${m.modelo || ''} (SN: ${m.serie || ''})`.trim();
      }
    } catch (e) {}
  }

  // Cerrar modal actual
  document.getElementById('modal-detalle-levantamiento').remove();

  // Cambiar de vista a tickets
  const navItem = document.querySelector('.nav-item[data-view="tickets"]');
  if (navItem) {
    navItem.click();
  }

  // Abrir modal de ticket precargado
  if (typeof window.abrirTicketPreloaded === 'function') {
    window.abrirTicketPreloaded(datosTicket);
  }
}

async function enviarARevisionLevantamiento(id) {
  const lev = (typeof levantamientos !== 'undefined' && Array.isArray(levantamientos)) ? levantamientos.find(l => l.id === id) : (window.levantamientos || []).find(l => l.id === id);
  if (!lev) return;
  
  if (!confirm('¿Estás seguro de finalizar este levantamiento y enviarlo a revisión? Ya no podrás editarlo.')) return;
  
  lev.notas_tecnico = document.getElementById('det-lev-notas').value;
  lev.estado = 'Realizado';
  lev._synced = false;
  
  // Read evidences if any
  let filePromises = [];
  const fileInputs = Array.from(document.querySelectorAll('.det-lev-ev-file'));
  
  if (!lev.evidencias) lev.evidencias = {};
  if (!lev.evidencias_base64) lev.evidencias_base64 = {};
  
  let highestExistingIndex = 0;
  if (lev.evidencias) {
    Object.keys(lev.evidencias).forEach(k => {
      if (k.startsWith('foto_')) {
        const num = parseInt(k.replace('foto_', ''), 10);
        if (!isNaN(num) && num > highestExistingIndex) highestExistingIndex = num;
      }
    });
  }

  let nextIndex = highestExistingIndex + 1;

  fileInputs.forEach(input => {
    if (input.files && input.files.length > 0) {
      const idx = nextIndex++;
      filePromises.push(readFileAsBase64(input.files[0]).then(b64 => { 
        lev.evidencias_base64[`foto_${idx}`] = b64; 
      }));
    }
  });
  
  if (filePromises.length > 0) {
    try {
      await Promise.all(filePromises);
    } catch (e) {
      console.error("Error reading evidence files:", e);
    }
  }
  
  if (typeof safeSetJSON === 'function') safeSetJSON('sapi_levantamientos', levantamientos);
  if (window.pushToSupabase) {
    await window.pushToSupabase('levantamientos', lev);
  }
  
  document.getElementById('modal-detalle-levantamiento').remove();
  renderLevantamientos();
  
  if (typeof mostrarNotificacion === 'function') {
    const isOfflineLev = (typeof navigator !== 'undefined' && !navigator.onLine) || !window.supabaseClient;
    mostrarNotificacion(
      isOfflineLev
        ? 'Levantamiento guardado localmente (sin conexión). Se subirá al recuperar red.'
        : 'Levantamiento finalizado y enviado a revisión.',
      isOfflineLev ? 'warning' : 'success'
    );
  }
};

// Hook it to window (si existe)
if (typeof window !== 'undefined') {
  window.abrirModalNuevoLevantamiento = window_abrirModalNuevoLevantamiento;
  window.renderLevantamientos = renderLevantamientos;
  window.verDetalleLevantamiento = verDetalleLevantamiento;
  window.completarLevantamiento = typeof completarLevantamiento !== 'undefined' ? completarLevantamiento : window.completarLevantamiento;
  window.guardarNuevoLevantamiento = guardarNuevoLevantamiento;
  window.enviarARevisionLevantamiento = window.enviarARevisionLevantamiento;
  window.syncSearchLevantamientos = syncSearchLevantamientos;
  window.clearSearchLevantamientos = clearSearchLevantamientos;

  // Actualizar badge inmediatamente al cargar el script
  if (typeof document !== 'undefined' && typeof window.actualizarBadgeLevantamientos === 'function') {
    try {
      window.actualizarBadgeLevantamientos();
    } catch (e) {
      console.warn('[Levantamientos] Error al actualizar badge al iniciar:', e);
    }
  }
}

// Exportar como módulo ES
export {
  renderLevantamientos,
  window_abrirModalNuevoLevantamiento as abrirModalNuevoLevantamiento,
  verDetalleLevantamiento,
  guardarNuevoLevantamiento,
  actualizarLevantamiento,
  completarLevantamiento,
  enviarARevisionLevantamiento,
  actualizarBadgeLevantamientos,
  syncSearchLevantamientos,
  clearSearchLevantamientos
};


