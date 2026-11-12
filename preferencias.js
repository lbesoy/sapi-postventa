/**
 * Eurorep SAPI - Módulo de Preferencias, Configuración y Herramientas del Sistema
 * Archivo: src/modules/preferencias.js
 *
 * Contiene:
 * 1. Carga y persistencia de configuración general de la empresa y OneDrive
 * 2. Redimensionamiento dinámico de columnas de tablas (.data-table)
 * 3. Flujo de recuperación y actualización de contraseña (Auth Recovery)
 * 4. Modal de Diagrama de Flujo Interactivo con Zoom y Filtros de Ruta
 */

function safeGetJSON(key, defaultVal) {
  if (typeof window !== 'undefined' && typeof window.safeGetJSON === 'function' && window.safeGetJSON !== safeGetJSON) {
    return window.safeGetJSON(key, defaultVal);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(key);
      return val ? JSON.parse(val) : defaultVal;
    }
    return defaultVal;
  } catch (e) {
    return defaultVal;
  }
}

let currentDiagramZoom = 1;

function safeMostrarNotificacion(msg, tipo) {
  if (typeof mostrarNotificacion === 'function') mostrarNotificacion(msg, tipo);
  else if (typeof window !== 'undefined' && typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(msg, tipo);
}

function getConfigData() {
  if (typeof window !== 'undefined' && window.configData) return window.configData;
  if (typeof configData !== 'undefined') return configData;
  return {};
}

function setConfigData(data) {
  if (typeof window !== 'undefined') window.configData = data;
}

// ─── 1. CONFIGURACIÓN GENERAL & ONEDRIVE ──────────────────────────────────────

function cargarConfig() {
  if (typeof document === 'undefined') return;

  const configData = getConfigData();
  if (configData.empresa && document.getElementById('cfg-empresa')) document.getElementById('cfg-empresa').value = configData.empresa;
  if (configData.rfc && document.getElementById('cfg-rfc')) document.getElementById('cfg-rfc').value = configData.rfc;
  if (configData.tel && document.getElementById('cfg-tel')) document.getElementById('cfg-tel').value = configData.tel;
  if (configData.email && document.getElementById('cfg-email')) document.getElementById('cfg-email').value = configData.email;
  if (configData.direccion && document.getElementById('cfg-direccion')) document.getElementById('cfg-direccion').value = configData.direccion;
  if (configData.queryMaquinaria && document.getElementById('cfg-query-maquinaria')) document.getElementById('cfg-query-maquinaria').value = configData.queryMaquinaria;
  if (configData.querySitios && document.getElementById('cfg-query-sitios')) document.getElementById('cfg-query-sitios').value = configData.querySitios;
  if (configData.queryOrdenes && document.getElementById('cfg-query-ordenes')) document.getElementById('cfg-query-ordenes').value = configData.queryOrdenes;
  if (configData.queryRefacciones && document.getElementById('cfg-query-refacciones')) document.getElementById('cfg-query-refacciones').value = configData.queryRefacciones;

  initTheme();
  const dmToggle = document.getElementById('cfg-darkmode');
  if (dmToggle) {
    dmToggle.checked = !document.body.classList.contains('light-mode');
    if (!dmToggle._hasThemeListener) {
      dmToggle._hasThemeListener = true;
      dmToggle.addEventListener('change', (e) => {
        toggleTheme(e.target.checked);
      });
    }
  }

  // Cargar configuración de OneDrive
  const odClientId = configData.onedriveClientId || 'MOCK';
  const odForceMock = configData.onedriveForceMock !== false;
  const odFolderId = configData.onedriveFolderId || '';
  const odFolderConciliadosId = configData.onedriveFolderConciliadosId || '';
  
  const inputOdClientId = document.getElementById('cfg-onedrive-client-id');
  const inputOdForceMock = document.getElementById('cfg-onedrive-force-mock');
  const inputOdFolderId = document.getElementById('cfg-onedrive-folder-id');
  const inputOdFolderConciliadosId = document.getElementById('cfg-onedrive-folder-conciliados-id');
  
  if (inputOdClientId) inputOdClientId.value = odClientId;
  if (inputOdFolderId) inputOdFolderId.value = odFolderId;
  if (inputOdFolderConciliadosId) inputOdFolderConciliadosId.value = odFolderConciliadosId;
  if (inputOdForceMock) {
    inputOdForceMock.checked = odForceMock;
    setTimeout(() => { toggleOneDriveDemoMode(); }, 0);
  }
  
  if (typeof cargarConfigCotizador === 'function') {
    cargarConfigCotizador();
  }

  try {
    let savedTab = 'empresa';
    if (typeof localStorage !== 'undefined') {
      savedTab = localStorage.getItem('eurorep_active_config_tab') || 'empresa';
    }
    if (typeof cambiarTabConfig === 'function') {
      cambiarTabConfig(savedTab);
    }
  } catch (e) {}

  try {
    let savedPrefTab = 'cuenta';
    if (typeof localStorage !== 'undefined') {
      savedPrefTab = localStorage.getItem('eurorep_active_pref_tab') || 'cuenta';
    }
    if (typeof cambiarTabPreferencias === 'function') {
      cambiarTabPreferencias(savedPrefTab);
    }
  } catch (e) {}

  if (typeof renderIdeasFallas === 'function') {
    renderIdeasFallas();
  } else if (typeof window !== 'undefined' && typeof window.renderIdeasFallas === 'function') {
    window.renderIdeasFallas();
  }
}

function guardarConfig(event) {
  if (typeof document === 'undefined') return;

  const cfg = {
    empresa: document.getElementById('cfg-empresa')?.value.trim() || '',
    rfc: document.getElementById('cfg-rfc')?.value.trim() || '',
    tel: document.getElementById('cfg-tel')?.value.trim() || '',
    email: document.getElementById('cfg-email')?.value.trim() || '',
    direccion: document.getElementById('cfg-direccion')?.value.trim() || '',
    queryClientes: document.getElementById('cfg-query-clientes')?.value.trim() || '',
    queryMaquinaria: document.getElementById('cfg-query-maquinaria')?.value.trim() || '',
    querySitios: document.getElementById('cfg-query-sitios')?.value.trim() || '',
    queryOrdenes: document.getElementById('cfg-query-ordenes')?.value.trim() || '',
    queryRefacciones: document.getElementById('cfg-query-refacciones')?.value.trim() || ''
  };

  const current = getConfigData();
  const updated = Object.assign({}, current, cfg);
  setConfigData(updated);

  localStorage.setItem('eurorep_config', JSON.stringify(updated));
  if (typeof window !== 'undefined' && window.pushToSupabase) window.pushToSupabase('config', updated);

  const btn = event ? event.target : document.getElementById('btn-guardar-config');
  if (btn) {
    const orig = btn.innerHTML;
    btn.innerHTML = '<i data-lucide="check" class="btn-icon"></i> Guardado';
    btn.style.background = 'var(--green)';
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
    setTimeout(() => { btn.innerHTML = orig; btn.style.background = ''; if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons(); }, 2000);
  }
}

function toggleOneDriveDemoMode() {
  if (typeof document === 'undefined') return;

  const checkbox = document.getElementById('cfg-onedrive-force-mock');
  const container = document.getElementById('onedrive-redirect-uri-container');
  const folderContainer = document.getElementById('onedrive-folder-id-container');
  const conciliadosContainer = document.getElementById('onedrive-folder-conciliados-id-container');
  const text = document.getElementById('onedrive-redirect-uri-text');
  
  if (!checkbox) return;
  
  if (checkbox.checked) {
    if (container) container.style.display = 'none';
    if (folderContainer) folderContainer.style.display = 'none';
    if (conciliadosContainer) conciliadosContainer.style.display = 'none';
  } else {
    if (container) container.style.display = 'block';
    if (folderContainer) folderContainer.style.display = 'block';
    if (conciliadosContainer) conciliadosContainer.style.display = 'block';
    if (text && typeof window !== 'undefined') {
      text.textContent = window.location.origin;
    }
  }
}

function guardarOneDriveConfig(event) {
  if (typeof document === 'undefined') return;

  const clientId = document.getElementById('cfg-onedrive-client-id')?.value.trim() || '';
  const forceMock = document.getElementById('cfg-onedrive-force-mock')?.checked || false;
  const folderId = document.getElementById('cfg-onedrive-folder-id')?.value.trim() || '';
  const folderConciliadosId = document.getElementById('cfg-onedrive-folder-conciliados-id')?.value.trim() || '';

  const current = getConfigData();
  current.onedriveClientId = clientId || 'MOCK';
  current.onedriveForceMock = forceMock;
  current.onedriveFolderId = folderId;
  current.onedriveFolderConciliadosId = folderConciliadosId;

  setConfigData(current);
  localStorage.setItem('eurorep_config', JSON.stringify(current));
  if (typeof window !== 'undefined' && window.pushToSupabase) window.pushToSupabase('config', current);

  const btn = event ? event.target : document.getElementById('btn-guardar-onedrive-config');
  if (btn) {
    const orig = btn.innerHTML;
    btn.innerHTML = '<i data-lucide="check" class="btn-icon"></i> Guardado';
    btn.style.background = 'var(--green)';
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
    setTimeout(() => { 
      btn.innerHTML = orig; 
      btn.style.background = ''; 
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons(); 
    }, 2000);
  }
  
  safeMostrarNotificacion('Configuración de OneDrive guardada correctamente.', 'success');
}

// ─── 2. REDIMENSIONAMIENTO DE TABLAS (COLUMN RESIZERS) ───────────────────────

function initTableResizers() {
  if (typeof document === 'undefined') return;

  const tables = document.querySelectorAll('.data-table');
  tables.forEach((table, tableIndex) => {
    const theadRow = table.querySelector('thead tr');
    if (!theadRow) return;

    const storageKey = `table_widths_${tableIndex}`;
    const savedWidths = JSON.parse(localStorage.getItem(storageKey) || '{}');

    Array.from(theadRow.children).forEach((th, thIndex) => {
      if (th.querySelector('.column-resizer')) {
        th.querySelector('.column-resizer').remove();
      }

      th.style.position = 'relative';
      
      if (savedWidths[thIndex]) {
        th.style.width = savedWidths[thIndex];
        th.style.minWidth = savedWidths[thIndex];
      } else {
        const currentWidth = window.getComputedStyle(th).width;
        if (currentWidth && currentWidth !== '0px' && currentWidth !== 'auto') {
          th.style.minWidth = currentWidth;
        }
      }

      const resizer = document.createElement('div');
      resizer.classList.add('column-resizer');
      resizer.style.width = '6px';
      resizer.style.height = '100%';
      resizer.style.position = 'absolute';
      resizer.style.right = '0';
      resizer.style.top = '0';
      resizer.style.cursor = 'col-resize';
      resizer.style.userSelect = 'none';
      resizer.style.zIndex = '1';
      
      resizer.addEventListener('mouseenter', () => resizer.style.borderRight = '2px solid var(--accent)');
      resizer.addEventListener('mouseleave', () => resizer.style.borderRight = 'none');
      
      th.appendChild(resizer);
      
      let startX = 0;
      let startWidth = 0;
      
      const mouseMoveHandler = function(e) {
        const dx = e.clientX - startX;
        const newWidth = `${startWidth + dx}px`;
        th.style.width = newWidth;
        th.style.minWidth = newWidth;
      };
      
      const mouseUpHandler = function() {
        document.removeEventListener('mousemove', mouseMoveHandler);
        document.removeEventListener('mouseup', mouseUpHandler);
        savedWidths[thIndex] = th.style.width;
        localStorage.setItem(storageKey, JSON.stringify(savedWidths));
      };
      
      resizer.addEventListener('mousedown', function(e) {
        startX = e.clientX;
        startWidth = th.offsetWidth;
        document.addEventListener('mousemove', mouseMoveHandler);
        document.addEventListener('mouseup', mouseUpHandler);
        e.stopPropagation();
      });
    });
  });
}

function inicializarTableResizersEvent() {
  setTimeout(initTableResizers, 500);
}

// ─── 3. RECUPERACIÓN DE CONTRASEÑA ───────────────────────────────────────────

function inicializarPasswordRecovery() {
  if (typeof window !== 'undefined' && window.supabaseClient) {
    window.supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        if (typeof document !== 'undefined') {
          const s1 = document.getElementById('login-screen');
          if (s1) s1.style.display = 'flex';
          const s2 = document.getElementById('login-step-form');
          if (s2) s2.style.display = 'none';
          const s3 = document.getElementById('login-step-recovery');
          if (s3) s3.style.display = 'none';
          const s4 = document.getElementById('login-step-crear');
          if (s4) s4.style.display = 'none';
          const s5 = document.getElementById('login-step-update-password');
          if (s5) s5.style.display = 'block';
        }
        safeMostrarNotificacion('Sesión verificada. Ya puedes cambiar tu contraseña.', 'success');
      }
    });
  }
}

function abrirRecuperarPassword(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (typeof document === 'undefined') return;

  const f1 = document.getElementById('login-step-form');
  if (f1) f1.style.display = 'none';
  const f2 = document.getElementById('login-step-recovery');
  if (f2) f2.style.display = 'block';
  const recEmail = document.getElementById('recovery-email');
  const logEmail = document.getElementById('login-email');
  if (recEmail && logEmail) recEmail.value = logEmail.value || '';
}

function volverLoginDesdeRecovery() {
  if (typeof document === 'undefined') return;
  const f1 = document.getElementById('login-step-recovery');
  if (f1) f1.style.display = 'none';
  const f2 = document.getElementById('login-step-form');
  if (f2) f2.style.display = 'block';
  const errEl = document.getElementById('recovery-error');
  if (errEl) errEl.textContent = '';
}

async function enviarRecoveryLink(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (typeof document === 'undefined') return;

  const errEl = document.getElementById('recovery-error');
  let email = document.getElementById('recovery-email')?.value.trim() || '';
  
  if (!email) return;
  
  const partBeforeAt = email.split('@')[0];
  const esTelefono = !email.includes('@') || (email.toLowerCase().endsWith('@eurorep.mx') && /^\d+$/.test(partBeforeAt));
  
  if (esTelefono) {
    const telefonoLimpio = partBeforeAt.replace(/\s+/g, '');
    if (errEl) {
      errEl.innerHTML = `Las cuentas registradas con número celular no pueden recibir correos de recuperación.<br><br>Por favor, contacta al administrador de Eurorep por WhatsApp para restablecer tu contraseña:<br><br><a href="https://wa.me/525512345678?text=Hola,%20necesito%20restablecer%20mi%20contrase%C3%B1a%20para%20la%20cuenta%20de%20tel%C3%A9fono%20${telefonoLimpio}" target="_blank" class="btn-primary" style="display:inline-flex; align-items:center; gap:0.5rem; text-decoration:none; padding:0.5rem 1rem; border-radius:6px; font-weight:600; margin-top:0.5rem; justify-content:center; width:100%; box-sizing:border-box;"><i data-lucide="message-circle" style="width:1.2rem; height:1.2rem; color:#fff;"></i> Solicitar por WhatsApp</a>`;
      errEl.style.color = 'var(--text-primary)';
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
    }
    return;
  }
  
  if (errEl) {
    errEl.textContent = 'Enviando enlace...';
    errEl.style.color = 'var(--text-secondary)';
  }
  
  try {
    if (typeof window !== 'undefined' && window.supabaseClient) {
      const { data, error } = await window.supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname
      });
      
      if (error) {
        if (errEl) {
          errEl.textContent = 'Error: ' + error.message;
          errEl.style.color = 'var(--red)';
        }
      } else {
        if (errEl) {
          errEl.textContent = '¡Enlace enviado! Revisa tu bandeja de entrada o spam. Ya puedes cerrar esta ventana.';
          errEl.style.color = 'var(--green)';
        }
      }
    }
  } catch (error) {
    if (errEl) {
      errEl.textContent = 'Error de red. Intenta de nuevo.';
      errEl.style.color = 'var(--red)';
    }
  }
}

async function guardarNuevaPassword(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (typeof document === 'undefined') return;

  const errEl = document.getElementById('update-pass-error');
  const newPass = document.getElementById('new-password')?.value || '';
  
  if (newPass.length < 6) {
    if (errEl) {
      errEl.textContent = 'La contraseña debe tener al menos 6 caracteres.';
      errEl.style.color = 'var(--red)';
    }
    return;
  }
  
  if (errEl) {
    errEl.textContent = 'Actualizando contraseña...';
    errEl.style.color = 'var(--text-secondary)';
  }
  
  try {
    if (typeof window !== 'undefined' && window.supabaseClient) {
      const { data, error } = await window.supabaseClient.auth.updateUser({
        password: newPass
      });
      
      if (error) {
        if (errEl) {
          errEl.textContent = 'Error al actualizar: ' + error.message;
          errEl.style.color = 'var(--red)';
        }
      } else {
        safeMostrarNotificacion('¡Contraseña actualizada exitosamente!', 'success');
        const s1 = document.getElementById('login-step-update-password');
        if (s1) s1.style.display = 'none';
        const s2 = document.getElementById('login-step-form');
        if (s2) s2.style.display = 'block';
        const pInput = document.getElementById('login-password');
        if (pInput) pInput.value = '';
      }
    }
  } catch (error) {
    if (errEl) {
      errEl.textContent = 'Error de red. Intenta de nuevo.';
      errEl.style.color = 'var(--red)';
    }
  }
}

// ─── 4. DIAGRAMA DE FLUJO INTERACTIVO ────────────────────────────────────────

function abrirModalDiagramaFlujo() {
  if (typeof document === 'undefined') return;

  const modal = document.getElementById('modal-diagrama-flujo-overlay');
  const mainContent = document.getElementById('flowchart-main-content');
  const modalContent = document.getElementById('flowchart-modal-content');
  if (modal && mainContent && modalContent) {
    modalContent.innerHTML = mainContent.innerHTML;
    modal.classList.add('open');
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
  }
}

function cerrarModalDiagramaFlujo(e) {
  if (e && e.target && !e.target.classList.contains('modal-overlay') && !e.target.classList.contains('close-btn') && !e.target.closest('.close-btn')) return;
  if (typeof document === 'undefined') return;

  const modal = document.getElementById('modal-diagrama-flujo-overlay');
  if (modal) modal.classList.remove('open');
}

function zoomDiagramaFlujo(delta) {
  currentDiagramZoom = Math.max(0.6, Math.min(1.8, currentDiagramZoom + delta));
  if (typeof document !== 'undefined') {
    const content = document.getElementById('flowchart-modal-content');
    if (content) {
      content.style.transform = `scale(${currentDiagramZoom})`;
      content.style.transformOrigin = 'top center';
    }
    const label = document.getElementById('diagrama-zoom-label');
    if (label) label.textContent = `${Math.round(currentDiagramZoom * 100)}%`;
  }
  return currentDiagramZoom;
}

function resetZoomDiagramaFlujo() {
  currentDiagramZoom = 1;
  if (typeof document !== 'undefined') {
    const content = document.getElementById('flowchart-modal-content');
    if (content) content.style.transform = 'scale(1)';
    const label = document.getElementById('diagrama-zoom-label');
    if (label) label.textContent = '100%';
  }
  return currentDiagramZoom;
}

function toggleSimbologiaFlujo() {
  if (typeof document === 'undefined') return;
  const legend = document.getElementById('flowchart-legend-box');
  if (legend) {
    legend.style.display = legend.style.display === 'none' ? 'flex' : 'none';
  }
}

function filtrarRutaDiagrama(ruta, btn) {
  if (typeof document === 'undefined') return;

  document.querySelectorAll('.flowchart-filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');

  const container = document.getElementById('flowchart-main-content');
  const modalContainer = document.getElementById('flowchart-modal-content');
  
  [container, modalContainer].forEach(root => {
    if (!root) return;
    const nodes = root.querySelectorAll('.flowchart-card-node, .flow-connector-bridge, .flow-connector-v');
    nodes.forEach(n => {
      n.style.opacity = '1';
      n.style.filter = 'none';
    });

    if (ruta === 'normal') {
      root.querySelectorAll('.step-levantamiento, .step-garantia, .step-subticket').forEach(el => {
        el.style.opacity = '0.25';
        el.style.filter = 'grayscale(80%)';
      });
    } else if (ruta === 'levantamiento') {
      nodes.forEach(el => {
        if (!el.closest('.step-levantamiento') && !el.closest('.step-entrada')) {
          el.style.opacity = '0.25';
          el.style.filter = 'grayscale(80%)';
        }
      });
    } else if (ruta === 'garantia') {
      nodes.forEach(el => {
        if (!el.closest('.step-garantia') && !el.closest('.step-os') && !el.closest('.step-cierre')) {
          el.style.opacity = '0.25';
          el.style.filter = 'grayscale(80%)';
        }
      });
    } else if (ruta === 'subticket') {
      nodes.forEach(el => {
        if (!el.closest('.step-subticket') && !el.closest('.step-cotizacion') && !el.closest('.step-os')) {
          el.style.opacity = '0.25';
          el.style.filter = 'grayscale(80%)';
        }
      });
    }
  });
}

function toggleTheme(forceDark) {
  if (typeof document === 'undefined') return;
  let isLight;
  if (typeof forceDark === 'boolean') {
    isLight = !forceDark;
    if (isLight) {
      document.body.classList.add('light-mode');
      document.documentElement.classList.add('light-mode');
    } else {
      document.body.classList.remove('light-mode');
      document.documentElement.classList.remove('light-mode');
    }
  } else {
    isLight = document.body.classList.toggle('light-mode');
    document.documentElement.classList.toggle('light-mode', isLight);
  }

  try {
    localStorage.setItem('eurorep_darkmode', isLight ? 'false' : 'true');
    localStorage.setItem('theme_mode', isLight ? 'light' : 'dark');
  } catch (e) {}

  if (typeof window !== 'undefined' && typeof window.syncCapacitorStatusBar === 'function') {
    window.syncCapacitorStatusBar(isLight);
  }

  const dmToggle = document.getElementById('cfg-darkmode');
  if (dmToggle) {
    dmToggle.checked = !isLight;
  }

  const topbarBtn = document.getElementById('theme-toggle-btn');
  if (topbarBtn) {
    topbarBtn.innerHTML = '<i data-lucide="' + (isLight ? 'moon' : 'sun') + '" id="theme-toggle-icon" style="width:16px;height:16px;"></i>';
  }
  const clienteIcon = document.getElementById('theme-icon');
  if (clienteIcon && clienteIcon.parentElement) {
    clienteIcon.parentElement.innerHTML = '<i data-lucide="' + (isLight ? 'moon' : 'sun') + '" id="theme-icon"></i>';
  }

  if (typeof window !== 'undefined' && typeof window.safeCreateIcons === 'function') {
    window.safeCreateIcons();
  } else if (typeof lucide !== 'undefined' && lucide.createIcons) {
    try { lucide.createIcons(); } catch (e) {}
  }
  return !isLight;
}

function initTheme() {
  if (typeof document === 'undefined') return;
  let isDark = true;
  try {
    isDark = localStorage.getItem('eurorep_darkmode') !== 'false' && localStorage.getItem('theme_mode') !== 'light';
  } catch (e) {}
  if (!isDark) {
    document.body.classList.add('light-mode');
    document.documentElement.classList.add('light-mode');
  } else {
    document.body.classList.remove('light-mode');
    document.documentElement.classList.remove('light-mode');
  }
  const isLight = document.body.classList.contains('light-mode');
  if (typeof window !== 'undefined' && typeof window.syncCapacitorStatusBar === 'function') {
    window.syncCapacitorStatusBar(isLight);
  }
  const dmToggle = document.getElementById('cfg-darkmode');
  if (dmToggle) dmToggle.checked = !isLight;
  const topbarBtn = document.getElementById('theme-toggle-btn');
  if (topbarBtn) {
    topbarBtn.innerHTML = '<i data-lucide="' + (isLight ? 'moon' : 'sun') + '" id="theme-toggle-icon" style="width:16px;height:16px;"></i>';
  }
  if (typeof window !== 'undefined' && typeof window.safeCreateIcons === 'function') {
    window.safeCreateIcons();
  } else if (typeof lucide !== 'undefined' && lucide.createIcons) {
    try { lucide.createIcons(); } catch (e) {}
  }
}

// ─── 4.5. NAVEGACIÓN POR PESTAÑAS EN CONFIGURACIÓN ───────────────────────────

function cambiarTabConfig(tabId) {
  if (typeof document === 'undefined') return;
  const validTabs = ['empresa', 'cotizador', 'usuarios', 'permisos', 'integraciones'];
  if (!validTabs.includes(tabId)) tabId = 'empresa';

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('eurorep_active_config_tab', tabId);
    }
  } catch (e) {}

  validTabs.forEach(function(t) {
    const btn = document.getElementById('btn-cfg-tab-' + t);
    const panel = document.getElementById('cfg-panel-' + t);
    if (btn) {
      if (t === tabId) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    }
    if (panel) {
      panel.style.display = (t === tabId) ? 'block' : 'none';
      if (t === tabId) {
        panel.classList.add('active');
      } else {
        panel.classList.remove('active');
      }
    }
  });

  if (typeof window !== 'undefined' && window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }

  // Refrescar contenido dinámico según la pestaña activa
  try {
    if (tabId === 'usuarios') {
      if (typeof renderUsuariosList === 'function') renderUsuariosList();
      else if (typeof window !== 'undefined' && typeof window.renderUsuariosList === 'function') window.renderUsuariosList();
    } else if (tabId === 'permisos') {
      if (typeof renderPermisosRoles === 'function') renderPermisosRoles();
      else if (typeof window !== 'undefined' && typeof window.renderPermisosRoles === 'function') window.renderPermisosRoles();
    } else if (tabId === 'integraciones') {
      if (typeof cargarListaQueriesSAP === 'function') cargarListaQueriesSAP();
      else if (typeof window !== 'undefined' && typeof window.cargarListaQueriesSAP === 'function') window.cargarListaQueriesSAP();
    } else if (tabId === 'cotizador') {
      if (typeof cargarConfigCotizador === 'function') cargarConfigCotizador();
      else if (typeof window !== 'undefined' && typeof window.cargarConfigCotizador === 'function') window.cargarConfigCotizador();
    } else if (tabId === 'empresa') {
      if (typeof poblarSelectoresQueries === 'function') poblarSelectoresQueries();
      else if (typeof window !== 'undefined' && typeof window.poblarSelectoresQueries === 'function') window.poblarSelectoresQueries();
    }
  } catch (err) {
    console.warn('[Config] Error al refrescar datos del panel:', err);
  }
}

// ─── 4.6. NAVEGACIÓN POR PESTAÑAS EN PREFERENCIAS ────────────────────────────

function renderPerfilUsuarioPreferencias() {
  if (typeof document === 'undefined') return;
  const session = (typeof currentSession !== 'undefined' ? currentSession : (typeof window !== 'undefined' ? window.currentSession : null)) || {};
  const userList = (typeof usuarios !== 'undefined' ? usuarios : (typeof window !== 'undefined' ? window.usuarios : null)) || [];
  const currentUser = userList.find(u => u && u.id === session.userId);

  const nombre = currentUser ? currentUser.nombre : (session.nombre || (typeof window.getCurrentUserDisplayName === 'function' ? window.getCurrentUserDisplayName() : 'Usuario'));
  const email = (currentUser && currentUser.email) || session.email || session.userEmail || 'usuario@eurorep.mx';
  const rol = (currentUser && currentUser.rol) || session.viewMode || session.rol || 'superadmin';

  const elNombre = document.getElementById('pref-profile-name');
  if (elNombre) elNombre.textContent = nombre;

  const elEmail = document.getElementById('pref-profile-email');
  if (elEmail) elEmail.textContent = email;

  const elRol = document.getElementById('pref-profile-role');
  if (elRol) {
    const rolesMap = {
      superadmin: 'Super Administrador',
      admin: 'Administrador',
      supervisor: 'Supervisor',
      tecnico: 'Técnico de Campo',
      cliente: 'Cliente'
    };
    elRol.textContent = rolesMap[rol] || rol;
  }

  const elAvatar = document.getElementById('pref-profile-avatar-initials');
  if (elAvatar) {
    const inicial = (String(nombre).trim()[0] || 'U').toUpperCase();
    elAvatar.textContent = inicial;
  }
}

function cambiarTabPreferencias(tabId) {
  if (typeof document === 'undefined') return;
  const validTabs = ['cuenta', 'manuales', 'ideas', 'herramientas'];
  if (!validTabs.includes(tabId)) tabId = 'cuenta';

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('eurorep_active_pref_tab', tabId);
    }
  } catch (e) {}

  validTabs.forEach(function(t) {
    const btn = document.getElementById('btn-pref-tab-' + t);
    const panel = document.getElementById('pref-panel-' + t);
    if (btn) {
      if (t === tabId) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    }
    if (panel) {
      panel.style.display = (t === tabId) ? 'block' : 'none';
      if (t === tabId) {
        panel.classList.add('active');
      } else {
        panel.classList.remove('active');
      }
    }
  });

  if (typeof window !== 'undefined' && window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }

  // Refrescar contenido dinámico según la pestaña activa
  try {
    if (tabId === 'manuales') {
      if (typeof window.renderManualesPorRol === 'function') window.renderManualesPorRol();
    } else if (tabId === 'ideas') {
      if (typeof renderIdeasFallas === 'function') renderIdeasFallas();
      else if (typeof window !== 'undefined' && typeof window.renderIdeasFallas === 'function') window.renderIdeasFallas();
    } else if (tabId === 'herramientas') {
      if (typeof actualizarBadgeDepuradorOrdenes === 'function') actualizarBadgeDepuradorOrdenes();
      else if (typeof window !== 'undefined' && typeof window.actualizarBadgeDepuradorOrdenes === 'function') window.actualizarBadgeDepuradorOrdenes();
    } else if (tabId === 'cuenta') {
      renderPerfilUsuarioPreferencias();
      if (typeof renderServiciosProgramadosTecnico === 'function') renderServiciosProgramadosTecnico();
      else if (typeof window !== 'undefined' && typeof window.renderServiciosProgramadosTecnico === 'function') window.renderServiciosProgramadosTecnico();
    }
  } catch (err) {
    console.warn('[Preferencias] Error al refrescar datos del panel:', err);
  }
}

// ─── 5. CATÁLOGO DEL COTIZADOR INTERNO ────────────────────────────────────────

function cambiarSubTabCotizador(tabId) {
  if (typeof document === 'undefined') return;
  const tabs = ['todos', 'viaticos', 'cuadrillas', 'hospedaje', 'descuentos'];
  if (!tabs.includes(tabId)) tabId = 'todos';
  tabs.forEach(t => {
    const btn = document.getElementById(`tab-cot-${t}-btn`);
    if (btn) {
      if (t === tabId) {
        btn.classList.add('active');
        btn.style.borderBottom = '3px solid #8b5cf6';
        btn.style.color = '#8b5cf6';
        btn.style.fontWeight = '700';
      } else {
        btn.classList.remove('active');
        btn.style.borderBottom = '3px solid transparent';
        btn.style.color = 'var(--text-secondary)';
        btn.style.fontWeight = '600';
      }
    }
  });
  const contentTabs = ['viaticos', 'cuadrillas', 'hospedaje', 'descuentos'];
  contentTabs.forEach(t => {
    const content = document.getElementById(`cot-subtab-${t}`);
    if (content) {
      content.style.display = (tabId === 'todos' || tabId === t) ? 'block' : 'none';
    }
  });
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    try { lucide.createIcons(); } catch (e) {}
  }
}

function obtenerConfigCotizador() {
  let cfg = null;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('eurorep_cotizador_config');
      if (raw) cfg = JSON.parse(raw);
    }
  } catch (e) {}

  if (!cfg) {
    const current = getConfigData();
    if (current && current.cotizador) cfg = current.cotizador;
  }

  if (!cfg && typeof window !== 'undefined' && typeof window.obtenerConfigCotizadorActual === 'function') {
    cfg = window.obtenerConfigCotizadorActual();
  }

  const def = (typeof window !== 'undefined' && window.COTIZADOR_DEFAULT_CONFIG) ? window.COTIZADOR_DEFAULT_CONFIG : {
    parametros: { cuotaAlimentos: 550, cuotaNocheFuera: 300, factorKm: 11, rendimientoKml: 9, precioCombustible: 30 },
    descuentos: {
      'Externo': { mo: 0, viaticos: 0, label: 'Externo' },
      'Externo AAA': { mo: 10, viaticos: 5, label: 'Externo AAA' },
      'Socio': { mo: 25, viaticos: 10, label: 'Socio' },
      'Interno': { mo: 35, viaticos: 15, label: 'Interno' }
    },
    tarifasCuadrilla: {
      1: { titulo: '1 Ingeniero', externo: 3690.20, euro: 2398.63, socio: 2767.65 },
      2: { titulo: 'Ingeniero + Auxiliar', externo: 6642.35, euro: 4317.53, socio: 4981.76 },
      3: { titulo: 'Ingeniero + 2 Auxiliares', externo: 9594.52, euro: 6236.44, socio: 7195.89 },
      4: { titulo: 'Ingeniero + 3 Auxiliares', externo: 12546.68, euro: 8155.34, socio: 9410.01 },
      5: { titulo: 'Ingeniero + 4 Auxiliares', externo: 15498.84, euro: 10074.25, socio: 11624.13 },
      6: { titulo: 'Ingeniero + 5 Auxiliares', externo: 18451.00, euro: 11993.15, socio: 13838.25 }
    },
    tarifasHospedaje: { 1: 1000, 2: 1500, 3: 2500, 4: 3000, 5: 4000, 6: 4500 }
  };

  return Object.assign({}, def, cfg || {});
}

function cargarConfigCotizador() {
  if (typeof document === 'undefined') return;

  const c = obtenerConfigCotizador();
  const params = c.parametros || {};
  const desc = c.descuentos || {};
  const cuad = c.tarifasCuadrilla || {};
  const hosp = c.tarifasHospedaje || {};

  // Llenar Viáticos
  const elAlim = document.getElementById('cfg-cot-cuota-alimentos');
  if (elAlim) elAlim.value = params.cuotaAlimentos !== undefined ? params.cuotaAlimentos : 550;
  const elFuera = document.getElementById('cfg-cot-cuota-noche-fuera');
  if (elFuera) elFuera.value = params.cuotaNocheFuera !== undefined ? params.cuotaNocheFuera : 300;
  const elKm = document.getElementById('cfg-cot-factor-km');
  if (elKm) elKm.value = params.factorKm !== undefined ? params.factorKm : 11;
  const elKml = document.getElementById('cfg-cot-rendimiento-kml');
  if (elKml) elKml.value = params.rendimientoKml !== undefined ? params.rendimientoKml : 9;
  const elGas = document.getElementById('cfg-cot-precio-combustible');
  if (elGas) elGas.value = params.precioCombustible !== undefined ? params.precioCombustible : 30;

  // Llenar Cuadrillas (1 a 6)
  for (let n = 1; n <= 6; n++) {
    const item = cuad[n] || {};
    const elTit = document.getElementById(`cfg-cot-cuadrilla-titulo-${n}`);
    if (elTit) elTit.value = item.titulo || '';
    const elExt = document.getElementById(`cfg-cot-cuadrilla-ext-${n}`);
    if (elExt) elExt.value = item.externo !== undefined ? item.externo : '';
    const elEuro = document.getElementById(`cfg-cot-cuadrilla-euro-${n}`);
    if (elEuro) elEuro.value = item.euro !== undefined ? item.euro : '';
    const elSocio = document.getElementById(`cfg-cot-cuadrilla-socio-${n}`);
    if (elSocio) elSocio.value = item.socio !== undefined ? item.socio : '';
  }

  // Llenar Hospedaje (1 a 6)
  for (let n = 1; n <= 6; n++) {
    const elHosp = document.getElementById(`cfg-cot-hosp-${n}`);
    if (elHosp) elHosp.value = hosp[n] !== undefined ? hosp[n] : '';
  }

  // Llenar Descuentos
  const dExt = desc['Externo'] || { mo: 0, viaticos: 0 };
  const dAAA = desc['Externo AAA'] || { mo: 10, viaticos: 5 };
  const dSocio = desc['Socio'] || { mo: 25, viaticos: 10 };
  const dInt = desc['Interno'] || { mo: 35, viaticos: 15 };

  const elExtMo = document.getElementById('cfg-cot-desc-ext-mo');
  if (elExtMo) elExtMo.value = dExt.mo !== undefined ? dExt.mo : 0;
  const elExtVi = document.getElementById('cfg-cot-desc-ext-viaticos');
  if (elExtVi) elExtVi.value = dExt.viaticos !== undefined ? dExt.viaticos : 0;

  const elAaaMo = document.getElementById('cfg-cot-desc-aaa-mo');
  if (elAaaMo) elAaaMo.value = dAAA.mo !== undefined ? dAAA.mo : 10;
  const elAaaVi = document.getElementById('cfg-cot-desc-aaa-viaticos');
  if (elAaaVi) elAaaVi.value = dAAA.viaticos !== undefined ? dAAA.viaticos : 5;

  const elSocMo = document.getElementById('cfg-cot-desc-socio-mo');
  if (elSocMo) elSocMo.value = dSocio.mo !== undefined ? dSocio.mo : 25;
  const elSocVi = document.getElementById('cfg-cot-desc-socio-viaticos');
  if (elSocVi) elSocVi.value = dSocio.viaticos !== undefined ? dSocio.viaticos : 10;

  const elIntMo = document.getElementById('cfg-cot-desc-interno-mo');
  if (elIntMo) elIntMo.value = dInt.mo !== undefined ? dInt.mo : 35;
  const elIntVi = document.getElementById('cfg-cot-desc-interno-viaticos');
  if (elIntVi) elIntVi.value = dInt.viaticos !== undefined ? dInt.viaticos : 15;
}

function guardarConfigCotizador(event) {
  if (typeof document === 'undefined') return;

  const nuevaConfig = {
    parametros: {
      cuotaAlimentos: parseFloat(document.getElementById('cfg-cot-cuota-alimentos')?.value) || 550,
      cuotaNocheFuera: parseFloat(document.getElementById('cfg-cot-cuota-noche-fuera')?.value) || 300,
      factorKm: parseFloat(document.getElementById('cfg-cot-factor-km')?.value) || 11,
      rendimientoKml: parseFloat(document.getElementById('cfg-cot-rendimiento-kml')?.value) || 9,
      precioCombustible: parseFloat(document.getElementById('cfg-cot-precio-combustible')?.value) || 30
    },
    tarifasCuadrilla: {},
    tarifasHospedaje: {},
    descuentos: {
      'Externo': {
        mo: parseFloat(document.getElementById('cfg-cot-desc-ext-mo')?.value) || 0,
        viaticos: parseFloat(document.getElementById('cfg-cot-desc-ext-viaticos')?.value) || 0,
        label: 'Externo'
      },
      'Externo AAA': {
        mo: parseFloat(document.getElementById('cfg-cot-desc-aaa-mo')?.value) || 0,
        viaticos: parseFloat(document.getElementById('cfg-cot-desc-aaa-viaticos')?.value) || 0,
        label: 'Externo AAA'
      },
      'Socio': {
        mo: parseFloat(document.getElementById('cfg-cot-desc-socio-mo')?.value) || 0,
        viaticos: parseFloat(document.getElementById('cfg-cot-desc-socio-viaticos')?.value) || 0,
        label: 'Socio'
      },
      'Interno': {
        mo: parseFloat(document.getElementById('cfg-cot-desc-interno-mo')?.value) || 0,
        viaticos: parseFloat(document.getElementById('cfg-cot-desc-interno-viaticos')?.value) || 0,
        label: 'Interno'
      }
    }
  };

  // Cuadrillas
  for (let n = 1; n <= 6; n++) {
    nuevaConfig.tarifasCuadrilla[n] = {
      titulo: document.getElementById(`cfg-cot-cuadrilla-titulo-${n}`)?.value.trim() || `${n} Técnicos`,
      externo: parseFloat(document.getElementById(`cfg-cot-cuadrilla-ext-${n}`)?.value) || 0,
      euro: parseFloat(document.getElementById(`cfg-cot-cuadrilla-euro-${n}`)?.value) || 0,
      socio: parseFloat(document.getElementById(`cfg-cot-cuadrilla-socio-${n}`)?.value) || 0
    };
  }

  // Hospedaje
  for (let n = 1; n <= 6; n++) {
    nuevaConfig.tarifasHospedaje[n] = parseFloat(document.getElementById(`cfg-cot-hosp-${n}`)?.value) || 0;
  }

  // 1. Guardar en localStorage
  try {
    localStorage.setItem('eurorep_cotizador_config', JSON.stringify(nuevaConfig));
    const current = getConfigData();
    current.cotizador = nuevaConfig;
    setConfigData(current);
    localStorage.setItem('eurorep_config', JSON.stringify(current));
  } catch (e) {
    console.warn('[Cotizador] Error guardando en localStorage:', e);
  }

  // 2. Aplicar de inmediato a tickets_detalle en caliente
  if (typeof window !== 'undefined' && typeof window.aplicarConfigCotizador === 'function') {
    window.aplicarConfigCotizador(nuevaConfig);
  }

  // 3. Sincronizar en Supabase (mapeo directo a config con id: 'cotizador' y dentro de main.data.cotizador)
  if (typeof window !== 'undefined' && typeof window.pushToSupabase === 'function') {
    try {
      window.pushToSupabase('config', { id: 'cotizador', data: nuevaConfig });
      window.pushToSupabase('config', getConfigData());
    } catch (errSync) {
      console.warn('[Cotizador] Error enviando a Supabase:', errSync);
    }
  }

  // 4. Feedback visual y badge de sincronización
  safeMostrarNotificacion('Catálogo del Cotizador guardado y sincronizado con Supabase.', 'success');

  const badgeSync = document.getElementById('badge-cotizador-sync-status');
  if (badgeSync) {
    badgeSync.innerHTML = '<i data-lucide="cloud-check" style="width: 12px; height: 12px;"></i> Sincronizado en Supabase (' + new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) + ')';
    badgeSync.style.color = '#16a34a';
    badgeSync.style.background = 'rgba(34, 197, 94, 0.15)';
    badgeSync.style.borderColor = 'rgba(34, 197, 94, 0.4)';
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons({ root: badgeSync });
  }

  const btn = event ? (event.currentTarget || event.target) : document.getElementById('btn-guardar-cotizador-cfg');
  if (btn) {
    const origHtml = btn.innerHTML;
    btn.innerHTML = '<i data-lucide="check" class="btn-icon"></i> Guardado';
    btn.style.background = 'var(--green)';
    btn.style.borderColor = 'var(--green)';
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
    setTimeout(() => {
      btn.innerHTML = origHtml;
      btn.style.background = '#8b5cf6';
      btn.style.borderColor = '#8b5cf6';
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
    }, 2000);
  }
}

function restablecerConfigCotizador() {
  const def = (typeof window !== 'undefined' && window.COTIZADOR_DEFAULT_CONFIG) ? window.COTIZADOR_DEFAULT_CONFIG : {
    parametros: { cuotaAlimentos: 550, cuotaNocheFuera: 300, factorKm: 11, rendimientoKml: 9, precioCombustible: 30 },
    descuentos: {
      'Externo': { mo: 0, viaticos: 0, label: 'Externo' },
      'Externo AAA': { mo: 10, viaticos: 5, label: 'Externo AAA' },
      'Socio': { mo: 25, viaticos: 10, label: 'Socio' },
      'Interno': { mo: 35, viaticos: 15, label: 'Interno' }
    },
    tarifasCuadrilla: {
      1: { titulo: '1 Ingeniero', externo: 3690.20, euro: 2398.63, socio: 2767.65 },
      2: { titulo: 'Ingeniero + Auxiliar', externo: 6642.35, euro: 4317.53, socio: 4981.76 },
      3: { titulo: 'Ingeniero + 2 Auxiliares', externo: 9594.52, euro: 6236.44, socio: 7195.89 },
      4: { titulo: 'Ingeniero + 3 Auxiliares', externo: 12546.68, euro: 8155.34, socio: 9410.01 },
      5: { titulo: 'Ingeniero + 4 Auxiliares', externo: 15498.84, euro: 10074.25, socio: 11624.13 },
      6: { titulo: 'Ingeniero + 5 Auxiliares', externo: 18451.00, euro: 11993.15, socio: 13838.25 }
    },
    tarifasHospedaje: { 1: 1000, 2: 1500, 3: 2500, 4: 3000, 5: 4000, 6: 4500 }
  };

  if (typeof confirm === 'function' && !confirm('¿Estás seguro de restablecer todos los valores del cotizador a los originales de fábrica?')) {
    return;
  }

  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem('eurorep_cotizador_config');
    const current = getConfigData();
    delete current.cotizador;
    setConfigData(current);
    if (typeof localStorage !== 'undefined') localStorage.setItem('eurorep_config', JSON.stringify(current));
  } catch (e) {}

  if (typeof window !== 'undefined' && typeof window.aplicarConfigCotizador === 'function') {
    window.aplicarConfigCotizador(def);
  }

  cargarConfigCotizador();

  if (typeof window !== 'undefined' && typeof window.pushToSupabase === 'function') {
    window.pushToSupabase('config', getConfigData());
  }

  safeMostrarNotificacion('Se restablecieron los valores de fábrica del cotizador.', 'info');
}

// Interoperabilidad en navegador clásico
if (typeof window !== 'undefined') {
  window.cargarConfig = cargarConfig;
  window.guardarConfig = guardarConfig;
  window.toggleTheme = toggleTheme;
  window.initTheme = initTheme;
  window.toggleOneDriveDemoMode = toggleOneDriveDemoMode;
  window.guardarOneDriveConfig = guardarOneDriveConfig;
  window.initTableResizers = initTableResizers;
  window.inicializarTableResizersEvent = inicializarTableResizersEvent;
  window.inicializarPasswordRecovery = inicializarPasswordRecovery;
  window.abrirRecuperarPassword = abrirRecuperarPassword;
  window.volverLoginDesdeRecovery = volverLoginDesdeRecovery;
  window.enviarRecoveryLink = enviarRecoveryLink;
  window.guardarNuevaPassword = guardarNuevaPassword;
  window.abrirModalDiagramaFlujo = abrirModalDiagramaFlujo;
  window.cerrarModalDiagramaFlujo = cerrarModalDiagramaFlujo;
  window.zoomDiagramaFlujo = zoomDiagramaFlujo;
  window.resetZoomDiagramaFlujo = resetZoomDiagramaFlujo;
  window.toggleSimbologiaFlujo = toggleSimbologiaFlujo;
  window.filtrarRutaDiagrama = filtrarRutaDiagrama;
  window.cambiarTabConfig = cambiarTabConfig;
  window.cambiarTabPreferencias = cambiarTabPreferencias;
  window.renderPerfilUsuarioPreferencias = renderPerfilUsuarioPreferencias;
  window.cambiarSubTabCotizador = cambiarSubTabCotizador;
  window.cargarConfigCotizador = cargarConfigCotizador;
  window.guardarConfigCotizador = guardarConfigCotizador;
  window.restablecerConfigCotizador = restablecerConfigCotizador;
  window.obtenerConfigCotizador = obtenerConfigCotizador;
}

if (typeof window !== 'undefined') {
  initTheme();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cargarConfig,
    guardarConfig,
    cambiarTabConfig,
    cambiarTabPreferencias,
    renderPerfilUsuarioPreferencias,
    toggleTheme,
    initTheme,
    toggleOneDriveDemoMode,
    guardarOneDriveConfig,
    initTableResizers,
    inicializarTableResizersEvent,
    inicializarPasswordRecovery,
    abrirRecuperarPassword,
    volverLoginDesdeRecovery,
    enviarRecoveryLink,
    guardarNuevaPassword,
    abrirModalDiagramaFlujo,
    cerrarModalDiagramaFlujo,
    zoomDiagramaFlujo,
    resetZoomDiagramaFlujo,
    toggleSimbologiaFlujo,
    filtrarRutaDiagrama,
    cambiarSubTabCotizador,
    cargarConfigCotizador,
    guardarConfigCotizador,
    restablecerConfigCotizador,
    obtenerConfigCotizador
  };
}
