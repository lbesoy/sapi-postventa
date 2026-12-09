/**
 * Módulo de Detalle, Comentarios y Adjuntos de Tickets - Eurorep / SAPI
 * Diseñado como módulo ES con retrocompatibilidad global hacia window.
 */

import { normStr, formatFechaHoraAmigable, escapeHTML, esUsuarioSuperadmin } from "../utils.js";

function safeEsUsuarioSuperadmin() {
  if (typeof esUsuarioSuperadmin === 'function') return esUsuarioSuperadmin();
  if (typeof window !== 'undefined' && typeof window.esUsuarioSuperadmin === 'function') return window.esUsuarioSuperadmin();
  let sess = null;
  if (typeof currentSession !== 'undefined' && currentSession) sess = currentSession;
  else if (typeof window !== 'undefined' && window.currentSession) sess = window.currentSession;
  else if (typeof safeGetJSON === 'function') sess = safeGetJSON('eurorep_session', null);
  else if (typeof localStorage !== 'undefined') {
    try { sess = JSON.parse(localStorage.getItem('eurorep_session') || 'null'); } catch (e) {}
  }
  if (!sess) return false;
  const viewMode = String(sess.viewMode || '').toLowerCase().trim();
  const realRol = String(sess.realRol || '').toLowerCase().trim();
  const userId = String(sess.userId || '').toLowerCase().trim();
  if (viewMode !== 'superadmin') return false;
  const usersList = (typeof window !== 'undefined' && Array.isArray(window.usuarios))
    ? window.usuarios
    : ((typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : (typeof safeGetJSON === 'function' ? safeGetJSON('eurorep_usuarios', []) : []));
  if (Array.isArray(usersList) && userId) {
    const userInDb = usersList.find(u => u && u.id === userId);
    if (userInDb && userInDb.rol) {
      const dbRol = String(userInDb.rol).toLowerCase().trim();
      if (dbRol !== 'superadmin') return false;
    }
  }
  if (['admin', 'supervisor', 'tecnico', 'empresa', 'cliente', 'cliente-consultor', 'consulta'].includes(realRol)) {
    return false;
  }
  return (viewMode === 'superadmin' && (realRol === 'superadmin' || userId === 'superadmin' || !realRol));
}


function safeNorm(s) {
  if (!s) return "";
  if (typeof normStr === "function") return normStr(s);
  if (typeof window !== "undefined" && typeof window.normStr === "function") return window.normStr(s);
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function safeFormatFechaHoraAmigable(dateStr) {
  if (typeof formatFechaHoraAmigable === "function") return formatFechaHoraAmigable(dateStr);
  if (typeof window !== "undefined" && typeof window.formatFechaHoraAmigable === "function") return window.formatFechaHoraAmigable(dateStr);
  return String(dateStr || "");
}

function safeEscapeHTML(str) {
  if (typeof escapeHTML === "function") return escapeHTML(str);
  if (typeof window !== "undefined" && typeof window.escapeHTML === "function") return window.escapeHTML(str);
  return String(str || "").replace(/[&<>'"]/g, tag => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[tag] || tag));
}

// Resiliencia para variables maestras de memoria
if (typeof window !== "undefined") {
  if (typeof window.tickets === "undefined") window.tickets = [];
  if (typeof window.ordenes === "undefined") window.ordenes = [];
  if (typeof window.usuarios === "undefined") window.usuarios = [];
  if (typeof window.maquinaria === "undefined") window.maquinaria = [];
  if (typeof window.clientes === "undefined") window.clientes = [];
  if (typeof window.currentSession === "undefined") window.currentSession = { userId: "", viewMode: "consulta" };
}

// ===== COMENTARIOS INTERNOS Y EXTERNOS HELPER FUNCTIONS =====
function renderComentariosInternosHtml(t) {
  const isClientView = ['empresa', 'cliente', 'cliente-consultor'].includes(window.currentSession?.viewMode);
  
  const currentUser = usuarios.find(u => u && u.id === window.currentSession?.userId);
  const currentUserName = currentUser ? currentUser.nombre : '';

  // 1. Renderizar lista de comentarios internos (para staff)
  let listInternosHtml = '';
  if (!isClientView) {
    listInternosHtml = (t.comentariosInternos && t.comentariosInternos.length > 0)
      ? t.comentariosInternos.map(c => {
          const isMe = c.usuario === currentUserName;
          const alignStyle = isMe
            ? 'align-self: flex-end; background: rgba(232, 130, 12, 0.08); border-left: 3px solid var(--accent);'
            : 'align-self: flex-start; background: var(--bg-card); border-left: 3px solid var(--border);';
          
          const lectores = Array.isArray(c.leidoPor)
            ? c.leidoPor.map(l => {
                if (typeof l === 'string') return l;
                if (l && l.usuario) {
                  const fStr = l.fecha ? formatFechaHoraAmigable(l.fecha) : '';
                  return fStr ? `${l.usuario} (${fStr})` : l.usuario;
                }
                return null;
              }).filter(Boolean)
            : [];
          
          const otrosLectores = lectores.filter(l => !l.startsWith(c.usuario));
          let leidoHtml = '';
          if (otrosLectores.length > 0) {
            leidoHtml = `
              <div style="margin-top: 0.35rem; display: flex; align-items: center; gap: 0.3rem; font-size: 0.68rem; color: #10b981; font-weight: 500;">
                <i data-lucide="check-check" style="width: 12px; height: 12px; color: #10b981; flex-shrink:0;"></i>
                <span>Leído por: <strong style="color: var(--text-primary);">${otrosLectores.join(', ')}</strong></span>
              </div>
            `;
          } else {
            leidoHtml = `
              <div style="margin-top: 0.35rem; display: flex; align-items: center; gap: 0.3rem; font-size: 0.68rem; color: var(--text-muted); opacity: 0.7;">
                <i data-lucide="check" style="width: 12px; height: 12px; flex-shrink:0;"></i>
                <span>No leído aún por otros</span>
              </div>
            `;
          }

          return `
            <div style="max-width: 85%; padding: 0.6rem 0.8rem; border-radius: 8px; box-shadow: var(--shadow-sm); ${alignStyle}">
              <div style="display: flex; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; align-items: center;">
                <span style="font-weight: 700; font-size: 0.75rem; color: ${isMe ? 'var(--accent)' : 'var(--text-primary)'};">${c.usuario}</span>
                <span style="font-size: 0.65rem; color: var(--text-muted); font-family: monospace;">${formatFechaHoraAmigable(c.fecha)}</span>
              </div>
              <div style="font-size: 0.85rem; white-space: pre-wrap; color: var(--text-primary); line-height: 1.35; font-family: inherit;">${c.texto}</div>
              ${leidoHtml}
            </div>
          `;
        }).join('')
      : `<div style="text-align: center; color: var(--text-muted); font-style: italic; font-size: 0.8rem; padding: 1.5rem 0;">No hay comentarios de seguimiento registrados en este ticket.</div>`;
  }

  // 2. Renderizar lista de comentarios externos (clientes)
  const listClientesHtml = (t.comentariosClientes && t.comentariosClientes.length > 0)
    ? t.comentariosClientes.map(c => {
        const isMe = c.usuario === currentUserName || c.usuario === 'Soporte' || c.usuario === 'EuroRep';
        const alignStyle = isMe
          ? 'align-self: flex-end; background: rgba(232, 130, 12, 0.08); border-left: 3px solid var(--accent);'
          : 'align-self: flex-start; background: var(--bg-card); border-left: 3px solid var(--border);';
        
        return `
          <div style="max-width: 85%; padding: 0.6rem 0.8rem; border-radius: 8px; box-shadow: var(--shadow-sm); ${alignStyle}">
            <div style="display: flex; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; align-items: center;">
              <span style="font-weight: 700; font-size: 0.75rem; color: ${isMe ? 'var(--accent)' : 'var(--text-primary)'};">${c.usuario}</span>
              <span style="font-size: 0.65rem; color: var(--text-muted); font-family: monospace;">${formatFechaHoraAmigable(c.fecha)}</span>
            </div>
            <div style="font-size: 0.85rem; white-space: pre-wrap; color: var(--text-primary); line-height: 1.35; font-family: inherit;">${c.texto}</div>
          </div>
        `;
      }).join('')
    : `<div style="text-align: center; color: var(--text-muted); font-style: italic; font-size: 0.8rem; padding: 1.5rem 0;">No hay comentarios de cliente registrados en este ticket.</div>`;

  if (isClientView) {
    // Si es vista cliente, mostrar únicamente los externos
    return `
      <div class="detalle-section" style="border-top:1px dashed var(--border); padding-top:1.25rem; margin-top:1.5rem;">
        <div class="detalle-section-title" style="display:flex; align-items:center; gap:0.5rem; text-transform: uppercase;"><i data-lucide="message-square" style="width:16px;height:16px;"></i> Comentarios y Mensajes</div>
        
        <div class="chat-container" style="max-height: 200px; overflow-y: auto; padding: 0.75rem; background: var(--bg-hover); border: 1px solid var(--border); border-radius: 8px; margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.75rem; box-shadow: inset 0 2px 4px rgba(0,0,0,0.02);">
          ${listClientesHtml}
        </div>

        <div class="chat-input-wrapper" style="display: flex; gap: 0.5rem; align-items: stretch;">
          <textarea id="chat-new-comment-externo" placeholder="Escribe un mensaje para soporte..." rows="2" style="flex: 1; resize: none; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-family: inherit; font-size: 0.85rem; outline: none; transition: border-color 0.2s;" onfocus="this.style.borderColor='var(--accent)'" onblur="this.style.borderColor='var(--border)'"></textarea>
          <button type="button" class="btn-primary" onclick="window.agregarComentarioExterno('${t.id}')" style="background: var(--accent); border-color: var(--accent); border-radius: 8px; padding: 0 1rem; display: flex; align-items: center; justify-content: center; gap: 0.35rem; cursor: pointer; font-weight: 600; font-size: 0.85rem; color: white;">
            <i data-lucide="send" style="width: 14px; height: 14px;"></i> Enviar
          </button>
        </div>
      </div>
    `;
  }

  // Vista staff: Mostrar interfaz con pestañas
  const activeTab = window._activeCommentTab || 'internos';
  const isInternosActive = activeTab === 'internos';
  
  const tabInternosBtnStyle = isInternosActive
    ? 'color: var(--accent); border-bottom: 2px solid var(--accent); font-weight: 700;'
    : 'color: var(--text-muted); border-bottom: 2px solid transparent; font-weight: 600;';
    
  const tabExternosBtnStyle = !isInternosActive
    ? 'color: var(--accent); border-bottom: 2px solid var(--accent); font-weight: 700;'
    : 'color: var(--text-muted); border-bottom: 2px solid transparent; font-weight: 600;';

  const containerInternosDisplay = isInternosActive ? 'block' : 'none';
  const containerExternosDisplay = !isInternosActive ? 'block' : 'none';

  return `
    <div class="detalle-section" style="border-top:1px dashed var(--border); padding-top:1.25rem; margin-top:1.5rem;">
      <!-- Cabecera de Pestañas -->
      <div class="comments-tab-header" style="display: flex; border-bottom: 1px solid var(--border); margin-bottom: 1rem; gap: 1rem;">
        <button type="button" id="tab-btn-internos" onclick="window.switchCommentTab('internos')" style="background: none; border: none; padding: 0.5rem 1rem; ${tabInternosBtnStyle} font-size: 0.85rem; cursor: pointer; transition: all 0.2s; display: flex; align-items: center; gap: 0.35rem; outline: none;">
          <i data-lucide="lock" style="width:14px; height:14px;"></i> Comentarios Internos
        </button>
        <button type="button" id="tab-btn-externos" onclick="window.switchCommentTab('externos')" style="background: none; border: none; padding: 0.5rem 1rem; ${tabExternosBtnStyle} font-size: 0.85rem; cursor: pointer; transition: all 0.2s; display: flex; align-items: center; gap: 0.35rem; outline: none;">
          <i data-lucide="message-square" style="width:14px; height:14px;"></i> Visibles para Cliente
        </button>
      </div>

      <!-- Contenedor Comentarios Internos -->
      <div id="comments-container-internos" style="display: ${containerInternosDisplay};">
        <div class="chat-container" style="max-height: 200px; overflow-y: auto; padding: 0.75rem; background: var(--bg-hover); border: 1px solid var(--border); border-radius: 8px; margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.75rem; box-shadow: inset 0 2px 4px rgba(0,0,0,0.02);">
          ${listInternosHtml}
        </div>
        <div class="chat-input-wrapper" style="display: flex; gap: 0.5rem; align-items: stretch;">
          <textarea id="chat-new-comment" placeholder="Escribe un comentario interno..." rows="2" style="flex: 1; resize: none; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-family: inherit; font-size: 0.85rem; outline: none; transition: border-color 0.2s;" onfocus="this.style.borderColor='var(--accent)'" onblur="this.style.borderColor='var(--border)'"></textarea>
          <button type="button" class="btn-primary" onclick="window.agregarComentarioInterno('${t.id}')" style="background: var(--accent); border-color: var(--accent); border-radius: 8px; padding: 0 1rem; display: flex; align-items: center; justify-content: center; gap: 0.35rem; cursor: pointer; font-weight: 600; font-size: 0.85rem; color: white;">
            <i data-lucide="send" style="width: 14px; height: 14px;"></i> Enviar
          </button>
        </div>
      </div>

      <!-- Contenedor Comentarios Externos -->
      <div id="comments-container-externos" style="display: ${containerExternosDisplay};">
        <div class="chat-container" style="max-height: 200px; overflow-y: auto; padding: 0.75rem; background: var(--bg-hover); border: 1px solid var(--border); border-radius: 8px; margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.75rem; box-shadow: inset 0 2px 4px rgba(0,0,0,0.02);">
          ${listClientesHtml}
        </div>
        <div class="chat-input-wrapper" style="display: flex; gap: 0.5rem; align-items: stretch;">
          <textarea id="chat-new-comment-externo" placeholder="Escribe un comentario visible para el cliente..." rows="2" style="flex: 1; resize: none; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-family: inherit; font-size: 0.85rem; outline: none; transition: border-color 0.2s;" onfocus="this.style.borderColor='var(--accent)'" onblur="this.style.borderColor='var(--border)'"></textarea>
          <button type="button" class="btn-primary" onclick="window.agregarComentarioExterno('${t.id}')" style="background: var(--accent); border-color: var(--accent); border-radius: 8px; padding: 0 1rem; display: flex; align-items: center; justify-content: center; gap: 0.35rem; cursor: pointer; font-weight: 600; font-size: 0.85rem; color: white;">
            <i data-lucide="send" style="width: 14px; height: 14px;"></i> Enviar
          </button>
        </div>
      </div>
    </div>
  `;
};

function switchCommentTab(tab) {
  if (typeof document === 'undefined') return;
  const btnInternos = document.getElementById('tab-btn-internos');
  const btnExternos = document.getElementById('tab-btn-externos');
  const contInternos = document.getElementById('comments-container-internos');
  const contExternos = document.getElementById('comments-container-externos');
  
  if (!btnInternos || !btnExternos || !contInternos || !contExternos) return;
  
  if (tab === 'internos') {
    btnInternos.style.color = 'var(--accent)';
    btnInternos.style.borderBottom = '2px solid var(--accent)';
    btnInternos.style.fontWeight = '700';
    
    btnExternos.style.color = 'var(--text-muted)';
    btnExternos.style.borderBottom = '2px solid transparent';
    btnExternos.style.fontWeight = '600';
    
    contInternos.style.display = 'block';
    contExternos.style.display = 'none';
    window._activeCommentTab = 'internos';
  } else {
    btnExternos.style.color = 'var(--accent)';
    btnExternos.style.borderBottom = '2px solid var(--accent)';
    btnExternos.style.fontWeight = '700';
    
    btnInternos.style.color = 'var(--text-muted)';
    btnInternos.style.borderBottom = '2px solid transparent';
    btnInternos.style.fontWeight = '600';
    
    contInternos.style.display = 'none';
    contExternos.style.display = 'block';
    window._activeCommentTab = 'externos';
  }
};

async function agregarComentarioInterno(ticketId) {
  if (typeof document === 'undefined') return;
  const textarea = document.getElementById('chat-new-comment');
  if (!textarea) return;
  const text = textarea.value.trim();
  if (!text) return;

  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    mostrarNotificacion('Ticket no encontrado.', 'error');
    return;
  }

  const currentUser = usuarios.find(u => u && u.id === window.currentSession?.userId);
  const userName = currentUser ? currentUser.nombre : 'Usuario';

  const now = new Date().toISOString();
  const nuevoComentario = {
    usuario: userName,
    fecha: now,
    texto: text
  };

  if (!t.comentariosInternos) {
    t.comentariosInternos = [];
  }
  t.fechaModificacion = now;
  t.modificadoPor = userName;

  if (window.supabaseClient) {
    try {
      const tClone = JSON.parse(JSON.stringify(t));
      if (!tClone.comentariosInternos) tClone.comentariosInternos = [];
      tClone.comentariosInternos.push(nuevoComentario);
      tClone.fechaModificacion = now;
      tClone.modificadoPor = userName;
      
      await window.pushToSupabase('tickets', tClone);
      
      t.comentariosInternos.push(nuevoComentario);
      safeSetJSON('sapi_tickets', tickets);
      if (typeof window.sincronizarNotificacionesInternas === 'function') window.sincronizarNotificacionesInternas();
      mostrarNotificacion('Comentario agregado.', 'success');
      
      if (typeof window.ejecutarAutomatizacion === 'function') {
        window.ejecutarAutomatizacion('Comentario guardado en chat del ticket', {
          email: t.clienteEmail || t.solicitanteEmail || '',
          nombre_cliente: t.cliente || '',
          folio_ticket: t.folio || t.id,
          comentario: nuevoComentario.texto,
          link: window.location.origin + '/cliente'
        });
      }

      verDetalleTicket(ticketId);
    } catch (err) {
      console.error('Error al guardar comentario en Supabase:', err);
      mostrarNotificacion('Error al guardar el comentario. Verifica tus permisos o conexión.', 'error');
    }
  } else {
    t.comentariosInternos.push(nuevoComentario);
    safeSetJSON('sapi_tickets', tickets);
    if (typeof window.sincronizarNotificacionesInternas === 'function') window.sincronizarNotificacionesInternas();
    mostrarNotificacion('Comentario guardado localmente.', 'success');
    
    if (typeof window.ejecutarAutomatizacion === 'function') {
      window.ejecutarAutomatizacion('Comentario guardado en chat del ticket', {
        email: t.clienteEmail || t.solicitanteEmail || '',
        nombre_cliente: t.cliente || '',
        folio_ticket: t.folio || t.id,
        comentario: nuevoComentario.texto,
        link: window.location.origin + '/cliente'
      });
    }

    verDetalleTicket(ticketId);
  }
};

async function agregarComentarioExterno(ticketId) {
  if (typeof document === 'undefined') return;
  const textarea = document.getElementById('chat-new-comment-externo');
  if (!textarea) return;
  const text = textarea.value.trim();
  if (!text) return;

  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('Ticket no encontrado.', 'error');
    } else {
      alert('Ticket no encontrado.');
    }
    return;
  }

  const currentUser = usuarios.find(u => u && u.id === window.currentSession?.userId);
  const userName = currentUser ? currentUser.nombre : (window.nombreEmpresaLogged || window.currentSession?.nombre || 'Soporte');

  const now = new Date().toISOString();
  const nuevoMensaje = {
    usuario: userName,
    fecha: now,
    texto: text
  };

  if (!t.comentariosClientes) {
    t.comentariosClientes = [];
  }
  t.fechaModificacion = now;
  t.modificadoPor = userName;

  if (window.supabaseClient) {
    try {
      const tClone = JSON.parse(JSON.stringify(t));
      if (!tClone.comentariosClientes) tClone.comentariosClientes = [];
      tClone.comentariosClientes.push(nuevoMensaje);
      tClone.fechaModificacion = now;
      tClone.modificadoPor = userName;
      
      await window.pushToSupabase('tickets', tClone);
      
      t.comentariosClientes.push(nuevoMensaje);
      safeSetJSON('sapi_tickets', tickets);
      if (typeof mostrarNotificacion === 'function') {
        mostrarNotificacion('Comentario externo enviado.', 'success');
      }
      
      if (typeof verDetalleTicket === 'function') {
        verDetalleTicket(ticketId);
      }
    } catch (err) {
      console.error('Error al guardar comentario en Supabase:', err);
      if (typeof mostrarNotificacion === 'function') {
        mostrarNotificacion('Error al guardar el comentario. Verifica tus permisos o conexión.', 'error');
      }
    }
  } else {
    t.comentariosClientes.push(nuevoMensaje);
    safeSetJSON('sapi_tickets', tickets);
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('Comentario guardado localmente.', 'success');
    }
    if (typeof verDetalleTicket === 'function') {
      verDetalleTicket(ticketId);
    }
  }
};



// ===== TOGGLE DESCRIPCIÓN TICKET =====
function toggleDescripcionTicket(ticketId) {
  if (typeof document === 'undefined') return;
  const body = document.getElementById(`body-detalle-desc-${ticketId}`);
  const preview = document.getElementById(`preview-detalle-desc-${ticketId}`);
  const text = document.getElementById(`text-toggle-desc-${ticketId}`);
  const icon = document.getElementById(`icon-toggle-desc-${ticketId}`);
  if (!body) return;

  const isCollapsed = body.style.display === 'none';
  if (isCollapsed) {
    body.style.display = 'block';
    if (preview) preview.style.display = 'none';
    if (text) text.textContent = 'Contraer';
    if (icon) {
      icon.setAttribute('data-lucide', 'chevron-up');
    }
  } else {
    body.style.display = 'none';
    if (preview) preview.style.display = 'block';
    if (text) text.textContent = 'Expandir';
    if (icon) {
      icon.setAttribute('data-lucide', 'chevron-down');
    }
  }
  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    lucide.createIcons();
  } else if (typeof window !== 'undefined' && window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

// ===== COTIZADOR INTERNO (BETA PRIVADA) =====
if (typeof window !== 'undefined' && !window._tempCotizaciones) {
  window._tempCotizaciones = {};
}

const COTIZADOR_LINEAS = [
  { id: 'CON', nombre: 'CON · Concreto' },
  { id: 'TRI', nombre: 'TRI · Trituración' },
  { id: 'CIM', nombre: 'CIM · Cimentación' }
];

const COTIZADOR_DESCUENTOS_CLIENTE = {
  'Externo': { mo: 0, viaticos: 0, label: 'Externo' },
  'Externo AAA': { mo: 10, viaticos: 5, label: 'Externo AAA' },
  'Socio': { mo: 25, viaticos: 10, label: 'Socio' },
  'Interno': { mo: 35, viaticos: 15, label: 'Interno' }
};

const COTIZADOR_TARIFAS_CUADRILLA = {
  1: { titulo: '1 Ingeniero', externo: 3690.20, euro: 2398.63, socio: 2767.65 },
  2: { titulo: 'Ingeniero + Auxiliar', externo: 6642.35, euro: 4317.53, socio: 4981.76 },
  3: { titulo: 'Ingeniero + 2 Auxiliares', externo: 9594.52, euro: 6236.44, socio: 7195.89 },
  4: { titulo: 'Ingeniero + 3 Auxiliares', externo: 12546.68, euro: 8155.34, socio: 9410.01 },
  5: { titulo: 'Ingeniero + 4 Auxiliares', externo: 15498.84, euro: 10074.25, socio: 11624.13 },
  6: { titulo: 'Ingeniero + 5 Auxiliares', externo: 18451.00, euro: 11993.15, socio: 13838.25 }
};

const COTIZADOR_TARIFAS_HOSPEDAJE = {
  1: 1000,
  2: 1500,
  3: 2500,
  4: 3000,
  5: 4000,
  6: 4500
};

const COTIZADOR_DEFAULT_CONFIG = {
  parametros: {
    cuotaAlimentos: 550,
    cuotaNocheFuera: 300,
    factorKm: 11,
    rendimientoKml: 9,
    precioCombustible: 30
  },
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
  tarifasHospedaje: {
    1: 1000,
    2: 1500,
    3: 2500,
    4: 3000,
    5: 4000,
    6: 4500
  }
};

const COTIZADOR_PARAMETROS = { ...COTIZADOR_DEFAULT_CONFIG.parametros };

function aplicarConfigCotizador(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  if (cfg.parametros && typeof cfg.parametros === 'object') {
    if (cfg.parametros.cuotaAlimentos !== undefined && !isNaN(Number(cfg.parametros.cuotaAlimentos))) {
      COTIZADOR_PARAMETROS.cuotaAlimentos = Number(cfg.parametros.cuotaAlimentos);
    }
    if (cfg.parametros.cuotaNocheFuera !== undefined && !isNaN(Number(cfg.parametros.cuotaNocheFuera))) {
      COTIZADOR_PARAMETROS.cuotaNocheFuera = Number(cfg.parametros.cuotaNocheFuera);
    }
    if (cfg.parametros.factorKm !== undefined && !isNaN(Number(cfg.parametros.factorKm))) {
      COTIZADOR_PARAMETROS.factorKm = Number(cfg.parametros.factorKm);
    }
    if (cfg.parametros.rendimientoKml !== undefined && !isNaN(Number(cfg.parametros.rendimientoKml))) {
      COTIZADOR_PARAMETROS.rendimientoKml = Number(cfg.parametros.rendimientoKml);
    }
    if (cfg.parametros.precioCombustible !== undefined && !isNaN(Number(cfg.parametros.precioCombustible))) {
      COTIZADOR_PARAMETROS.precioCombustible = Number(cfg.parametros.precioCombustible);
    }
  }
  if (cfg.descuentos && typeof cfg.descuentos === 'object') {
    for (const k in cfg.descuentos) {
      if (COTIZADOR_DESCUENTOS_CLIENTE[k]) {
        if (cfg.descuentos[k].mo !== undefined) COTIZADOR_DESCUENTOS_CLIENTE[k].mo = Number(cfg.descuentos[k].mo);
        if (cfg.descuentos[k].viaticos !== undefined) COTIZADOR_DESCUENTOS_CLIENTE[k].viaticos = Number(cfg.descuentos[k].viaticos);
        if (cfg.descuentos[k].label) COTIZADOR_DESCUENTOS_CLIENTE[k].label = cfg.descuentos[k].label;
      } else {
        COTIZADOR_DESCUENTOS_CLIENTE[k] = { ...cfg.descuentos[k] };
      }
    }
  }
  if (cfg.tarifasCuadrilla && typeof cfg.tarifasCuadrilla === 'object') {
    for (const k in cfg.tarifasCuadrilla) {
      const item = cfg.tarifasCuadrilla[k];
      if (item) {
        if (!COTIZADOR_TARIFAS_CUADRILLA[k]) COTIZADOR_TARIFAS_CUADRILLA[k] = {};
        if (item.titulo) COTIZADOR_TARIFAS_CUADRILLA[k].titulo = item.titulo;
        if (item.externo !== undefined) COTIZADOR_TARIFAS_CUADRILLA[k].externo = Number(item.externo);
        if (item.euro !== undefined) COTIZADOR_TARIFAS_CUADRILLA[k].euro = Number(item.euro);
        if (item.socio !== undefined) COTIZADOR_TARIFAS_CUADRILLA[k].socio = Number(item.socio);
      }
    }
  }
  if (cfg.tarifasHospedaje && typeof cfg.tarifasHospedaje === 'object') {
    for (const k in cfg.tarifasHospedaje) {
      COTIZADOR_TARIFAS_HOSPEDAJE[k] = Number(cfg.tarifasHospedaje[k]);
    }
  }

  // Recalcular en caliente cualquier cotización que esté abierta en pantalla
  if (typeof window !== 'undefined' && window._tempCotizaciones && typeof window.recalcularCotizacionTicket === 'function') {
    for (const tId in window._tempCotizaciones) {
      try {
        window.recalcularCotizacionTicket(tId);
      } catch (eRecalc) {}
    }
  }
}

function inicializarConfigCotizador() {
  try {
    let saved = null;
    if (typeof localStorage !== 'undefined') {
      const rawCot = localStorage.getItem('eurorep_cotizador_config');
      if (rawCot) saved = JSON.parse(rawCot);
      if (!saved) {
        const rawCfg = localStorage.getItem('eurorep_config');
        if (rawCfg) {
          const parsed = JSON.parse(rawCfg);
          if (parsed && parsed.cotizador) saved = parsed.cotizador;
        }
      }
    }
    if (saved) {
      aplicarConfigCotizador(saved);
    }
  } catch (e) {
    console.warn('[Cotizador] Error inicializando configuración personalizada:', e);
  }
}
inicializarConfigCotizador();

function obtenerConfigCotizadorActual() {
  return {
    parametros: { ...COTIZADOR_PARAMETROS },
    descuentos: JSON.parse(JSON.stringify(COTIZADOR_DESCUENTOS_CLIENTE)),
    tarifasCuadrilla: JSON.parse(JSON.stringify(COTIZADOR_TARIFAS_CUADRILLA)),
    tarifasHospedaje: { ...COTIZADOR_TARIFAS_HOSPEDAJE }
  };
}

function renderCotizadorInternoTicketHtml(t) {
  const isSuperadmin = safeEsUsuarioSuperadmin();
  const isStaffAdmin = isSuperadmin || (typeof currentSession !== 'undefined' && currentSession && ['superadmin', 'admin', 'supervisor'].includes(String(currentSession.viewMode || currentSession.realRol || currentSession.rol || '').toLowerCase().trim()));
  const isClientView = ['empresa', 'cliente', 'cliente-consultor'].includes(window.currentSession?.viewMode);
  if (!isStaffAdmin || isClientView) return '';

  // No mostrar cotizador si el ticket está en estado inicial/pendiente de refacciones (solo en etapa 'Refacciones', 'Cotización' o 'Cerrado')
  const estadoNorm = String(t && t.estado || '').trim().toLowerCase();
  if (!t || estadoNorm === 'abierto' || estadoNorm === 'pendiente' || !estadoNorm) return '';

  const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);

  if (!window._tempCotizaciones) window._tempCotizaciones = {};
  if (!window._tempCotizaciones[t.id]) {
    if (t.cotizacionInterna && Array.isArray(t.cotizacionInterna.items)) {
      window._tempCotizaciones[t.id] = JSON.parse(JSON.stringify(t.cotizacionInterna));
      window._tempCotizaciones[t.id].guardada = true;
      window._tempCotizaciones[t.id].guardadaAntes = true;
      window._tempCotizaciones[t.id].modoEdicion = false;
    } else {
      window._tempCotizaciones[t.id] = {
        linea: 'CON',
        tipoCliente: 'Externo',
        asistente: {
          diasProyecto: 1,
          numPersonas: 2,
          tipoTarifaMo: 'externo',
          descripcionServicio: '',
          origen: 'CDMX',
          destino: t.ubicacion || t.obra || '',
          km: 0,
          idaYVueltaKm: true,
          factorKm: COTIZADOR_PARAMETROS.factorKm !== undefined ? COTIZADOR_PARAMETROS.factorKm : 11,
          casetasMonto: 0,
          idaYVueltaCasetas: true,
          diasAlimentos: 1,
          nochesHospedaje: 1,
          precioHospedajeManual: 0,
          nochesPorFuera: 0,
          rendimientoKml: COTIZADOR_PARAMETROS.rendimientoKml !== undefined ? COTIZADOR_PARAMETROS.rendimientoKml : 9,
          precioCombustible: COTIZADOR_PARAMETROS.precioCombustible !== undefined ? COTIZADOR_PARAMETROS.precioCombustible : 30,
          mostrarAsistente: false
        },
        items: [],
        incluirIva: true,
        tasaIva: 0.16,
        subtotalLista: 0,
        descuentoTotal: 0,
        subtotal: 0,
        iva: 0,
        total: 0,
        claraTotal: 0,
        guardada: false,
        guardadaAntes: false,
        modoEdicion: true
      };
    }
  }

  const draft = window._tempCotizaciones[t.id];
  if (!draft.linea) draft.linea = 'CON';
  if (!draft.tipoCliente) draft.tipoCliente = 'Externo AAA';
  if (draft.guardadaAntes === undefined) {
    draft.guardadaAntes = Boolean(t.cotizacionInterna && Array.isArray(t.cotizacionInterna.items));
  }
  if (draft.modoEdicion === undefined) {
    draft.modoEdicion = !draft.guardada;
  }
  const isSavedMode = Boolean(draft.guardada && !draft.modoEdicion);
  const isColapsado = Boolean(draft.colapsado);

  if (!draft.asistente || typeof draft.asistente !== 'object') {
    draft.asistente = {
      diasProyecto: 1,
      numPersonas: 2,
      tipoTarifaMo: 'externo',
      descripcionServicio: '',
      origen: 'CDMX',
      destino: t.ubicacion || t.obra || '',
      km: 0,
      idaYVueltaKm: true,
      factorKm: COTIZADOR_PARAMETROS.factorKm !== undefined ? COTIZADOR_PARAMETROS.factorKm : 11,
      casetasMonto: 0,
      idaYVueltaCasetas: true,
      diasAlimentos: 1,
      nochesHospedaje: 1,
      precioHospedajeManual: 0,
      nochesPorFuera: 0,
      rendimientoKml: COTIZADOR_PARAMETROS.rendimientoKml !== undefined ? COTIZADOR_PARAMETROS.rendimientoKml : 9,
      precioCombustible: COTIZADOR_PARAMETROS.precioCombustible !== undefined ? COTIZADOR_PARAMETROS.precioCombustible : 30,
      mostrarAsistente: false
    };
  }

  // Recalcular montos preliminares
  window.recalcularCotizacionTicket(t.id);

  const asis = draft.asistente;
  const descPolicy = COTIZADOR_DESCUENTOS_CLIENTE[draft.tipoCliente] || COTIZADOR_DESCUENTOS_CLIENTE['Externo AAA'];
  const countPiezas = (t.refaccionesSeleccionadas && Array.isArray(t.refaccionesSeleccionadas)) ? t.refaccionesSeleccionadas.length : 0;
  const lineaObj = COTIZADOR_LINEAS.find(l => l.id === (draft.linea || 'CON')) || { nombre: draft.linea || 'CON' };
  const nombreLinea = lineaObj.nombre || draft.linea;

  const fechaGuardadoIso = (t.cotizacionInterna && t.cotizacionInterna.fechaActualizacion) || draft.fechaActualizacion;
  const usuarioGuardado = (t.cotizacionInterna && t.cotizacionInterna.modificadoPor) || draft.modificadoPor || '';
  let fechaGuardadoTexto = '';
  if (fechaGuardadoIso) {
    const fStr = (typeof window !== 'undefined' && typeof window.formatFechaHoraAmigable === 'function')
      ? window.formatFechaHoraAmigable(fechaGuardadoIso)
      : fechaGuardadoIso;
    fechaGuardadoTexto = `· Guardada el ${fStr}${usuarioGuardado ? ` por ${usuarioGuardado}` : ''}`;
  }

  const sumTotalCosto = draft.sumTotalCosto || (Array.isArray(draft.items) ? draft.items.reduce((acc, it) => acc + (Number(it.totalCosto) || 0), 0) : 0);
  const margenMonto = (draft.subtotal || 0) - sumTotalCosto;
  const margenPct = draft.subtotal > 0 ? (margenMonto / draft.subtotal * 100) : 0;

  return `
    <div id="cotizador-wrapper-${t.id}" class="cotizador-wrapper-root">
      <datalist id="list-sugerencias-servicios">
        <option value="Instalación de refacciones en Camión Revolvedor"></option>
        <option value="Mano de obra correctiva"></option>
        <option value="Mano de obra preventiva"></option>
        <option value="Diagnóstico técnico en sitio"></option>
        <option value="Puesta en marcha y calibración"></option>
        <option value="Servicio especializado hidroneumático"></option>
      </datalist>
      <datalist id="list-sugerencias-viaticos">
        <option value="Kilometraje de traslado"></option>
        <option value="Casetas de autopista"></option>
        <option value="Viáticos de alimentos"></option>
        <option value="Hospedaje de técnicos"></option>
        <option value="Noches por fuera"></option>
      </datalist>

      <div class="detalle-section ${isSavedMode ? 'cotizador-guardado-section' : 'cotizador-edicion-section'}" id="section-cotizador-interno-${t.id}" style="${isSavedMode ? 'background: var(--bg-card); border: 1.5px solid #16a34a; box-shadow: 0 4px 18px rgba(22, 163, 74, 0.12);' : 'background: var(--bg-hover); border: 1px solid rgba(232, 130, 12, 0.35); box-shadow: var(--shadow-sm);'} padding: 1.1rem; border-radius: 8px; display: flex; flex-direction: column; gap: 0.85rem; margin-top: 0.5rem; margin-bottom: 1rem; transition: all 0.25s ease;">
        
        <!-- BANNER DE ESTADO SUPERIOR (Diferenciación inmediata de Guardado vs Edición) -->
        ${isSavedMode ? `
          <div style="background: linear-gradient(90deg, rgba(22, 163, 74, 0.14) 0%, rgba(22, 163, 74, 0.03) 100%); border-bottom: 1px solid rgba(22, 163, 74, 0.3); padding: 0.55rem 0.85rem; margin: -1.1rem -1.1rem 0.65rem -1.1rem; border-top-left-radius: 7px; border-top-right-radius: 7px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: #16a34a; color: #ffffff; flex-shrink: 0; box-shadow: 0 1px 3px rgba(22,163,74,0.3);">
                <i data-lucide="check" style="width: 14px; height: 14px;"></i>
              </span>
              <div>
                <span style="font-weight: 800; font-size: 0.78rem; color: #15803d; text-transform: uppercase; letter-spacing: 0.5px;">Cotización Interna Guardada y Confirmada</span>
                <span style="font-size: 0.72rem; color: var(--text-muted); margin-left: 6px;">${fechaGuardadoTexto}</span>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <button type="button" class="btn-secondary" onclick="window.mostrarModalExportarCotizacionPdf('${t.id}')" style="padding: 0.3rem 0.75rem; font-size: 0.74rem; font-weight: 700; background: #ffffff; border: 1px solid rgba(220, 38, 38, 0.35); color: #dc2626; border-radius: 5px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: var(--shadow-sm);" title="Exportar Cotización en PDF">
                <i data-lucide="file-text" style="width: 13px; height: 13px;"></i> PDF
              </button>
              <button type="button" class="btn-primary" onclick="window.activarEdicionCotizacionTicket('${t.id}')" style="padding: 0.3rem 0.8rem; font-size: 0.74rem; font-weight: 700; background: #2563eb; border-color: #2563eb; color: #ffffff; border-radius: 5px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: var(--shadow-sm);">
                <i data-lucide="edit-3" style="width: 12px; height: 12px;"></i> Modificar Cotización
              </button>
            </div>
          </div>
        ` : (draft.guardadaAntes ? `
          <div style="background: rgba(232, 130, 12, 0.08); border-bottom: 1px solid rgba(232, 130, 12, 0.25); padding: 0.5rem 0.85rem; margin: -1.1rem -1.1rem 0.65rem -1.1rem; border-top-left-radius: 7px; border-top-right-radius: 7px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem;">
            <div style="display: flex; align-items: center; gap: 6px;">
              <i data-lucide="edit-3" style="width: 14px; height: 14px; color: var(--accent);"></i>
              <span style="font-weight: 700; font-size: 0.76rem; color: var(--accent); text-transform: uppercase;">Modo Edición · Modificando conceptos y montos</span>
            </div>
            <button type="button" class="btn-secondary" onclick="window.cancelarEdicionCotizacionTicket('${t.id}')" style="padding: 0.22rem 0.55rem; font-size: 0.72rem; border-radius: 4px; cursor: pointer;">
              Descartar cambios
            </button>
          </div>
        ` : '')}

        <!-- HEADER -->
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; border-bottom: 1px solid var(--border); padding-bottom: 0.65rem;">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <div style="width: 34px; height: 34px; border-radius: 7px; background: ${isSavedMode ? 'rgba(22, 163, 74, 0.15)' : 'rgba(232, 130, 12, 0.15)'}; color: ${isSavedMode ? '#16a34a' : 'var(--accent)'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
              <i data-lucide="${isSavedMode ? 'shield-check' : 'calculator'}" style="width: 18px; height: 18px;"></i>
            </div>
            <div>
              <div style="font-weight: 700; font-size: 0.95rem; color: var(--text-primary); display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span>Cotizador Interno</span>
                <span style="font-size: 0.65rem; background: rgba(232, 130, 12, 0.12); color: var(--accent); border: 1px solid rgba(232, 130, 12, 0.3); padding: 2px 6px; border-radius: 4px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; display: inline-flex; align-items: center; gap: 3px;">
                  <i data-lucide="lock" style="width: 10px; height: 10px;"></i> Beta · Privado
                </span>
                <span id="cotizador-badge-saved-${t.id}" style="font-size: 0.65rem; background: ${isSavedMode ? 'rgba(34, 197, 94, 0.15)' : 'rgba(232, 130, 12, 0.12)'}; color: ${isSavedMode ? '#16a34a' : 'var(--accent)'}; border: 1px solid ${isSavedMode ? 'rgba(34, 197, 94, 0.35)' : 'rgba(232, 130, 12, 0.3)'}; padding: 2px 7px; border-radius: 4px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;">
                  <i data-lucide="${isSavedMode ? 'check-circle' : 'edit-3'}" style="width: 10px; height: 10px;"></i> ${isSavedMode ? 'Guardada' : 'Modo Edición'}
                </span>
              </div>
              <div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">
                Presupuesto estructurado: Refacciones, Cuadrilla MO, Traslados y Viáticos Clara.
              </div>
            </div>
          </div>

          <!-- Header Right: Quick Total & Toggle -->
          <div style="display: flex; align-items: center; gap: 0.75rem;">
            <div style="text-align: right;">
              <div style="font-size: 0.68rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600;">Total Cotizado</div>
              <div id="cotizador-header-total-${t.id}" style="font-weight: 800; font-size: 1.15rem; color: ${isSavedMode ? '#16a34a' : 'var(--accent)'};">
                ${formatMoney(draft.total || 0)}
              </div>
            </div>
            <button type="button" onclick="window.toggleCotizadorInterno('${t.id}')" class="btn-secondary" style="padding: 0.3rem 0.6rem; font-size: 0.75rem; border: 1px solid var(--border); background: var(--bg-card); cursor: pointer; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px;" title="Mostrar / Ocultar Cotizador">
              <span id="cotizador-toggle-text-${t.id}">${isColapsado ? 'Mostrar' : 'Contraer'}</span>
              <i data-lucide="${isColapsado ? 'chevron-down' : 'chevron-up'}" id="cotizador-toggle-icon-${t.id}" style="width: 14px; height: 14px;"></i>
            </button>
          </div>
        </div>

        <!-- BODY CONTAINER (Collapsible) -->
        <div id="cotizador-body-container-${t.id}" style="display: ${isColapsado ? 'none' : 'flex'}; flex-direction: column; gap: 0.75rem;">

          <!-- BARRA DE PARÁMETROS GLOBALES (Paso 1 y 2) -->
          ${isSavedMode ? `
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.65rem; background: var(--bg-hover); border: 1px solid var(--border); padding: 0.55rem 0.85rem; border-radius: 6px;">
              <div style="display: flex; align-items: center; gap: 0.85rem; flex-wrap: wrap;">
                <div style="display: flex; align-items: center; gap: 0.35rem; font-size: 0.78rem;">
                  <span style="font-size: 0.7rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Línea:</span>
                  <span style="font-weight: 700; color: var(--text-primary); background: var(--bg-card); padding: 2px 8px; border-radius: 4px; border: 1px solid var(--border);">${nombreLinea}</span>
                </div>
                <div style="display: flex; align-items: center; gap: 0.35rem; font-size: 0.78rem;">
                  <span style="font-size: 0.7rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Tipo de Cliente:</span>
                  <span style="font-weight: 700; color: var(--text-primary); background: var(--bg-card); padding: 2px 8px; border-radius: 4px; border: 1px solid var(--border);">${draft.tipoCliente}</span>
                </div>
                <div id="cot-badge-desc-${t.id}" style="font-size: 0.72rem; background: rgba(37, 99, 235, 0.08); color: #2563eb; border: 1px solid rgba(37, 99, 235, 0.2); padding: 3px 8px; border-radius: 4px;">
                  Desc. Política: MO: <strong>${descPolicy.mo}%</strong> | Viáticos: <strong>${descPolicy.viaticos}%</strong>
                </div>
              </div>
              <div style="display: flex; align-items: center; gap: 0.5rem;">
                <button 
                  type="button" 
                  onclick="window.toggleAsistenteCotizadorTicket('${t.id}')"
                  class="btn-secondary" 
                  style="padding: 0.32rem 0.75rem; font-size: 0.74rem; font-weight: 600; display: inline-flex; align-items: center; gap: 5px;"
                  title="Ver desglose del asistente de viáticos"
                >
                  <i data-lucide="sparkles" style="width: 13px; height: 13px; color: #2563eb;"></i>
                  <span>Detalles Asistente</span>
                </button>
                <button 
                  type="button" 
                  onclick="window.activarEdicionCotizacionTicket('${t.id}')"
                  class="btn-secondary" 
                  style="padding: 0.32rem 0.75rem; font-size: 0.74rem; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; color: #2563eb; border-color: rgba(37, 99, 235, 0.3);"
                  title="Modificar línea o tipo de cliente"
                >
                  <i data-lucide="edit-3" style="width: 13px; height: 13px;"></i>
                  <span>Cambiar Parámetros</span>
                </button>
              </div>
            </div>
          ` : `
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.65rem; background: var(--bg-card); border: 1px solid var(--border); padding: 0.55rem 0.85rem; border-radius: 6px;">
              <div style="display: flex; align-items: center; gap: 0.85rem; flex-wrap: wrap;">
                <!-- Paso 1: Línea -->
                <div style="display: flex; align-items: center; gap: 0.35rem;">
                  <span style="font-size: 0.72rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Línea:</span>
                  <select 
                    id="cot-param-linea-${t.id}"
                    onchange="window.actualizarParametroCotizadorTicket('${t.id}', 'global', 'linea', this.value)"
                    style="padding: 0.28rem 0.45rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-hover); color: var(--text-primary); font-size: 0.78rem; font-weight: 600;"
                  >
                    ${COTIZADOR_LINEAS.map(l => `<option value="${l.id}" ${draft.linea === l.id ? 'selected' : ''}>${l.nombre}</option>`).join('')}
                  </select>
                </div>

                <!-- Paso 2: Tipo de Cliente -->
                <div style="display: flex; align-items: center; gap: 0.35rem;">
                  <span style="font-size: 0.72rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Tipo de Cliente:</span>
                  <select 
                    id="cot-param-tipo-cliente-${t.id}"
                    onchange="window.actualizarParametroCotizadorTicket('${t.id}', 'global', 'tipoCliente', this.value)"
                    style="padding: 0.28rem 0.45rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-hover); color: var(--text-primary); font-size: 0.78rem; font-weight: 600;"
                  >
                    <option value="Externo" ${draft.tipoCliente === 'Externo' ? 'selected' : ''}>Externo (Sin desc.)</option>
                    <option value="Externo AAA" ${draft.tipoCliente === 'Externo AAA' ? 'selected' : ''}>Externo AAA (10% MO / 5% Viát.)</option>
                    <option value="Socio" ${draft.tipoCliente === 'Socio' ? 'selected' : ''}>Socio (25% MO / 10% Viát.)</option>
                    <option value="Interno" ${draft.tipoCliente === 'Interno' ? 'selected' : ''}>Interno (35% MO / 15% Viát.)</option>
                  </select>
                </div>

                <!-- Badge Descuento -->
                <div id="cot-badge-desc-${t.id}" style="font-size: 0.72rem; background: rgba(37, 99, 235, 0.08); color: #2563eb; border: 1px solid rgba(37, 99, 235, 0.2); padding: 3px 8px; border-radius: 4px;">
                  Desc. Política: MO: <strong>${descPolicy.mo}%</strong> | Viáticos: <strong>${descPolicy.viaticos}%</strong>
                </div>
              </div>

              <!-- Botón abrir Asistente Lateral (Drawer) -->
              <button 
                type="button" 
                onclick="window.toggleAsistenteCotizadorTicket('${t.id}')"
                class="btn-primary" 
                style="padding: 0.35rem 0.85rem; font-size: 0.78rem; font-weight: 700; background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); border-color: #2563eb; color: #ffffff; cursor: pointer; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px; box-shadow: var(--shadow-sm);"
                title="Abrir panel lateral para calcular cuadrilla, traslados y viáticos"
              >
                <i data-lucide="sparkles" style="width: 14px; height: 14px;"></i>
                <span>🪄 Asistente Cuadrilla y Viáticos</span>
              </button>
            </div>
          `}

          <!-- TOOLBAR DE BOTONES RÁPIDOS -->
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; background: var(--bg-card); border: 1px solid var(--border); padding: 0.45rem 0.65rem; border-radius: 6px;">
            ${isSavedMode ? `
              <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap;">
                <button type="button" class="btn-primary" onclick="window.activarEdicionCotizacionTicket('${t.id}')" style="padding: 0.32rem 0.85rem; font-size: 0.76rem; font-weight: 700; background: #2563eb; border-color: #2563eb; color: #ffffff; border-radius: 5px; display: inline-flex; align-items: center; gap: 5px; cursor: pointer; box-shadow: var(--shadow-sm);">
                  <i data-lucide="edit-3" style="width: 13px; height: 13px;"></i> ✏️ Modificar Partidas
                </button>
                <span style="font-size: 0.73rem; color: var(--text-muted); display: inline-flex; align-items: center; gap: 4px;">
                  <i data-lucide="lock" style="width: 12px; height: 12px; color: #16a34a;"></i> Partidas protegidas en modo formal
                </span>
              </div>
            ` : `
              <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
                <span style="font-size: 0.74rem; font-weight: 600; color: var(--text-secondary); margin-right: 0.25rem;">Concepto manual:</span>
                <button type="button" class="btn-secondary" onclick="window.agregarItemCotizacionTicket('${t.id}', 'refaccion')" style="padding: 0.28rem 0.6rem; font-size: 0.74rem; font-weight: 600; border-radius: 5px; display: inline-flex; align-items: center; gap: 4px; background: rgba(232, 130, 12, 0.08); border: 1px solid rgba(232, 130, 12, 0.25); color: var(--accent);">
                  <i data-lucide="package" style="width: 13px; height: 13px;"></i> + Refacción
                </button>
                <button type="button" class="btn-secondary" onclick="window.agregarItemCotizacionTicket('${t.id}', 'servicio')" style="padding: 0.28rem 0.6rem; font-size: 0.74rem; font-weight: 600; border-radius: 5px; display: inline-flex; align-items: center; gap: 4px; background: rgba(37, 99, 235, 0.08); border: 1px solid rgba(37, 99, 235, 0.25); color: #2563eb;">
                  <i data-lucide="wrench" style="width: 13px; height: 13px;"></i> + Servicio / MO
                </button>
                <button type="button" class="btn-secondary" onclick="window.agregarItemCotizacionTicket('${t.id}', 'viaticos')" style="padding: 0.28rem 0.6rem; font-size: 0.74rem; font-weight: 600; border-radius: 5px; display: inline-flex; align-items: center; gap: 4px; background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.25); color: #10b981;">
                  <i data-lucide="map-pin" style="width: 13px; height: 13px;"></i> + Viáticos / KM
                </button>
                ${countPiezas > 0 ? `
                  <button type="button" class="btn-secondary" onclick="window.importarRefaccionesEnCotizacionTicket('${t.id}')" style="padding: 0.28rem 0.65rem; font-size: 0.74rem; font-weight: 600; border-radius: 5px; display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary);" title="Copiar refacciones solicitadas en el ticket">
                    <i data-lucide="download" style="width: 13px; height: 13px; color: var(--accent);"></i> Cargar Refacciones (${countPiezas})
                  </button>
                ` : ''}
              </div>
            `}

            <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
              <button type="button" class="btn-primary" onclick="window.copiarTablaCotizacionExcel('${t.id}')" style="padding: 0.32rem 0.75rem; font-size: 0.76rem; font-weight: 700; background: #16a34a; border-color: #16a34a; color: #ffffff; border-radius: 5px; display: inline-flex; align-items: center; gap: 5px; cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,0.12);" title="Copiar tabla completa formateada para pegar en Excel o Sheets con Ctrl+V">
                <i data-lucide="clipboard-copy" style="width: 14px; height: 14px;"></i> 📋 Copiar para Excel
              </button>
              <button type="button" class="btn-secondary" onclick="window.mostrarModalExportarCotizacionPdf('${t.id}')" style="padding: 0.32rem 0.75rem; font-size: 0.76rem; font-weight: 700; background: #dc2626; border-color: #dc2626; color: #ffffff; border-radius: 5px; display: inline-flex; align-items: center; gap: 5px; cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,0.12);" title="Exportar cotización en formato PDF">
                <i data-lucide="file-text" style="width: 14px; height: 14px;"></i> 📄 Exportar PDF
              </button>
              <button type="button" class="btn-secondary" onclick="window.descargarCsvCotizacionExcel('${t.id}')" style="padding: 0.32rem 0.65rem; font-size: 0.74rem; font-weight: 600; border-radius: 5px; display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); cursor: pointer;" title="Descargar archivo CSV compatible con Excel">
                <i data-lucide="download" style="width: 13px; height: 13px;"></i> CSV
              </button>
              <button type="button" class="btn-secondary" onclick="window.mostrarModalVistaExcel('${t.id}')" style="padding: 0.32rem 0.65rem; font-size: 0.74rem; font-weight: 600; border-radius: 5px; display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-secondary); cursor: pointer;" title="Ver tabla en texto plano para copiar manualmente">
                <i data-lucide="eye" style="width: 13px; height: 13px;"></i> Vista Texto
              </button>
            </div>
          </div>

          <!-- TABLA DE PARTIDAS -->
          <div id="cotizador-table-wrapper-${t.id}" style="overflow-x: auto; background: var(--bg-card); border-radius: 6px; border: 1px solid var(--border);">
            ${renderTablaCotizacionTicket(t.id)}
          </div>

          <!-- TOTALES Y DESGLOSE FINANCIERO -->
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.35rem;">
            <div style="font-size: 0.72rem; color: var(--text-muted); display: flex; align-items: center; gap: 8px;">
              <span id="cot-margen-estimado-${t.id}" style="${isSavedMode ? 'background: rgba(22, 163, 74, 0.08); border: 1px solid rgba(22, 163, 74, 0.25); color: #15803d;' : 'background: rgba(0,0,0,0.04); border: 1px solid var(--border);'} padding: 3px 8px; border-radius: 4px; font-weight: 700;">
                Margen Bruto: <strong>${formatMoney(margenMonto)} (${margenPct.toFixed(1)}%)</strong>
              </span>
            </div>

            <div style="display: flex; gap: 0.5rem; align-items: stretch; flex-wrap: wrap;">
              <!-- Subtotal Lista -->
              <div style="background: var(--bg-card); border: 1px solid var(--border); border-radius: 6px; padding: 0.4rem 0.75rem; display: flex; flex-direction: column; align-items: flex-end; min-width: 105px;">
                <span style="font-size: 0.65rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600;">Subtotal Lista</span>
                <span id="cotizador-val-subtotal-lista-${t.id}" style="font-weight: 700; font-size: 0.88rem; color: var(--text-secondary);">${formatMoney(draft.subtotalLista || draft.subtotal || 0)}</span>
              </div>
              <!-- Descuentos -->
              <div style="background: var(--bg-card); border: 1px solid var(--border); border-radius: 6px; padding: 0.4rem 0.75rem; display: flex; flex-direction: column; align-items: flex-end; min-width: 105px;">
                <span style="font-size: 0.65rem; color: #ef4444; text-transform: uppercase; font-weight: 600;">Descuentos</span>
                <span id="cotizador-val-descuento-${t.id}" style="font-weight: 700; font-size: 0.88rem; color: #ef4444;">-${formatMoney(draft.descuentoTotal || 0)}</span>
              </div>
              <!-- Subtotal Neto -->
              <div style="background: var(--bg-card); border: 1px solid var(--border); border-radius: 6px; padding: 0.4rem 0.75rem; display: flex; flex-direction: column; align-items: flex-end; min-width: 110px;">
                <span style="font-size: 0.65rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600;">Subtotal Neto</span>
                <span id="cotizador-val-subtotal-${t.id}" style="font-weight: 700; font-size: 0.92rem; color: var(--text-primary);">${formatMoney(draft.subtotal || 0)}</span>
              </div>
              <!-- IVA 16% -->
              <div style="background: var(--bg-card); border: 1px solid var(--border); border-radius: 6px; padding: 0.4rem 0.75rem; display: flex; flex-direction: column; align-items: flex-end; min-width: 120px;">
                ${isSavedMode ? `
                  <span style="font-size: 0.65rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600;">IVA (16%)</span>
                ` : `
                  <label style="font-size: 0.65rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600; display: flex; align-items: center; gap: 4px; cursor: pointer; margin: 0;">
                    <input type="checkbox" id="cotizador-chk-iva-${t.id}" ${draft.incluirIva !== false ? 'checked' : ''} onchange="window.toggleIvaCotizacionTicket('${t.id}', this.checked)" style="margin: 0; cursor: pointer;" />
                    IVA (16%)
                  </label>
                `}
                <span id="cotizador-val-iva-${t.id}" style="font-weight: 700; font-size: 0.92rem; color: var(--text-primary);">${formatMoney(draft.iva || 0)}</span>
              </div>
              <!-- Total Cotizado -->
              <div style="${isSavedMode ? 'background: linear-gradient(135deg, rgba(22, 163, 74, 0.12) 0%, rgba(22, 163, 74, 0.03) 100%); border: 1.5px solid rgba(22, 163, 74, 0.45); box-shadow: 0 2px 8px rgba(22, 163, 74, 0.1);' : 'background: linear-gradient(135deg, rgba(232, 130, 12, 0.12) 0%, rgba(232, 130, 12, 0.03) 100%); border: 1px solid rgba(232, 130, 12, 0.35);'} border-radius: 6px; padding: 0.45rem 1rem; display: flex; flex-direction: column; align-items: flex-end; min-width: 145px;">
                <span style="font-size: 0.66rem; color: ${isSavedMode ? '#15803d' : 'var(--accent)'}; text-transform: uppercase; font-weight: 800; letter-spacing: 0.5px; display: flex; align-items: center; gap: 4px;">
                  ${isSavedMode ? '<i data-lucide="check-circle" style="width: 11px; height: 11px;"></i>' : ''} Total Cotizado
                </span>
                <span id="cotizador-val-total-${t.id}" style="font-weight: 800; font-size: 1.2rem; color: ${isSavedMode ? '#16a34a' : 'var(--accent)'};">${formatMoney(draft.total || 0)}</span>
              </div>
            </div>
          </div>

          <!-- FOOTER ACTIONS -->
          ${isSavedMode ? `
            <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border); padding-top: 0.65rem; margin-top: 0.25rem; flex-wrap: wrap; gap: 0.5rem;">
              <div style="display: flex; align-items: center; gap: 0.6rem;">
                <span style="display: inline-flex; align-items: center; gap: 6px; color: #16a34a; font-weight: 700; font-size: 0.8rem; background: rgba(22, 163, 74, 0.08); padding: 4px 10px; border-radius: 5px; border: 1px solid rgba(22, 163, 74, 0.25);">
                  <i data-lucide="shield-check" style="width: 15px; height: 15px;"></i> Cotización guardada en el ticket
                </span>
                <button type="button" class="btn-secondary" onclick="window.limpiarCotizacionInternaTicket('${t.id}')" style="padding: 0.3rem 0.65rem; font-size: 0.74rem; color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.25); background: transparent; cursor: pointer; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px;" title="Eliminar cotización interna">
                  <i data-lucide="trash-2" style="width: 12px; height: 12px;"></i> Descartar
                </button>
              </div>
              
              <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                <button type="button" class="btn-secondary" onclick="window.copiarTablaCotizacionExcel('${t.id}')" style="padding: 0.42rem 0.85rem; font-size: 0.78rem; font-weight: 600; display: inline-flex; align-items: center; gap: 5px;">
                  <i data-lucide="clipboard-copy" style="width: 14px; height: 14px;"></i> Copiar para Excel
                </button>
                <button type="button" class="btn-secondary" onclick="window.mostrarModalExportarCotizacionPdf('${t.id}')" style="padding: 0.42rem 0.85rem; font-size: 0.78rem; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; color: #dc2626; border-color: rgba(220, 38, 38, 0.35); background: rgba(220, 38, 38, 0.05);" title="Descargar documento PDF de la cotización">
                  <i data-lucide="file-text" style="width: 14px; height: 14px;"></i> Exportar PDF
                </button>
                <button type="button" class="btn-primary" onclick="window.activarEdicionCotizacionTicket('${t.id}')" style="background: #2563eb; border-color: #2563eb; color: #ffffff; padding: 0.45rem 1.15rem; font-size: 0.82rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; border-radius: 6px; box-shadow: var(--shadow-sm);">
                  <i data-lucide="edit-3" style="width: 15px; height: 15px;"></i> Modificar Cotización
                </button>
              </div>
            </div>
          ` : `
            <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border); padding-top: 0.65rem; margin-top: 0.25rem; flex-wrap: wrap; gap: 0.5rem;">
              <div style="display: flex; align-items: center; gap: 0.5rem;">
                <button type="button" class="btn-secondary" onclick="window.limpiarCotizacionInternaTicket('${t.id}')" style="padding: 0.35rem 0.75rem; font-size: 0.76rem; color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.25); background: rgba(239, 68, 68, 0.05); cursor: pointer; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px;">
                  <i data-lucide="trash-2" style="width: 13px; height: 13px;"></i> Limpiar
                </button>
                ${draft.guardadaAntes ? `
                  <button type="button" class="btn-secondary" onclick="window.cancelarEdicionCotizacionTicket('${t.id}')" style="padding: 0.35rem 0.75rem; font-size: 0.76rem; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
                    Cancelar
                  </button>
                ` : ''}
              </div>
              
              <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                <button type="button" class="btn-secondary" onclick="window.mostrarModalExportarCotizacionPdf('${t.id}')" style="padding: 0.48rem 0.85rem; font-size: 0.8rem; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; color: #dc2626; border: 1px solid rgba(220, 38, 38, 0.3); background: rgba(220, 38, 38, 0.04);" title="Generar documento PDF preliminar">
                  <i data-lucide="file-text" style="width: 14px; height: 14px;"></i> PDF Preliminar
                </button>
                <button type="button" class="btn-primary" id="btn-guardar-cot-interna-${t.id}" onclick="window.guardarCotizacionInternaTicket('${t.id}')" style="background: var(--green); border-color: var(--green); padding: 0.48rem 1.25rem; font-size: 0.84rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; border-radius: 6px; box-shadow: 0 2px 6px rgba(22, 163, 74, 0.25);">
                  <i data-lucide="save" style="width: 16px; height: 16px;"></i> Guardar Cotización Interna
                </button>
              </div>
            </div>
          `}

        </div>
      </div>

    <!-- BACKDROP Y DRAWER LATERAL: ASISTENTE CUADRILLA, TRASLADOS Y VIÁTICOS -->
    <div id="cotizador-drawer-backdrop-${t.id}" class="cotizador-drawer-backdrop" onclick="window.toggleAsistenteCotizadorTicket('${t.id}')"></div>

    <div id="cotizador-drawer-${t.id}" class="cotizador-drawer">
      <div class="cotizador-drawer-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <div style="width: 32px; height: 32px; border-radius: 6px; background: rgba(37, 99, 235, 0.12); color: #2563eb; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
            <i data-lucide="sparkles" style="width: 18px; height: 18px;"></i>
          </div>
          <div>
            <div style="font-weight: 700; font-size: 0.95rem; color: var(--text-primary); line-height: 1.2;">Asistente de Presupuesto</div>
            <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 2px;">Cuadrilla MO, Traslado y Viáticos Clara</div>
          </div>
        </div>
        <button type="button" onclick="window.toggleAsistenteCotizadorTicket('${t.id}')" style="background: none; border: none; cursor: pointer; color: var(--text-muted); font-size: 1.3rem; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; border-radius: 4px; line-height: 1;">✕</button>
      </div>

      <div class="cotizador-drawer-body">
        <div style="font-size: 0.74rem; color: var(--text-secondary); background: rgba(37, 99, 235, 0.05); border: 1px solid rgba(37, 99, 235, 0.2); padding: 0.5rem 0.75rem; border-radius: 6px; display: flex; align-items: center; gap: 6px;">
          <i data-lucide="info" style="width: 14px; height: 14px; color: #2563eb; flex-shrink: 0;"></i>
          <span>Ajusta las variables operativas y haz clic en <strong>"Cargar a la Tabla de Excel"</strong> para transferir las partidas a la cotización.</span>
        </div>

        <!-- TARJETA 1: MANO DE OBRA (ZFAC02) -->
        <div style="background: var(--bg-hover); border: 1px solid rgba(37, 99, 235, 0.2); border-radius: 6px; padding: 0.65rem; display: flex; flex-direction: column; gap: 0.45rem;">
          <div style="font-size: 0.75rem; font-weight: 700; color: #2563eb; display: flex; align-items: center; gap: 4px; border-bottom: 1px solid rgba(37, 99, 235, 0.15); padding-bottom: 0.35rem;">
            <i data-lucide="users" style="width: 13px; height: 13px;"></i> Paso 3 · Cuadrilla MO (ZFAC02)
          </div>
          <div style="display: flex; gap: 0.45rem;">
            <div style="flex: 1;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Días Proyecto</label>
              <input 
                type="number" 
                min="0.5" 
                step="0.5" 
                value="${asis.diasProyecto || 1}" 
                style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.78rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'diasProyecto', this.value)"
              />
            </div>
            <div style="flex: 2;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Cuadrilla Personas</label>
              <select 
                style="width: 100%; padding: 0.25rem 0.3rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                onchange="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'numPersonas', this.value)"
              >
                ${[1, 2, 3, 4, 5, 6].map(n => `
                  <option value="${n}" ${parseInt(asis.numPersonas, 10) === n ? 'selected' : ''}>
                    ${n} Pers: ${COTIZADOR_TARIFAS_CUADRILLA[n].titulo} (${formatMoney(COTIZADOR_TARIFAS_CUADRILLA[n].externo)}/d)
                  </option>
                `).join('')}
              </select>
            </div>
          </div>
          <div>
            <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Tarifa Aplicada</label>
            <select 
              style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
              onchange="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'tipoTarifaMo', this.value)"
            >
              <option value="externo" ${(asis.tipoTarifaMo || 'externo') === 'externo' ? 'selected' : ''}>Tarifa Lista (M.O. Externo)</option>
              <option value="euro" ${asis.tipoTarifaMo === 'euro' ? 'selected' : ''}>Tarifa Euro / Interno</option>
              <option value="socio" ${asis.tipoTarifaMo === 'socio' ? 'selected' : ''}>Tarifa Socio</option>
            </select>
          </div>
          <div>
            <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Descripción del Servicio</label>
            <input 
              type="text" 
              value="${(asis.descripcionServicio || '').replace(/"/g, '&quot;')}" 
              placeholder="ej. Instalación de refacciones en Camión Revolvedor" 
              style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
              oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'descripcionServicio', this.value)"
            />
          </div>
        </div>

        <!-- TARJETA 2: TRASLADO, KM Y CASETAS (ZFAC10) -->
        <div style="background: var(--bg-hover); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 6px; padding: 0.65rem; display: flex; flex-direction: column; gap: 0.45rem;">
          <div style="font-size: 0.75rem; font-weight: 700; color: #10b981; display: flex; align-items: center; gap: 4px; border-bottom: 1px solid rgba(16, 185, 129, 0.15); padding-bottom: 0.35rem;">
            <i data-lucide="map-pin" style="width: 13px; height: 13px;"></i> Paso 4 · Traslado y Casetas (ZFAC10)
          </div>
          <div style="display: flex; gap: 0.45rem;">
            <div style="flex: 1;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Origen</label>
              <input 
                type="text" 
                value="${(asis.origen || 'CDMX').replace(/"/g, '&quot;')}" 
                style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'origen', this.value)"
              />
            </div>
            <div style="flex: 1;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Destino</label>
              <input 
                type="text" 
                value="${(asis.destino || '').replace(/"/g, '&quot;')}" 
                placeholder="Ubicación/Obra" 
                style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'destino', this.value)"
              />
            </div>
          </div>
          <div style="display: flex; gap: 0.45rem; align-items: flex-end;">
            <div style="flex: 1;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Distancia (KM)</label>
              <input 
                type="number" 
                min="0" 
                value="${asis.km || 0}" 
                style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'km', this.value)"
              />
            </div>
            <div style="flex: 1;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;" title="Precio de venta unitario facturado al cliente en SAP partida ZFAC10">
                Factor $/KM <span style="font-size: 0.60rem; color: #2563eb; font-weight: 700;">(Cobro Cliente)</span>
              </label>
              <input 
                type="number" 
                min="1" 
                step="0.5" 
                value="${asis.factorKm !== undefined ? asis.factorKm : (COTIZADOR_PARAMETROS.factorKm || 11)}" 
                style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'factorKm', this.value)"
              />
            </div>
            <div style="display: flex; align-items: center; gap: 3px; padding-bottom: 0.35rem;">
              <input 
                type="checkbox" 
                id="cot-asis-idavuelta-km-${t.id}"
                ${asis.idaYVueltaKm !== false ? 'checked' : ''} 
                onchange="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'idaYVueltaKm', this.checked)"
                style="margin: 0; cursor: pointer;"
              />
              <label for="cot-asis-idavuelta-km-${t.id}" style="font-size: 0.68rem; color: var(--text-muted); cursor: pointer; white-space: nowrap;">Ida y vta (x2)</label>
            </div>
          </div>
          <div style="font-size: 0.63rem; color: var(--text-muted); margin-top: -2px;">
            ℹ️ Venta Cliente (ZFAC10): <span id="cot-asis-subtotal-km-preview-${t.id}"><strong>${(asis.km || 0) * (asis.idaYVueltaKm !== false ? 2 : 1)} KM</strong> × <strong>$${asis.factorKm !== undefined ? asis.factorKm : (COTIZADOR_PARAMETROS.factorKm || 11)}</strong> = <strong style="color: #2563eb;">${formatMoney(((asis.km || 0) * (asis.idaYVueltaKm !== false ? 2 : 1)) * (parseFloat(asis.factorKm !== undefined ? asis.factorKm : COTIZADOR_PARAMETROS.factorKm) || 11))}</strong></span>
          </div>

          <!-- Estimación de Gasolina para Clara -->
          <div style="padding: 0.4rem 0.5rem; background: rgba(34, 197, 94, 0.07); border: 1px dashed rgba(34, 197, 94, 0.35); border-radius: 5px; margin-top: 0.15rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem;">
              <span style="font-size: 0.68rem; font-weight: 700; color: #16a34a; display: flex; align-items: center; gap: 4px;">
                <i data-lucide="fuel" style="width: 12px; height: 12px;"></i> Gasolina Tarjeta Clara (Fondeo Técnico)
              </span>
              <span style="font-size: 0.61rem; color: var(--text-muted);">Gasto operativo</span>
            </div>
            <div style="display: flex; gap: 0.45rem;">
              <div style="flex: 1;">
                <label style="font-size: 0.63rem; color: var(--text-muted); font-weight: 600;">Rendimiento (KM/L)</label>
                <input 
                  type="number" 
                  min="1" 
                  step="0.5" 
                  value="${asis.rendimientoKml !== undefined ? asis.rendimientoKml : (COTIZADOR_PARAMETROS.rendimientoKml || 9)}" 
                  style="width: 100%; padding: 0.2rem 0.35rem; font-size: 0.74rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                  oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'rendimientoKml', this.value)"
                />
              </div>
              <div style="flex: 1;">
                <label style="font-size: 0.63rem; color: var(--text-muted); font-weight: 600;">Precio Gasolina ($/L)</label>
                <input 
                  type="number" 
                  min="1" 
                  step="0.5" 
                  value="${asis.precioCombustible !== undefined ? asis.precioCombustible : (COTIZADOR_PARAMETROS.precioCombustible || 30)}" 
                  style="width: 100%; padding: 0.2rem 0.35rem; font-size: 0.74rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                  oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'precioCombustible', this.value)"
                />
              </div>
            </div>
            <div style="font-size: 0.64rem; color: var(--text-secondary); margin-top: 0.25rem;">
              Fórmula Clara: <span id="cot-clara-gas-formula-${t.id}"><strong>${(asis.km || 0) * (asis.idaYVueltaKm !== false ? 2 : 1)} KM</strong> ÷ <strong>${asis.rendimientoKml !== undefined ? asis.rendimientoKml : (COTIZADOR_PARAMETROS.rendimientoKml || 9)} km/L</strong> × <strong>$${asis.precioCombustible !== undefined ? asis.precioCombustible : (COTIZADOR_PARAMETROS.precioCombustible || 30)}/L</strong> = <strong style="color: #16a34a;">${formatMoney(draft.claraCombustible || 0)}</strong></span>
            </div>
          </div>
          <div style="display: flex; gap: 0.45rem; align-items: flex-end;">
            <div style="flex: 1;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">Casetas Peaje ($)</label>
              <input 
                type="number" 
                min="0" 
                step="50" 
                value="${asis.casetasMonto || 0}" 
                placeholder="0.00"
                style="width: 100%; padding: 0.25rem 0.4rem; font-size: 0.76rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'casetasMonto', this.value)"
              />
            </div>
            <div style="display: flex; align-items: center; gap: 3px; padding-bottom: 0.35rem;">
              <input 
                type="checkbox" 
                id="cot-asis-idavuelta-cas-${t.id}"
                ${asis.idaYVueltaCasetas !== false ? 'checked' : ''} 
                onchange="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'idaYVueltaCasetas', this.checked)"
                style="margin: 0; cursor: pointer;"
              />
              <label for="cot-asis-idavuelta-cas-${t.id}" style="font-size: 0.68rem; color: var(--text-muted); cursor: pointer; white-space: nowrap;">Ida y vta (x2)</label>
            </div>
          </div>
        </div>

        <!-- TARJETA 3: VIÁTICOS Y HOSPEDAJE (ZFAC05) -->
        <div style="background: var(--bg-hover); border: 1px solid rgba(139, 92, 246, 0.2); border-radius: 6px; padding: 0.65rem; display: flex; flex-direction: column; gap: 0.45rem;">
          <div style="font-size: 0.75rem; font-weight: 700; color: #8b5cf6; display: flex; align-items: center; gap: 4px; border-bottom: 1px solid rgba(139, 92, 246, 0.15); padding-bottom: 0.35rem;">
            <i data-lucide="hotel" style="width: 13px; height: 13px;"></i> Paso 5 · Viáticos Campo (ZFAC05)
          </div>
          <div style="display: flex; gap: 0.5rem; align-items: flex-end;">
            <div style="flex: 1; min-width: 0;">
              <label id="cot-asis-label-alimentos-${t.id}" style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600; display: block; margin-bottom: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="Días Alimentos ($${COTIZADOR_PARAMETROS.cuotaAlimentos || 550} por persona/día)">
                Días Alimentos ($${COTIZADOR_PARAMETROS.cuotaAlimentos || 550} pp)
              </label>
              <input 
                type="number" 
                min="0" 
                id="cot-asis-dias-alimentos-${t.id}"
                value="${asis.diasAlimentos !== undefined ? asis.diasAlimentos : 1}" 
                style="width: 100%; padding: 0.28rem 0.45rem; font-size: 0.78rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'diasAlimentos', this.value)"
              />
            </div>
            <div style="flex: 1; min-width: 0;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600; display: block; margin-bottom: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="Noches Hospedaje">
                Noches Hospedaje
              </label>
              <input 
                type="number" 
                min="0" 
                id="cot-asis-noches-hospedaje-${t.id}"
                value="${asis.nochesHospedaje !== undefined ? asis.nochesHospedaje : 1}" 
                style="width: 100%; padding: 0.28rem 0.45rem; font-size: 0.78rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'nochesHospedaje', this.value)"
              />
            </div>
          </div>
          <div style="display: flex; gap: 0.5rem; align-items: flex-end;">
            <div style="flex: 1; min-width: 0;">
              <label style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600; display: block; margin-bottom: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="Hospedaje Tarifa/Noche ($)">
                Hospedaje Tarifa/Noche ($)
              </label>
              <input 
                type="number" 
                min="0" 
                step="100" 
                id="cot-asis-precio-hospedaje-${t.id}"
                value="${parseFloat(asis.precioHospedajeManual) > 0 ? asis.precioHospedajeManual : (COTIZADOR_TARIFAS_HOSPEDAJE[parseInt(asis.numPersonas, 10) || 2] || 1500)}" 
                placeholder="Auto por personas"
                style="width: 100%; padding: 0.28rem 0.45rem; font-size: 0.78rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'precioHospedajeManual', this.value)"
              />
            </div>
            <div style="flex: 1; min-width: 0;">
              <label id="cot-asis-label-noches-fuera-${t.id}" style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600; display: block; margin-bottom: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="Noches Fuera ($${COTIZADOR_PARAMETROS.cuotaNocheFuera || 300} por persona)">
                Noches Fuera ($${COTIZADOR_PARAMETROS.cuotaNocheFuera || 300} pp)
              </label>
              <input 
                type="number" 
                min="0" 
                id="cot-asis-noches-fuera-${t.id}"
                value="${asis.nochesPorFuera || 0}" 
                style="width: 100%; padding: 0.28rem 0.45rem; font-size: 0.78rem; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); box-sizing: border-box;"
                oninput="window.actualizarParametroCotizadorTicket('${t.id}', 'asistente', 'nochesPorFuera', this.value)"
              />
            </div>
          </div>
          <div style="font-size: 0.65rem; color: var(--text-muted); line-height: 1.35; background: rgba(139, 92, 246, 0.05); border: 1px dashed rgba(139, 92, 246, 0.25); border-radius: 5px; padding: 0.4rem 0.55rem; display: flex; flex-direction: column; gap: 2px;">
            <div id="cot-asis-viaticos-alim-calc-${t.id}">
              🍽️ Alimentos: <strong>${(asis.diasAlimentos !== undefined ? asis.diasAlimentos : 1)} día(s)</strong> × <strong>${(parseInt(asis.numPersonas, 10) || 2)} pers</strong> × <strong>$${COTIZADOR_PARAMETROS.cuotaAlimentos || 550}</strong> = <strong style="color: #8b5cf6;">${formatMoney(((parseFloat(asis.diasAlimentos) !== undefined ? parseFloat(asis.diasAlimentos) : 1) || 0) * (parseInt(asis.numPersonas, 10) || 2) * (COTIZADOR_PARAMETROS.cuotaAlimentos || 550))}</strong>
            </div>
            <div id="cot-asis-viaticos-hosp-calc-${t.id}">
              🏨 Hospedaje: <strong>${(asis.nochesHospedaje !== undefined ? asis.nochesHospedaje : 1)} noche(s)</strong> × <strong>${formatMoney(parseFloat(asis.precioHospedajeManual) > 0 ? asis.precioHospedajeManual : (COTIZADOR_TARIFAS_HOSPEDAJE[parseInt(asis.numPersonas, 10) || 2] || 1500))}</strong> = <strong style="color: #8b5cf6;">${formatMoney(((parseFloat(asis.nochesHospedaje) !== undefined ? parseFloat(asis.nochesHospedaje) : 1) || 0) * (parseFloat(asis.precioHospedajeManual) > 0 ? parseFloat(asis.precioHospedajeManual) : (COTIZADOR_TARIFAS_HOSPEDAJE[parseInt(asis.numPersonas, 10) || 2] || 1500)))}</strong>
            </div>
            <div id="cot-asis-hospedaje-ref-hint-${t.id}" style="color: var(--text-muted); font-size: 0.62rem; margin-top: 1px;">
              Tarifa ref. (${(parseInt(asis.numPersonas, 10) || 2)}p): <strong>${formatMoney(COTIZADOR_TARIFAS_HOSPEDAJE[parseInt(asis.numPersonas, 10) || 2] || 1500)}</strong> · Ref: ${[1, 2, 3, 4, 5, 6].map(p => `${p}p: $${Math.round((COTIZADOR_TARIFAS_HOSPEDAJE[p] || 1000)/100)/10}k`).join(', ')}
            </div>
          </div>
        </div>

        <!-- BANNER VERDE: SOLICITUD DE FONDEO CLARA (ANTICIPO OPERATIVO) -->
        <div style="background: linear-gradient(135deg, rgba(34, 197, 94, 0.1) 0%, rgba(16, 185, 129, 0.05) 100%); border: 1px solid rgba(34, 197, 94, 0.35); border-radius: 6px; padding: 0.65rem 0.85rem; display: flex; flex-direction: column; gap: 0.45rem;">
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <div style="width: 24px; height: 24px; border-radius: 5px; background: rgba(34, 197, 94, 0.2); color: #16a34a; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                <i data-lucide="credit-card" style="width: 13px; height: 13px;"></i>
              </div>
              <div>
                <div style="font-size: 0.72rem; font-weight: 700; color: #16a34a; text-transform: uppercase; letter-spacing: 0.5px;">
                  Solicitud de Clara (Fondeo Técnico)
                </div>
                <div style="font-size: 0.62rem; color: var(--text-muted);">Gasto operativo a fondear en tarjeta de viáticos del técnico</div>
              </div>
            </div>
            <button 
              type="button" 
              onclick="window.copiarResumenClaraTicket('${t.id}')"
              class="btn-secondary" 
              style="padding: 0.25rem 0.5rem; font-size: 0.7rem; font-weight: 600; border-radius: 4px; border: 1px solid rgba(34, 197, 94, 0.4); background: #ffffff; color: #16a34a; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;"
              title="Copiar desglose para solicitud de tarjeta Clara"
            >
              <i data-lucide="copy" style="width: 11px; height: 11px;"></i> Copiar
            </button>
          </div>

          <div style="display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.73rem; color: var(--text-secondary); background: rgba(255, 255, 255, 0.6); padding: 0.45rem 0.6rem; border-radius: 4px; border: 1px solid rgba(34, 197, 94, 0.2);">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span>⛽ Gasolina: <strong id="cot-clara-gas-${t.id}">${formatMoney(draft.claraCombustible || 0)}</strong></span>
              <span id="cot-clara-gas-detail-${t.id}" style="font-size: 0.66rem; color: var(--text-muted);">${(asis.km || 0) * (asis.idaYVueltaKm !== false ? 2 : 1)} km ÷ ${asis.rendimientoKml || 9} km/l × $${asis.precioCombustible || 30}/L</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span>🛣️ Casetas: <strong id="cot-clara-casetas-${t.id}">${formatMoney(draft.claraCasetas || 0)}</strong></span>
              <span id="cot-clara-casetas-detail-${t.id}" style="font-size: 0.66rem; color: var(--text-muted);">${parseFloat(asis.casetasMonto || 0) > 0 ? (asis.idaYVueltaCasetas !== false ? 'Ida y vuelta (x2)' : 'Un sentido') : 'Sin peajes'}</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span>🏨 Viáticos: <strong id="cot-clara-viaticos-${t.id}">${formatMoney(draft.claraViaticos || (draft.claraHospedaje + draft.claraAlimentos) || 0)}</strong></span>
              <span id="cot-clara-viaticos-detail-${t.id}" style="font-size: 0.66rem; color: var(--text-muted);">(Hospedaje: ${formatMoney(draft.claraHospedaje || 0)} + Alimentos: ${formatMoney(draft.claraAlimentos || 0)})</span>
            </div>
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid rgba(34, 197, 94, 0.2); padding-top: 0.35rem; margin-top: 0.1rem;">
            <span style="font-size: 0.68rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600;">Total Fondeo Clara</span>
            <span id="cot-clara-total-${t.id}" style="font-size: 1.05rem; font-weight: 800; color: #16a34a;">${formatMoney(draft.claraTotal || 0)}</span>
          </div>
        </div>

      </div>

      <div class="cotizador-drawer-footer">
        <button type="button" class="btn-secondary" onclick="window.toggleAsistenteCotizadorTicket('${t.id}')" style="padding: 0.45rem 0.85rem; font-size: 0.78rem;">
          Cerrar
        </button>
        <button 
          type="button" 
          onclick="window.cargarConceptosAsistenteEnCotizacion('${t.id}')"
          class="btn-primary" 
          style="padding: 0.48rem 1.15rem; font-size: 0.82rem; font-weight: 700; background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); border-color: #2563eb; color: #ffffff; cursor: pointer; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px; box-shadow: var(--shadow-sm);"
        >
          <i data-lucide="sparkles" style="width: 15px; height: 15px;"></i>
          ⚡ Cargar a la Tabla de Excel
        </button>
      </div>
    </div>
  </div>
  `;
}

function generarDatosExportacionExcel(ticketId) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft) return null;

  const items = draft.items || [];
  const asis = draft.asistente || {};
  const linea = draft.linea || 'CON';

  const headers = [
    'No artic',
    'Descr',
    'Descr Larga',
    'Unidad de N',
    'Canti',
    'PxU',
    'Descuento',
    'Precio Neto',
    'Total',
    'Costo unit',
    'Total costo'
  ];

  const rows = [];
  let sumCanti = 0;
  let sumTotalNeto = 0;
  let sumTotalCosto = 0;

  items.forEach(it => {
    const cant = parseFloat(it.cantidad) || 0;
    const pu = parseFloat(it.precioUnitario) || 0;
    const descPct = (it.descuento !== undefined && it.descuento !== null && it.descuento !== '')
      ? (parseFloat(it.descuento) || 0)
      : 0;
    const pNeto = pu * (1 - descPct / 100);
    const totNeto = cant * pNeto;
    const cUnit = parseFloat(it.costoUnitario) || 0;
    const totCosto = cant * cUnit;

    sumCanti += cant;
    sumTotalNeto += totNeto;
    sumTotalCosto += totCosto;

    rows.push([
      it.codigo || '',
      it.marca || '',
      it.descripcion || '',
      it.unidad || linea,
      cant.toFixed(2),
      pu.toFixed(2),
      descPct > 0 ? (descPct.toFixed(2) + '%') : '0.00%',
      pNeto.toFixed(2),
      totNeto.toFixed(2),
      cUnit.toFixed(2),
      totCosto.toFixed(2)
    ]);
  });

  // TSV representation
  let tsv = headers.join('\t') + '\r\n';
  rows.forEach(r => {
    tsv += r.join('\t') + '\r\n';
  });
  tsv += `TOTALES\t\t\t\t${sumCanti.toFixed(2)}\t\t\t\t${sumTotalNeto.toFixed(2)}\t\t${sumTotalCosto.toFixed(2)}\r\n`;
  tsv += `\r\n`;
  tsv += `RESUMEN FINANCIERO\r\n`;
  tsv += `Subtotal Lista:\t${(draft.subtotalLista || sumTotalNeto).toFixed(2)}\r\n`;
  tsv += `Descuentos:\t-${(draft.descuentoTotal || 0).toFixed(2)}\r\n`;
  tsv += `Subtotal Neto:\t${(draft.subtotal || sumTotalNeto).toFixed(2)}\r\n`;
  tsv += `IVA (16%):\t${(draft.iva || 0).toFixed(2)}\r\n`;
  tsv += `TOTAL COTIZADO:\t${(draft.total || sumTotalNeto).toFixed(2)}\r\n`;

  // Clara table
  const kmTotal = (parseFloat(asis.km) || 0) * (asis.idaYVueltaKm !== false ? 2 : 1);
  tsv += `\r\n`;
  tsv += `SOLICITUD DE CLARA (CÁLCULO DE VIÁTICOS)\r\n`;
  tsv += `Kilometraje\tPrecio combustible\tRendimiento km/l\tCasetas\tViaticos hospedaje\tAlimentos / Noches fuera\tTotal a pedir\r\n`;
  tsv += `${kmTotal} KM\t$${(parseFloat(asis.precioCombustible) || 30).toFixed(2)}\t${parseFloat(asis.rendimientoKml) || 9}\t${(draft.claraCasetas || 0).toFixed(2)}\t${(draft.claraHospedaje || 0).toFixed(2)}\t${(draft.claraAlimentos || 0).toFixed(2)}\t${(draft.claraTotal || 0).toFixed(2)}\r\n`;

  // HTML representation for Excel copy/paste
  let html = `<table border="1" style="border-collapse:collapse; font-family:Calibri,Arial,sans-serif; font-size:11pt;">`;
  html += `<thead><tr style="background:#F2F2F2; font-weight:bold;">`;
  headers.forEach(h => {
    const align = ['Canti','PxU','Descuento','Precio Neto','Total','Costo unit','Total costo'].includes(h) ? 'right' : (['Unidad de N'].includes(h) ? 'center' : 'left');
    html += `<th style="border:1px solid #000; padding:4px 8px; text-align:${align};">${h}</th>`;
  });
  html += `</tr></thead><tbody>`;

  rows.forEach(r => {
    html += `<tr>`;
    r.forEach((cell, idx) => {
      const isYellow = idx === 4;
      const isNum = idx >= 4;
      const align = isNum ? 'right' : (idx === 3 ? 'center' : 'left');
      const bg = isYellow ? 'background:#FFFF00;' : '';
      html += `<td style="border:1px solid #000; padding:4px 8px; text-align:${align}; ${bg}">${cell}</td>`;
    });
    html += `</tr>`;
  });

  html += `<tr style="font-weight:bold; background:#EAEAEA;">`;
  html += `<td colspan="4" style="border:1px solid #000; padding:4px 8px;">TOTALES</td>`;
  html += `<td style="border:1px solid #000; padding:4px 8px; text-align:right; background:#FFFF00;">${sumCanti.toFixed(2)}</td>`;
  html += `<td style="border:1px solid #000; padding:4px 8px;"></td>`;
  html += `<td style="border:1px solid #000; padding:4px 8px;"></td>`;
  html += `<td style="border:1px solid #000; padding:4px 8px;"></td>`;
  html += `<td style="border:1px solid #000; padding:4px 8px; text-align:right;">${sumTotalNeto.toFixed(2)}</td>`;
  html += `<td style="border:1px solid #000; padding:4px 8px;"></td>`;
  html += `<td style="border:1px solid #000; padding:4px 8px; text-align:right;">${sumTotalCosto.toFixed(2)}</td>`;
  html += `</tr>`;

  html += `<tr><td colspan="11" style="height:10px; border:none;"></td></tr>`;
  html += `<tr style="font-weight:bold;"><td colspan="8" style="border:1px solid #000; text-align:right;">SUBTOTAL LISTA:</td><td colspan="3" style="border:1px solid #000; text-align:right;">$${(draft.subtotalLista || sumTotalNeto).toFixed(2)}</td></tr>`;
  html += `<tr style="font-weight:bold;"><td colspan="8" style="border:1px solid #000; text-align:right;">DESCUENTOS:</td><td colspan="3" style="border:1px solid #000; text-align:right; color:red;">-$${(draft.descuentoTotal || 0).toFixed(2)}</td></tr>`;
  html += `<tr style="font-weight:bold;"><td colspan="8" style="border:1px solid #000; text-align:right;">SUBTOTAL NETO:</td><td colspan="3" style="border:1px solid #000; text-align:right;">$${(draft.subtotal || sumTotalNeto).toFixed(2)}</td></tr>`;
  html += `<tr style="font-weight:bold;"><td colspan="8" style="border:1px solid #000; text-align:right;">IVA (16%):</td><td colspan="3" style="border:1px solid #000; text-align:right;">$${(draft.iva || 0).toFixed(2)}</td></tr>`;
  html += `<tr style="font-weight:bold; background:#D9E1F2;"><td colspan="8" style="border:2px solid #000; text-align:right; font-size:12pt;">TOTAL COTIZADO:</td><td colspan="3" style="border:2px solid #000; text-align:right; font-size:12pt; color:#1F4E79;">$${(draft.total || sumTotalNeto).toFixed(2)}</td></tr>`;

  html += `<tr><td colspan="11" style="height:15px; border:none;"></td></tr>`;
  html += `<tr><td colspan="7" style="border:2px solid #000; background:#C6EFCE; font-weight:bold; text-align:center; padding:6px; font-size:11pt;">SOLICITUD DE CLARA (Cálculo de viáticos)</td><td colspan="4" style="border:none;"></td></tr>`;
  html += `<tr style="background:#E2EFDA; font-weight:bold; text-align:center;">`;
  html += `<th style="border:1px solid #000; padding:4px;">Kilometraje</th>`;
  html += `<th style="border:1px solid #000; padding:4px;">Precio combustible</th>`;
  html += `<th style="border:1px solid #000; padding:4px;">Rendimiento km/l</th>`;
  html += `<th style="border:1px solid #000; padding:4px;">Casetas</th>`;
  html += `<th style="border:1px solid #000; padding:4px;">Viaticos hospedaje</th>`;
  html += `<th style="border:1px solid #000; padding:4px;">Alimentos / Fuera</th>`;
  html += `<th style="border:1px solid #000; padding:4px; background:#A9D08E;">Total a pedir</th>`;
  html += `<td colspan="4" style="border:none;"></td>`;
  html += `</tr>`;
  html += `<tr>`;
  html += `<td style="border:1px solid #000; text-align:center; padding:4px;">${kmTotal} KM</td>`;
  html += `<td style="border:1px solid #000; text-align:right; padding:4px;">$${(parseFloat(asis.precioCombustible) || 30).toFixed(2)}</td>`;
  html += `<td style="border:1px solid #000; text-align:center; padding:4px;">${parseFloat(asis.rendimientoKml) || 9} km/l</td>`;
  html += `<td style="border:1px solid #000; text-align:right; padding:4px;">$${(draft.claraCasetas || 0).toFixed(2)}</td>`;
  html += `<td style="border:1px solid #000; text-align:right; padding:4px;">$${(draft.claraHospedaje || 0).toFixed(2)}</td>`;
  html += `<td style="border:1px solid #000; text-align:right; padding:4px;">$${(draft.claraAlimentos || 0).toFixed(2)}</td>`;
  html += `<td style="border:2px solid #000; text-align:right; padding:4px; font-weight:bold; background:#A9D08E;">$${(draft.claraTotal || 0).toFixed(2)}</td>`;
  html += `<td colspan="4" style="border:none;"></td>`;
  html += `</tr>`;
  html += `</tbody></table>`;

  return { tsv, html, sumCanti, sumTotalNeto, sumTotalCosto };
}

async function copiarTablaCotizacionExcel(ticketId) {
  const data = generarDatosExportacionExcel(ticketId);
  if (!data) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('No hay datos en la cotización para copiar.', 'warning');
    return;
  }

  let copied = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
    try {
      const typeText = 'text/plain';
      const typeHtml = 'text/html';
      const blobText = new Blob([data.tsv], { type: typeText });
      const blobHtml = new Blob([data.html], { type: typeHtml });
      const item = new ClipboardItem({ [typeText]: blobText, [typeHtml]: blobHtml });
      await navigator.clipboard.write([item]);
      copied = true;
    } catch (e) {
      console.warn('[CopiarExcel] Error ClipboardItem:', e);
    }
  }

  if (!copied && typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(data.tsv);
      copied = true;
    } catch (e) {
      console.warn('[CopiarExcel] Error writeText:', e);
    }
  }

  if (copied) {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('📋 Tabla copiada con formato Excel. Pégala directamente en Excel o Sheets con Ctrl+V.', 'success');
    }
  } else {
    mostrarModalVistaExcel(ticketId);
  }
}

function descargarCsvCotizacionExcel(ticketId) {
  if (typeof document === 'undefined') return;
  const data = generarDatosExportacionExcel(ticketId);
  if (!data) return;

  const csvContent = '\uFEFF' + data.tsv.replace(/\t/g, ',');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Cotizacion_Ticket_${ticketId}_SAP_Excel.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  if (typeof mostrarNotificacion === 'function') {
    mostrarNotificacion('Archivo CSV para Excel descargado.', 'success');
  }
}

function mostrarModalVistaExcel(ticketId) {
  if (typeof document === 'undefined') return;
  const data = generarDatosExportacionExcel(ticketId);
  if (!data) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('No hay datos en la cotización.', 'warning');
    return;
  }

  const existing = document.getElementById('modal-vista-excel-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'modal-vista-excel-overlay';
  overlay.className = 'modal-overlay';
  overlay.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.65); z-index:999999; display:flex; align-items:center; justify-content:center; padding:1rem; backdrop-filter:blur(3px);';

  overlay.innerHTML = `
    <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:8px; width:100%; max-width:850px; max-height:90vh; display:flex; flex-direction:column; box-shadow:var(--shadow-xl); overflow:hidden;">
      <div style="display:flex; justify-content:space-between; align-items:center; background:#0f172a; color:#ffffff; padding:0.75rem 1rem;">
        <span style="font-weight:700; font-size:0.9rem; display:inline-flex; align-items:center; gap:6px;">
          <i data-lucide="sheet" style="width:16px;height:16px;color:#4ade80;"></i> Vista y Copiado de Tabla para Excel (TSV)
        </span>
        <button type="button" onclick="this.closest('.modal-overlay').remove()" style="background:none; border:none; color:#ffffff; cursor:pointer; font-size:1.1rem; line-height:1;">&times;</button>
      </div>
      <div style="padding:1rem; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:0.75rem;">
        <div style="font-size:0.8rem; color:var(--text-secondary);">
          Haz clic en <strong>"Copiar Todo"</strong> para transferir la tabla directamente a tu portapapeles y pegarla con <code>Ctrl+V</code> en Excel, Google Sheets o SAP. También puedes seleccionar el texto directamente.
        </div>
        <textarea id="txt-area-excel-${ticketId}" readonly style="width:100%; height:280px; font-family:monospace; font-size:0.75rem; background:var(--bg-secondary); color:var(--text-primary); border:1px solid var(--border); border-radius:4px; padding:0.6rem; white-space:pre; overflow:auto; box-sizing:border-box;">${data.tsv}</textarea>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-secondary); border-top:1px solid var(--border); padding:0.65rem 1rem;">
        <button type="button" class="btn-secondary" onclick="this.closest('.modal-overlay').remove()" style="padding:0.4rem 0.85rem; font-size:0.8rem;">Cerrar</button>
        <div style="display:flex; gap:0.5rem;">
          <button type="button" onclick="const ta=document.getElementById('txt-area-excel-${ticketId}'); if(ta){ta.select(); document.execCommand('copy'); if(typeof mostrarNotificacion==='function') mostrarNotificacion('Copiado al portapapeles.', 'success');}" class="btn-secondary" style="padding:0.4rem 0.85rem; font-size:0.8rem; font-weight:600;">
            Seleccionar y Copiar
          </button>
          <button type="button" onclick="window.copiarTablaCotizacionExcel('${ticketId}'); this.closest('.modal-overlay').remove();" class="btn-primary" style="background:#16a34a; border-color:#16a34a; padding:0.4rem 1rem; font-size:0.8rem; font-weight:700;">
            Copiar con Formato Excel
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: overlay });
}

function generarHtmlCotizacionPdf(ticketId, opciones = {}) {
  const pool = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets : ((typeof window !== 'undefined' && Array.isArray(window.tickets)) ? window.tickets : ((typeof globalThis !== 'undefined' && Array.isArray(globalThis.tickets)) ? globalThis.tickets : []));
  const t = pool.find(x => x && (x.id === ticketId || x.folio === ticketId));
  if (!t) return null;

  const tempCot = (typeof window !== 'undefined' && window._tempCotizaciones) ? window._tempCotizaciones : ((typeof globalThis !== 'undefined' && globalThis._tempCotizaciones) ? globalThis._tempCotizaciones : {});
  const draft = (tempCot && tempCot[ticketId]) || t.cotizacionInterna;
  if (!draft || !Array.isArray(draft.items) || draft.items.length === 0) return null;

  const esCompleto = opciones.modo === 'completo';
  const asis = draft.asistente || {};
  const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);

  const fechaEmision = new Date().toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  const folioDoc = t.folio || t.id;
  const clienteNombre = t.cliente || t.empresa || 'Cliente General';
  const ubicacionObra = t.obra || t.ubicacion || asis.destino || 'En Sitio / Obra';
  const maquinaria = t.maquinaria || t.modelo || 'Equipo / Maquinaria';
  const serie = t.serie || 'S/N';
  const horometro = t.horometro ? `${t.horometro} hrs` : 'No especificado';
  const lineaDesc = {
    'CON': 'Construcción y Concreto',
    'MIN': 'Minería y Agregados',
    'IND': 'Industrial',
    'AGR': 'Agrícola',
    'REN': 'Rentas y Equipos'
  }[draft.linea] || draft.linea || 'General';

  const esc = typeof safeEscapeHTML === 'function' ? safeEscapeHTML : (typeof escapeHTML === 'function' ? escapeHTML : (s => String(s || '')));
  const modificadoPor = draft.modificadoPor || (typeof window.getCurrentUserDisplayName === 'function' ? window.getCurrentUserDisplayName() : 'Eurorep Postventa');

  // Partidas
  const rowsHtml = draft.items.map((item, idx) => {
    const pUnit = Number(item.precioUnitario) || 0;
    const descPct = Number(item.descuentoPct) || 0;
    const subtotal = Number(item.subtotal) || 0;
    const canti = Number(item.cantidad) || 1;
    const tipoLabel = {
      'mo': 'Mano de Obra',
      'refaccion': 'Refacción',
      'viaticos': 'Viáticos / Traslado'
    }[item.tipo] || 'Concepto';

    const clave = esc(item.clave || item.codigo || 'S/C');
    const desc = esc(item.descripcion || item.nombre || 'Sin descripción');

    return `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 8.5pt;">
        <td style="padding: 7px 6px; text-align: center; color: #64748b; font-weight: 600;">${idx + 1}</td>
        <td style="padding: 7px 6px; text-align: center;">
          <span style="font-size: 7pt; font-weight: 700; padding: 2px 6px; border-radius: 3px; background: #f1f5f9; color: #334155; text-transform: uppercase;">
            ${tipoLabel}
          </span>
        </td>
        <td style="padding: 7px 6px; font-family: monospace; font-size: 8pt; color: #334155; font-weight: 600;">${clave}</td>
        <td style="padding: 7px 8px; color: #1e293b; line-height: 1.35; font-weight: 500;">${desc}</td>
        <td style="padding: 7px 6px; text-align: center; font-weight: 600;">${canti} ${item.unidad || 'PZA'}</td>
        <td style="padding: 7px 6px; text-align: right; color: #475569;">${formatMoney(pUnit)}</td>
        <td style="padding: 7px 6px; text-align: center; color: ${descPct > 0 ? '#dc2626' : '#94a3b8'}; font-weight: ${descPct > 0 ? '700' : '400'};">
          ${descPct > 0 ? `${descPct}%` : '—'}
        </td>
        <td style="padding: 7px 8px; text-align: right; font-weight: 700; color: #0f172a;">${formatMoney(subtotal)}</td>
      </tr>
    `;
  }).join('');

  // Parámetros operativos (si existen)
  let paramsAsistenteHtml = '';
  if (asis && (asis.diasProyecto || asis.numPersonas || asis.km)) {
    const kmTotal = (Number(asis.km) || 0) * (asis.idaYVueltaKm !== false ? 2 : 1);
    paramsAsistenteHtml = `
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 7px 12px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; font-size: 8pt; color: #475569;">
        <div><strong>Logística Operativa:</strong> ${asis.numPersonas || 1} técnico(s) · ${asis.diasProyecto || 1} día(s) de servicio</div>
        <div><strong>Trayecto:</strong> ${esc(asis.origen || 'CDMX')} ➔ ${esc(asis.destino || ubicacionObra)} ${kmTotal > 0 ? `(${kmTotal} km totales)` : ''}</div>
      </div>
    `;
  }

  // Anexo interno de Clara (si esCompleto)
  let anexoClaraHtml = '';
  if (esCompleto) {
    const sumTotalCosto = draft.sumTotalCosto || (Array.isArray(draft.items) ? draft.items.reduce((acc, it) => acc + (Number(it.totalCosto) || 0), 0) : 0);
    const margenEstimado = (draft.subtotal || 0) - sumTotalCosto;
    const margenPct = draft.subtotal > 0 ? (margenEstimado / draft.subtotal * 100) : 0;
    const kmTotal = (Number(asis.km) || 0) * (asis.idaYVueltaKm !== false ? 2 : 1);

    anexoClaraHtml = `
      <div style="margin-top: 18px; border: 1.5px dashed #e8820c; border-radius: 8px; padding: 12px; background: #fffaf0; page-break-inside: avoid;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #fed7aa; padding-bottom: 6px; margin-bottom: 8px;">
          <span style="font-weight: 800; font-size: 9pt; color: #9a3412; text-transform: uppercase; letter-spacing: 0.5px;">
            🔒 ANEXO INTERNO DE OPERACIONES: TARJETA CLARA Y COSTOS EUROREP
          </span>
          <span style="font-size: 7.5pt; font-weight: 700; color: #c2410c; background: #ffedd5; padding: 2px 7px; border-radius: 4px;">USO INTERNO EXCLUSIVO</span>
        </div>
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; font-size: 8pt; margin-bottom: 8px;">
          <div style="background: #ffffff; padding: 6px 8px; border-radius: 4px; border: 1px solid #fed7aa;">
            <div style="color: #78350f; font-size: 7pt; text-transform: uppercase;">Combustible Clara:</div>
            <div style="font-weight: 700; color: #9a3412;">${formatMoney(draft.claraCombustible || 0)}</div>
            <div style="font-size: 6.5pt; color: #94a3b8;">${kmTotal} km @ ${asis.rendimientoKml || 9} km/l</div>
          </div>
          <div style="background: #ffffff; padding: 6px 8px; border-radius: 4px; border: 1px solid #fed7aa;">
            <div style="color: #78350f; font-size: 7pt; text-transform: uppercase;">Casetas de Autopista:</div>
            <div style="font-weight: 700; color: #9a3412;">${formatMoney(draft.claraCasetas || 0)}</div>
          </div>
          <div style="background: #ffffff; padding: 6px 8px; border-radius: 4px; border: 1px solid #fed7aa;">
            <div style="color: #78350f; font-size: 7pt; text-transform: uppercase;">Hospedaje de Técnicos:</div>
            <div style="font-weight: 700; color: #9a3412;">${formatMoney(draft.claraHospedaje || 0)}</div>
          </div>
          <div style="background: #ffffff; padding: 6px 8px; border-radius: 4px; border: 1px solid #fed7aa;">
            <div style="color: #78350f; font-size: 7pt; text-transform: uppercase;">Viáticos Alimentos:</div>
            <div style="font-weight: 700; color: #9a3412;">${formatMoney(draft.claraAlimentos || 0)}</div>
          </div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; background: #ffedd5; padding: 6px 10px; border-radius: 4px; font-size: 8.5pt;">
          <div>
            <strong style="color: #9a3412;">TOTAL SOLICITUD CLARA:</strong> 
            <span style="font-weight: 800; color: #7c2d12; margin-left: 4px;">${formatMoney(draft.claraTotal || 0)}</span>
          </div>
          <div style="text-align: right; font-size: 8pt; color: #78350f;">
            Costo Directo Eurorep: <strong>${formatMoney(sumTotalCosto)}</strong> · Margen Estimado: <strong style="color: #15803d;">${formatMoney(margenEstimado)} (${margenPct.toFixed(1)}%)</strong>
          </div>
        </div>
      </div>
    `;
  }

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Cotización ${esc(folioDoc)} - Eurorep</title>
  <style>
    @page {
      size: letter portrait;
      margin: 10mm 12mm 12mm 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 9pt;
      line-height: 1.4;
    }
    .header-container {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2.5px solid #e8820c;
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .company-brand {
      display: flex;
      flex-direction: column;
    }
    .company-name {
      font-size: 20pt;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: -0.5px;
      line-height: 1;
    }
    .company-name span {
      color: #e8820c;
    }
    .company-tagline {
      font-size: 7.5pt;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-top: 4px;
      font-weight: 600;
    }
    .doc-badge-box {
      text-align: right;
    }
    .doc-title {
      font-size: 13pt;
      font-weight: 900;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 2px;
    }
    .doc-folio {
      font-size: 11pt;
      font-weight: 800;
      color: #e8820c;
      margin-bottom: 4px;
    }
    .doc-meta {
      font-size: 7.5pt;
      color: #64748b;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 12px;
      font-size: 8.5pt;
    }
    .info-block div {
      margin-bottom: 3px;
    }
    .info-label {
      color: #64748b;
      font-weight: 600;
      display: inline-block;
      min-width: 90px;
    }
    .info-val {
      color: #0f172a;
      font-weight: 700;
    }
    table.items-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
      margin-bottom: 12px;
    }
    table.items-table th {
      background: #0f172a;
      color: #ffffff;
      padding: 7px 6px;
      font-size: 8pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .totals-container {
      display: flex;
      justify-content: flex-end;
      margin-top: 4px;
      margin-bottom: 14px;
      page-break-inside: avoid;
    }
    .totals-table {
      width: 280px;
      border-collapse: collapse;
      font-size: 8.5pt;
    }
    .totals-table td {
      padding: 4px 8px;
    }
    .totals-table tr.total-row {
      background: #0f172a;
      color: #ffffff;
      font-weight: 900;
      font-size: 11pt;
    }
    .totals-table tr.total-row td {
      padding: 8px 10px;
    }
    .conditions-box {
      border-top: 1px solid #cbd5e1;
      padding-top: 10px;
      margin-top: 8px;
      font-size: 7.5pt;
      color: #475569;
      line-height: 1.45;
      page-break-inside: avoid;
    }
    .signatures-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      margin-top: 24px;
      padding-top: 10px;
      page-break-inside: avoid;
    }
    .sig-box {
      text-align: center;
      border-top: 1px solid #94a3b8;
      padding-top: 6px;
      font-size: 8pt;
      color: #334155;
    }
  </style>
</head>
<body>
  <!-- ENCABEZADO -->
  <div class="header-container">
    <div class="company-brand">
      <div class="company-name">EURO<span>REP</span></div>
      <div class="company-tagline">Soluciones Integrales en Maquinaria y Postventa</div>
      <div style="font-size: 7.5pt; color: #64748b; margin-top: 4px;">
        Eurorep S.A. de C.V. · Ciudad de México, México
      </div>
    </div>
    <div class="doc-badge-box">
      <div class="doc-title">Cotización de Servicios</div>
      <div class="doc-folio">FOLIO: ${esc(folioDoc)}</div>
      <div class="doc-meta"><strong>Emisión:</strong> ${fechaEmision}</div>
      <div class="doc-meta"><strong>Vigencia:</strong> 15 Días Naturales</div>
      <div class="doc-meta"><strong>Moneda:</strong> Pesos Mexicanos (MXN)</div>
    </div>
  </div>

  <!-- DATOS DE CLIENTE Y SERVICIO -->
  <div class="info-grid">
    <div class="info-block">
      <div><span class="info-label">Cliente:</span> <span class="info-val">${esc(clienteNombre)}</span></div>
      <div><span class="info-label">Sitio / Obra:</span> <span class="info-val">${esc(ubicacionObra)}</span></div>
      <div><span class="info-label">Atención:</span> <span class="info-val">${esc(t.contacto || t.solicitante || 'A quien corresponda')}</span></div>
      <div><span class="info-label">Tipo Cliente:</span> <span class="info-val">${esc(draft.tipoCliente || 'Externo')}</span></div>
    </div>
    <div class="info-block">
      <div><span class="info-label">Equipo:</span> <span class="info-val">${esc(maquinaria)}</span></div>
      <div><span class="info-label">No. Serie:</span> <span class="info-val">${esc(serie)}</span></div>
      <div><span class="info-label">Horómetro:</span> <span class="info-val">${esc(horometro)}</span></div>
      <div><span class="info-label">Línea:</span> <span class="info-val">${esc(lineaDesc)}</span></div>
    </div>
  </div>

  <!-- PARÁMETROS OPERATIVOS -->
  ${paramsAsistenteHtml}

  <!-- TABLA DE PARTIDAS -->
  <table class="items-table">
    <thead>
      <tr>
        <th style="width: 4%;">#</th>
        <th style="width: 14%;">Tipo</th>
        <th style="width: 13%;">Clave</th>
        <th style="width: 33%;">Concepto / Descripción</th>
        <th style="width: 10%; text-align: center;">Cant.</th>
        <th style="width: 12%; text-align: right;">P. Unitario</th>
        <th style="width: 6%; text-align: center;">Desc.</th>
        <th style="width: 12%; text-align: right;">Importe</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <!-- TOTALES -->
  <div class="totals-container">
    <table class="totals-table">
      <tr>
        <td style="color: #64748b; font-weight: 600;">Subtotal de Lista:</td>
        <td style="text-align: right; font-weight: 700;">${formatMoney(draft.subtotalLista || draft.subtotal || 0)}</td>
      </tr>
      ${(draft.descuentoTotal > 0) ? `
        <tr>
          <td style="color: #dc2626; font-weight: 600;">Descuento Comercial:</td>
          <td style="text-align: right; color: #dc2626; font-weight: 700;">-${formatMoney(draft.descuentoTotal)}</td>
        </tr>
      ` : ''}
      <tr>
        <td style="color: #1e293b; font-weight: 700; border-top: 1px solid #e2e8f0;">Subtotal Neto:</td>
        <td style="text-align: right; font-weight: 700; border-top: 1px solid #e2e8f0;">${formatMoney(draft.subtotal || 0)}</td>
      </tr>
      <tr>
        <td style="color: #64748b;">I.V.A. (16%):</td>
        <td style="text-align: right; font-weight: 600;">${draft.incluirIva !== false ? formatMoney(draft.iva || 0) : '$0.00 (Exento / Sin IVA)'}</td>
      </tr>
      <tr class="total-row">
        <td>TOTAL (MXN):</td>
        <td style="text-align: right; color: #f59e0b;">${formatMoney(draft.total || 0)}</td>
      </tr>
    </table>
  </div>

  <!-- CONDICIONES COMERCIALES -->
  <div class="conditions-box">
    <div><strong>Términos y Condiciones Comerciales:</strong></div>
    <ul style="margin: 3px 0 0 16px; padding: 0;">
      <li>Los precios cotizados están expresados en Moneda Nacional (MXN) y son válidos por 15 días naturales a partir de la fecha de expedición.</li>
      <li>Refacciones cotizadas sujetas a existencia de stock o disponibilidad en planta de fabricante al momento de emitir la Orden de Compra.</li>
      <li>Los tiempos de ejecución de servicio en campo están sujetos a confirmación de agenda técnica y acceso sin demoras al equipo en sitio.</li>
      <li>No se incluyen maniobras extraordinarias ni refacciones no especificadas en la presente cotización.</li>
    </ul>
  </div>

  <!-- FIRMAS -->
  <div class="signatures-grid">
    <div class="sig-box">
      <div style="font-weight: 700; color: #0f172a;">${esc(modificadoPor)}</div>
      <div style="font-size: 7pt; color: #64748b;">Eurorep Postventa / Elaboró</div>
    </div>
    <div class="sig-box">
      <div style="font-weight: 700; color: #0f172a;">Aceptación y Conformidad</div>
      <div style="font-size: 7pt; color: #64748b;">Nombre, Firma y Sello del Cliente</div>
    </div>
  </div>

  <!-- ANEXO CLARA (OPCIONAL) -->
  ${anexoClaraHtml}
</body>
</html>`;
}

async function exportarCotizacionInternaPdf(ticketId, opciones = {}) {
  const t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x.id === ticketId) : null;
  if (!t) return;

  const html = generarHtmlCotizacionPdf(ticketId, opciones);
  if (!html) {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('La cotización no tiene partidas para generar el documento PDF.', 'warning');
    }
    return;
  }

  const folioDoc = String(t.folio || t.id).replace(/[^a-zA-Z0-9_\-]/g, '_');
  const esCompleto = opciones.modo === 'completo';
  const fileName = `Cotizacion_${folioDoc}${esCompleto ? '_Interna' : ''}.pdf`;

  if (opciones.soloVisualizar) {
    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      printWin.onload = function() {
        printWin.focus();
        printWin.print();
      };
    }
    return;
  }

  if (typeof html2pdf !== 'undefined') {
    const tempContainer = document.createElement('div');
    tempContainer.style.position = 'fixed';
    tempContainer.style.left = '-9999px';
    tempContainer.style.top = '0';
    tempContainer.style.width = '210mm';
    tempContainer.innerHTML = html;
    document.body.appendChild(tempContainer);

    const opt = {
      margin: [10, 10, 10, 10],
      filename: fileName,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, letterRendering: true, logging: false },
      jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' }
    };

    try {
      if (typeof mostrarNotificacion === 'function') {
        mostrarNotificacion('Compilando documento PDF...', 'info');
      }
      await html2pdf().from(tempContainer).set(opt).save();
      if (typeof mostrarNotificacion === 'function') {
        mostrarNotificacion(`✅ PDF ${fileName} descargado exitosamente.`, 'success');
      }
    } catch (err) {
      console.error('[Cotizador PDF] Error con html2pdf:', err);
      const printWin = window.open('', '_blank');
      if (printWin) {
        printWin.document.open();
        printWin.document.write(html);
        printWin.document.close();
        printWin.onload = function() {
          printWin.focus();
          printWin.print();
        };
      }
    } finally {
      if (tempContainer.parentNode) {
        document.body.removeChild(tempContainer);
      }
    }
  } else {
    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      printWin.onload = function() {
        printWin.focus();
        printWin.print();
      };
    }
  }
}

function mostrarModalExportarCotizacionPdf(ticketId) {
  if (typeof document === 'undefined') return;
  const t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x.id === ticketId) : null;
  if (!t) return;

  const draft = (window._tempCotizaciones && window._tempCotizaciones[ticketId]) || t.cotizacionInterna;
  if (!draft || !Array.isArray(draft.items) || draft.items.length === 0) {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('La cotización no tiene conceptos para exportar a PDF. Agrega al menos una partida.', 'warning');
    }
    return;
  }

  const existing = document.getElementById('modal-exportar-cot-pdf-overlay');
  if (existing) existing.remove();

  const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);
  const esc = typeof safeEscapeHTML === 'function' ? safeEscapeHTML : (typeof escapeHTML === 'function' ? escapeHTML : (s => String(s || '')));
  const folioDoc = t.folio || t.id;
  const totalCot = formatMoney(draft.total || 0);

  const overlay = document.createElement('div');
  overlay.id = 'modal-exportar-cot-pdf-overlay';
  overlay.className = 'modal-overlay';
  overlay.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.65); z-index:999999; display:flex; align-items:center; justify-content:center; padding:1rem; backdrop-filter:blur(3px);';

  overlay.innerHTML = `
    <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:10px; width:100%; max-width:540px; display:flex; flex-direction:column; box-shadow:var(--shadow-xl); overflow:hidden;">
      <div style="display:flex; justify-content:space-between; align-items:center; background:#0f172a; color:#ffffff; padding:0.9rem 1.25rem;">
        <div style="display:flex; align-items:center; gap:8px;">
          <div style="width:28px; height:28px; border-radius:6px; background:#dc2626; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
            <i data-lucide="file-text" style="width:16px;height:16px;color:#ffffff;"></i>
          </div>
          <div>
            <div style="font-weight:700; font-size:0.92rem; line-height:1.2;">Exportar Cotización en PDF</div>
            <div style="font-size:0.75rem; color:#94a3b8;">Folio: <strong>${esc(folioDoc)}</strong> · Total: <strong style="color:#fbbf24;">${totalCot} MXN</strong></div>
          </div>
        </div>
        <button type="button" onclick="this.closest('.modal-overlay').remove()" style="background:none; border:none; color:#ffffff; cursor:pointer; font-size:1.25rem; line-height:1; opacity:0.8;">&times;</button>
      </div>

      <div style="padding:1.25rem; display:flex; flex-direction:column; gap:0.9rem; background:var(--bg-card);">
        <div style="font-size:0.8rem; color:var(--text-secondary); line-height:1.4;">
          Selecciona el formato de documento PDF que deseas generar:
        </div>

        <div style="border:1.5px solid var(--border); border-radius:8px; padding:0.95rem; background:var(--bg-hover); display:flex; align-items:center; justify-content:space-between; gap:0.75rem; transition:border-color 0.2s ease; cursor:pointer;" onclick="window.exportarCotizacionInternaPdf('${ticketId}', { modo: 'cliente' }); this.closest('.modal-overlay').remove();">
          <div style="display:flex; align-items:flex-start; gap:10px;">
            <div style="width:36px; height:36px; border-radius:8px; background:rgba(37,99,235,0.12); color:#2563eb; display:flex; align-items:center; justify-content:center; flex-shrink:0; margin-top:2px;">
              <i data-lucide="file-check" style="width:20px;height:20px;"></i>
            </div>
            <div>
              <div style="font-weight:700; font-size:0.88rem; color:var(--text-primary); margin-bottom:2px;">
                PDF Comercial para Cliente
              </div>
              <div style="font-size:0.76rem; color:var(--text-muted); line-height:1.35;">
                Formato ejecutivo oficial. Muestra partidas, mano de obra, refacciones y totales con IVA. Oculta costos internos y gastos de tarjeta Clara.
              </div>
            </div>
          </div>
          <button type="button" class="btn-primary" style="padding:0.4rem 0.85rem; font-size:0.78rem; font-weight:700; white-space:nowrap; background:#2563eb; border-color:#2563eb; flex-shrink:0;">
            Descargar
          </button>
        </div>

        <div style="border:1.5px solid rgba(232,130,12,0.35); border-radius:8px; padding:0.95rem; background:rgba(232,130,12,0.04); display:flex; align-items:center; justify-content:space-between; gap:0.75rem; transition:border-color 0.2s ease; cursor:pointer;" onclick="window.exportarCotizacionInternaPdf('${ticketId}', { modo: 'completo' }); this.closest('.modal-overlay').remove();">
          <div style="display:flex; align-items:flex-start; gap:10px;">
            <div style="width:36px; height:36px; border-radius:8px; background:rgba(232,130,12,0.15); color:var(--accent); display:flex; align-items:center; justify-content:center; flex-shrink:0; margin-top:2px;">
              <i data-lucide="shield-check" style="width:20px;height:20px;"></i>
            </div>
            <div>
              <div style="font-weight:700; font-size:0.88rem; color:var(--text-primary); margin-bottom:2px; display:flex; align-items:center; gap:6px;">
                <span>PDF Completo (Operaciones / Clara)</span>
                <span style="font-size:0.65rem; background:rgba(232,130,12,0.15); color:var(--accent); padding:1px 5px; border-radius:3px; font-weight:800; text-transform:uppercase;">Interno</span>
              </div>
              <div style="font-size:0.76rem; color:var(--text-muted); line-height:1.35;">
                Incluye tabla comercial más el <strong>Anexo de Viáticos Clara</strong> (combustible, casetas, hospedaje) y análisis de margen para aprobación interna.
              </div>
            </div>
          </div>
          <button type="button" class="btn-primary" style="padding:0.4rem 0.85rem; font-size:0.78rem; font-weight:700; white-space:nowrap; background:var(--accent); border-color:var(--accent); flex-shrink:0;">
            Descargar
          </button>
        </div>

        <div style="border:1.5px solid var(--border); border-radius:8px; padding:0.85rem; background:var(--bg-hover); display:flex; align-items:center; justify-content:space-between; gap:0.75rem; cursor:pointer;" onclick="window.exportarCotizacionInternaPdf('${ticketId}', { modo: 'cliente', soloVisualizar: true }); this.closest('.modal-overlay').remove();">
          <div style="display:flex; align-items:center; gap:10px;">
            <div style="width:32px; height:32px; border-radius:6px; background:rgba(100,116,139,0.12); color:#64748b; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
              <i data-lucide="printer" style="width:18px;height:18px;"></i>
            </div>
            <div>
              <div style="font-weight:600; font-size:0.84rem; color:var(--text-primary);">Vista Previa / Imprimir Navegador</div>
              <div style="font-size:0.74rem; color:var(--text-muted);">Abre la ventana de impresión para elegir impresora física o Guardar como PDF.</div>
            </div>
          </div>
          <button type="button" class="btn-secondary" style="padding:0.35rem 0.75rem; font-size:0.76rem; font-weight:600; white-space:nowrap; flex-shrink:0;">
            Abrir
          </button>
        </div>
      </div>

      <div style="display:flex; justify-content:flex-end; align-items:center; background:var(--bg-hover); border-top:1px solid var(--border); padding:0.7rem 1.25rem;">
        <button type="button" class="btn-secondary" onclick="this.closest('.modal-overlay').remove()" style="padding:0.4rem 0.9rem; font-size:0.8rem;">
          Cancelar
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: overlay });
}

if (typeof window !== 'undefined') {
  window.generarHtmlCotizacionPdf = generarHtmlCotizacionPdf;
  window.exportarCotizacionInternaPdf = exportarCotizacionInternaPdf;
  window.mostrarModalExportarCotizacionPdf = mostrarModalExportarCotizacionPdf;
}

function renderTablaCotizacionTicket(ticketId) {
  const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);
  const draft = (window._tempCotizaciones && window._tempCotizaciones[ticketId]) || { items: [] };
  const items = draft.items || [];
  const asis = draft.asistente || {};

  if (items.length === 0) {
    return `
      <div class="empty-state" style="text-align: center; color: var(--text-muted); padding: 2.2rem 1rem;">
        <i data-lucide="calculator" style="width: 24px; height: 24px; color: var(--text-muted); opacity: 0.5; margin-bottom: 0.4rem; display: block; margin-left: auto; margin-right: auto;"></i>
        <div style="font-weight: 600; font-size: 0.88rem; color: var(--text-secondary); margin-bottom: 0.2rem;">Sin partidas en la cotización</div>
        <div style="font-size: 0.8rem; color: var(--text-muted);">
          Utiliza el <strong>🪄 Asistente Cuadrilla y Viáticos</strong> o agrega conceptos con los botones superiores.
        </div>
      </div>
    `;
  }

  let sumCanti = 0;
  let sumTotalCosto = 0;

  const isSavedMode = Boolean(draft.guardada && !draft.modoEdicion);

  let rowsHtml = '';
  items.forEach((item, index) => {
    const isRef = item.tipo === 'refaccion';
    const safeCodigo = (item.codigo || '').replace(/"/g, '&quot;');
    const safeMarca = (item.marca || '').replace(/"/g, '&quot;');
    const safeDesc = (item.descripcion || '').replace(/"/g, '&quot;');
    const safeUnidad = (item.unidad || draft.linea || 'CON').replace(/"/g, '&quot;');
    const cantVal = item.cantidad !== undefined ? item.cantidad : 1;
    const precioVal = item.precioUnitario !== undefined ? item.precioUnitario : 0;
    const descPct = item.descuento !== undefined ? item.descuento : 0;
    const costoVal = item.costoUnitario !== undefined ? item.costoUnitario : 0;

    const cantNum = parseFloat(cantVal) || 0;
    const puNum = parseFloat(precioVal) || 0;
    const descNum = parseFloat(descPct) || 0;
    const costoNum = parseFloat(costoVal) || 0;

    const precioNeto = puNum * (1 - (descNum / 100));
    const subtotal = cantNum * precioNeto;
    const totalCosto = cantNum * costoNum;

    sumCanti += cantNum;
    sumTotalCosto += totalCosto;

    if (isSavedMode) {
      rowsHtml += `
        <tr style="border-bottom: 1px solid var(--border); font-size: 0.82rem; color: var(--text-primary); transition: background 0.15s;" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='transparent'">
          <!-- Clave SAP -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; width: 90px;">
            <span style="font-family: var(--font-mono, monospace); font-weight: 700; color: #2563eb; background: rgba(37, 99, 235, 0.08); border: 1px solid rgba(37, 99, 235, 0.2); padding: 2px 6px; border-radius: 4px; font-size: 0.76rem; letter-spacing: 0.5px;">
              ${safeCodigo || '—'}
            </span>
          </td>

          <!-- Marca -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; width: 85px; color: var(--text-secondary); font-size: 0.8rem;">
            ${safeMarca || '—'}
          </td>

          <!-- Descripción / Alcance -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle;">
            <div style="font-weight: 600; color: var(--text-primary); font-size: 0.83rem; line-height: 1.35;">${safeDesc}</div>
          </td>

          <!-- Unidad -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: center; width: 65px;">
            <span style="background: var(--bg-hover); border: 1px solid var(--border); padding: 2px 7px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase;">
              ${safeUnidad}
            </span>
          </td>

          <!-- Cantidad -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: center; width: 65px; font-weight: 700; font-size: 0.84rem; color: var(--text-primary);">
            ${cantNum.toFixed(2)}
          </td>

          <!-- P. Unitario -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: right; width: 95px; font-family: var(--font-mono, monospace); font-size: 0.82rem; color: var(--text-secondary);">
            ${formatMoney(puNum)}
          </td>

          <!-- Descuento (%) -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: center; width: 70px;">
            ${descNum > 0 
              ? `<span style="background: rgba(220, 38, 38, 0.08); color: #dc2626; border: 1px solid rgba(220, 38, 38, 0.2); padding: 2px 5px; border-radius: 4px; font-size: 0.74rem; font-weight: 700;">-${descNum}%</span>` 
              : `<span style="color: var(--text-muted); font-size: 0.75rem;">0%</span>`}
          </td>

          <!-- Precio Neto (calculado) -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: right; width: 95px; font-weight: 600; color: var(--text-primary); font-family: var(--font-mono, monospace); font-size: 0.84rem;">
            <span id="cot-item-precioneto-${ticketId}-${index}">${formatMoney(precioNeto)}</span>
          </td>

          <!-- Subtotal / Importe (calculado) -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: right; width: 105px; font-weight: 800; color: var(--accent); font-family: var(--font-mono, monospace); font-size: 0.88rem;">
            <span id="cot-item-subtotal-${ticketId}-${index}">${formatMoney(subtotal)}</span>
          </td>

          <!-- Costo unit -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: right; width: 90px; font-family: var(--font-mono, monospace); font-size: 0.78rem; color: var(--text-muted);">
            ${formatMoney(costoNum)}
          </td>

          <!-- Total costo (calculado) -->
          <td style="padding: 0.65rem 0.75rem; vertical-align: middle; text-align: right; width: 95px; font-weight: 600; color: var(--text-secondary); font-family: var(--font-mono, monospace); font-size: 0.8rem;">
            <span id="cot-item-totalcosto-${ticketId}-${index}">${formatMoney(totalCosto)}</span>
          </td>

          <!-- Editar -->
          <td style="padding: 0.65rem 0.4rem; vertical-align: middle; text-align: center; width: 36px;">
            <button type="button" onclick="window.activarEdicionCotizacionTicket('${ticketId}')" class="action-btn" style="color: var(--accent); cursor: pointer; padding: 4px; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; background: none; border: none;" title="Modificar cotización">
              <i data-lucide="edit-2" style="width: 14px; height: 14px;"></i>
            </button>
          </td>
        </tr>
      `;
    } else {
      rowsHtml += `
        <tr style="border-bottom: 1px solid var(--border); font-size: 0.82rem; color: var(--text-primary); transition: background 0.15s;">
          <!-- Clave SAP -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; width: 90px;">
            <input 
              type="text" 
              id="cot-item-code-${ticketId}-${index}"
              value="${safeCodigo}" 
              placeholder="ZFAC..."
              style="width: 100%; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-family: var(--font-mono, monospace); font-size: 0.78rem; text-transform: uppercase; font-weight: 700; color: #2563eb; padding: 4px 6px; box-sizing: border-box;"
              oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'codigo', this.value.toUpperCase());"
            />
          </td>

          <!-- Marca -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; width: 85px;">
            <input 
              type="text" 
              value="${safeMarca}" 
              placeholder="Ref/Marca"
              style="width: 100%; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-size: 0.78rem; color: var(--text-secondary); padding: 4px 6px; box-sizing: border-box;"
              oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'marca', this.value);"
            />
          </td>

          <!-- Descripción / Alcance -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; position: relative;">
            <input 
              type="text" 
              class="input-cot-desc"
              id="cot-item-desc-${ticketId}-${index}"
              value="${safeDesc}" 
              placeholder="${isRef ? 'Buscar o escribir refacción...' : 'Descripción detallada de partida...'}"
              style="width: 100%; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-size: 0.8rem; color: var(--text-primary); padding: 4px 6px; box-sizing: border-box;"
              oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'descripcion', this.value); ${isRef ? `window.buscarRefaccionCatalogoCotizador('${ticketId}', ${index}, this.value);` : ''}"
              onfocus="${isRef ? `window.buscarRefaccionCatalogoCotizador('${ticketId}', ${index}, this.value);` : ''}"
              autocomplete="off"
            />
            ${isRef ? `
              <div id="cot-dropdown-ref-${ticketId}-${index}" style="display: none; position: absolute; top: calc(100% + 2px); left: 0; right: 0; background: var(--bg-card); border: 1px solid var(--border); border-radius: 6px; box-shadow: var(--shadow-md); z-index: 99999; max-height: 200px; overflow-y: auto;"></div>
            ` : ''}
          </td>

          <!-- Unidad -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: center; width: 65px;">
            <input 
              type="text" 
              id="cot-item-unidad-${ticketId}-${index}"
              value="${safeUnidad}" 
              placeholder="${draft.linea || 'CON'}"
              style="width: 100%; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-size: 0.78rem; text-align: center; text-transform: uppercase; font-weight: 600; color: var(--text-secondary); padding: 4px 4px; box-sizing: border-box;"
              oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'unidad', this.value.toUpperCase());"
            />
          </td>

          <!-- Cantidad -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: center; width: 65px;">
            <input 
              type="number" 
              step="any" 
              min="0" 
              value="${cantVal}" 
              style="width: 100%; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-size: 0.8rem; text-align: center; font-weight: 700; color: var(--text-primary); padding: 4px 4px; box-sizing: border-box;"
              oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'cantidad', this.value);"
            />
          </td>

          <!-- P. Unitario -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: right; width: 95px;">
            <input 
              type="number" 
              step="0.01" 
              min="0" 
              id="cot-item-precio-${ticketId}-${index}"
              value="${precioVal}" 
              placeholder="0.00"
              style="width: 100%; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-size: 0.8rem; text-align: right; font-weight: 600; color: var(--text-primary); padding: 4px 6px; box-sizing: border-box;"
              oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'precioUnitario', this.value);"
            />
          </td>

          <!-- Descuento (%) -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: center; width: 70px;">
            <div style="display: flex; align-items: center; justify-content: center; gap: 2px;">
              <input 
                type="number" 
                step="0.5" 
                min="0" 
                max="100"
                value="${descPct}" 
                style="width: 42px; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-size: 0.78rem; text-align: center; font-weight: 600; color: ${descNum > 0 ? '#dc2626' : 'var(--text-secondary)'}; padding: 4px 2px; box-sizing: border-box;"
                oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'descuento', this.value);"
              />
              <span style="font-size: 0.7rem; color: var(--text-muted);">%</span>
            </div>
          </td>

          <!-- Precio Neto (calculado) -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: right; width: 95px; font-weight: 600; color: var(--text-primary); font-family: var(--font-mono, monospace);">
            <span id="cot-item-precioneto-${ticketId}-${index}">${formatMoney(precioNeto)}</span>
          </td>

          <!-- Subtotal / Importe (calculado) -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: right; width: 105px; font-weight: 700; color: var(--accent); font-family: var(--font-mono, monospace);">
            <span id="cot-item-subtotal-${ticketId}-${index}">${formatMoney(subtotal)}</span>
          </td>

          <!-- Costo unit -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: right; width: 90px;">
            <input 
              type="number" 
              step="0.01" 
              min="0" 
              value="${costoVal}" 
              placeholder="0.00"
              style="width: 100%; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-hover); font-size: 0.78rem; text-align: right; color: var(--text-muted); padding: 4px 6px; box-sizing: border-box;"
              oninput="window.actualizarItemCotizacionTicket('${ticketId}', ${index}, 'costoUnitario', this.value);"
            />
          </td>

          <!-- Total costo (calculado) -->
          <td style="padding: 0.55rem 0.65rem; vertical-align: middle; text-align: right; width: 95px; font-weight: 600; color: var(--text-secondary); font-family: var(--font-mono, monospace);">
            <span id="cot-item-totalcosto-${ticketId}-${index}">${formatMoney(totalCosto)}</span>
          </td>

          <!-- Eliminar -->
          <td style="padding: 0.55rem 0.4rem; vertical-align: middle; text-align: center; width: 36px;">
            <button type="button" onclick="window.eliminarItemCotizacionTicket('${ticketId}', ${index})" class="action-btn" style="color: var(--red); cursor: pointer; padding: 4px; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center;" title="Eliminar partida">
              <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
            </button>
          </td>
        </tr>
      `;
    }
  });

  const kmTotal = (parseFloat(asis.km) || 0) * (asis.idaYVueltaKm !== false ? 2 : 1);

  return `
    <div class="table-container desktop-only-table" style="border: 1px solid var(--border); border-radius: var(--radius); overflow-x: auto; background: var(--bg-card); margin-bottom: 0.75rem; box-shadow: var(--shadow-sm);">
      <!-- TABLA ESTILO EUROREP (ORDERS-TABLE / DATA-TABLE) -->
      <table class="orders-table data-table" style="width: 100%; border-collapse: collapse; min-width: 980px; text-align: left;">
        <thead>
          <tr>
            <th style="width: 90px;">Clave SAP</th>
            <th style="width: 85px;">Marca</th>
            <th>Descripción / Alcance</th>
            <th style="width: 65px; text-align: center;">Unidad</th>
            <th style="width: 65px; text-align: center;">Cant.</th>
            <th style="width: 95px; text-align: right;">P. Unitario</th>
            <th style="width: 70px; text-align: center;">Desc.</th>
            <th style="width: 95px; text-align: right;">P. Neto</th>
            <th style="width: 105px; text-align: right;">Subtotal</th>
            <th style="width: 90px; text-align: right;">Costo Unit.</th>
            <th style="width: 95px; text-align: right;">Total Costo</th>
            <th style="width: 36px; text-align: center;"></th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr style="background: var(--bg-secondary); font-weight: 700; border-top: 2px solid var(--border); color: var(--text-primary); font-size: 0.8rem;">
            <td colspan="4" style="padding: 0.75rem 0.85rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-secondary); font-size: 0.75rem;">Totales Generales</td>
            <td style="padding: 0.75rem 0.65rem; text-align: center;" id="cot-footer-canti-${ticketId}">
              ${sumCanti.toFixed(2)}
            </td>
            <td style="padding: 0.75rem 0.65rem; text-align: right; color: var(--text-secondary); font-family: var(--font-mono, monospace);" id="cot-footer-pu-lista-${ticketId}">
              ${formatMoney(draft.subtotalLista || 0)}
            </td>
            <td style="padding: 0.75rem 0.65rem; text-align: center; color: #dc2626; font-family: var(--font-mono, monospace);" id="cot-footer-desc-total-${ticketId}">
              -${formatMoney(draft.descuentoTotal || 0)}
            </td>
            <td style="padding: 0.75rem 0.65rem; text-align: right;"></td>
            <td style="padding: 0.75rem 0.65rem; text-align: right; color: var(--accent); font-size: 0.88rem; font-family: var(--font-mono, monospace);" id="cot-footer-tot-neto-${ticketId}">
              ${formatMoney(draft.subtotal || 0)}
            </td>
            <td style="padding: 0.75rem 0.65rem; text-align: right;"></td>
            <td style="padding: 0.75rem 0.65rem; text-align: right; color: var(--text-secondary); font-size: 0.82rem; font-family: var(--font-mono, monospace);" id="cot-footer-tot-costo-${ticketId}">
              ${formatMoney(sumTotalCosto || 0)}
            </td>
            <td style="padding: 0.75rem 0.4rem;"></td>
          </tr>
        </tfoot>
      </table>

      <!-- SOLICITUD DE CLARA (ESTILO CARD EUROREP) -->
      <div style="border-top: 1px dashed var(--border); background: var(--bg-card); padding: 0.85rem 1rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.65rem; flex-wrap: wrap; gap: 0.5rem;">
          <div style="font-weight: 700; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-primary); display: flex; align-items: center; gap: 6px;">
            <i data-lucide="credit-card" style="width: 15px; height: 15px; color: var(--accent);"></i>
            <span>Solicitud de Clara (Viáticos y Fondeo)</span>
          </div>
          <button type="button" class="btn-secondary" onclick="window.copiarResumenClaraTicket('${ticketId}')" style="padding: 0.25rem 0.6rem; font-size: 0.72rem; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
            <i data-lucide="copy" style="width: 12px; height: 12px;"></i> Copiar Resumen Clara
          </button>
        </div>
        <div style="overflow-x: auto;">
          <table class="orders-table data-table" style="width: 100%; border-collapse: collapse; font-size: 0.78rem; text-align: left; min-width: 760px;">
            <thead>
              <tr>
                <th>Kilometraje</th>
                <th>Precio Combustible</th>
                <th>Rendimiento</th>
                <th>Casetas</th>
                <th>Hospedaje</th>
                <th>Alimentos</th>
                <th style="text-align: right;">Total a Pedir</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="padding: 0.65rem 0.85rem; font-weight: 600;">${kmTotal} KM</td>
                <td style="padding: 0.65rem 0.85rem;">$${(parseFloat(asis.precioCombustible) || 30).toFixed(2)}/L</td>
                <td style="padding: 0.65rem 0.85rem;">${parseFloat(asis.rendimientoKml) || 9} km/l</td>
                <td style="padding: 0.65rem 0.85rem;" id="cot-clara-casetas-tbl-${ticketId}">${formatMoney(draft.claraCasetas || 0)}</td>
                <td style="padding: 0.65rem 0.85rem;" id="cot-clara-hospedaje-tbl-${ticketId}">${formatMoney(draft.claraHospedaje || 0)}</td>
                <td style="padding: 0.65rem 0.85rem;" id="cot-clara-alimentos-tbl-${ticketId}">${formatMoney(draft.claraAlimentos || 0)}</td>
                <td style="padding: 0.65rem 0.85rem; text-align: right; font-weight: 800; font-size: 0.95rem; color: var(--accent); font-family: var(--font-mono, monospace);" id="cot-clara-total-tbl-${ticketId}">
                  ${formatMoney(draft.claraTotal || 0)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function buscarRefaccionCatalogoCotizador(ticketId, index, query) {
  const dropdown = document.getElementById(`cot-dropdown-ref-${ticketId}-${index}`);
  if (!dropdown) return;

  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) {
    dropdown.style.display = 'none';
    dropdown.innerHTML = '';
    return;
  }

  const catalog = (typeof refaccionesDb !== 'undefined' && Array.isArray(refaccionesDb) && refaccionesDb.length > 0)
    ? refaccionesDb
    : ((typeof window !== 'undefined' && Array.isArray(window.refaccionesDb) && window.refaccionesDb.length > 0)
        ? window.refaccionesDb
        : []);

  if (catalog.length === 0) {
    dropdown.style.display = 'none';
    return;
  }

  const matches = [];
  for (let i = 0; i < catalog.length && matches.length < 8; i++) {
    const r = catalog[i];
    if (!r) continue;
    const c = String(r.codigo || '').toLowerCase();
    const d = String(r.descripcion || r.nombre || '').toLowerCase();
    if (c.includes(q) || d.includes(q)) {
      matches.push(r);
    }
  }

  if (matches.length === 0) {
    dropdown.style.display = 'none';
    dropdown.innerHTML = '';
    return;
  }

  const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);

  let optsHtml = '';
  matches.forEach(m => {
    const safeCod = (m.codigo || '').replace(/'/g, "\\'");
    const safeDesc = (m.descripcion || m.nombre || '').replace(/'/g, "\\'");
    const safeMarca = (m.marca || m.marcaCodigo || '').replace(/'/g, "\\'");
    const precio = parseFloat(m.precio) || 0;

    optsHtml += `
      <div 
        style="padding: 0.45rem 0.65rem; border-bottom: 1px solid var(--border); cursor: pointer; display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; font-size: 0.78rem; transition: background 0.15s;"
        onmouseover="this.style.background='var(--bg-hover)'"
        onmouseout="this.style.background='transparent'"
        onclick="window.seleccionarRefaccionCatalogoCotizador('${ticketId}', ${index}, '${safeCod}', '${safeDesc}', '${safeMarca}', ${precio})"
      >
        <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
          <strong style="color: var(--accent); font-family: monospace;">${m.codigo || 'S/C'}</strong>
          <span style="color: var(--text-primary); margin-left: 4px;">${m.descripcion || m.nombre}</span>
          ${m.marca ? `<span style="font-size: 0.7rem; color: var(--text-muted); margin-left: 4px;">(${m.marca})</span>` : ''}
        </div>
        <div style="font-weight: 700; color: var(--green); flex-shrink: 0;">
          ${formatMoney(precio)}
        </div>
      </div>
    `;
  });

  dropdown.innerHTML = optsHtml;
  dropdown.style.display = 'block';
}

function seleccionarRefaccionCatalogoCotizador(ticketId, index, codigo, descripcion, marca, precio) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft || !draft.items || !draft.items[index]) return;

  const item = draft.items[index];
  item.codigo = codigo;
  item.descripcion = descripcion;
  item.marca = marca || '';
  item.precioUnitario = parseFloat(precio) || 0;

  const cant = parseFloat(item.cantidad) || 1;
  const descPct = parseFloat(item.descuento) || 0;
  item.subtotalLista = cant * item.precioUnitario;
  item.descuentoMonto = item.subtotalLista * (descPct / 100);
  item.subtotal = item.subtotalLista - item.descuentoMonto;
  draft.guardada = false;

  if (typeof document !== 'undefined') {
    const descInput = document.getElementById(`cot-item-desc-${ticketId}-${index}`);
    if (descInput) descInput.value = descripcion;

    const codeInput = document.getElementById(`cot-item-code-${ticketId}-${index}`);
    if (codeInput) codeInput.value = codigo;

    const precioInput = document.getElementById(`cot-item-precio-${ticketId}-${index}`);
    if (precioInput) precioInput.value = item.precioUnitario.toFixed(2);

    const subtotalEl = document.getElementById(`cot-item-subtotal-${ticketId}-${index}`);
    if (subtotalEl) {
      subtotalEl.textContent = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(item.subtotal);
    }

    const dropdown = document.getElementById(`cot-dropdown-ref-${ticketId}-${index}`);
    if (dropdown) dropdown.style.display = 'none';
  }

  window.recalcularCotizacionTicket(ticketId);
}

function actualizarParametroCotizadorTicket(ticketId, seccion, campo, valor) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft) return;

  if (seccion === 'global') {
    draft[campo] = valor;

    if (campo === 'linea') {
      if (draft.asistente) {
        draft.asistente.linea = valor;
      }
      // Actualizar la unidad en todas las partidas existentes
      if (draft.items && draft.items.length > 0) {
        draft.items.forEach(it => {
          it.unidad = valor;
        });
      }
      // Si el asistente ya generó partidas, regenerarlas automáticamente para actualizar la línea
      const hasAsisItems = draft.items && draft.items.some(it => it.origen === 'asistente');
      if (hasAsisItems) {
        cargarConceptosAsistenteEnCotizacion(ticketId, { silent: true, mantenerAbierto: true });
      } else if (typeof document !== 'undefined') {
        const wrapper = document.getElementById(`cotizador-table-wrapper-${ticketId}`);
        if (wrapper) {
          wrapper.innerHTML = renderTablaCotizacionTicket(ticketId);
          if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons({ root: wrapper });
        }
      }
    } else if (campo === 'tipoCliente') {
      const policy = COTIZADOR_DESCUENTOS_CLIENTE[valor] || COTIZADOR_DESCUENTOS_CLIENTE['Externo AAA'];
      if (typeof document !== 'undefined') {
        const badgeDescEl = document.getElementById(`cot-badge-desc-${ticketId}`);
        if (badgeDescEl) {
          badgeDescEl.innerHTML = `Desc. Política: MO: <strong>${policy.mo}%</strong> | Viáticos: <strong>${policy.viaticos}%</strong>`;
        }
      }

      // Si el asistente ya generó partidas, recalcularlas con los descuentos de la nueva categoría de cliente
      const hasAsisItems = draft.items && draft.items.some(it => it.origen === 'asistente');
      if (hasAsisItems) {
        cargarConceptosAsistenteEnCotizacion(ticketId, { silent: true, mantenerAbierto: true });
      } else {
        if (draft.items && draft.items.length > 0) {
          draft.items.forEach(it => {
            if (it.tipo === 'servicio') {
              it.descuento = policy.mo;
            } else if (it.tipo === 'viaticos') {
              it.descuento = policy.viaticos;
            }
          });
        }
        if (typeof document !== 'undefined') {
          const wrapper = document.getElementById(`cotizador-table-wrapper-${ticketId}`);
          if (wrapper) {
            wrapper.innerHTML = renderTablaCotizacionTicket(ticketId);
            if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons({ root: wrapper });
          }
        }
      }
    }
  } else if (seccion === 'asistente') {
    if (!draft.asistente) draft.asistente = {};
    draft.asistente[campo] = valor;

    if (campo === 'numPersonas') {
      const nPersonas = parseInt(valor, 10) || 2;
      const tarifaSugerida = COTIZADOR_TARIFAS_HOSPEDAJE[nPersonas] || 1500;
      draft.asistente.precioHospedajeManual = tarifaSugerida;
      if (typeof document !== 'undefined') {
        const hospInput = document.getElementById(`cot-asis-precio-hospedaje-${ticketId}`);
        if (hospInput) {
          hospInput.value = tarifaSugerida;
        }
      }
    }

    // Si ya existen partidas cargadas desde el asistente en la tabla, auto-sincronizarlas en vivo sin cerrar el drawer
    const hasAsisItems = draft.items && draft.items.some(it => it.origen === 'asistente');
    if (hasAsisItems) {
      cargarConceptosAsistenteEnCotizacion(ticketId, { silent: true, mantenerAbierto: true });
    }
  }

  draft.guardada = false;
  window.recalcularCotizacionTicket(ticketId);
}

function toggleAsistenteCotizadorTicket(ticketId) {
  if (typeof document === 'undefined') return;
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  const drawer = document.getElementById(`cotizador-drawer-${ticketId}`);
  const backdrop = document.getElementById(`cotizador-drawer-backdrop-${ticketId}`);
  if (!drawer) return;

  const isOpen = drawer.classList.contains('open');
  if (isOpen) {
    drawer.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    if (draft && draft.asistente) draft.asistente.mostrarAsistente = false;
  } else {
    drawer.classList.add('open');
    if (backdrop) backdrop.classList.add('open');
    if (draft && draft.asistente) draft.asistente.mostrarAsistente = true;
  }
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    lucide.createIcons({ root: drawer });
  }
}

function cargarConceptosAsistenteEnCotizacion(ticketId, options) {
  const silent = Boolean(options && options.silent);
  const mantenerAbierto = Boolean(options && options.mantenerAbierto);
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft) return;

  const asis = draft.asistente || {};
  const linea = draft.linea || 'CON';
  const descPolicy = COTIZADOR_DESCUENTOS_CLIENTE[draft.tipoCliente] || COTIZADOR_DESCUENTOS_CLIENTE['Externo AAA'];
  const descMo = descPolicy.mo || 0;
  const descViat = descPolicy.viaticos || 0;

  // Preservar refacciones agregadas manualmente o importadas
  const refaccionesPreservadas = (draft.items || []).filter(it => it.tipo === 'refaccion' && it.origen !== 'asistente');
  const itemsNuevos = [...refaccionesPreservadas];

  // 1. MANO DE OBRA (ZFAC02)
  const numPers = parseInt(asis.numPersonas, 10) || 2;
  const dias = parseFloat(asis.diasProyecto) || 1;
  const tarifaInfo = COTIZADOR_TARIFAS_CUADRILLA[numPers] || COTIZADOR_TARIFAS_CUADRILLA[2];
  const precioUnitMo = tarifaInfo[asis.tipoTarifaMo || 'externo'] || tarifaInfo.externo;
  
  const descMoCustom = (asis.descripcionServicio && asis.descripcionServicio.trim())
    ? asis.descripcionServicio.trim()
    : 'Instalación y mantenimiento especializado';
  const descLargaMo = `${descMoCustom} - Cuadrilla: ${tarifaInfo.titulo}`;

  itemsNuevos.push({
    id: 'it-mo-' + Date.now(),
    origen: 'asistente',
    tipo: 'servicio',
    codigo: 'ZFAC02',
    unidad: linea,
    descripcion: descLargaMo,
    cantidad: dias,
    precioUnitario: precioUnitMo,
    descuento: descMo,
    subtotalLista: dias * precioUnitMo,
    descuentoMonto: (dias * precioUnitMo) * (descMo / 100),
    subtotal: (dias * precioUnitMo) * (1 - descMo / 100),
    costoUnitario: tarifaInfo.euro
  });

  // 2. KILOMETRAJE / TRASLADO (ZFAC10)
  const km = parseFloat(asis.km) || 0;
  if (km > 0) {
    const idaYVuelta = asis.idaYVueltaKm !== false;
    const factorKm = parseFloat(asis.factorKm) || 11;
    const kmTotal = km * (idaYVuelta ? 2 : 1);
    const montoKmTotal = kmTotal * factorKm;
    const orig = (asis.origen || 'CDMX').trim();
    const dest = (asis.destino || 'Destino').trim();
    const descLargaKm = `${orig} - ${dest} - ${kmTotal} KM (${idaYVuelta ? 'Ida y vuelta' : 'Un sentido'}) - Factor $${factorKm}/KM`;

    itemsNuevos.push({
      id: 'it-km-' + Date.now(),
      origen: 'asistente',
      tipo: 'viaticos',
      codigo: 'ZFAC10',
      unidad: linea,
      descripcion: descLargaKm,
      cantidad: kmTotal,
      precioUnitario: factorKm,
      descuento: descViat,
      subtotalLista: montoKmTotal,
      descuentoMonto: montoKmTotal * (descViat / 100),
      subtotal: montoKmTotal * (1 - descViat / 100),
      costoUnitario: draft.claraCombustible || 0
    });
  }

  // 3. CASETAS (ZFAC10)
  const casetas = parseFloat(asis.casetasMonto || asis.casetas) || 0;
  if (casetas > 0) {
    const idaYVueltaCasetas = asis.idaYVueltaCasetas !== false;
    const totalCasetas = casetas * (idaYVueltaCasetas ? 2 : 1);
    const descCasetas = `Casetas de peaje autopista (${idaYVueltaCasetas ? 'Ida y vuelta' : 'Un sentido'})`;

    itemsNuevos.push({
      id: 'it-cas-' + Date.now(),
      origen: 'asistente',
      tipo: 'viaticos',
      codigo: 'ZFAC10',
      unidad: linea,
      descripcion: descCasetas,
      cantidad: 1,
      precioUnitario: totalCasetas,
      descuento: descViat,
      subtotalLista: totalCasetas,
      descuentoMonto: totalCasetas * (descViat / 100),
      subtotal: totalCasetas * (1 - descViat / 100),
      costoUnitario: totalCasetas
    });
  }

  // 4. ALIMENTOS (ZFAC05)
  const diasAlim = parseFloat(asis.diasAlimentos) || 0;
  if (diasAlim > 0) {
    const cuotaAlim = COTIZADOR_PARAMETROS.cuotaAlimentos || 550;
    const puAlim = numPers * cuotaAlim;
    const subLista = diasAlim * puAlim;
    itemsNuevos.push({
      id: 'it-alim-' + Date.now(),
      origen: 'asistente',
      tipo: 'viaticos',
      codigo: 'ZFAC05',
      unidad: linea,
      descripcion: `Viáticos Alimentos (${numPers} persona${numPers > 1 ? 's' : ''} x $${cuotaAlim}/día)`,
      cantidad: diasAlim,
      precioUnitario: puAlim,
      descuento: descViat,
      subtotalLista: subLista,
      descuentoMonto: subLista * (descViat / 100),
      subtotal: subLista * (1 - descViat / 100),
      costoUnitario: puAlim * 0.8
    });
  }

  // 5. HOSPEDAJE (ZFAC05)
  const nochesHosp = parseFloat(asis.nochesHospedaje) || 0;
  if (nochesHosp > 0) {
    const tarifaHosp = parseFloat(asis.precioHospedajeManual) > 0 
      ? parseFloat(asis.precioHospedajeManual)
      : (COTIZADOR_TARIFAS_HOSPEDAJE[numPers] || 1500);
    const subLista = nochesHosp * tarifaHosp;
    itemsNuevos.push({
      id: 'it-hosp-' + Date.now(),
      origen: 'asistente',
      tipo: 'viaticos',
      codigo: 'ZFAC05',
      unidad: linea,
      descripcion: `Viáticos Hospedaje (${numPers} persona${numPers > 1 ? 's' : ''})`,
      cantidad: nochesHosp,
      precioUnitario: tarifaHosp,
      descuento: descViat,
      subtotalLista: subLista,
      descuentoMonto: subLista * (descViat / 100),
      subtotal: subLista * (1 - descViat / 100),
      costoUnitario: tarifaHosp
    });
  }

  // 6. NOCHES POR FUERA (ZFAC05)
  const nochesFuera = parseFloat(asis.nochesPorFuera) || 0;
  if (nochesFuera > 0) {
    const cuotaFuera = COTIZADOR_PARAMETROS.cuotaNocheFuera || 300;
    const puFuera = numPers * cuotaFuera;
    const subLista = nochesFuera * puFuera;
    itemsNuevos.push({
      id: 'it-fuer-' + Date.now(),
      origen: 'asistente',
      tipo: 'viaticos',
      codigo: 'ZFAC05',
      unidad: linea,
      descripcion: `Noches por fuera (${numPers} pers x $${cuotaFuera}/noche)`,
      cantidad: nochesFuera,
      precioUnitario: puFuera,
      descuento: descViat,
      subtotalLista: subLista,
      descuentoMonto: subLista * (descViat / 100),
      subtotal: subLista * (1 - descViat / 100),
      costoUnitario: puFuera
    });
  }

  draft.items = itemsNuevos;
  draft.guardada = false;
  window.recalcularCotizacionTicket(ticketId);

  if (typeof document !== 'undefined') {
    const wrapper = document.getElementById(`cotizador-table-wrapper-${ticketId}`);
    if (wrapper) {
      wrapper.innerHTML = renderTablaCotizacionTicket(ticketId);
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons({ root: wrapper });
    }

    if (!mantenerAbierto) {
      const drawer = document.getElementById(`cotizador-drawer-${ticketId}`);
      const backdrop = document.getElementById(`cotizador-drawer-backdrop-${ticketId}`);
      if (drawer && drawer.classList.contains('open')) {
        drawer.classList.remove('open');
        if (backdrop) backdrop.classList.remove('open');
      }
    }
  }

  if (!silent && typeof mostrarNotificacion === 'function') {
    mostrarNotificacion(`Se cargaron las partidas calculadas con descuentos de ${descPolicy.label}.`, 'success');
  }
}

function copiarResumenClaraTicket(ticketId) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft) return;
  const asis = draft.asistente || {};
  const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);

  const kmTotal = (parseFloat(asis.km) || 0) * (asis.idaYVueltaKm !== false ? 2 : 1);
  const texto = [
    `=== SOLICITUD DE FONDEO CLARA (TICKET ${ticketId}) ===`,
    `• Destino: ${asis.origen || 'CDMX'} ➔ ${asis.destino || 'Destino'} (${kmTotal} KM tot)`,
    `• Combustible: ${formatMoney(draft.claraCombustible || 0)} (${kmTotal} km / ${asis.rendimientoKml || 9} km/l @ $${asis.precioCombustible || 30}/L)`,
    `• Casetas: ${formatMoney(draft.claraCasetas || 0)}`,
    `• Hospedaje: ${formatMoney(draft.claraHospedaje || 0)} (${asis.nochesHospedaje || 0} noches)`,
    `• Alimentos / Noches fuera: ${formatMoney(draft.claraAlimentos || 0)} (${asis.diasAlimentos || 0} días, ${asis.numPersonas || 2} personas)`,
    `----------------------------------------`,
    `TOTAL A PEDIR EN CLARA: ${formatMoney(draft.claraTotal || 0)} MXN`
  ].join('\n');

  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).then(() => {
      if (typeof mostrarNotificacion === 'function') {
        mostrarNotificacion('Resumen de Solicitud Clara copiado al portapapeles.', 'success');
      }
    }).catch(() => {
      if (typeof mostrarNotificacion === 'function') {
        mostrarNotificacion('Total Clara: ' + formatMoney(draft.claraTotal || 0), 'info');
      }
    });
  } else {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('Total Clara: ' + formatMoney(draft.claraTotal || 0), 'info');
    }
  }
}

function agregarItemCotizacionTicket(ticketId, tipo = 'refaccion') {
  if (!window._tempCotizaciones) window._tempCotizaciones = {};
  if (!window._tempCotizaciones[ticketId]) {
    window._tempCotizaciones[ticketId] = {
      linea: 'CON',
      tipoCliente: 'Externo',
      items: [],
      incluirIva: true,
      tasaIva: 0.16,
      subtotalLista: 0,
      descuentoTotal: 0,
      subtotal: 0,
      iva: 0,
      total: 0,
      guardada: false
    };
  }

  const draft = window._tempCotizaciones[ticketId];
  if (!draft.items) draft.items = [];

  const descPolicy = COTIZADOR_DESCUENTOS_CLIENTE[draft.tipoCliente] || COTIZADOR_DESCUENTOS_CLIENTE['Externo AAA'];
  let defCodigo = '';
  let defDesc = '';
  let defPrecio = 0;
  let defDescPct = 0;

  if (tipo === 'servicio') {
    defCodigo = 'ZFAC02';
    defDesc = 'Mano de obra técnica';
    defPrecio = (COTIZADOR_TARIFAS_CUADRILLA && COTIZADOR_TARIFAS_CUADRILLA[1] && COTIZADOR_TARIFAS_CUADRILLA[1].externo !== undefined)
      ? Number(COTIZADOR_TARIFAS_CUADRILLA[1].externo)
      : 3690.20;
    defDescPct = descPolicy.mo || 0;
  } else if (tipo === 'viaticos') {
    defCodigo = 'ZFAC10';
    defDesc = 'Traslado y kilometraje';
    defPrecio = 0;
    defDescPct = descPolicy.viaticos || 0;
  }

  draft.items.push({
    id: 'it-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
    tipo: tipo,
    codigo: defCodigo,
    unidad: draft.linea || 'CON',
    descripcion: defDesc,
    marca: '',
    cantidad: 1,
    precioUnitario: defPrecio,
    descuento: defDescPct,
    subtotalLista: defPrecio,
    descuentoMonto: defPrecio * (defDescPct / 100),
    subtotal: defPrecio * (1 - defDescPct / 100)
  });

  draft.guardada = false;
  window.recalcularCotizacionTicket(ticketId);

  if (typeof document !== 'undefined') {
    const wrapper = document.getElementById(`cotizador-table-wrapper-${ticketId}`);
    if (wrapper) {
      wrapper.innerHTML = renderTablaCotizacionTicket(ticketId);
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons({ root: wrapper });
    }

    setTimeout(() => {
      const newIdx = draft.items.length - 1;
      const input = document.getElementById(`cot-item-desc-${ticketId}-${newIdx}`);
      if (input) input.focus();
    }, 50);
  }
}

function eliminarItemCotizacionTicket(ticketId, index) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft || !draft.items) return;

  draft.items.splice(index, 1);
  draft.guardada = false;
  window.recalcularCotizacionTicket(ticketId);

  if (typeof document !== 'undefined') {
    const wrapper = document.getElementById(`cotizador-table-wrapper-${ticketId}`);
    if (wrapper) {
      wrapper.innerHTML = renderTablaCotizacionTicket(ticketId);
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons({ root: wrapper });
    }
  }
}

function actualizarItemCotizacionTicket(ticketId, index, campo, valor) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft || !draft.items || !draft.items[index]) return;

  const item = draft.items[index];
  if (campo === 'cantidad') {
    item.cantidad = parseFloat(valor) || 0;
  } else if (campo === 'precioUnitario') {
    item.precioUnitario = parseFloat(valor) || 0;
  } else if (campo === 'descuento') {
    item.descuento = parseFloat(valor) || 0;
  } else if (campo === 'costoUnitario') {
    item.costoUnitario = parseFloat(valor) || 0;
  } else {
    item[campo] = valor;
  }

  const cant = parseFloat(item.cantidad) || 0;
  const pu = parseFloat(item.precioUnitario) || 0;
  const descPct = parseFloat(item.descuento) || 0;
  const costoU = parseFloat(item.costoUnitario) || 0;

  item.precioNeto = pu * (1 - descPct / 100);
  item.subtotalLista = cant * pu;
  item.descuentoMonto = item.subtotalLista * (descPct / 100);
  item.subtotal = cant * item.precioNeto;
  item.totalCosto = cant * costoU;
  draft.guardada = false;

  if (typeof document !== 'undefined') {
    const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);

    const precioNetoEl = document.getElementById(`cot-item-precioneto-${ticketId}-${index}`);
    if (precioNetoEl) precioNetoEl.textContent = formatMoney(item.precioNeto);

    const subtotalEl = document.getElementById(`cot-item-subtotal-${ticketId}-${index}`);
    if (subtotalEl) subtotalEl.textContent = formatMoney(item.subtotal);

    const totalCostoEl = document.getElementById(`cot-item-totalcosto-${ticketId}-${index}`);
    if (totalCostoEl) totalCostoEl.textContent = formatMoney(item.totalCosto);
  }

  window.recalcularCotizacionTicket(ticketId);
}

function toggleIvaCotizacionTicket(ticketId, checked) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft) return;

  draft.incluirIva = !!checked;
  draft.guardada = false;
  window.recalcularCotizacionTicket(ticketId);
}

function importarRefaccionesEnCotizacionTicket(ticketId) {
  const t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x.id === ticketId) : null;
  if (!t || !Array.isArray(t.refaccionesSeleccionadas) || t.refaccionesSeleccionadas.length === 0) {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('El ticket no tiene refacciones solicitadas para importar.', 'warning');
    }
    return;
  }

  if (!window._tempCotizaciones) window._tempCotizaciones = {};
  if (!window._tempCotizaciones[ticketId]) {
    window._tempCotizaciones[ticketId] = {
      linea: 'CON',
      tipoCliente: 'Externo',
      items: [],
      incluirIva: true,
      tasaIva: 0.16,
      subtotalLista: 0,
      descuentoTotal: 0,
      subtotal: 0,
      iva: 0,
      total: 0,
      guardada: false
    };
  }

  const draft = window._tempCotizaciones[ticketId];
  if (!draft.items) draft.items = [];

  const catalog = (typeof refaccionesDb !== 'undefined' && Array.isArray(refaccionesDb) && refaccionesDb.length > 0)
    ? refaccionesDb
    : ((typeof window !== 'undefined' && Array.isArray(window.refaccionesDb)) ? window.refaccionesDb : []);

  let importedCount = 0;
  t.refaccionesSeleccionadas.forEach(ref => {
    const cod = String(ref.codigo || ref.clave || '').trim();
    const desc = String(ref.descripcion || ref.nombre || '').trim();
    const cant = parseFloat(ref.cantidad) || 1;

    let precio = 0;
    let costo = 0;
    if (catalog.length > 0) {
      const match = catalog.find(c => {
        if (cod && c.codigo && String(c.codigo).toUpperCase().trim() === cod.toUpperCase()) return true;
        if (desc && (c.descripcion || c.nombre) && String(c.descripcion || c.nombre).toUpperCase().trim() === desc.toUpperCase()) return true;
        return false;
      });
      if (match && match.precio) {
        precio = parseFloat(match.precio) || 0;
        costo = parseFloat(match.costo) || (precio * 0.7);
      }
    }

    draft.items.push({
      id: 'it-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
      tipo: 'refaccion',
      codigo: cod,
      unidad: draft.linea || 'CON',
      descripcion: desc,
      marca: ref.marca || '',
      cantidad: cant,
      precioUnitario: precio,
      descuento: 0,
      precioNeto: precio,
      subtotalLista: cant * precio,
      descuentoMonto: 0,
      subtotal: cant * precio,
      costoUnitario: costo,
      totalCosto: cant * costo
    });
    importedCount++;
  });

  draft.guardada = false;
  window.recalcularCotizacionTicket(ticketId);

  if (typeof document !== 'undefined') {
    const wrapper = document.getElementById(`cotizador-table-wrapper-${ticketId}`);
    if (wrapper) {
      wrapper.innerHTML = renderTablaCotizacionTicket(ticketId);
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons({ root: wrapper });
    }
  }

  if (typeof mostrarNotificacion === 'function') {
    mostrarNotificacion(`Se importaron ${importedCount} refacciones del ticket al cotizador.`, 'success');
  }
}

function recalcularCotizacionTicket(ticketId) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft) return;

  let sumCanti = 0;
  let subtotalLista = 0;
  let descuentoTotal = 0;
  let subtotalNeto = 0;
  let sumTotalCosto = 0;

  (draft.items || []).forEach(it => {
    const cant = parseFloat(it.cantidad) || 0;
    const pu = parseFloat(it.precioUnitario) || 0;
    const descPct = (it.descuento !== undefined && it.descuento !== null && it.descuento !== '')
      ? (parseFloat(it.descuento) || 0)
      : 0;
    const costoU = parseFloat(it.costoUnitario) || 0;

    it.precioNeto = pu * (1 - descPct / 100);
    it.subtotalLista = cant * pu;
    it.descuentoMonto = it.subtotalLista * (descPct / 100);
    it.subtotal = cant * it.precioNeto;
    it.totalCosto = cant * costoU;

    sumCanti += cant;
    subtotalLista += it.subtotalLista;
    descuentoTotal += it.descuentoMonto;
    subtotalNeto += it.subtotal;
    sumTotalCosto += it.totalCosto;
  });

  draft.sumCanti = sumCanti;
  draft.subtotalLista = subtotalLista;
  draft.descuentoTotal = descuentoTotal;
  draft.subtotal = subtotalNeto;
  draft.sumTotalCosto = sumTotalCosto;
  draft.iva = draft.incluirIva !== false ? subtotalNeto * (draft.tasaIva || 0.16) : 0;
  draft.total = draft.subtotal + draft.iva;

  // Calculo Clara (Fondeo Operativo / Anticipo)
  const asis = draft.asistente || {};
  const km = parseFloat(asis.km) || 0;
  const kmTotal = km * (asis.idaYVueltaKm !== false ? 2 : 1);
  const rend = parseFloat(asis.rendimientoKml) || COTIZADOR_PARAMETROS.rendimientoKml || 9;
  const precioGas = parseFloat(asis.precioCombustible) || COTIZADOR_PARAMETROS.precioCombustible || 30;
  const combustibleClara = (kmTotal > 0 && rend > 0) ? Math.round(((kmTotal / rend) * precioGas) * 100) / 100 : 0;

  const casetas = parseFloat(asis.casetasMonto || asis.casetas) || 0;
  const casetasClara = casetas * (asis.idaYVueltaCasetas !== false ? 2 : 1);

  const numPers = parseInt(asis.numPersonas, 10) || 2;
  const noches = parseFloat(asis.nochesHospedaje) || 0;
  const precioHospNoche = parseFloat(asis.precioHospedajeManual) > 0
    ? parseFloat(asis.precioHospedajeManual)
    : (COTIZADOR_TARIFAS_HOSPEDAJE[numPers] || 1500);
  const hospedajeClara = noches * precioHospNoche;

  const diasAlim = parseFloat(asis.diasAlimentos) || 0;
  const cuotaAlim = COTIZADOR_PARAMETROS.cuotaAlimentos || 550;
  const alimentosClara = diasAlim * numPers * cuotaAlim;

  const nochesFuera = parseFloat(asis.nochesPorFuera) || 0;
  const cuotaFuera = COTIZADOR_PARAMETROS.cuotaNocheFuera || 300;
  const nochesFueraClara = nochesFuera * numPers * cuotaFuera;

  draft.claraCombustible = combustibleClara;
  draft.claraCasetas = casetasClara;
  draft.claraHospedaje = hospedajeClara;
  draft.claraAlimentos = alimentosClara + nochesFueraClara;
  draft.claraTotal = combustibleClara + casetasClara + hospedajeClara + alimentosClara + nochesFueraClara;

  if (typeof document !== 'undefined') {
    const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);

    const subtotalListaEl = document.getElementById(`cotizador-val-subtotal-lista-${ticketId}`);
    if (subtotalListaEl) subtotalListaEl.textContent = formatMoney(draft.subtotalLista);

    const descuentoEl = document.getElementById(`cotizador-val-descuento-${ticketId}`);
    if (descuentoEl) descuentoEl.textContent = `-${formatMoney(draft.descuentoTotal)}`;

    const subtotalEl = document.getElementById(`cotizador-val-subtotal-${ticketId}`);
    if (subtotalEl) subtotalEl.textContent = formatMoney(draft.subtotal);

    const ivaEl = document.getElementById(`cotizador-val-iva-${ticketId}`);
    if (ivaEl) ivaEl.textContent = formatMoney(draft.iva);

    const totalEl = document.getElementById(`cotizador-val-total-${ticketId}`);
    if (totalEl) totalEl.textContent = formatMoney(draft.total);

    const headerTotalEl = document.getElementById(`cotizador-header-total-${ticketId}`);
    if (headerTotalEl) headerTotalEl.textContent = formatMoney(draft.total);

    // Totales en el pie de la tabla Excel
    const footerCantiEl = document.getElementById(`cot-footer-canti-${ticketId}`);
    if (footerCantiEl) footerCantiEl.textContent = sumCanti.toFixed(2);

    const footerPuEl = document.getElementById(`cot-footer-pu-lista-${ticketId}`);
    if (footerPuEl) footerPuEl.textContent = formatMoney(draft.subtotalLista);

    const footerDescEl = document.getElementById(`cot-footer-desc-total-${ticketId}`);
    if (footerDescEl) footerDescEl.textContent = `-${formatMoney(draft.descuentoTotal)}`;

    const footerTotNetoEl = document.getElementById(`cot-footer-tot-neto-${ticketId}`);
    if (footerTotNetoEl) footerTotNetoEl.textContent = formatMoney(draft.subtotal);

    const footerTotCostoEl = document.getElementById(`cot-footer-tot-costo-${ticketId}`);
    if (footerTotCostoEl) footerTotCostoEl.textContent = formatMoney(sumTotalCosto);

    // Bloque Clara
    const claraTotalEl = document.getElementById(`cot-clara-total-${ticketId}`);
    if (claraTotalEl) claraTotalEl.textContent = formatMoney(draft.claraTotal);

    const claraGasEl = document.getElementById(`cot-clara-gas-${ticketId}`);
    if (claraGasEl) claraGasEl.textContent = formatMoney(combustibleClara);

    const claraCasetasEl = document.getElementById(`cot-clara-casetas-${ticketId}`);
    if (claraCasetasEl) claraCasetasEl.textContent = formatMoney(casetasClara);

    const claraViaticosEl = document.getElementById(`cot-clara-viaticos-${ticketId}`);
    if (claraViaticosEl) claraViaticosEl.textContent = formatMoney(hospedajeClara + alimentosClara + nochesFueraClara);

    const kmPrevEl = document.getElementById(`cot-asis-subtotal-km-preview-${ticketId}`);
    if (kmPrevEl) {
      const factorKmVal = parseFloat(asis.factorKm) || 11;
      kmPrevEl.innerHTML = `<strong>${kmTotal} KM</strong> × <strong>$${factorKmVal}</strong> = <strong style="color: #2563eb;">${formatMoney(kmTotal * factorKmVal)}</strong>`;
    }

    const claraGasFormulaEl = document.getElementById(`cot-clara-gas-formula-${ticketId}`);
    if (claraGasFormulaEl) {
      claraGasFormulaEl.innerHTML = `<strong>${kmTotal} KM</strong> ÷ <strong>${rend} km/L</strong> × <strong>$${precioGas}/L</strong> = <strong style="color: #16a34a;">${formatMoney(combustibleClara)}</strong>`;
    }

    const claraGasDetailEl = document.getElementById(`cot-clara-gas-detail-${ticketId}`);
    if (claraGasDetailEl) {
      claraGasDetailEl.textContent = `${kmTotal} km ÷ ${rend} km/l × $${precioGas}/L`;
    }

    const claraCasetasDetailEl = document.getElementById(`cot-clara-casetas-detail-${ticketId}`);
    if (claraCasetasDetailEl) {
      claraCasetasDetailEl.textContent = parseFloat(asis.casetasMonto || 0) > 0 ? (asis.idaYVueltaCasetas !== false ? 'Ida y vuelta (x2)' : 'Un sentido') : 'Sin peajes';
    }

    const claraViaticosDetailEl = document.getElementById(`cot-clara-viaticos-detail-${ticketId}`);
    if (claraViaticosDetailEl) {
      claraViaticosDetailEl.textContent = `(Hospedaje: ${formatMoney(hospedajeClara)} + Alimentos: ${formatMoney(alimentosClara + nochesFueraClara)})`;
    }

    const alimCalcEl = document.getElementById(`cot-asis-viaticos-alim-calc-${ticketId}`);
    if (alimCalcEl) {
      alimCalcEl.innerHTML = `🍽️ Alimentos: <strong>${diasAlim} día(s)</strong> × <strong>${numPers} pers</strong> × <strong>$${cuotaAlim}</strong> = <strong style="color: #8b5cf6;">${formatMoney(alimentosClara)}</strong>`;
    }

    const hospCalcEl = document.getElementById(`cot-asis-viaticos-hosp-calc-${ticketId}`);
    if (hospCalcEl) {
      hospCalcEl.innerHTML = `🏨 Hospedaje: <strong>${noches} noche(s)</strong> × <strong>${formatMoney(precioHospNoche)}</strong> = <strong style="color: #8b5cf6;">${formatMoney(hospedajeClara)}</strong>`;
    }

    const hintHospEl = document.getElementById(`cot-asis-hospedaje-ref-hint-${ticketId}`);
    if (hintHospEl) {
      const hospRefs = [1, 2, 3, 4, 5, 6].map(p => `${p}p: $${Math.round((COTIZADOR_TARIFAS_HOSPEDAJE[p] || 1000) / 100) / 10}k`).join(', ');
      hintHospEl.innerHTML = `Tarifa ref. (${numPers}p): <strong>${formatMoney(COTIZADOR_TARIFAS_HOSPEDAJE[numPers] || 1500)}</strong> · Ref: ${hospRefs}`;
    }

    const lblAlim = document.getElementById(`cot-asis-label-alimentos-${ticketId}`);
    if (lblAlim) lblAlim.textContent = `Días Alimentos ($${cuotaAlim} pp)`;

    const lblFuera = document.getElementById(`cot-asis-label-noches-fuera-${ticketId}`);
    if (lblFuera) lblFuera.textContent = `Noches Fuera ($${cuotaFuera} pp)`;

    const claraCasTbl = document.getElementById(`cot-clara-casetas-tbl-${ticketId}`);
    if (claraCasTbl) claraCasTbl.textContent = formatMoney(casetasClara);

    const claraHospTbl = document.getElementById(`cot-clara-hospedaje-tbl-${ticketId}`);
    if (claraHospTbl) claraHospTbl.textContent = formatMoney(hospedajeClara);

    const claraAlimTbl = document.getElementById(`cot-clara-alimentos-tbl-${ticketId}`);
    if (claraAlimTbl) claraAlimTbl.textContent = formatMoney(alimentosClara + nochesFueraClara);

    const claraTotTbl = document.getElementById(`cot-clara-total-tbl-${ticketId}`);
    if (claraTotTbl) claraTotTbl.textContent = formatMoney(draft.claraTotal);

    const margenEl = document.getElementById(`cot-margen-estimado-${ticketId}`);
    if (margenEl) {
      const margenMonto = draft.subtotal - sumTotalCosto;
      const margenPct = draft.subtotal > 0 ? (margenMonto / draft.subtotal * 100) : 0;
      margenEl.innerHTML = `Margen Bruto: <strong>${formatMoney(margenMonto)} (${margenPct.toFixed(1)}%)</strong>`;
    }
  }
}

async function guardarCotizacionInternaTicket(ticketId) {
  const t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x.id === ticketId) : null;
  if (!t) return;

  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft || !draft.items || draft.items.length === 0) {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('Agrega al menos un concepto a la cotización antes de guardar.', 'warning');
    }
    return;
  }

  window.recalcularCotizacionTicket(ticketId);

  const nowIso = new Date().toISOString();
  const userName = (typeof window.getCurrentUserDisplayName === 'function')
    ? window.getCurrentUserDisplayName()
    : 'Admin';

  const sumTotalCosto = draft.sumTotalCosto || (Array.isArray(draft.items) ? draft.items.reduce((acc, it) => acc + (Number(it.totalCosto) || 0), 0) : 0);
  const margenMonto = (draft.subtotal || 0) - sumTotalCosto;
  const margenPct = draft.subtotal > 0 ? (margenMonto / draft.subtotal * 100) : 0;

  t.cotizacionInterna = {
    linea: draft.linea || 'CON',
    tipoCliente: draft.tipoCliente || 'Externo AAA',
    asistente: draft.asistente ? JSON.parse(JSON.stringify(draft.asistente)) : null,
    items: JSON.parse(JSON.stringify(draft.items)),
    incluirIva: draft.incluirIva !== false,
    tasaIva: draft.tasaIva || 0.16,
    subtotalLista: draft.subtotalLista || 0,
    descuentoTotal: draft.descuentoTotal || 0,
    subtotal: draft.subtotal,
    iva: draft.iva,
    total: draft.total,
    moneda: 'MXN',
    totalCosto: sumTotalCosto,
    margenEstimado: margenMonto,
    margenPct: margenPct,
    claraCombustible: draft.claraCombustible || 0,
    claraCasetas: draft.claraCasetas || 0,
    claraHospedaje: draft.claraHospedaje || 0,
    claraAlimentos: draft.claraAlimentos || 0,
    claraTotal: draft.claraTotal || 0,
    fechaActualizacion: nowIso,
    modificadoPor: userName
  };

  t.montoCotizacion = draft.total;
  t.cotLinea = draft.linea || 'CON';
  t.cotTipoCliente = draft.tipoCliente || 'Externo AAA';
  t.cotSubtotal = draft.subtotal;
  t.cotIva = draft.iva;
  t.cotTotal = draft.total;
  t.claraTotal = draft.claraTotal || 0;
  t.fechaModificacion = nowIso;
  t.modificadoPor = userName;
  draft.guardada = true;
  draft.guardadaAntes = true;
  draft.modoEdicion = false;
  draft.fechaActualizacion = nowIso;
  draft.modificadoPor = userName;

  if (typeof safeSetJSON === 'function' && typeof tickets !== 'undefined') {
    safeSetJSON('sapi_tickets', tickets);
  }
  if (typeof window !== 'undefined' && window.supabaseClient && typeof window.pushToSupabase === 'function') {
    try {
      await window.pushToSupabase('tickets', t);
    } catch (err) {
      console.warn('[Cotizador Interno] Error al sincronizar con Supabase:', err);
    }
  }

  const formatMoney = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0);

  if (typeof document !== 'undefined') {
    const quickMontoInput = document.getElementById(`quick-cot-monto-${ticketId}`);
    if (quickMontoInput) {
      quickMontoInput.value = draft.total.toFixed(2);
      quickMontoInput.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // Refrescar inmediatamente el cotizador completo para que cambie a la vista formal guardada
    refrescarCotizadorCompletoTicket(ticketId);
  }

  if (typeof mostrarNotificacion === 'function') {
    mostrarNotificacion(`Cotización interna guardada correctamente (${formatMoney(draft.total)} MXN).`, 'success');
  }

  if (typeof renderTickets === 'function') {
    renderTickets();
  }
}

function limpiarCotizacionInternaTicket(ticketId) {
  if (typeof confirm === 'function') {
    const confirmar = confirm('¿Estás seguro de que deseas eliminar y limpiar los conceptos de esta cotización interna?');
    if (!confirmar) return;
  }

  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (draft) {
    draft.items = [];
    draft.subtotalLista = 0;
    draft.descuentoTotal = 0;
    draft.subtotal = 0;
    draft.iva = 0;
    draft.total = 0;
    draft.guardada = false;
    draft.guardadaAntes = false;
    draft.modoEdicion = true;
  }

  const t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x.id === ticketId) : null;
  if (t) {
    delete t.cotizacionInterna;
    t.montoCotizacion = 0;
    t.cotSubtotal = 0;
    t.cotIva = 0;
    t.cotTotal = 0;
    t.claraTotal = 0;
    if (typeof safeSetJSON === 'function' && typeof tickets !== 'undefined') {
      safeSetJSON('sapi_tickets', tickets);
    }
    if (typeof window !== 'undefined' && window.supabaseClient && typeof window.pushToSupabase === 'function') {
      window.pushToSupabase('tickets', t).catch(() => {});
    }
  }

  window.recalcularCotizacionTicket(ticketId);
  refrescarCotizadorCompletoTicket(ticketId);

  if (typeof mostrarNotificacion === 'function') {
    mostrarNotificacion('Cotización interna descartada.', 'info');
  }
}

function refrescarCotizadorCompletoTicket(ticketId) {
  if (typeof document === 'undefined') return;
  const wrapper = document.getElementById(`cotizador-wrapper-${ticketId}`);
  const t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x.id === ticketId) : null;
  if (!wrapper || !t) return;

  const temp = document.createElement('div');
  temp.innerHTML = renderCotizadorInternoTicketHtml(t);
  const newEl = temp.firstElementChild;
  if (newEl) {
    wrapper.replaceWith(newEl);
    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons({ root: newEl });
    }
  }
}

function activarEdicionCotizacionTicket(ticketId) {
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!draft) return;
  draft.modoEdicion = true;
  draft.guardada = false;
  refrescarCotizadorCompletoTicket(ticketId);
}

function cancelarEdicionCotizacionTicket(ticketId) {
  const t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x.id === ticketId) : null;
  if (t && t.cotizacionInterna && Array.isArray(t.cotizacionInterna.items)) {
    window._tempCotizaciones[ticketId] = JSON.parse(JSON.stringify(t.cotizacionInterna));
    window._tempCotizaciones[ticketId].guardada = true;
    window._tempCotizaciones[ticketId].guardadaAntes = true;
    window._tempCotizaciones[ticketId].modoEdicion = false;
  } else if (window._tempCotizaciones && window._tempCotizaciones[ticketId]) {
    window._tempCotizaciones[ticketId].modoEdicion = false;
    window._tempCotizaciones[ticketId].guardada = true;
  }
  refrescarCotizadorCompletoTicket(ticketId);
}

function toggleCotizadorInterno(ticketId) {
  if (typeof document === 'undefined') return;
  const body = document.getElementById(`cotizador-body-container-${ticketId}`);
  const toggleText = document.getElementById(`cotizador-toggle-text-${ticketId}`);
  const toggleIcon = document.getElementById(`cotizador-toggle-icon-${ticketId}`);
  const draft = window._tempCotizaciones && window._tempCotizaciones[ticketId];
  if (!body) return;

  const isCollapsed = body.style.display === 'none';
  if (isCollapsed) {
    body.style.display = 'flex';
    if (toggleText) toggleText.textContent = 'Contraer';
    if (toggleIcon) toggleIcon.setAttribute('data-lucide', 'chevron-up');
    if (draft) draft.colapsado = false;
  } else {
    body.style.display = 'none';
    if (toggleText) toggleText.textContent = 'Mostrar';
    if (toggleIcon) toggleIcon.setAttribute('data-lucide', 'chevron-down');
    if (draft) draft.colapsado = true;
  }
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    lucide.createIcons({ root: toggleIcon?.parentElement });
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', function(e) {
    if (!e.target.closest('.input-cot-desc') && !e.target.closest('[id^="cot-dropdown-ref-"]')) {
      const dropdowns = document.querySelectorAll('[id^="cot-dropdown-ref-"]');
      dropdowns.forEach(d => {
        d.style.display = 'none';
      });
    }
  });
}

// ===== DETALLE TICKET =====
function verDetalleTicket(id) {
  if (typeof document === 'undefined') return;
  let t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x && (x.id === id || x.folio === id)) : null;
  if (!t) {
    const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const targetNorm = norm(id);
    const targetNum = String(id).replace(/[^0-9]/g, '');
    let pool = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? [...tickets] : [];
    if (typeof window !== 'undefined' && Array.isArray(window.tickets)) pool = pool.concat(window.tickets);
    try {
      const local = (typeof safeGetJSON === 'function') ? safeGetJSON('sapi_tickets', []) : JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
      if (Array.isArray(local)) pool = pool.concat(local);
    } catch (e) {}
    t = pool.find(x => x && (x.id === id || x.folio === id || norm(x.folio || x.id) === targetNorm || (targetNum.length >= 4 && String(x.folio || '').replace(/[^0-9]/g, '') === targetNum)));
  }
  if (!t) {
    if (typeof window !== 'undefined' && window.supabaseClient && id) {
      window.supabaseClient.from('tickets').select('*').or(`id.eq.${id},folio.eq.${id}`).maybeSingle().then(({ data: remoteTicket, error }) => {
        if (!error && remoteTicket) {
          const loadedTkt = (typeof window.rowToTicket === 'function') ? window.rowToTicket(remoteTicket) : remoteTicket;
          if (typeof tickets !== 'undefined' && Array.isArray(tickets) && !tickets.some(x => x.id === loadedTkt.id)) {
            tickets.push(loadedTkt);
          }
          if (typeof window !== 'undefined' && Array.isArray(window.tickets) && !window.tickets.some(x => x.id === loadedTkt.id)) {
            window.tickets.push(loadedTkt);
          }
          verDetalleTicket(loadedTkt.id);
          return;
        }
        const navTickets = document.querySelector('.nav-item[data-view="tickets"]');
        if (navTickets) navTickets.click();
        setTimeout(() => {
          const searchInput = document.getElementById('search-tickets');
          if (searchInput) {
            searchInput.value = id;
            if (typeof renderTickets === 'function') renderTickets();
          }
        }, 150);
      }).catch(() => {
        const navTickets = document.querySelector('.nav-item[data-view="tickets"]');
        if (navTickets) navTickets.click();
      });
      return;
    }

    const navTickets = document.querySelector('.nav-item[data-view="tickets"]');
    if (navTickets) navTickets.click();
    setTimeout(() => {
      const searchInput = document.getElementById('search-tickets');
      if (searchInput) {
        searchInput.value = id;
        if (typeof renderTickets === 'function') renderTickets();
      }
    }, 150);
    return;
  }

  // Registrar lectura de comentarios internos por el usuario actual
  const currentUserObj = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => u && u.id === window.currentSession?.userId) : null;
  const currentUserName = currentUserObj ? currentUserObj.nombre : '';

  if (currentUserName && Array.isArray(t.comentariosInternos) && t.comentariosInternos.length > 0) {
    let modified = false;
    const nowIso = new Date().toISOString();
    t.comentariosInternos.forEach(c => {
      if (!c) return;
      if (!Array.isArray(c.leidoPor)) {
        c.leidoPor = [];
      }
      const yaLeido = c.leidoPor.some(l => (typeof l === 'string' ? l === currentUserName : l && l.usuario === currentUserName));
      if (!yaLeido) {
        c.leidoPor.push({
          usuario: currentUserName,
          fecha: nowIso
        });
        modified = true;
      }
    });

    if (modified) {
      safeSetJSON('sapi_tickets', tickets);
      if (window.supabaseClient) {
        window.pushToSupabase('tickets', t).catch(err => console.warn('[Sync] Error al actualizar lectura de comentarios:', err));
      }
      if (typeof window.sincronizarNotificacionesInternas === 'function') {
        window.sincronizarNotificacionesInternas();
      }
    }
  }

  const assocOrder = window.obtenerOrdenAsociadaTicket(t);
  if (assocOrder && t.equipo && t.equipo !== 'Otra / No registrada') {
    const maqRes = (typeof window.resolverMaquinariaCompleta === 'function')
      ? window.resolverMaquinariaCompleta(t.equipo, t.cliente)
      : null;
    if (maqRes) {
      let ordMod = false;
      if (assocOrder.equipo !== t.equipo) {
        assocOrder.equipo = t.equipo;
        ordMod = true;
      }
      if (maqRes.maquinariaId && assocOrder.maquinaria_id !== maqRes.maquinariaId) {
        assocOrder.maquinaria_id = maqRes.maquinariaId;
        ordMod = true;
      }
      if (maqRes.modeloStr && assocOrder.modelo !== maqRes.modeloStr) {
        assocOrder.modelo = maqRes.modeloStr;
        ordMod = true;
      }
      if (maqRes.serieStr && assocOrder.serie !== maqRes.serieStr) {
        assocOrder.serie = maqRes.serieStr;
        ordMod = true;
      }
      if (maqRes.marcaStr && assocOrder.marca !== maqRes.marcaStr) {
        assocOrder.marca = maqRes.marcaStr;
        ordMod = true;
      }
      if (maqRes.ecoStr && assocOrder.eco !== maqRes.ecoStr) {
        assocOrder.eco = maqRes.ecoStr;
        ordMod = true;
      }
      if (ordMod) {
        assocOrder._synced = false;
        if (typeof safeSetJSON === 'function' && typeof ordenes !== 'undefined') {
          safeSetJSON('sapi_ordenes', ordenes);
        }
        if (window.supabaseClient) {
          window.pushToSupabase('ordenes', assocOrder).catch(() => {});
        }
      }
    }
  }
  const parentTicket = !assocOrder ? (typeof window.obtenerTicketPadre === 'function' ? window.obtenerTicketPadre(t) : null) : null;
  const enviosVinculados = typeof window.obtenerEnviosVinculadosATicket === 'function'
    ? window.obtenerEnviosVinculadosATicket(t)
    : ((Array.isArray(t.envios) && t.envios.length > 0) ? t.envios : []);
  const esServicioEnCampo = (typeof window !== 'undefined' && typeof window.esTicketDeServicioEnCampo === 'function')
    ? window.esTicketDeServicioEnCampo(t)
    : (function() {
        const cat = String(t.categoria || '').toLowerCase();
        return cat.includes('servicio') || cat.includes('mantenimiento') || cat.includes('puesta en marcha') || cat.includes('inspeccion') || cat.includes('reparacion');
      })();
  const esTicketRefaccion = (function() {
    if (esServicioEnCampo) return false;
    const cat = String(t.categoria || '').toLowerCase();
    const hasParts = Array.isArray(t.refaccionesSeleccionadas) && t.refaccionesSeleccionadas.length > 0;
    const isSubA = t.folio && String(t.folio).endsWith('-A');
    const hasGuia = !!(t.guiaPedido && String(t.guiaPedido).trim());
    const hasPedido = !!(t.pedidoSAP && String(t.pedidoSAP).trim() && String(t.pedidoSAP).trim() !== '-');
    return cat.includes('refacci') || cat.includes('garant') || hasParts || isSubA || hasGuia || hasPedido || enviosVinculados.length > 0;
  })();
  const isSuperadmin = safeEsUsuarioSuperadmin();
  const isStaffAdmin = isSuperadmin || (typeof currentSession !== 'undefined' && currentSession && ['superadmin', 'admin', 'supervisor'].includes(String(currentSession.viewMode || currentSession.realRol || currentSession.rol || '').toLowerCase().trim()));
  const isClientView = ['empresa', 'cliente', 'cliente-consultor'].includes(window.currentSession?.viewMode);
  const canAccessCotizadorInterno = isStaffAdmin && !isClientView;
  const isDecisionLocked = ['si', 'aprobada', 'no', 'rechazada'].includes(String(t.cotAceptada || '').toLowerCase().trim());
  document.getElementById('ticket-detalle-title').textContent = `Ticket ${t.folio}`;

  const resolvedCli = typeof window.resolverClienteTicket === 'function' ? window.resolverClienteTicket(t) : '';
  const clienteDisplay = resolvedCli || t.cliente || (parentTicket && parentTicket.cliente ? `${parentTicket.cliente} <span style="font-size:0.75rem; color:var(--accent); font-weight:normal;">(Heredado de Ticket Origen ${parentTicket.folio || parentTicket.id})</span>` : (assocOrder && assocOrder.cliente ? `${assocOrder.cliente} <span style="font-size:0.75rem; color:#2563eb; font-weight:normal;">(Heredado de OS ${assocOrder.folio || assocOrder.id})</span>` : ''));
  const sitioDisplay = t.sitio || (parentTicket && parentTicket.sitio ? parentTicket.sitio : (assocOrder && (assocOrder.ubicacion || assocOrder.ubicacion_sitio) ? (assocOrder.ubicacion || assocOrder.ubicacion_sitio) : ''));
  const equipoDisplay = (t.equipo && t.equipo !== 'Otra / No registrada') ? t.equipo : ((parentTicket && parentTicket.equipo && parentTicket.equipo !== 'Otra / No registrada') ? `${parentTicket.equipo} <span style="font-size:0.75rem; color:var(--accent); font-weight:normal;">(Ticket Origen)</span>` : ((assocOrder && assocOrder.equipo) ? `${assocOrder.equipo} <span style="font-size:0.75rem; color:#2563eb; font-weight:normal;">(Orden de Servicio)</span>` : (t.equipo || '—')));

  const field = (label, val, fullWidth = false) => `
    <div class="detalle-field" ${fullWidth ? 'style="grid-column: 1 / -1;"' : ''}>
      <div class="detalle-label">${label}</div>
      <div class="detalle-value">${val || '—'}</div>
    </div>`;
  document.getElementById('ticket-detalle-body').innerHTML = `
    ${assocOrder ? `
    <div class="detalle-section" style="background: linear-gradient(135deg, rgba(37, 99, 235, 0.08) 0%, rgba(37, 99, 235, 0.03) 100%); border: 1px solid rgba(37, 99, 235, 0.25); border-radius: 8px; padding: 0.85rem 1.1rem; margin-bottom: 1rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;">
      <div style="display: flex; align-items: center; gap: 0.75rem;">
        <div style="width: 38px; height: 38px; border-radius: 8px; background: rgba(37, 99, 235, 0.15); color: #2563eb; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
          <i data-lucide="file-text" style="width: 20px; height: 20px;"></i>
        </div>
        <div>
          <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; color: #2563eb;">Orden de Servicio Vinculada</div>
          <div style="font-size: 1rem; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 6px; margin-top: 1px;">
            <span>${assocOrder.folio || assocOrder.id}</span>
            ${assocOrder.tipoServicio ? `<span class="badge" style="font-size: 0.68rem; background: var(--bg-card); border: 1px solid var(--border);">${assocOrder.tipoServicio}</span>` : ''}
            ${assocOrder.estado ? `<span class="badge badge-${String(assocOrder.estado).toLowerCase()}">${assocOrder.estado}</span>` : ''}
          </div>
          <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 2px;">
            ${assocOrder.cliente ? `<span style="margin-right: 8px;"><i data-lucide="building-2" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i>${assocOrder.cliente}</span>` : ''}
            ${assocOrder.equipo ? `<span><i data-lucide="wrench" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i>${assocOrder.equipo}</span>` : ''}
          </div>
        </div>
      </div>
      <div>
        <button type="button" class="btn-primary" onclick="window.verOrdenDesdeTicket('${assocOrder.id}')" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.45rem 0.9rem; font-size: 0.82rem; font-weight: 600; cursor: pointer; border-radius: 6px; background: #2563eb; color: #ffffff; border: none;">
          <i data-lucide="external-link" style="width: 14px; height: 14px;"></i> Ver Orden de Servicio
        </button>
      </div>
    </div>
    ` : (parentTicket ? `
    <div class="detalle-section" style="background: linear-gradient(135deg, rgba(234, 88, 12, 0.08) 0%, rgba(234, 88, 12, 0.03) 100%); border: 1px solid rgba(234, 88, 12, 0.25); border-radius: 8px; padding: 0.85rem 1.1rem; margin-bottom: 1rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;">
      <div style="display: flex; align-items: center; gap: 0.75rem;">
        <div style="width: 38px; height: 38px; border-radius: 8px; background: rgba(234, 88, 12, 0.15); color: #ea580c; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
          <i data-lucide="ticket" style="width: 20px; height: 20px;"></i>
        </div>
        <div>
          <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; color: #ea580c;">Ticket de Origen Vinculado</div>
          <div style="font-size: 1rem; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 6px; margin-top: 1px;">
            <span>${parentTicket.folio || parentTicket.id}</span>
            ${parentTicket.categoria ? `<span class="badge" style="font-size: 0.68rem; background: var(--bg-card); border: 1px solid var(--border);">${parentTicket.categoria}</span>` : ''}
            ${parentTicket.estado ? `<span class="badge badge-${badgeTicketEstado(parentTicket)}">${getTicketEstadoLabel(parentTicket)}</span>` : ''}
          </div>
          <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 2px;">
            ${parentTicket.asunto ? `<span>${parentTicket.asunto}</span>` : (parentTicket.cliente ? `<span>${parentTicket.cliente}</span>` : '')}
          </div>
        </div>
      </div>
      <div>
        <button type="button" class="btn-primary" onclick="verDetalleTicket('${parentTicket.id}')" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.45rem 0.9rem; font-size: 0.82rem; font-weight: 600; cursor: pointer; border-radius: 6px; background: #ea580c; color: #ffffff; border: none;">
          <i data-lucide="external-link" style="width: 14px; height: 14px;"></i> Ver Ticket Origen
        </button>
      </div>
    </div>
    ` : (isStaffAdmin && esServicioEnCampo && !esTicketRefaccion ? `
    <div class="detalle-section" style="background: rgba(37, 99, 235, 0.04); border: 1px dashed rgba(37, 99, 235, 0.35); border-radius: 8px; padding: 0.75rem 1.1rem; margin-bottom: 1rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;">
      <div style="display: flex; align-items: center; gap: 0.65rem;">
        <div style="width: 32px; height: 32px; border-radius: 6px; background: rgba(37, 99, 235, 0.12); color: #2563eb; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
          <i data-lucide="file-plus" style="width: 16px; height: 16px;"></i>
        </div>
        <div>
          <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; color: #2563eb;">Sin Orden de Servicio</div>
          <div style="font-size: 0.82rem; color: var(--text-secondary);">Este ticket no cuenta con una orden de servicio generada.</div>
        </div>
      </div>
      <div>
        <button type="button" class="btn-primary" onclick="forzarCrearOrdenServicio('${t.id}')" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.4rem 0.85rem; font-size: 0.8rem; font-weight: 600; cursor: pointer; border-radius: 6px; background: #2563eb; color: #ffffff; border: none;">
          <i data-lucide="file-plus" style="width: 14px; height: 14px;"></i> Generar Orden de Servicio
        </button>
      </div>
    </div>
    ` : ''))}

    <!-- Banners de Guías de Envío y Paquetería Vinculadas -->
    ${enviosVinculados.length > 0 ? enviosVinculados.map(env => {
      const trackingUrl = env.urlRastreo || (window.obtenerUrlRastreoPaqueteria ? window.obtenerUrlRastreoPaqueteria(env.paqueteria, env.guiaPedido) : '');
      const isEntregado = env.llego || env.estatus === 'Entregado';
      const isTransito = env.estatus === 'En Tránsito' || (!isEntregado && env.guiaPedido);
      const statusColor = isEntregado ? '#10b981' : (isTransito ? '#0ea5e9' : '#eab308');
      const statusBg = isEntregado ? 'rgba(16, 185, 129, 0.12)' : (isTransito ? 'rgba(14, 165, 233, 0.12)' : 'rgba(234, 179, 8, 0.12)');
      const statusBorder = isEntregado ? 'rgba(16, 185, 129, 0.3)' : (isTransito ? 'rgba(14, 165, 233, 0.3)' : 'rgba(234, 179, 8, 0.3)');
      const statusLabel = isEntregado ? 'Entregado' : (isTransito ? 'En Tránsito' : 'En Preparación');
      const partsCount = (env.parts || []).length;

      return `
      <div class="detalle-section" style="background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(14, 165, 233, 0.04) 100%); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 8px; padding: 0.85rem 1.1rem; margin-bottom: 1rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 0.75rem;">
          <div style="width: 38px; height: 38px; border-radius: 8px; background: rgba(16, 185, 129, 0.15); color: #10b981; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
            <i data-lucide="truck" style="width: 20px; height: 20px;"></i>
          </div>
          <div>
            <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; color: #10b981; display: flex; align-items: center; gap: 6px;">
              <span>Guía de Envío / Paquetería Vinculada</span>
              <span class="badge" style="font-size: 0.68rem; background: ${statusBg}; color: ${statusColor}; border: 1px solid ${statusBorder}; padding: 1px 6px; border-radius: 4px; font-weight: 700;">${statusLabel}</span>
            </div>
            <div style="font-size: 1rem; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 8px; margin-top: 2px; flex-wrap: wrap;">
              ${env.folio ? `<span style="font-family: monospace; font-size: 0.95rem; font-weight: 800; color: var(--accent); background: rgba(234, 88, 12, 0.1); border: 1px solid rgba(234, 88, 12, 0.3); padding: 2px 7px; border-radius: 5px;">${env.folio}</span>` : ''}
              <span style="color: var(--orange); font-weight: 800;">${env.paqueteria || 'Por Definir'}</span>
              <span style="font-family: monospace; font-size: 1.05rem; letter-spacing: 0.5px; background: var(--bg-card); padding: 2px 8px; border-radius: 5px; border: 1px solid var(--border);">${env.guiaPedido || 'Sin número de guía'}</span>
              ${partsCount > 0 ? `<span class="badge" style="font-size: 0.7rem; background: var(--bg-card); border: 1px solid var(--border);"><i data-lucide="package" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:3px;"></i>${partsCount} refacción${partsCount > 1 ? 'es' : ''}</span>` : ''}
            </div>
            <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 3px; display: flex; gap: 10px; flex-wrap: wrap;">
              ${env.fechaEnvio ? `<span><i data-lucide="calendar" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i>Envío: ${env.fechaEnvio}</span>` : ''}
              ${env.fechaLlegada || env.fechaEntrega ? `<span><i data-lucide="clock" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i>${isEntregado ? 'Llegada' : 'Est. Entrega'}: ${env.fechaLlegada || env.fechaEntrega}</span>` : ''}
              ${env.responsable ? `<span><i data-lucide="user" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i>Resp: ${env.responsable}</span>` : ''}
            </div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
          <button type="button" class="btn-primary" onclick="window.abrirDetalleEnvio('${env.id}')" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.45rem 0.9rem; font-size: 0.82rem; font-weight: 600; cursor: pointer; border-radius: 6px; background: #10b981; color: #ffffff; border: none; box-shadow: 0 2px 6px rgba(16,185,129,0.25);">
            <i data-lucide="eye" style="width: 14px; height: 14px;"></i> Ver Guía / Envío
          </button>
          ${trackingUrl ? `
            <a href="${trackingUrl}" target="_blank" rel="noopener noreferrer" class="btn-secondary" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 600; text-decoration: none; border-radius: 6px; border: 1px solid rgba(14, 165, 233, 0.4); color: #0ea5e9; background: rgba(14, 165, 233, 0.08);">
              <i data-lucide="external-link" style="width: 14px; height: 14px;"></i> Rastrear en ${env.paqueteria}
            </a>
          ` : ''}
          ${env.pdfGuia ? `
            <button type="button" class="btn-secondary" onclick="window.visualizarPdfGuia('${t.id}', '${env.id}')" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.45rem 0.8rem; font-size: 0.82rem; font-weight: 600; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); cursor: pointer;" title="Ver Comprobante PDF de Guía">
              <i data-lucide="file-text" style="width: 14px; height: 14px; color: var(--accent);"></i> PDF Guía
            </button>
          ` : ''}
          ${isStaffAdmin ? `
            <button type="button" class="btn-secondary" onclick="window.abrirModalNuevoEnvio('${t.id}', '${env.id}')" style="display: inline-flex; align-items: center; gap: 5px; padding: 0.45rem 0.75rem; font-size: 0.82rem; font-weight: 600; border-radius: 6px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-secondary); cursor: pointer;" title="Editar Envío">
              <i data-lucide="pencil" style="width: 13px; height: 13px;"></i>
            </button>
          ` : ''}
        </div>
      </div>`;
    }).join('') : (esTicketRefaccion && isStaffAdmin ? `
      <div class="detalle-section" style="background: rgba(16, 185, 129, 0.04); border: 1px dashed rgba(16, 185, 129, 0.35); border-radius: 8px; padding: 0.75rem 1.1rem; margin-bottom: 1rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 0.65rem;">
          <div style="width: 32px; height: 32px; border-radius: 6px; background: rgba(16, 185, 129, 0.12); color: #10b981; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
            <i data-lucide="truck" style="width: 16px; height: 16px;"></i>
          </div>
          <div>
            <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; color: #10b981;">Sin Guía de Envío Registrada</div>
            <div style="font-size: 0.82rem; color: var(--text-secondary);">Este ticket de refacciones no cuenta con una orden o guía de paquetería vinculada.</div>
          </div>
        </div>
        <div>
          <button type="button" class="btn-primary" onclick="window.abrirModalNuevoEnvio('${t.id}')" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.4rem 0.85rem; font-size: 0.8rem; font-weight: 600; cursor: pointer; border-radius: 6px; background: #10b981; color: #ffffff; border: none; box-shadow: 0 2px 6px rgba(16,185,129,0.25);">
            <i data-lucide="package-plus" style="width: 14px; height: 14px;"></i> Registrar Guía de Envío
          </button>
        </div>
      </div>
    ` : '')}

    <div class="detalle-section">
      <div class="detalle-section-title">Datos del Ticket</div>
      <div class="detalle-grid">
        ${field('Folio', t.folio)}
        ${assocOrder ? field('Orden de Servicio', `<a href="javascript:void(0)" onclick="window.verOrdenDesdeTicket('${assocOrder.id}')" style="color:#2563eb; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:4px;"><i data-lucide="file-text" style="width:13px;height:13px;"></i> ${assocOrder.folio || assocOrder.id} <i data-lucide="external-link" style="width:11px;height:11px;"></i></a>`) : (parentTicket ? field('Ticket Origen', `<a href="javascript:void(0)" onclick="verDetalleTicket('${parentTicket.id}')" style="color:#ea580c; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:4px;"><i data-lucide="ticket" style="width:13px;height:13px;"></i> ${parentTicket.folio || parentTicket.id} <i data-lucide="external-link" style="width:11px;height:11px;"></i></a>`) : '')}
        ${enviosVinculados.length > 0 ? field('Guía(s) de Envío', enviosVinculados.map(e => `
          <a href="javascript:void(0)" onclick="window.abrirDetalleEnvio('${e.id}')" style="color:#10b981; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:4px; margin-bottom:2px;" title="Ver detalle de guía">
            <i data-lucide="truck" style="width:13px;height:13px;"></i> ${e.paqueteria}: ${e.guiaPedido || 'Ver Envío'} <i data-lucide="external-link" style="width:11px;height:11px;"></i>
          </a>
        `).join('<br>')) : (esTicketRefaccion ? field('Guía de Envío', `<span style="color:var(--text-muted); font-size:0.8rem;">Sin registrar</span> ${isStaffAdmin ? `<button type="button" onclick="window.abrirModalNuevoEnvio('${t.id}')" class="btn-secondary" style="padding:1px 6px; font-size:0.72rem; margin-left:6px; cursor:pointer; display:inline-flex; align-items:center; gap:2px;"><i data-lucide="plus" style="width:10px;height:10px;"></i> Registrar</button>` : ''}`) : '')}
        ${field('Fecha Creación', formatFechaHoraAmigable(t.fechaCreacion || t.fecha))}
        ${field('Última Modificación', formatFechaHoraAmigable(window.getTicketFechaModificacion ? window.getTicketFechaModificacion(t) : (t.fechaModificacion || t.fechaCreacion || t.fecha)))}
        ${field('Modificado por', window.getTicketModificadoPor ? window.getTicketModificadoPor(t) : (t.modificadoPor || t.creadoPor || '—'))}
        ${field('Asunto', `<strong style="color:var(--text-primary); font-size:0.95rem;">${t.asunto || '—'}</strong>`, true)}
        ${field('Modificado por', window.getTicketModificadoPor ? window.getTicketModificadoPor(t) : (t.modificadoPor || t.creadoPor || '—'))}
        ${field('Asunto', `<strong style="color:var(--text-primary); font-size:0.95rem;">${t.asunto || '—'}</strong>`, true)}
        ${field('Cliente', clienteDisplay ? `${clienteDisplay}${sitioDisplay ? ` (Sitio: ${sitioDisplay})` : ''}` : '—')}
        ${field('Canal', t.canal ? ({correo:'Correo',whatsapp:'WhatsApp',telefono:'Llamada Tel.'}[t.canal]||t.canal) : '—')}
        ${field('Contacto', t.contacto)}
        ${field('Estado', `<span class="badge badge-${badgeTicketEstado(t)}">${getTicketEstadoLabel(t)}</span>`)}
        ${!['empresa', 'cliente', 'cliente-consultor'].includes(currentSession.viewMode) ? field('Prioridad', `<span class="badge badge-${(t.prioridad||'media').toLowerCase()}">${t.prioridad}</span>`) : ''}
        ${field('Solicitante', t.solicitante)}
        ${field('Creado por', (typeof window.resolverCreadorTicket === 'function' ? window.resolverCreadorTicket(t) : (t.creadoPor || t.creado_por)) || '—')}
        ${field('Área', t.area)}
        ${field('Categoría', t.categoria)}
        ${field('Asignado a', t.asignado)}
        ${field('Equipo / Máquina', equipoDisplay, true)}
      </div>
    </div>
    <div class="detalle-section" id="section-detalle-desc-${t.id}">
      <div class="detalle-section-title" onclick="window.toggleDescripcionTicket('${t.id}')" style="cursor: pointer; user-select: none; display: flex; align-items: center; justify-content: space-between;" title="Clic para contraer o expandir la descripción">
        <span>Descripción</span>
        <button type="button" id="btn-toggle-desc-${t.id}" onclick="event.stopPropagation(); window.toggleDescripcionTicket('${t.id}')" onmouseenter="this.style.background='rgba(232, 130, 12, 0.16)'" onmouseleave="this.style.background='rgba(232, 130, 12, 0.08)'" style="background: rgba(232, 130, 12, 0.08); border: 1px solid rgba(232, 130, 12, 0.25); border-radius: 4px; padding: 2px 8px; font-size: 0.7rem; font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, sans-serif); font-weight: 600; color: var(--accent); text-transform: none; letter-spacing: normal; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; transition: all 0.2s;">
          <span id="text-toggle-desc-${t.id}">Contraer</span>
          <i data-lucide="chevron-up" id="icon-toggle-desc-${t.id}" style="width: 14px; height: 14px;"></i>
        </button>
      </div>
      <div id="preview-detalle-desc-${t.id}" onclick="window.toggleDescripcionTicket('${t.id}')" style="display: none; font-size: 0.8rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; padding: 0.2rem 0.1rem; font-style: italic; font-family: var(--font-sans, inherit); letter-spacing: normal;" title="Clic para expandir descripción completa">
        ${safeEscapeHTML((t.descripcion || '—').replace(/\s+/g, ' ').trim())}
      </div>
      <div class="detalle-field" id="body-detalle-desc-${t.id}">
        <div class="detalle-value" style="white-space: pre-wrap;">${t.descripcion || '—'}</div>
      </div>
    </div>
    ${(t.notes || t.notas && currentSession.viewMode !== 'empresa') ? `
    <div class="detalle-section">
      <div class="detalle-section-title">Notas Internas</div>
      <div class="detalle-field"><div class="detalle-value" style="white-space:pre-wrap;">${t.notas}</div></div>
    </div>` : ''}

    ${((t.pdfCotizacion && !t.cotizacionSAP) || t.foto || t.evidencia || (t.evidencias && (Array.isArray(t.evidencias) ? t.evidencias.length > 0 : Object.keys(t.evidencias).length > 0)) || (t.notas && String(t.notas).toLowerCase().includes('evidencia fotográfica'))) ? `
    <div class="detalle-section" id="section-detalle-evidencia-${t.id}">
      <div class="detalle-section-title" style="display:flex; align-items:center; gap:0.5rem; color:var(--accent);"><i data-lucide="camera"></i> Evidencia Fotográfica</div>
      <div class="detalle-field" style="display:flex; flex-direction:column; gap:0.5rem;">
        <div id="detalle-evidence-container-${t.id}" style="width:100%; border-radius:10px; overflow:hidden; border:1px solid var(--border); background:rgba(0,0,0,0.35); display:flex; align-items:center; justify-content:center; min-height:180px; max-height:380px; position:relative; padding:0.5rem;">
          <img id="detalle-evidence-img-${t.id}" src="${(t.pdfCotizacion && t.pdfCotizacion !== '__HAS_PDF__') ? t.pdfCotizacion : (t.foto || t.evidencia || '')}" alt="Evidencia de Falla" style="max-width:100%; max-height:360px; object-fit:contain; border-radius:6px; cursor:pointer; display:${(t.pdfCotizacion && t.pdfCotizacion !== '__HAS_PDF__') || t.foto || t.evidencia ? 'block' : 'none'}; box-shadow:0 4px 15px rgba(0,0,0,0.25);" onclick="window.previsualizarImagenCompleta(this.src, 'Evidencia Fotográfica - Ticket ${t.folio || ''}')" title="Clic para ver en pantalla completa" onerror="this.style.display='none'; const sec=document.getElementById('section-detalle-evidencia-${t.id}'); if(sec) sec.style.display='none';" />
          <span id="detalle-evidence-loading-${t.id}" style="font-size:0.82rem; color:var(--text-muted); display:${(!t.pdfCotizacion || t.pdfCotizacion === '__HAS_PDF__') && !t.foto && !t.evidencia ? 'inline-flex' : 'none'}; align-items:center; gap:6px;">
            <i data-lucide="loader" class="rotating" style="width:16px;height:16px;color:var(--accent);"></i> Cargando evidencia fotográfica...
          </span>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.75rem; color:var(--text-muted); padding:0 0.2rem;">
          <span><i data-lucide="maximize-2" style="width:12px;height:12px;vertical-align:middle;margin-right:3px;"></i> Haz clic en la imagen para ampliar en pantalla completa</span>
          <button type="button" onclick="window.abrirImagenEnPestana('${t.id}')" style="background:none; border:none; color:var(--accent); font-size:0.75rem; cursor:pointer; font-weight:600; padding:0; display:inline-flex; align-items:center; gap:3px;"><i data-lucide="external-link" style="width:12px;height:12px;"></i> Abrir original</button>
        </div>
      </div>
    </div>
    ` : ''}

    ${t.estado === 'Cerrado' ? (() => {
      const cotListClosed = Array.isArray(t.cotizacionesAdicionales) && t.cotizacionesAdicionales.length > 0 ? t.cotizacionesAdicionales : [];
      const resumenClosed = (typeof window.calcularResumenCotizacionesTicket === 'function' && cotListClosed.length > 0)
        ? window.calcularResumenCotizacionesTicket(cotListClosed)
        : null;
      const sapDisplayClosed = cotListClosed.length > 1
        ? cotListClosed.map(c => c.sap).filter(Boolean).join(', ') || (t.cotizacionSAP || '—')
        : (t.cotizacionSAP || '—');
      const montoDisplayClosed = (t.montoCotizacion !== undefined && t.montoCotizacion !== null)
        ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(t.montoCotizacion)
        : (resumenClosed ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(resumenClosed.totalMxn) : '—');
      return `
    <div class="detalle-section">
      <div class="detalle-section-title">Resolución Final</div>
      
      <!-- Elegant metadata cards -->
      <div style="display: flex; gap: 1rem; flex-wrap: wrap; margin-bottom: 1.25rem;">
        <!-- SAP Card -->
        <div style="flex: 1; min-width: 150px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 8px; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.25rem; box-shadow: var(--shadow-sm);">
          <span style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Cotización SAP${cotListClosed.length > 1 ? ` (${cotListClosed.length})` : ''}</span>
          <span style="font-size: 1.05rem; font-weight: 700; color: var(--text-primary); word-break: break-word;">${sapDisplayClosed}</span>
        </div>
        <!-- Monto Card -->
        <div style="flex: 1; min-width: 150px; background: linear-gradient(135deg, rgba(232, 130, 12, 0.08) 0%, rgba(232, 130, 12, 0.02) 100%); border: 1px solid rgba(232, 130, 12, 0.2); border-radius: 8px; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.25rem; box-shadow: var(--shadow-sm);">
          <span style="font-size: 0.75rem; color: var(--accent); text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Monto Total (MXN)</span>
          <span style="font-size: 1.25rem; font-weight: 800; color: var(--accent);">${montoDisplayClosed}</span>
        </div>
      </div>

      ${cotListClosed.length > 0 ? `<div style="margin-bottom:1.1rem;">${renderCotizacionesVinculadasDetalleHtml(t, false)}</div>` : ''}

      <div class="detalle-grid">
        ${t.pdfCotizacion ? field('PDF Cotización', `<div style="display:inline-flex; gap:0.25rem;"><button type="button" onclick="window.visualizarPdfOnDemand('${t.id}', 'cotizacion')" class="btn-secondary" style="padding:0.2rem 0.5rem; font-size:0.75rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="eye" style="width:14px;height:14px;"></i> Ver</button><button type="button" onclick="window.descargarPdfOnDemand('${t.id}', 'cotizacion')" class="btn-secondary" style="padding:0.2rem 0.5rem; font-size:0.75rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="download" style="width:14px;height:14px;"></i> Descargar</button></div>`) : (t.cotizacionSAP ? field('PDF Cotización', `<div style="display:inline-flex; align-items:center; gap:0.4rem;"><span style="color:var(--text-muted); font-size:0.78rem;">Sin adjunto</span><input type="file" id="input-grid-pdf-cot-${t.id}" accept=".pdf" style="display:none;" onchange="window.adjuntarDocumentoTicketDirecto('${t.id}', 'cotizacion', this)" /><button type="button" onclick="document.getElementById('input-grid-pdf-cot-${t.id}').click()" class="btn-secondary" style="padding:0.15rem 0.45rem; font-size:0.72rem; cursor:pointer; display:inline-flex; align-items:center; gap:0.2rem;"><i data-lucide="upload" style="width:12px;height:12px;"></i> Adjuntar</button></div>`) : '')}
        ${t.cotAceptada ? field('Resultado', t.cotAceptada === 'si' ? '<span style="color:var(--green); display:inline-flex; align-items:center; gap:4px;"><i data-lucide="check-circle" style="width:14px;height:14px;"></i> Aprobada</span>' : '<span style="color:var(--red); display:inline-flex; align-items:center; gap:4px;"><i data-lucide="x-circle" style="width:14px;height:14px;"></i> Rechazada</span>') : ''}
        ${t.motivoRechazo ? field('Motivo Rechazo', t.motivoRechazo) : ''}
        ${t.pedidoSAP ? field('Pedido SAP', t.pedidoSAP) : ''}
        ${t.pdfPedido ? field('PDF Pedido', `<div style="display:inline-flex; gap:0.25rem;"><button type="button" onclick="window.visualizarPdfOnDemand('${t.id}', 'pedido')" class="btn-secondary" style="padding:0.2rem 0.5rem; font-size:0.75rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="eye" style="width:14px;height:14px;"></i> Ver</button><button type="button" onclick="window.descargarPdfOnDemand('${t.id}', 'pedido')" class="btn-secondary" style="padding:0.2rem 0.5rem; font-size:0.75rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="download" style="width:14px;height:14px;"></i> Descargar</button></div>`) : (t.pedidoSAP ? field('PDF Pedido', `<div style="display:inline-flex; align-items:center; gap:0.4rem;"><span style="color:var(--text-muted); font-size:0.78rem;">Sin adjunto</span><input type="file" id="input-grid-pdf-ped-${t.id}" accept=".pdf" style="display:none;" onchange="window.adjuntarDocumentoTicketDirecto('${t.id}', 'pedido', this)" /><button type="button" onclick="document.getElementById('input-grid-pdf-ped-${t.id}').click()" class="btn-secondary" style="padding:0.15rem 0.45rem; font-size:0.72rem; cursor:pointer; display:inline-flex; align-items:center; gap:0.2rem;"><i data-lucide="upload" style="width:12px;height:12px;"></i> Adjuntar</button></div>`) : '')}
        ${t.tecnicosAsignados && t.tecnicosAsignados.length > 0 ? field('Técnicos Asignados', t.tecnicosAsignados.join(', ')) : ''}
      </div>
      <div id="closed-pdf-extraction-${t.id}" style="margin-top: 1rem;"></div>
    </div>
    `;
    })() : ''}

    ${t.estado === 'Abierto' && currentSession.viewMode !== 'empresa' ? (t.categoria === 'Garantía Interna' ? `
    <div class="detalle-section" style="background: var(--bg-hover); padding: 1rem; border-radius: 8px; display:flex; flex-direction:column; gap:1rem; border: 1px solid var(--border);">
      <div class="detalle-section-title" style="margin-bottom:0; color:var(--accent); display:flex; align-items:center; gap:0.5rem;"><i data-lucide="check-square"></i> Procesar Garantía Interna</div>
      <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:6px; padding:0.75rem; display:flex; flex-direction:column; gap:0.5rem;">
        <p style="font-size:0.85rem; color:var(--text-secondary); margin:0;">Este ticket es de categoría <strong>Garantía Interna</strong>. No se requiere ingresar refacciones, cotización ni pedido SAP.</p>
        <button type="button" class="btn-primary" style="background:var(--green); border-color:var(--green); margin-top:0.5rem; justify-content:center; display:inline-flex; align-items:center; gap:4px;" onclick="window.cerrarGarantiaInternaDirecto('${t.id}')"><i data-lucide="check-circle" style="width:16px;height:16px;"></i> Finalizar y Cerrar Ticket</button>
      </div>
    </div>
    ` : `
    <div class="detalle-section" style="background: var(--bg-hover); padding: 1rem; border-radius: 8px; display:flex; flex-direction:column; gap:1rem;">
      <div class="detalle-section-title" style="margin-bottom:0; color:var(--accent); display:flex; align-items:center; gap:0.5rem;"><i data-lucide="settings"></i> Procesar Ticket: Selección de Refacciones</div>
      
      <!-- Listado/Editor inline de Refacciones (idéntico a órdenes de servicio) -->
      <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:6px; padding:0.75rem; display:flex; flex-direction:column; gap:0.5rem;">
        <div style="font-weight:600; font-size:0.82rem; color:var(--text-secondary); margin-bottom:0.25rem;">Refacciones Requeridas</div>
        <div id="ref-ticket-list" style="display:flex; flex-direction:column; gap:0.5rem;">
          <!-- Las filas se insertan dinámicamente -->
        </div>
        ${['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode) ? `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:0.5rem; flex-wrap:wrap; gap:0.5rem;">
            <button type="button" class="btn-add-ref" style="width:fit-content; margin:0;" onclick="window.agregarFilaRefaccionTicket('${t.id}')">+ Agregar Refacción</button>
            <button type="button" class="btn-primary" style="background:var(--green); border-color:var(--green);" onclick="window.guardarRefaccionesTicketDesdeUI('${t.id}', true)">Guardar Refacciones</button>
          </div>
        ` : ''}
      </div>
    </div>
    `) : ''}

    ${t.estado === 'Refacciones' && currentSession.viewMode !== 'empresa' ? `
    <div class="detalle-section" style="background: var(--bg-hover); padding: 1.25rem; border-radius: 8px; display:flex; flex-direction:column; gap:1.25rem; border: 1px solid var(--border);">
      <div class="detalle-section-title" style="margin-bottom:0; color:var(--accent); display:flex; align-items:center; gap:0.5rem;"><i data-lucide="check-square"></i> Etapa: Selección de Refacciones</div>
      
      <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:1rem; display:flex; flex-direction:column; gap:0.75rem; box-shadow: var(--shadow-sm);">
        <div style="font-weight:600; font-size:0.85rem; color:var(--text-secondary); border-bottom:1px solid var(--border); padding-bottom:0.5rem; display:flex; align-items:center; gap:0.35rem;"><i data-lucide="lock" style="width:14px;height:14px;color:var(--text-muted);"></i> Refacciones Solicitadas (Bloqueado / Lectura)</div>
        
        ${t.refaccionesSeleccionadas && t.refaccionesSeleccionadas.length > 0 ? `
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
              <thead>
                <tr style="border-bottom:1.5px solid var(--border); text-align:left; color:var(--text-muted); font-weight:600; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.5px;">
                  <th style="padding:0.5rem 0.25rem; width:15%;">Marca</th>
                  <th style="padding:0.5rem 0.25rem; width:40%;">Descripción</th>
                  <th style="padding:0.5rem 0.25rem; width:15%;">Clave</th>
                  <th style="padding:0.5rem 0.25rem; width:10%; text-align:center;">Cant.</th>
                  <th style="padding:0.5rem 0.25rem; width:20%; text-align:center;">Estatus</th>
                </tr>
              </thead>
              <tbody>
                ${t.refaccionesSeleccionadas.map(ref => {
                  const brandName = {
                    'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA','MTM':'MTM',
                    'MCN':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS','CNF':'CONFORMS',
                    'TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER','FIO':'FIORI','EVE':'EVERDIGM',
                    'POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL','MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG',
                    'HYU':'HYUNDAI EVERDIGM','HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'
                  }[String(ref.marca).toUpperCase()] || ref.marca || '—';
                  
                  let pStatusColor = '#ef4444';
                  let pStatusBg = 'rgba(239, 68, 68, 0.1)';
                  if (ref.estatusPedido === 'En Tránsito / Pedido') {
                    pStatusColor = '#e8820c';
                    pStatusBg = 'rgba(232, 130, 12, 0.1)';
                  } else if (ref.estatusPedido === 'Entregado al Técnico') {
                    pStatusColor = '#22c55e';
                    pStatusBg = 'rgba(34, 197, 94, 0.1)';
                  }
                  
                  const safeClave = (ref.clave || ref.codigo || 'S/C').replace(/'/g, "\\'");
                  const safeNombre = (ref.descripcion || ref.nombre || 'Sin Descripción').replace(/'/g, "\\'");
                  
                  return `
                    <tr style="border-bottom:1px solid var(--border); color:var(--text-primary);">
                      <td style="padding:0.6rem 0.25rem; font-weight:600; color:var(--orange);">${brandName}</td>
                      <td style="padding:0.6rem 0.25rem; line-height:1.3; font-weight:500;">${ref.nombre || ref.descripcion || '—'}</td>
                      <td style="padding:0.6rem 0.25rem; font-family:monospace; font-size:0.8rem; color:var(--text-secondary);">${ref.codigo || ref.clave || '—'}</td>
                      <td style="padding:0.6rem 0.25rem; text-align:center; font-weight:700; color:var(--text-primary);">${ref.cantidad || 1}</td>
                      <td style="padding:0.6rem 0.25rem; text-align:center;">
                        <span class="status-badge" style="font-size:0.7rem; font-weight:700; color:${pStatusColor}; background:${pStatusBg}; padding:2px 6px; border-radius:4px; white-space:nowrap; border: 1px solid ${pStatusColor}33; cursor:pointer;" onclick="event.stopPropagation(); window.abrirModalPiezaPendienteTicket('${t.id}', '${safeClave}', '${safeNombre}', '${ref.estatusPedido || 'Por Pedir'}', ${ref.cantidad || 1}, '${ref.marca || ''}')">
                          ${ref.estatusPedido || 'Por Pedir'}
                        </span>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div style="text-align:center; color:var(--text-muted); padding:1.5rem; font-style:italic;">No hay refacciones solicitadas.</div>
        `}
      </div>

      <!-- Cotizador Interno: solo en etapa de refacciones una vez guardadas las refacciones -->
      ${canAccessCotizadorInterno ? renderCotizadorInternoTicketHtml(t) : ''}

      <!-- Avanzar a Cotización (Mano de Obra y Equipos) -->
      ${['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode) ? `
      <div style="border-top:1px dashed var(--border); padding-top:1rem; margin-top:0.25rem; display:flex; flex-direction:column; gap:0.85rem;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.5rem;">
          <div style="font-weight:700; font-size:0.9rem; color:var(--text-primary); display:inline-flex; align-items:center; gap:0.4rem;">
            <i data-lucide="file-spreadsheet" style="width:16px; height:16px; color:var(--accent);"></i>
            Cotizaciones del Ticket (SAP)
          </div>
          <span style="font-size:0.72rem; color:var(--text-muted);">Puedes vincular múltiples cotizaciones de Mano de Obra y/o Equipos</span>
        </div>

        <!-- Contenedor para múltiples cotizaciones vinculadas en panel rápido -->
        <div id="quick-linked-cotizaciones-container-${t.id}" style="margin-bottom:0.25rem; width:100%;"></div>

        <!-- Selector de Tipo de Cotización -->
        <div style="display:flex; flex-direction:column; gap:0.35rem;">
          <label style="font-weight:600; font-size:0.8rem; color:var(--text-secondary); margin:0;">Tipo de Cotización *</label>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
            <button type="button" id="quick-cot-tipo-btn-mo-${t.id}" onclick="window.seleccionarTipoCotizacionForm(false, '${t.id}', 'mano_obra')" style="padding:0.55rem 0.75rem; border-radius:8px; border:1.5px solid var(--accent); background:var(--accent); color:#ffffff; font-weight:700; font-size:0.82rem; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:0.4rem; transition:all 0.15s;">
              <i data-lucide="wrench" style="width:14px; height:14px;"></i> Mano de Obra / Viáticos
            </button>
            <button type="button" id="quick-cot-tipo-btn-eq-${t.id}" onclick="window.seleccionarTipoCotizacionForm(false, '${t.id}', 'equipo')" style="padding:0.55rem 0.75rem; border-radius:8px; border:1.5px solid var(--border); background:var(--bg-card); color:var(--text-secondary); font-weight:600; font-size:0.82rem; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:0.4rem; transition:all 0.15s;">
              <i data-lucide="truck" style="width:14px; height:14px;"></i> Equipos / Maquinaria
            </button>
          </div>
        </div>
        
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
            <label style="font-weight:600; font-size:0.85rem; display:block; margin:0; color:var(--text-secondary);">No. Cotización SAP *</label>
            <button type="button" id="btn-sync-sap-cot-${t.id}" onclick="window.syncSapCotizacionManual('${t.id}')" class="btn-text-action" style="font-size:0.7rem; color:var(--accent); background:none; border:none; cursor:pointer; font-weight:600; padding:0; display:inline-flex; align-items:center; gap:4px;"><i data-lucide="refresh-cw" style="width:12px; height:12px;"></i> Sincronizar con SAP</button>
          </div>
          <select id="quick-cot-sap-${t.id}" onchange="window.onQuickCotizacionSelected('${t.id}')" style="width:100%; padding:0.55rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-primary); font-size:0.85rem;"></select>
        </div>

        <!-- Monto + Moneda + Tipo de Cambio (Moneda/TC solo visibles en Equipos; Mano de Obra/Viáticos siempre en MXN) -->
        <div id="quick-cot-monto-grid-${t.id}" style="display:grid; grid-template-columns:1fr; gap:0.55rem; align-items:end;">
          <div>
            <label id="quick-cot-monto-label-${t.id}" style="font-weight:600; font-size:0.85rem; display:block; margin-bottom:0.4rem; color:var(--text-secondary);">Monto de Cotización (MXN $) *</label>
            <input type="number" id="quick-cot-monto-${t.id}" value="" oninput="window.validarCotizacionConSAP(false, '${t.id}'); window.actualizarPreviewMxnCotizacionForm(false, '${t.id}');" step="0.01" min="0" placeholder="Ej. 12500.00" style="width:100%; padding:0.55rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-primary); font-size:0.85rem;">
          </div>
          <div id="quick-cot-moneda-wrap-${t.id}" style="display:none;">
            <label style="font-weight:600; font-size:0.8rem; display:block; margin-bottom:0.4rem; color:var(--text-secondary);">Moneda</label>
            <select id="quick-cot-moneda-${t.id}" onchange="window.actualizarMonedaCotizacionForm(false, '${t.id}')" style="width:100%; padding:0.55rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-primary); font-size:0.85rem; font-weight:600;">
              <option value="MXN">MXN ($)</option>
              <option value="USD">USD (US$)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </div>
          <div id="quick-cot-tc-wrap-${t.id}" style="display:none; opacity:0.6;">
            <label style="font-weight:600; font-size:0.8rem; display:block; margin-bottom:0.4rem; color:var(--text-secondary);">Tipo Cambio</label>
            <input type="number" id="quick-cot-tc-${t.id}" value="1" step="0.01" min="0.01" disabled oninput="window.actualizarPreviewMxnCotizacionForm(false, '${t.id}')" style="width:100%; padding:0.55rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-primary); font-size:0.85rem;">
          </div>
        </div>
        <div id="quick-cot-mxn-preview-${t.id}" style="display:none; align-items:center; font-size:0.78rem; color:#0284c7; background:rgba(14,165,233,0.08); border:1px solid rgba(14,165,233,0.25); padding:0.35rem 0.65rem; border-radius:6px; width:fit-content;"></div>

        <div>
          <label style="font-weight:600; font-size:0.85rem; display:block; margin-bottom:0.4rem; color:var(--text-secondary);">Archivo Cotización (PDF) *</label>
          <div style="display:flex; flex-direction:column; gap:0.5rem; width:100%;">
            <div style="display:flex; gap:0.5rem; align-items:center; width:100%;">
              <label class="custom-file-upload" style="flex:1; margin:0;" data-drop-zone="cotizacion" title="Arrastra tu PDF aquí o haz clic para seleccionarlo">
                <input type="file" id="quick-cot-pdf-${t.id}" accept="application/pdf" onchange="updateFileLabel(this); if(this.files[0]) window.autoExtraerDesdePdfCotizacion(this.files[0], false, '${t.id}');"/>
                <i data-lucide="upload-cloud" style="width:24px; height:24px; margin-bottom:0.3rem;"></i>
                <span class="file-label-text">Arrastra aquí o selecciona tu cotización (PDF)</span>
                <span class="file-sublabel-text">Haz clic o suelta el archivo PDF aquí</span>
              </label>
              <button type="button" id="btn-clear-pdf-quick-${t.id}" onclick="window.clearPdfInput(false, '${t.id}')" class="btn-icon" style="display:none; background:rgba(239,68,68,0.1); color:#ef4444; border:1px solid rgba(239,68,68,0.2); border-radius:6px; padding:0.6rem; cursor:pointer; height:45px; width:45px; align-items:center; justify-content:center;" title="Eliminar archivo"><i data-lucide="trash-2" style="width:16px; height:16px;"></i></button>
            </div>
            <div id="quick-pdf-extraction-table-container-${t.id}" style="display:none;"></div>
          </div>
        </div>
        <div id="quick-sap-validation-status-${t.id}" style="display:none; margin-top: 0.25rem;"></div>
        
        <button type="button" class="btn-secondary" id="btn-quick-vincular-cotizacion-${t.id}" style="width:100%; margin-top:0.25rem; justify-content:center; display:inline-flex; align-items:center; gap:4px; font-size:0.82rem; font-weight:600;" onclick="window.vincularNuevaCotizacion(false, '${t.id}')"><i data-lucide="plus-circle" style="width:14px; height:14px;"></i> Vincular Cotización de Mano de Obra / Viáticos</button>
        
        <button id="btn-pasar-cotizacion-${t.id}" class="btn-primary" style="background:var(--accent); border-color:var(--accent); margin-top:0.5rem; justify-content:center; ${(!t.cotizacionSAP && !(Array.isArray(t.cotizacionesAdicionales) && t.cotizacionesAdicionales.length > 0) && !(window.isTemporaryNoQuotePeriodActive && window.isTemporaryNoQuotePeriodActive())) ? 'opacity:0.5; cursor:not-allowed;' : ''}" ${(!t.cotizacionSAP && !(Array.isArray(t.cotizacionesAdicionales) && t.cotizacionesAdicionales.length > 0) && !(window.isTemporaryNoQuotePeriodActive && window.isTemporaryNoQuotePeriodActive())) ? 'disabled' : ''} onclick="avanzarCotizacionTicket('${t.id}')">Pasar a Cotización</button>
      </div>
      ` : ''}
    </div>
    ` : ''}

    ${t.estado === 'Cotización' && currentSession.viewMode !== 'empresa' ? (() => {
      const cotListActive = Array.isArray(t.cotizacionesAdicionales) && t.cotizacionesAdicionales.length > 0 ? t.cotizacionesAdicionales : [];
      const resumenActive = (typeof window.calcularResumenCotizacionesTicket === 'function' && cotListActive.length > 0)
        ? window.calcularResumenCotizacionesTicket(cotListActive)
        : null;
      const sapDisplayActive = cotListActive.length > 1
        ? cotListActive.map(c => c.sap).filter(Boolean).join(', ') || (t.cotizacionSAP || '—')
        : (t.cotizacionSAP || '—');
      const montoDisplayActive = (t.montoCotizacion !== undefined && t.montoCotizacion !== null)
        ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(t.montoCotizacion)
        : (resumenActive ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(resumenActive.totalMxn) : '—');
      return `
    <div class="detalle-section" style="background: var(--bg-hover); padding: 1.25rem; border-radius: 8px; display:flex; flex-direction:column; gap:1.25rem; border: 1px solid var(--border);">
      <div class="detalle-section-title" style="margin-bottom:0; color:var(--accent); display:flex; align-items:center; gap:0.5rem;"><i data-lucide="check-square"></i> Cierre de Cotización</div>
      
      <!-- Elegant metadata cards -->
      <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
        <!-- SAP Card -->
        <div style="flex: 1; min-width: 150px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 8px; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.25rem; box-shadow: var(--shadow-sm);">
          <span style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Cotización SAP${cotListActive.length > 1 ? ` (${cotListActive.length})` : ''}</span>
          <span style="font-size: 1.05rem; font-weight: 700; color: var(--text-primary); word-break: break-word;">${sapDisplayActive}</span>
        </div>
        <!-- Monto Card -->
        <div style="flex: 1; min-width: 150px; background: linear-gradient(135deg, rgba(232, 130, 12, 0.08) 0%, rgba(232, 130, 12, 0.02) 100%); border: 1px solid rgba(232, 130, 12, 0.2); border-radius: 8px; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.25rem; box-shadow: var(--shadow-sm);">
          <span style="font-size: 0.75rem; color: var(--accent); text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Monto Total (MXN)</span>
          <span style="font-size: 1.25rem; font-weight: 800; color: var(--accent);">${montoDisplayActive}</span>
        </div>
      </div>

      ${cotListActive.length > 0 ? renderCotizacionesVinculadasDetalleHtml(t, ['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode)) : (t.pdfCotizacion ? `
      <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:1rem; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; box-shadow: var(--shadow-sm);">
        <div style="display:flex; align-items:center; gap:0.5rem; font-weight:600; font-size:0.85rem; color:var(--text-secondary);">
          <i data-lucide="file-text" style="width:16px;height:16px;color:var(--accent);"></i> Archivo de Cotización
        </div>
        <div style="display:flex; gap:0.25rem; align-items:center;">
          <button type="button" onclick="window.visualizarPdfOnDemand('${t.id}', 'cotizacion')" class="btn-secondary" style="padding:0.25rem 0.6rem; font-size:0.78rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="eye" style="width:14px;height:14px;"></i> Ver</button>
          <button type="button" onclick="window.descargarPdfOnDemand('${t.id}', 'cotizacion')" class="btn-secondary" style="padding:0.25rem 0.6rem; font-size:0.78rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="download" style="width:14px;height:14px;"></i> Descargar</button>
          <input type="file" id="input-replace-pdf-cot-${t.id}" accept=".pdf" style="display:none;" onchange="window.adjuntarDocumentoTicketDirecto('${t.id}', 'cotizacion', this)" />
          <button type="button" onclick="document.getElementById('input-replace-pdf-cot-${t.id}').click()" class="btn-secondary" title="Reemplazar archivo PDF" style="padding:0.25rem 0.5rem; font-size:0.78rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="upload" style="width:14px;height:14px;"></i></button>
        </div>
      </div>
      ` : `
      <div style="background:var(--bg-card); border:1px dashed var(--border); border-radius:8px; padding:0.85rem 1rem; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; box-shadow: var(--shadow-sm);">
        <div style="display:flex; align-items:center; gap:0.5rem; font-size:0.85rem; color:var(--text-muted);">
          <i data-lucide="file-question" style="width:16px;height:16px;color:#f59e0b;"></i>
          <span>Sin archivo PDF de cotización adjunto</span>
        </div>
        <div>
          <input type="file" id="input-adjuntar-pdf-cot-${t.id}" accept=".pdf" style="display:none;" onchange="window.adjuntarDocumentoTicketDirecto('${t.id}', 'cotizacion', this)" />
          <button type="button" onclick="document.getElementById('input-adjuntar-pdf-cot-${t.id}').click()" class="btn-secondary" style="padding:0.3rem 0.75rem; font-size:0.8rem; border:1px solid var(--accent); color:var(--accent); background:rgba(232, 130, 12, 0.06); cursor:pointer; display:inline-flex; align-items:center; gap:0.35rem; font-weight:600; border-radius:6px;">
            <i data-lucide="upload" style="width:14px;height:14px;"></i> Adjuntar PDF
          </button>
        </div>
      </div>
      `)}
      
      <!-- Refacciones Solicitadas (Bloqueado / Lectura) -->
      <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:1rem; display:flex; flex-direction:column; gap:0.75rem; box-shadow: var(--shadow-sm);">
        <div style="font-weight:600; font-size:0.85rem; color:var(--text-secondary); border-bottom:1px solid var(--border); padding-bottom:0.5rem; display:flex; align-items:center; gap:0.35rem;"><i data-lucide="lock" style="width:14px;height:14px;color:var(--text-muted);"></i> Refacciones Solicitadas (Bloqueado / Lectura)</div>
        
        ${t.refaccionesSeleccionadas && t.refaccionesSeleccionadas.length > 0 ? `
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
              <thead>
                <tr style="border-bottom:1.5px solid var(--border); text-align:left; color:var(--text-muted); font-weight:600; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.5px;">
                  <th style="padding:0.5rem 0.25rem; width:15%;">Marca</th>
                  <th style="padding:0.5rem 0.25rem; width:40%;">Descripción</th>
                  <th style="padding:0.5rem 0.25rem; width:15%;">Clave</th>
                  <th style="padding:0.5rem 0.25rem; width:10%; text-align:center;">Cant.</th>
                  <th style="padding:0.5rem 0.25rem; width:20%; text-align:center;">Estatus</th>
                </tr>
              </thead>
              <tbody>
                ${t.refaccionesSeleccionadas.map(ref => {
                  const brandName = {
                    'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA','MTM':'MTM',
                    'MCN':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS','CNF':'CONFORMS',
                    'TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER','FIO':'FIORI','EVE':'EVERDIGM',
                    'POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL','MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG',
                    'HYU':'HYUNDAI EVERDIGM','HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'
                  }[String(ref.marca).toUpperCase()] || ref.marca || '—';
                  
                  let pStatusColor = '#ef4444';
                  let pStatusBg = 'rgba(239, 68, 68, 0.1)';
                  if (ref.estatusPedido === 'En Tránsito / Pedido') {
                    pStatusColor = '#e8820c';
                    pStatusBg = 'rgba(232, 130, 12, 0.1)';
                  } else if (ref.estatusPedido === 'Entregado al Técnico') {
                    pStatusColor = '#22c55e';
                    pStatusBg = 'rgba(34, 197, 94, 0.1)';
                  }
                  
                  const safeClave = (ref.clave || ref.codigo || 'S/C').replace(/'/g, "\\'");
                  const safeNombre = (ref.descripcion || ref.nombre || 'Sin Descripción').replace(/'/g, "\\'");
                  
                  return `
                    <tr style="border-bottom:1px solid var(--border); color:var(--text-primary);">
                      <td style="padding:0.6rem 0.25rem; font-weight:600; color:var(--orange);">${brandName}</td>
                      <td style="padding:0.6rem 0.25rem; line-height:1.3; font-weight:500;">${ref.nombre || ref.descripcion || '—'}</td>
                      <td style="padding:0.6rem 0.25rem; font-family:monospace; font-size:0.8rem; color:var(--text-secondary);">${ref.codigo || ref.clave || '—'}</td>
                      <td style="padding:0.6rem 0.25rem; text-align:center; font-weight:700; color:var(--text-primary);">${ref.cantidad || 1}</td>
                      <td style="padding:0.6rem 0.25rem; text-align:center;">
                        <span class="status-badge" style="font-size:0.7rem; font-weight:700; color:${pStatusColor}; background:${pStatusBg}; padding:2px 6px; border-radius:4px; white-space:nowrap; border: 1px solid ${pStatusColor}33; cursor:pointer;" onclick="event.stopPropagation(); window.abrirModalPiezaPendienteTicket('${t.id}', '${safeClave}', '${safeNombre}', '${ref.estatusPedido || 'Por Pedir'}', ${ref.cantidad || 1}, '${ref.marca || ''}')">
                          ${ref.estatusPedido || 'Por Pedir'}
                        </span>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div style="text-align:center; color:var(--text-muted); padding:1.5rem; font-style:italic;">No hay refacciones solicitadas.</div>
        `}
      </div>

      ${canAccessCotizadorInterno ? renderCotizadorInternoTicketHtml(t) : ''}

      <div class="form-group full-width" style="margin-bottom:0; border-top: 1px dashed var(--border); padding-top: 1rem;">
        <label style="font-weight:600; color:var(--text-secondary); font-size:0.85rem; display:flex; align-items:center; gap:0.35rem; margin-bottom:0.5rem;">
          ¿El cliente aceptó la cotización?
          ${isDecisionLocked ? `<span style="font-size:0.72rem; color:var(--green); font-weight:600; display:inline-flex; align-items:center; gap:3px; background:rgba(16,185,129,0.1); padding:1px 6px; border-radius:4px;"><i data-lucide="info" style="width:11px;height:11px;"></i> Definido por el cliente</span>` : ''}
        </label>
        <div style="display:flex; gap:1rem; margin-top:0.5rem; margin-bottom: 0.75rem;">
          <label style="cursor:${isDecisionLocked ? 'not-allowed' : 'pointer'}; display:flex; align-items:center; gap:0.25rem; font-size:0.85rem; font-weight:500; color:var(--text-primary); ${isDecisionLocked ? 'opacity:0.7;' : ''}">
            <input type="radio" name="quick-cot-acep-${t.id}" value="si" ${t.cotAceptada === 'si' || t.cotAceptada === 'aprobada' ? 'checked' : ''} ${isDecisionLocked ? 'disabled' : ''} onchange="document.getElementById('quick-motivo-${t.id}').style.display='none'; document.getElementById('quick-pedido-${t.id}').style.display='block';"> 
            <i data-lucide="check-circle" style="width:16px;height:16px;color:var(--green);"></i> Sí, aprobada
          </label>
          <label style="cursor:${isDecisionLocked ? 'not-allowed' : 'pointer'}; display:flex; align-items:center; gap:0.25rem; font-size:0.85rem; font-weight:500; color:var(--text-primary); ${isDecisionLocked ? 'opacity:0.7;' : ''}">
            <input type="radio" name="quick-cot-acep-${t.id}" value="no" ${t.cotAceptada === 'no' || t.cotAceptada === 'rechazada' ? 'checked' : ''} ${isDecisionLocked ? 'disabled' : ''} onchange="document.getElementById('quick-motivo-${t.id}').style.display='block'; document.getElementById('quick-pedido-${t.id}').style.display='none';"> 
            <i data-lucide="x-circle" style="width:16px;height:16px;color:var(--red);"></i> No, rechazada
          </label>
        </div>
        <div id="quick-motivo-${t.id}" style="display: ${t.cotAceptada === 'no' || t.cotAceptada === 'rechazada' ? 'block' : 'none'}; margin-bottom:0.75rem;">
          <textarea id="quick-motivo-text-${t.id}" rows="2" placeholder="Especifica el motivo por el cual fue rechazada..." ${isDecisionLocked ? 'disabled style="background:rgba(255,255,255,0.01); color:var(--text-secondary); cursor:not-allowed;"' : ''}>${t.motivoRechazo || ''}</textarea>
        </div>
        <div id="quick-pedido-${t.id}" style="display: ${t.cotAceptada === 'si' || t.cotAceptada === 'aprobada' ? 'block' : 'none'}; margin-bottom:0.75rem;">
          <div class="form-group full-width">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
              <label style="font-weight:600; color:var(--text-secondary); font-size:0.85rem; margin:0;">No. Pedido SAP *</label>
              <button type="button" id="btn-sync-sap-ped-quick-${t.id}" onclick="window.syncSapPedidoManual(false, '${t.id}')" class="btn-text-action" style="font-size:0.75rem; color:var(--accent); background:none; border:none; cursor:pointer; font-weight:600; padding:0; display:inline-flex; align-items:center; gap:4px;"><i data-lucide="refresh-cw" style="width:12px; height:12px;"></i> Sincronizar con SAP</button>
            </div>
            <select id="quick-ped-sap-${t.id}" onchange="window.onQuickPedidoSelected('${t.id}')" style="width:100%; border:1px solid var(--border); border-radius:6px; background:rgba(255,255,255,0.02); color:var(--text-primary); padding:0.6rem; font-size:0.85rem;"></select>
          </div>
          <div class="form-group full-width" style="margin-top:0.5rem;">
            <label style="font-weight:600; color:var(--text-secondary); font-size:0.85rem;">Monto de Pedido ($) *</label>
            <input type="number" id="quick-ped-monto-${t.id}" oninput="window.validarPedidoConSAP(false, '${t.id}')" step="0.01" min="0" placeholder="Ej. 12500.00" style="width:100%; border:1px solid var(--border); border-radius:6px; background:rgba(255,255,255,0.02); color:var(--text-primary); padding:0.6rem; font-size:0.85rem;" />
          </div>
          <div class="form-group full-width" style="margin-top:0.5rem;">
            <label style="font-weight:600; color:var(--text-secondary); font-size:0.85rem;">Archivo Pedido (PDF) *</label>
            <div style="display:flex; flex-direction:column; gap:0.5rem; width:100%;">
              <div style="display:flex; gap:0.5rem; align-items:center; width:100%;">
                <label class="custom-file-upload" style="flex:1; margin:0;" data-drop-zone="pedido" title="Arrastra tu PDF aquí o haz clic para seleccionarlo">
                  <input type="file" id="quick-ped-pdf-${t.id}" accept="application/pdf" onchange="updateFileLabel(this); if(this.files[0]) window.autoExtraerDesdePdfPedido(this.files[0], false, '${t.id}');" />
                  <i data-lucide="upload-cloud" style="width:24px; height:24px; margin-bottom:0.3rem;"></i>
                  <span class="file-label-text">Arrastra aquí o selecciona tu pedido (PDF)</span>
                  <span class="file-sublabel-text">Haz clic o suelta el archivo PDF aquí</span>
                </label>
                <button type="button" id="btn-clear-pdf-pedido-quick-${t.id}" onclick="window.clearPdfPedidoInput(false, '${t.id}')" class="btn-icon" style="display:none; background:rgba(239,68,68,0.1); color:#ef4444; border:1px solid rgba(239,68,68,0.2); border-radius:6px; padding:0.6rem; cursor:pointer; height:45px; width:45px; align-items:center; justify-content:center;" title="Eliminar archivo"><i data-lucide="trash-2" style="width:16px; height:16px;"></i></button>
              </div>
              <div id="quick-pdf-pedido-extraction-table-container-${t.id}" style="display:none;"></div>
            </div>
          </div>
          <div id="quick-pedido-sap-validation-status-${t.id}" style="margin-top: 0.75rem; display: none;"></div>
          <div class="form-group full-width" style="margin-top:0.75rem;">
            <label style="font-weight:600; color:var(--text-secondary); font-size:0.85rem;">Tipo de Visita *</label>
            <select id="quick-tipo-${t.id}">
              <option value="Servicio preventivo">Servicio preventivo</option>
              <option value="Garantía">Garantía</option>
              <option value="Inspección">Inspección</option>
              <option value="Entrega y puesta en marcha">Entrega y puesta en marcha</option>
              <option value="Pre-entrega">Pre-entrega</option>
              <option value="Entrega Refacciones">Entrega Refacciones</option>
            </select>
          </div>
        </div>
        <button class="btn-primary full-width" style="justify-content:center; margin-top: 1rem;" onclick="cerrarCotizacionTicket('${t.id}')">Finalizar y Cerrar Ticket</button>
      </div>
    </div>
    `;
    })() : ''}

    <!-- Sección de Guías de Envío y Rastreo de Paquetería -->
    ${(enviosVinculados.length > 0 || esTicketRefaccion) ? `
    <div class="detalle-section" id="section-detalle-envios-${t.id}" style="border: 1px solid var(--border); border-radius: 8px; padding: 1rem; margin-bottom: 1rem; background: var(--bg-hover);">
      <div class="detalle-section-title" style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.75rem; color: #10b981; border-bottom: 1px solid var(--border); padding-bottom: 0.5rem;">
        <span style="display: flex; align-items: center; gap: 0.5rem; font-weight: 700; font-size: 0.95rem;">
          <i data-lucide="truck" style="width: 18px; height: 18px;"></i> Guías de Envío y Despacho ${enviosVinculados.length > 0 ? `(${enviosVinculados.length})` : ''}
        </span>
        ${isStaffAdmin ? `
          <button type="button" class="btn-secondary" onclick="window.abrirModalNuevoEnvio('${t.id}')" style="font-size:0.78rem; padding:3px 9px; display:inline-flex; align-items:center; gap:4px; color:#10b981; border-color:rgba(16,185,129,0.35); background:rgba(16,185,129,0.08); font-weight:600; cursor:pointer; border-radius:5px;">
            <i data-lucide="package-plus" style="width:13px;height:13px;"></i> ${enviosVinculados.length > 0 ? '+ Agregar Otra Guía' : '+ Registrar Guía'}
          </button>
        ` : ''}
      </div>

      ${enviosVinculados.length > 0 ? `
        <div style="display: flex; flex-direction: column; gap: 0.85rem;">
          ${enviosVinculados.map(env => {
            const trackingUrl = env.urlRastreo || (window.obtenerUrlRastreoPaqueteria ? window.obtenerUrlRastreoPaqueteria(env.paqueteria, env.guiaPedido) : '');
            const isEntregado = env.llego || env.estatus === 'Entregado';
            const isTransito = env.estatus === 'En Tránsito' || (!isEntregado && env.guiaPedido);
            const statusColor = isEntregado ? '#10b981' : (isTransito ? '#0ea5e9' : '#eab308');
            const statusBg = isEntregado ? 'rgba(16, 185, 129, 0.12)' : (isTransito ? 'rgba(14, 165, 233, 0.12)' : 'rgba(234, 179, 8, 0.12)');
            const statusBorder = isEntregado ? 'rgba(16, 185, 129, 0.3)' : (isTransito ? 'rgba(14, 165, 233, 0.3)' : 'rgba(234, 179, 8, 0.3)');
            const statusLabel = isEntregado ? 'Entregado' : (isTransito ? 'En Tránsito' : 'En Preparación');
            const parts = env.parts || [];

            return `
            <div style="background: var(--bg-card); border: 1px solid var(--border); border-radius: 8px; padding: 0.85rem 1rem; box-shadow: var(--shadow-sm);">
              <!-- Top bar de la guía -->
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.65rem;">
                <div style="display: flex; align-items: center; gap: 0.5rem;">
                  <span style="font-weight: 800; color: var(--orange); font-size: 0.95rem;">${env.paqueteria || 'Paquetería'}</span>
                  <span style="font-family: monospace; font-weight: 700; color: var(--text-primary); font-size: 1rem; background: var(--bg-body); padding: 2px 8px; border-radius: 4px; border: 1px solid var(--border);">${env.guiaPedido || 'Sin guía'}</span>
                  <span class="badge" style="background: ${statusBg}; color: ${statusColor}; border: 1px solid ${statusBorder}; font-size: 0.72rem; font-weight: 700;">${statusLabel}</span>
                </div>
                <div style="display: flex; align-items: center; gap: 0.4rem;">
                  <button type="button" class="btn-primary" onclick="window.abrirDetalleEnvio('${env.id}')" style="display: inline-flex; align-items: center; gap: 4px; padding: 0.35rem 0.75rem; font-size: 0.78rem; font-weight: 600; border-radius: 5px; background: #10b981; color: #fff; border: none; cursor: pointer; box-shadow: 0 2px 6px rgba(16,185,129,0.25);">
                    <i data-lucide="eye" style="width: 13px; height: 13px;"></i> Ver Guía / Envío
                  </button>
                  ${trackingUrl ? `
                    <a href="${trackingUrl}" target="_blank" rel="noopener noreferrer" class="btn-secondary" style="display: inline-flex; align-items: center; gap: 4px; padding: 0.35rem 0.75rem; font-size: 0.78rem; font-weight: 600; text-decoration: none; border-radius: 5px; border: 1px solid rgba(14, 165, 233, 0.4); color: #0ea5e9; background: rgba(14, 165, 233, 0.08);">
                      <i data-lucide="external-link" style="width: 13px; height: 13px;"></i> Rastrear
                    </a>
                  ` : ''}
                  ${env.pdfGuia ? `
                    <button type="button" class="btn-secondary" onclick="window.visualizarPdfGuia('${t.id}', '${env.id}')" style="display: inline-flex; align-items: center; gap: 4px; padding: 0.35rem 0.7rem; font-size: 0.78rem; font-weight: 600; border-radius: 5px; border: 1px solid var(--border); background: var(--bg-body); cursor: pointer;" title="Ver Comprobante">
                      <i data-lucide="file-text" style="width: 13px; height: 13px; color: var(--accent);"></i> PDF
                    </button>
                  ` : ''}
                  ${isStaffAdmin ? `
                    <button type="button" class="btn-secondary" onclick="window.abrirModalNuevoEnvio('${t.id}', '${env.id}')" style="display: inline-flex; align-items: center; gap: 4px; padding: 0.35rem 0.65rem; font-size: 0.78rem; font-weight: 600; border-radius: 5px; border: 1px solid var(--border); background: var(--bg-body); cursor: pointer;" title="Editar Guía">
                      <i data-lucide="pencil" style="width: 12px; height: 12px;"></i>
                    </button>
                  ` : ''}
                </div>
              </div>

              <!-- Metadata rápida -->
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 0.5rem; font-size: 0.8rem; background: var(--bg-body); padding: 0.55rem 0.8rem; border-radius: 6px; border: 1px solid var(--border); margin-bottom: 0.65rem;">
                <div><span style="color: var(--text-muted); font-size: 0.72rem; text-transform: uppercase; font-weight: 600; display: block;">Fecha Envío</span><strong>${env.fechaEnvio || env.fechaPedido || '—'}</strong></div>
                <div><span style="color: var(--text-muted); font-size: 0.72rem; text-transform: uppercase; font-weight: 600; display: block;">${isEntregado ? 'Fecha Llegada' : 'Est. Entrega'}</span><strong style="color: ${isEntregado ? '#10b981' : 'var(--text-primary)'};">${env.fechaLlegada || env.fechaEntrega || '—'}</strong></div>
                <div><span style="color: var(--text-muted); font-size: 0.72rem; text-transform: uppercase; font-weight: 600; display: block;">Destino / Sitio</span><span>${env.sitio || t.sitio || 'General'}</span></div>
                <div><span style="color: var(--text-muted); font-size: 0.72rem; text-transform: uppercase; font-weight: 600; display: block;">Responsable</span><span>${env.responsable || t.responsableEnvio || '—'}</span></div>
              </div>

              <!-- Refacciones en esta guía -->
              ${parts.length > 0 ? `
                <div style="font-size: 0.78rem; font-weight: 600; color: var(--text-secondary); margin-bottom: 0.35rem; display: flex; align-items: center; gap: 4px;">
                  <i data-lucide="layers" style="width: 12px; height: 12px;"></i> Refacciones asignadas a esta guía (${parts.length}):
                </div>
                <div style="display: flex; flex-direction: column; gap: 0.3rem;">
                  ${parts.map(p => `
                    <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; background: var(--bg-body); padding: 0.35rem 0.65rem; border-radius: 5px; border: 1px solid var(--border);">
                      <div>
                        <strong style="color: var(--accent); margin-right: 4px;">${p.cantidad || 1}x</strong>
                        <span style="font-weight: 500; color: var(--text-primary);">${p.descripcion || p.nombre || 'Pieza'}</span>
                        ${p.clave || p.codigo ? `<span style="color: var(--text-muted); font-family: monospace; font-size: 0.75rem; margin-left: 4px;">(${p.clave || p.codigo})</span>` : ''}
                      </div>
                      <span class="badge badge-${isEntregado ? 'completado' : 'proceso'}" style="font-size: 0.68rem; padding: 2px 6px;">
                        ${isEntregado ? 'Entregada' : 'En Tránsito'}
                      </span>
                    </div>
                  `).join('')}
                </div>
              ` : (env.ticketAsunto || env.notas ? `
                <div style="font-size: 0.8rem; color: var(--text-secondary); background: var(--bg-body); padding: 0.4rem 0.65rem; border-radius: 5px; border: 1px solid var(--border);">
                  <strong>Contenido:</strong> ${env.ticketAsunto || env.notas}
                </div>
              ` : '')}
            </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div style="text-align: center; padding: 1rem 0.5rem; color: var(--text-muted); font-size: 0.85rem;">
          <p style="margin: 0 0 0.5rem 0;">No se ha registrado ninguna orden o guía de envío para las refacciones de este ticket.</p>
          ${isStaffAdmin ? `
            <button type="button" class="btn-primary" onclick="window.abrirModalNuevoEnvio('${t.id}')" style="display: inline-flex; align-items: center; gap: 6px; padding: 0.4rem 0.85rem; font-size: 0.8rem; font-weight: 600; cursor: pointer; border-radius: 6px; background: #10b981; color: #ffffff; border: none; box-shadow: 0 2px 6px rgba(16,185,129,0.25);">
              <i data-lucide="package-plus" style="width: 14px; height: 14px;"></i> Registrar Guía de Envío
            </button>
          ` : ''}
        </div>
      `}
    </div>
    ` : ''}

    ${window.renderComentariosInternosHtml(t)}

    <div style="display:flex; justify-content:center; gap: 4px; height: 35px; width: 100%; max-width: 320px; margin: 2rem auto 0.5rem auto; opacity: 0.2; color: var(--text-primary);">
      <div style="width:2px; background:currentColor;"></div><div style="width:4px; background:currentColor;"></div>
      <div style="width:1px; background:currentColor;"></div><div style="width:3px; background:currentColor;"></div>
      <div style="width:5px; background:currentColor;"></div><div style="width:2px; background:currentColor;"></div>
      <div style="width:1px; background:currentColor;"></div><div style="width:4px; background:currentColor;"></div>
      <div style="width:2px; background:currentColor;"></div><div style="width:2px; background:currentColor;"></div>
      <div style="width:5px; background:currentColor;"></div><div style="width:1px; background:currentColor;"></div>
      <div style="width:3px; background:currentColor;"></div><div style="width:2px; background:currentColor;"></div>
      <div style="width:4px; background:currentColor;"></div><div style="width:1px; background:currentColor;"></div>
      <div style="width:3px; background:currentColor;"></div><div style="width:2px; background:currentColor;"></div>
    </div>
    <div style="font-family: monospace; font-size: 0.6rem; color: var(--text-muted); letter-spacing: 5px; text-align: center; margin-bottom: 1rem;">* ${t.folio} *</div>

    <div class="form-actions" style="border-top:2px dashed var(--border);padding-top:1rem;margin-top:0.5rem; justify-content:center; gap:0.5rem; flex-wrap:wrap;">
      <button class="btn-secondary" onclick="cerrarDetalleTicket()">Cerrar Vista</button>
      <button class="btn-primary" onclick="cerrarDetalleTicket();editarTicket('${t.id}')"><i data-lucide="pencil" style="width:16px;height:16px;"></i> Editar</button>
      ${enviosVinculados.length > 0 ? `
        <button class="btn-secondary" style="border-color:#10b981; color:#10b981;" onclick="window.abrirDetalleEnvio('${enviosVinculados[0].id}')">
          <i data-lucide="truck" style="width:16px;height:16px;margin-right:4px;"></i> Ver Guía de Envío
        </button>
      ` : (esTicketRefaccion && isStaffAdmin ? `
        <button class="btn-secondary" style="border-color:#10b981; color:#10b981;" onclick="window.abrirModalNuevoEnvio('${t.id}')">
          <i data-lucide="truck" style="width:16px;height:16px;margin-right:4px;"></i> Generar Guía de Envío
        </button>
      ` : '')}
      ${isStaffAdmin ? `
        ${isSuperadmin ? `
        <button class="btn-secondary" style="border-color:var(--accent); color:var(--accent);" onclick="forzarEstadoTicket('${t.id}')">
          <i data-lucide="zap" style="width:16px;height:16px;margin-right:4px;"></i> Forzar Estado
        </button>
        ` : ''}
        ${(!assocOrder && esServicioEnCampo && !esTicketRefaccion) ? `
          <button class="btn-secondary" style="border-color:#2563eb; color:#2563eb;" onclick="forzarCrearOrdenServicio('${t.id}')">
            <i data-lucide="file-plus" style="width:16px;height:16px;margin-right:4px;"></i> Generar Orden de Servicio
          </button>
        ` : ''}
      ` : ''}
    </div>
  `;
  document.getElementById('modal-ticket-detalle-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';
  
  // Auto-scroll chat to bottom
  setTimeout(() => {
    const chatContainer = document.querySelector('#modal-ticket-detalle .chat-container');
    if (chatContainer) {
      chatContainer.scrollTop = chatContainer.scrollHeight;
    }
  }, 100);

  // Carga asíncrona de evidencia fotográfica si viene como placeholder o si existe en base de datos
  const hasPendingEvidence = t.pdfCotizacion === '__HAS_PDF__' || (!t.pdfCotizacion && t.notas && String(t.notas).toLowerCase().includes('evidencia fotográfica'));
  if (hasPendingEvidence && window.supabaseClient) {
    setTimeout(async () => {
      try {
        const { data, error } = await window.supabaseClient
          .from('tickets')
          .select('pdf_cotizacion')
          .eq('id', t.id)
          .single();
        if (error) throw error;
        const base64 = data ? data.pdf_cotizacion : null;
        const imgEl = document.getElementById(`detalle-evidence-img-${t.id}`);
        const loadEl = document.getElementById(`detalle-evidence-loading-${t.id}`);
        if (base64) {
          t.pdfCotizacion = base64;
          if (imgEl) {
            imgEl.src = base64;
            imgEl.style.display = 'block';
          }
          if (loadEl) loadEl.style.display = 'none';
        } else {
          if (loadEl) loadEl.innerHTML = '<span style="color:var(--text-muted);"><i data-lucide="image-off" style="width:16px;height:16px;vertical-align:middle;margin-right:4px;"></i> No se encontró imagen adjunta en la base de datos</span>';
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
      } catch (err) {
        console.error('Error cargando evidencia fotográfica en verDetalleTicket:', err);
        const loadEl = document.getElementById(`detalle-evidence-loading-${t.id}`);
        if (loadEl) loadEl.innerHTML = '<span style="color:var(--red); font-size:0.8rem;">Error al descargar imagen de evidencia</span>';
      }
    }, 30);
  }

  function safeExtraerArticulosDeTexto(text) {
    if (!text || typeof text !== 'string') return { articulos: [], extras: [], logisticaTexto: '' };
    const articulos = [];
    
    // Intento 1: Formato SAP Pedido Cliente / PED_TRI (ej: 1 4,113.11 16.00 4,113.11 001 1 MET SENSOR...)
    const itemRegexSap = /(?:(\d+(?:\.\d+)?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+)?(\d{3})\s+(\d+(?:\.\d+)?)\s+([A-Za-z0-9]{1,5})\s+(.*?)(?=\s+(?:ZFAC\d+|Item Code:|\d+(?:\.\d+)?\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+\d{3}|\d{3}\s+\d+|\bSubtotal:|\bImporte total:|$))/gi;
    let sapMatch;
    while ((sapMatch = itemRegexSap.exec(text)) !== null) {
      const desc = (sapMatch[8] || '').trim();
      if (desc && desc.length > 2) {
        articulos.push({
          partida: sapMatch[5],
          cantidad: parseFloat(sapMatch[6] || sapMatch[1] || '1'),
          unidad_medida: sapMatch[7] || 'MET',
          descripcion: desc,
          precio: sapMatch[2] ? parseFloat(sapMatch[2].replace(/,/g, '')) : 0,
          impuesto_porcentaje: sapMatch[3] ? parseFloat(sapMatch[3].replace(/,/g, '')) : 16,
          total: sapMatch[4] ? parseFloat(sapMatch[4].replace(/,/g, '')) : 0
        });
      }
    }

    // Intento 2: Formato estándar partida descripcion cant um x_surtir almacen precio imp total
    if (articulos.length === 0) {
      const itemRegex = /\b(\d{3})\s+(.*?)\s+(\d+(?:\.\d+)?)\s+([A-Za-z0-9]{1,5})\s+(\d+(?:\.\d+)?)\s+([A-Za-z0-9]{1,5})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\b/g;
      let itemMatch;
      while ((itemMatch = itemRegex.exec(text)) !== null) {
        articulos.push({
          partida: itemMatch[1],
          descripcion: itemMatch[2].trim(),
          cantidad: parseFloat(itemMatch[3]),
          unidad_medida: itemMatch[4],
          x_surtir: parseFloat(itemMatch[5]),
          almacen: itemMatch[6],
          precio: parseFloat(itemMatch[7].replace(/,/g, '')),
          impuesto_porcentaje: parseFloat(itemMatch[8].replace(/,/g, '')),
          total: parseFloat(itemMatch[9].replace(/,/g, ''))
        });
      }
    }

    const extraKeywords = ['consumibles', 'asistencia', 'casetas', 'viaticos', 'viáticos', 'reembolso', 'km', 'kilometraje', 'hospedaje', 'alimentos', 'traslado', 'logistica', 'logística', 'entrega', 'envio', 'envío', 'ocurre', 'flete'];
    const mainArt = [];
    const extArt = [];
    articulos.forEach(art => {
      const descLower = (art.descripcion || '').toLowerCase();
      if (extraKeywords.some(kw => descLower.includes(kw))) {
        extArt.push(art);
      } else {
        mainArt.push(art);
      }
    });

    let logText = '';
    const expMatch = text.match(/(?:Clase de expedición\s*:\s*|Dirección de entrega\s*:\s*|Envío a ocurre\s*:\s*)([^█\n\r]+)/i) ||
                     text.match(/(?:Envío\s+(?:inmediato|a\s+ocurre)[^█\n\r]*)/i) ||
                     text.match(/([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+)\s*-\s*([A-Za-zÁÉÍÓÚáéíóúñÑ\s,]+)\s*-\s*(\d+)\s*-\s*KM/i);
    if (expMatch) {
      let rawLog = expMatch[1] ? expMatch[1].trim() : expMatch[0].trim();
      rawLog = rawLog.split(/(?:Basado en|Permitir|Impreso por|Fecha de|Total|Subtotal)/i)[0].trim().replace(/[\.\s]+$/, '');
      logText = rawLog;
    }

    return { articulos: mainArt, extras: extArt, logisticaTexto: logText };
  }

  if (t.estado === 'Cerrado' && t.cotAceptada === 'si' && window.supabaseClient) {
    setTimeout(async () => {
      const container = document.getElementById(`closed-pdf-extraction-${t.id}`);
      if (!container) return;
      
      try {
        const { data, error } = await window.supabaseClient
          .from('pdf_extracciones_ai')
          .select('*')
          .eq('ticket_id', t.id)
          .order('fecha_extraccion', { ascending: false })
          .limit(1);
          
        if (data && data.length > 0) {
          const ex = data[0];
          let mainArticulos = Array.isArray(ex.conceptos) ? [...ex.conceptos] : [];
          let extrasArticulos = Array.isArray(ex.extras) ? [...ex.extras] : [];
          
          // Si los conceptos/extras estaban vacíos y ex.ruta_servicio contiene texto del PDF, recuperar los artículos
          if (mainArticulos.length === 0 && extrasArticulos.filter(x => !x.isViajeData).length === 0 && ex.ruta_servicio) {
            const parsed = safeExtraerArticulosDeTexto(ex.ruta_servicio);
            if (parsed.articulos.length > 0 || parsed.extras.length > 0) {
              mainArticulos = parsed.articulos;
              const viajeItem = extrasArticulos.find(x => x.isViajeData);
              extrasArticulos = parsed.extras;
              if (viajeItem) extrasArticulos.push(viajeItem);
            }
          }
          
          let logisticaHtml = '';
          const logisticaObj = extrasArticulos.find(e => e.isViajeData);
          if (logisticaObj) {
            logisticaHtml = `
              <div style="margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem;">
                <div style="font-weight:600; color:var(--text-secondary); margin-bottom: 0.5rem;">✈️ Logística Extraída (Viáticos y Ruta)</div>
                <div style="overflow-x:auto;">
                  <table style="width:100%; border-collapse:collapse; text-align:left; font-size:0.75rem;">
                    <thead>
                      <tr style="border-bottom:1px solid var(--border); color:var(--text-muted); white-space:nowrap;">
                        <th style="padding:4px;">Origen</th>
                        <th style="padding:4px;">Destino</th>
                        <th style="padding:4px;">Hospedajes</th>
                        <th style="padding:4px;">Alimentos</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                        <td style="padding:4px;" title="${logisticaObj.origen || ''}">${logisticaObj.origen || '—'}</td>
                        <td style="padding:4px;" title="${logisticaObj.destino || ''}">${logisticaObj.destino || '—'}</td>
                        <td style="padding:4px;">${logisticaObj.num_hospedaje || 0}</td>
                        <td style="padding:4px;">${logisticaObj.num_alimento || 0}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            `;
          } else if (ex.ruta_servicio) {
            let rutaLimpia = ex.ruta_servicio;
            if (rutaLimpia.length > 80 || /CFDI|PEDIDO|Subtotal|RFC:|Impreso por/i.test(rutaLimpia)) {
              const expMatch = rutaLimpia.match(/(?:Clase de expedición\s*:\s*|Dirección de entrega\s*:\s*|Envío a ocurre\s*:\s*)([^█\n\r]+)/i) ||
                               rutaLimpia.match(/(?:Envío\s+(?:inmediato|a\s+ocurre)[^█\n\r]*)/i) ||
                               rutaLimpia.match(/([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+)\s*-\s*([A-Za-zÁÉÍÓÚáéíóúñÑ\s,]+)\s*-\s*(\d+)\s*-\s*KM/i);
              if (expMatch) {
                let rawLog = expMatch[1] ? expMatch[1].trim() : expMatch[0].trim();
                rutaLimpia = rawLog.split(/(?:Basado en|Permitir|Impreso por|Fecha de|Total|Subtotal)/i)[0].trim().replace(/[\.\s]+$/, '');
              } else {
                rutaLimpia = '';
              }
            }
            if (rutaLimpia) {
              logisticaHtml = `
                <div style="margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem;">
                  <div style="font-weight:600; color:var(--text-secondary); margin-bottom: 0.5rem; display:flex; align-items:center; gap:6px;">
                    <span>✈️ Logística Extraída (Ruta / Envío)</span>
                  </div>
                  <div style="padding:0.5rem 0.75rem; border-radius:6px; background:rgba(255,255,255,0.03); border:1px solid var(--border); font-size:0.75rem; color:var(--text-primary); display:flex; align-items:center; gap:8px;">
                    <i data-lucide="truck" style="width:16px; height:16px; color:var(--accent); flex-shrink:0;"></i>
                    <span>${rutaLimpia}</span>
                  </div>
                </div>
              `;
            }
          }

          const generateTable = (title, icon, items) => {
            const filteredItems = items.filter(i => !i.isViajeData);
            if (filteredItems.length === 0) return '';
            return `
              <div style="margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem;">
                <div style="font-weight:600; color:var(--text-secondary); margin-bottom: 0.5rem;">${icon} ${title} (${filteredItems.length})</div>
                <div style="overflow-x:auto;">
                  <table style="width:100%; border-collapse:collapse; text-align:left; font-size:0.75rem;">
                    <thead>
                      <tr style="border-bottom:1px solid var(--border); color:var(--text-muted); white-space:nowrap;">
                        <th style="padding:4px;">Descripción</th>
                        <th style="padding:4px; text-align:center;">Cant</th>
                        <th style="padding:4px; text-align:center;">UM</th>
                        <th style="padding:4px; text-align:center;">X Surtir</th>
                        <th style="padding:4px; text-align:center;">Almacén</th>
                        <th style="padding:4px; text-align:right;">Precio</th>
                        <th style="padding:4px; text-align:center;">Imp %</th>
                        <th style="padding:4px; text-align:right;">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${filteredItems.map(art => `
                        <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                          <td style="padding:4px;" title="${art.descripcion || ''}">${art.descripcion || '—'}</td>
                          <td style="padding:4px; text-align:center; font-weight:600;">${art.cantidad || 0}</td>
                          <td style="padding:4px; text-align:center;">${art.unidad_medida || '—'}</td>
                          <td style="padding:4px; text-align:center;">${art.x_surtir || 0}</td>
                          <td style="padding:4px; text-align:center;">${art.almacen || '—'}</td>
                          <td style="padding:4px; text-align:right;">${art.precio ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(art.precio) : '—'}</td>
                          <td style="padding:4px; text-align:center;">${art.impuesto_porcentaje || 0}%</td>
                          <td style="padding:4px; text-align:right; font-weight:600;">${art.total ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(art.total) : '—'}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            `;
          };

          const allExtractedItems = [...mainArticulos, ...extrasArticulos];
          const rawTextLower = (ex.ruta_servicio || '').toLowerCase();
          const hasReembolsoInText = (rawTextLower.includes('reembolso') && (rawTextLower.includes('km') || rawTextLower.includes('casetas') || rawTextLower.includes('kilometraje'))) || rawTextLower.includes('reembolso km');
          const hasReembolsoKm = allExtractedItems.some(x => !x.isViajeData && x.descripcion && ((x.descripcion.toLowerCase().includes('reembolso') && (x.descripcion.toLowerCase().includes('km') || x.descripcion.toLowerCase().includes('casetas') || x.descripcion.toLowerCase().includes('kilometraje'))) || x.descripcion.toLowerCase().includes('reembolso km') || x.descripcion.toLowerCase().includes('km de traslado'))) || hasReembolsoInText;

          container.innerHTML = `
            <div style="background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:0.75rem; font-size:0.8rem;">
              <div style="font-weight:600; color:var(--text-secondary); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                <span>📋 Datos Históricos Extraídos del Archivo</span>
                ${hasReembolsoKm ? `<span style="background:rgba(232, 130, 12, 0.1); color:var(--accent); padding:2px 8px; border-radius:12px; font-size:0.7rem; display:flex; align-items:center; gap:4px; border:1px solid rgba(232, 130, 12, 0.2);">Reembolso KM Detectado</span>` : ''}
              </div>
              ${generateTable('Refacciones Extraídas', '📦', mainArticulos)}
              ${generateTable('Extras Extraídos', '📋', extrasArticulos)}
              ${logisticaHtml}
            </div>
          `;
          if (window.lucide) window.lucide.createIcons({ root: container });
        }
      } catch (err) {
        console.error('Error fetching AI extraction:', err);
      }
    }, 100);
  }

  if (t.estado === 'Abierto' && currentSession.viewMode !== 'empresa') {
    window.inicializarRefaccionesTicket(t.id, t.refaccionesSeleccionadas || []);
  }
  if (currentSession.viewMode !== 'empresa' && (t.estado === 'Refacciones' || t.estado === 'Cotización' || t.estado === 'Cerrado')) {
    if (!window.quickEditandoCotizaciones) window.quickEditandoCotizaciones = {};
    if (Array.isArray(t.cotizacionesAdicionales) && t.cotizacionesAdicionales.length > 0) {
      window.quickEditandoCotizaciones[t.id] = JSON.parse(JSON.stringify(t.cotizacionesAdicionales));
    } else if (t.cotizacionSAP) {
      window.quickEditandoCotizaciones[t.id] = [{
        tipo: 'mano_obra',
        sap: t.cotizacionSAP,
        monto: t.montoCotizacion || 0,
        montoOriginal: t.montoCotizacion || 0,
        moneda: 'MXN',
        tipoCambio: 1,
        pdf: t.pdfCotizacion || null
      }];
    } else {
      window.quickEditandoCotizaciones[t.id] = [];
    }
  }
  if (t.estado === 'Refacciones' && currentSession.viewMode !== 'empresa') {
    setTimeout(() => {
      if (window.seleccionarTipoCotizacionForm) {
        window.seleccionarTipoCotizacionForm(false, t.id, 'mano_obra');
      }
      if (window.actualizarMonedaCotizacionForm) {
        window.actualizarMonedaCotizacionForm(false, t.id);
      }
      if (window.renderLinkedCotizaciones) {
        window.renderLinkedCotizaciones(false, t.id);
      }
    }, 100);

    if (window.poblarCotizacionesDropdown) {
      window.poblarCotizacionesDropdown(false, t.id, '');
    }
  }
  if (t.estado === 'Cotización' && currentSession.viewMode !== 'empresa') {
    if (window.poblarPedidosDropdown) {
      window.poblarPedidosDropdown(false, t.id, t.pedidoSAP || '');
    }
    if (t.pedidoSAP) {
      const elPedMonto = document.getElementById(`quick-ped-monto-${t.id}`);
      if (elPedMonto) {
        const order = (window._cachePedidosSap || []).find(o => o.numero_pedido === t.pedidoSAP);
        elPedMonto.value = t.montoPedido || (order ? order.monto : '');
      }
      setTimeout(() => {
        if (window.validarPedidoConSAP) {
          window.validarPedidoConSAP(false, t.id);
        }
      }, 200);
    }
  }
  lucide.createIcons();
}

// Visualización de PDF bajo demanda en una pestaña nueva
async function visualizarPdfOnDemand(ticketId, tipo) {
  if (typeof document === 'undefined') return;
  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    mostrarNotificacion('Ticket no encontrado.', 'error');
    return;
  }

  const label = tipo === 'pedido' ? 'pdfPedido' : 'pdfCotizacion';
  const dbCol = tipo === 'pedido' ? 'pdf_pedido' : 'pdf_cotizacion';

  const showPdf = (base64Data) => {
    let base64Pure = base64Data;
    if (base64Data.startsWith('data:')) {
      base64Pure = base64Data.split(',')[1];
    }
    try {
      const byteCharacters = atob(base64Pure);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      const fileURL = URL.createObjectURL(blob);
      window.open(fileURL, '_blank');
    } catch (e) {
      console.error('Error al decodificar Base64:', e);
      window.open(base64Data, '_blank');
    }
  };

  const localVal = t[label];
  if (localVal && localVal.startsWith('data:')) {
    showPdf(localVal);
    return;
  }

  if (!window.supabaseClient) {
    mostrarNotificacion('No hay conexión con la base de datos para visualizar el PDF.', 'error');
    return;
  }

  mostrarNotificacion('Cargando archivo PDF...', 'info');

  try {
    const { data, error } = await window.supabaseClient
      .from('tickets')
      .select(dbCol)
      .eq('id', ticketId)
      .single();

    if (error) throw error;

    const dbVal = data ? data[dbCol] : null;
    if (!dbVal) {
      mostrarNotificacion('El archivo no está disponible en el servidor.', 'error');
      return;
    }

    showPdf(dbVal);
  } catch (err) {
    console.error('[PDF View] Error:', err);
    mostrarNotificacion('Error al cargar el archivo: ' + err.message, 'error');
  }
};

function visualizarDestinoPdfActual() {
  if (typeof document === 'undefined') return;
  const currentTicketId = window.soporteActual;
  if (!currentTicketId) return;
  const t = tickets.find(x => x.id === currentTicketId);
  if (!t || !t.destinoPdfUrl) {
    const fileInput = document.getElementById('ref-destino-pdf-file');
    if (fileInput && fileInput.files.length > 0) {
      const fileURL = URL.createObjectURL(fileInput.files[0]);
      window.open(fileURL, '_blank');
    } else {
      mostrarNotificacion('No hay ningún PDF cargado.', 'warning');
    }
    return;
  }
  
  if (t.destinoPdfUrl.startsWith('data:')) {
    let base64Pure = t.destinoPdfUrl;
    if (t.destinoPdfUrl.startsWith('data:')) {
      base64Pure = t.destinoPdfUrl.split(',')[1];
    }
    try {
      const byteCharacters = atob(base64Pure);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      const fileURL = URL.createObjectURL(blob);
      window.open(fileURL, '_blank');
    } catch (e) {
      window.open(t.destinoPdfUrl, '_blank');
    }
  } else {
    window.open(t.destinoPdfUrl, '_blank');
  }
};

// Descarga de PDF bajo demanda desde Supabase para evitar saturación de localStorage
async function descargarPdfOnDemand(ticketId, tipo) {
  if (typeof document === 'undefined') return;
  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    mostrarNotificacion('Ticket no encontrado.', 'error');
    return;
  }

  const label = tipo === 'pedido' ? 'pdfPedido' : 'pdfCotizacion';
  const dbCol = tipo === 'pedido' ? 'pdf_pedido' : 'pdf_cotizacion';
  const folio = t.folio || 'ticket';

  // 1. Si el archivo ya está en memoria local (ej. recién subido/editado y no sincronizado)
  const localVal = t[label];
  if (localVal && localVal.startsWith('data:')) {
    const link = document.createElement('a');
    link.href = localVal;
    link.download = `${tipo === 'pedido' ? 'Pedido' : 'Cotizacion'}_${folio}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }

  // 2. Si es el marcador, se requiere estar online para descargarlo de Supabase
  if (!window.supabaseClient) {
    mostrarNotificacion('No hay conexión con la base de datos para descargar el PDF.', 'error');
    return;
  }

  mostrarNotificacion('Descargando archivo PDF...', 'info');

  try {
    const { data, error } = await window.supabaseClient
      .from('tickets')
      .select(dbCol)
      .eq('id', ticketId)
      .single();

    if (error) throw error;

    const dbVal = data ? data[dbCol] : null;
    if (!dbVal) {
      mostrarNotificacion('El archivo no está disponible en el servidor.', 'error');
      return;
    }

    const link = document.createElement('a');
    link.href = dbVal;
    link.download = `${tipo === 'pedido' ? 'Pedido' : 'Cotizacion'}_${folio}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    mostrarNotificacion('Descarga iniciada con éxito.', 'success');
  } catch (err) {
    console.error('[PDF Download] Error:', err);
    mostrarNotificacion('Error al descargar el archivo: ' + err.message, 'error');
  }
};

async function adjuntarDocumentoTicketDirecto(ticketId, tipo, fileInput) {
  if (typeof document === 'undefined') return;
  if (!fileInput || !fileInput.files || !fileInput.files[0]) return;
  const file = fileInput.files[0];
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Por favor, selecciona un archivo en formato PDF.', 'warning');
    return;
  }

  const list = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets : ((typeof window !== 'undefined' && Array.isArray(window.tickets)) ? window.tickets : []);
  const t = list.find(x => x && (x.id === ticketId || x.folio === ticketId));
  if (!t) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Ticket no encontrado.', 'error');
    return;
  }

  const isPedido = tipo === 'pedido';
  const label = isPedido ? 'pdfPedido' : 'pdfCotizacion';
  const colName = isPedido ? 'pdf_pedido' : 'pdf_cotizacion';
  const docName = isPedido ? 'pedido' : 'cotización';

  if (typeof mostrarNotificacion === 'function') {
    mostrarNotificacion(`Procesando y guardando PDF de ${docName}...`, 'info');
  }

  try {
    const reader = new FileReader();
    const base64 = await new Promise((resolve, reject) => {
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });

    t[label] = base64;

    if (typeof safeSetJSON === 'function') {
      safeSetJSON('sapi_tickets', list);
    }

    if (window.supabaseClient) {
      const updatePayload = {};
      updatePayload[colName] = base64;
      const { error } = await window.supabaseClient
        .from('tickets')
        .update(updatePayload)
        .eq('id', t.id);

      if (error) {
        console.warn(`Error al actualizar ${colName} en Supabase:`, error);
      }
    }

    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion(`PDF de ${docName} adjuntado correctamente.`, 'success');
    }

    if (typeof verDetalleTicket === 'function') {
      verDetalleTicket(t.id);
    }
  } catch (err) {
    console.error(`Error al adjuntar PDF de ${docName}:`, err);
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('Error al adjuntar archivo: ' + (err.message || err), 'error');
    }
  }
}

function _escCotDetalleHtml(val) {
  return String(val === undefined || val === null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderCotizacionesVinculadasDetalleHtml(t, editableStatus = false) {
  const list = (Array.isArray(t.cotizacionesAdicionales) && t.cotizacionesAdicionales.length > 0)
    ? t.cotizacionesAdicionales
    : (t.cotizacionSAP ? [{
        tipo: 'mano_obra',
        sap: t.cotizacionSAP,
        monto: Number(t.montoCotizacion) || 0,
        montoOriginal: Number(t.montoCotizacion) || 0,
        moneda: 'MXN',
        tipoCambio: 1,
        pdf: t.pdfCotizacion || null
      }] : []);

  if (list.length === 0) return '';

  const fmtCur = (val, cur) => {
    if (typeof window !== 'undefined' && typeof window.formatearMonedaCotizacion === 'function') {
      return window.formatearMonedaCotizacion(val, cur);
    }
    const c = String(cur || 'MXN').toUpperCase();
    const prefix = c === 'USD' ? 'US$' : (c === 'EUR' ? '€' : '$');
    return `${prefix}${Number(val || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`;
  };

  const resumen = (typeof window !== 'undefined' && typeof window.calcularResumenCotizacionesTicket === 'function')
    ? window.calcularResumenCotizacionesTicket(list)
    : {
        totalMxn: list.reduce((s, c) => s + (Number(c.monto) || 0), 0),
        countManoObra: list.filter(c => c.tipo !== 'equipo').length,
        countEquipos: list.filter(c => c.tipo === 'equipo').length,
        totalCount: list.length,
        desgloseMonedas: { MXN: 0, USD: 0, EUR: 0 },
        tieneMultimoneda: false
      };

  const desgloseParts = [];
  if (resumen.desgloseMonedas.MXN > 0) desgloseParts.push(fmtCur(resumen.desgloseMonedas.MXN, 'MXN'));
  if (resumen.desgloseMonedas.USD > 0) desgloseParts.push(fmtCur(resumen.desgloseMonedas.USD, 'USD'));
  if (resumen.desgloseMonedas.EUR > 0) desgloseParts.push(fmtCur(resumen.desgloseMonedas.EUR, 'EUR'));

  const cardsHtml = list.map((c, idx) => {
    const isEquipo = c.tipo === 'equipo';
    const cur = String(c.moneda || 'MXN').toUpperCase();
    const montoOrig = Number(c.montoOriginal !== undefined && c.montoOriginal !== null ? c.montoOriginal : c.monto) || 0;
    const montoMxn = Number(c.monto) || 0;
    const tc = Number(c.tipoCambio) || 1;
    const accentColor = isEquipo ? '#0ea5e9' : 'var(--accent)';
    const typeBg = isEquipo ? 'rgba(14, 165, 233, 0.12)' : 'rgba(232, 130, 12, 0.12)';
    const typeLabel = isEquipo ? 'Equipo / Maquinaria' : 'Mano de Obra / Viáticos';
    const typeIcon = isEquipo ? 'truck' : 'wrench';

    const est = c.estatus || 'Pendiente';
    const estColor = est === 'Aceptada' ? '#22c55e' : (est === 'Rechazada' ? '#ef4444' : '#f59e0b');
    const estBg = est === 'Aceptada' ? 'rgba(34, 197, 94, 0.12)' : (est === 'Rechazada' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(245, 158, 11, 0.12)');

    const hasPdf = Boolean(c.pdf || c.pdfUrl || c.tienePdf || (idx === 0 && t.pdfCotizacion));

    let equipoDetailHtml = '';
    if (isEquipo && c.equipoData) {
      const eq = c.equipoData;
      const eqTitle = [eq.marca, eq.modelo].filter(Boolean).join(' ') || 'Equipo sin especificar';
      const eqMeta = [
        eq.anio ? `Año ${eq.anio}` : '',
        eq.linea ? `Línea ${eq.linea}` : '',
        eq.condicion || '',
        eq.cantidad ? `Cant: ${eq.cantidad}` : '',
        Number(eq.precioUnitario) > 0 ? `P.U.: ${fmtCur(eq.precioUnitario, cur)}` : ''
      ].filter(Boolean).join(' · ');

      const adits = Array.isArray(eq.aditamentos) ? eq.aditamentos : [];
      const aditHtml = adits.length > 0 ? `
        <div style="margin-top:0.35rem; padding-top:0.35rem; border-top:1px dashed var(--border);">
          <div style="font-size:0.71rem; font-weight:700; color:var(--text-secondary); margin-bottom:0.2rem;">Aditamentos / Accesorios (${adits.length}):</div>
          <div style="display:flex; flex-direction:column; gap:0.15rem;">
            ${adits.map(a => `<div style="font-size:0.73rem; color:var(--text-secondary);">• <strong>${Number(a.cantidad) || 1}x</strong> ${_escCotDetalleHtml(a.descripcion)} <span style="color:var(--text-muted);">${Number(a.monto) > 0 ? fmtCur((Number(a.cantidad) || 1) * Number(a.monto), cur) : '(Incluido)'}</span></div>`).join('')}
          </div>
        </div>
      ` : '';

      const condItems = [
        eq.tiempoEntrega ? `<span><strong>Entrega:</strong> ${_escCotDetalleHtml(eq.tiempoEntrega)}</span>` : '',
        eq.vigencia ? `<span><strong>Vigencia:</strong> ${_escCotDetalleHtml(eq.vigencia)}</span>` : '',
        eq.formaPago ? `<span><strong>Pago:</strong> ${_escCotDetalleHtml(eq.formaPago)}</span>` : '',
        eq.garantia ? `<span><strong>Garantía:</strong> ${_escCotDetalleHtml(eq.garantia)}</span>` : '',
        eq.lugarEntrega ? `<span><strong>Lugar:</strong> ${_escCotDetalleHtml(eq.lugarEntrega)}</span>` : ''
      ].filter(Boolean);

      const condHtml = condItems.length > 0 ? `
        <div style="margin-top:0.35rem; padding-top:0.35rem; border-top:1px dashed var(--border); display:flex; flex-wrap:wrap; gap:0.35rem 0.85rem; font-size:0.72rem; color:var(--text-secondary);">
          ${condItems.join('')}
        </div>
      ` : '';

      const notasHtml = eq.notas ? `
        <div style="margin-top:0.3rem; font-size:0.72rem; color:var(--text-muted); font-style:italic; white-space:pre-wrap;">${_escCotDetalleHtml(eq.notas)}</div>
      ` : '';

      equipoDetailHtml = `
        <div style="margin-top:0.45rem; background:rgba(14, 165, 233, 0.05); border:1px solid rgba(14, 165, 233, 0.18); border-radius:6px; padding:0.55rem 0.7rem;">
          <div style="font-size:0.84rem; font-weight:700; color:var(--text-primary);">${_escCotDetalleHtml(eqTitle)}</div>
          ${eqMeta ? `<div style="font-size:0.73rem; color:var(--text-muted); margin-top:2px;">${_escCotDetalleHtml(eqMeta)}</div>` : ''}
          ${aditHtml}
          ${condHtml}
          ${notasHtml}
        </div>
      `;
    }

    return `
      <div style="background:var(--bg-card); border:1px solid var(--border); border-left:3.5px solid ${accentColor}; border-radius:8px; padding:0.75rem 0.9rem; display:flex; flex-direction:column; gap:0.45rem; box-shadow:var(--shadow-sm);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem;">
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.4rem;">
            <span style="display:inline-flex; align-items:center; gap:4px; font-size:0.7rem; font-weight:700; padding:2px 8px; border-radius:999px; background:${typeBg}; color:${accentColor};">
              <i data-lucide="${typeIcon}" style="width:12px; height:12px;"></i> ${typeLabel}
            </span>
            <span style="font-size:0.84rem; font-weight:700; color:var(--text-primary); font-family:monospace;">SAP #${_escCotDetalleHtml(c.sap || 'S/F')}</span>
            <span id="cot-det-status-badge-${t.id}-${idx}" style="font-size:0.69rem; font-weight:700; padding:2px 7px; border-radius:999px; background:${estBg}; color:${estColor};">${_escCotDetalleHtml(est)}</span>
            ${c.pedidoSap ? `<span style="font-size:0.71rem; color:var(--text-secondary); background:var(--bg-hover); border:1px solid var(--border); padding:1px 6px; border-radius:4px; font-family:monospace;">Pedido: ${_escCotDetalleHtml(c.pedidoSap)}</span>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:0.9rem; font-weight:800; color:${accentColor};">${fmtCur(montoOrig, cur)}</div>
            ${cur !== 'MXN' ? `<div style="font-size:0.7rem; color:var(--text-muted);">≈ ${fmtCur(montoMxn, 'MXN')} (TC $${tc})</div>` : ''}
          </div>
        </div>

        ${equipoDetailHtml}

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-top:0.2rem; padding-top:0.45rem; border-top:1px solid var(--border);">
          <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">
            ${hasPdf ? `
              <button type="button" onclick="window.viewLinkedCotizacionPdf(false, '${t.id}', ${idx})" class="btn-secondary" style="padding:0.22rem 0.55rem; font-size:0.75rem; border:1px solid var(--border); background:var(--bg-hover); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem; border-radius:5px;"><i data-lucide="eye" style="width:13px;height:13px;"></i> Ver PDF</button>
              <button type="button" onclick="window.downloadLinkedCotizacionPdf(false, '${t.id}', ${idx})" class="btn-secondary" style="padding:0.22rem 0.55rem; font-size:0.75rem; border:1px solid var(--border); background:var(--bg-hover); cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem; border-radius:5px;"><i data-lucide="download" style="width:13px;height:13px;"></i> Descargar</button>
            ` : `<span style="font-size:0.74rem; color:var(--text-muted); font-style:italic;">Sin PDF adjunto</span>`}
            ${idx === 0 && editableStatus ? `
              <input type="file" id="input-replace-pdf-cot-card-${t.id}" accept=".pdf" style="display:none;" onchange="window.adjuntarDocumentoTicketDirecto('${t.id}', 'cotizacion', this)" />
              <button type="button" onclick="document.getElementById('input-replace-pdf-cot-card-${t.id}').click()" class="btn-secondary" title="Reemplazar PDF principal" style="padding:0.22rem 0.45rem; font-size:0.74rem; border:1px solid var(--border); background:var(--bg-hover); cursor:pointer; display:inline-flex; align-items:center; gap:0.2rem; border-radius:5px;"><i data-lucide="upload" style="width:12px;height:12px;"></i></button>
            ` : ''}
          </div>
          ${editableStatus ? `
            <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
              <select onchange="window.actualizarEstatusCotizacionVinculada('${t.id}', ${idx}, 'estatus', this.value)" style="padding:0.22rem 0.45rem; font-size:0.74rem; border-radius:5px; border:1px solid var(--border); background:var(--bg-hover); color:var(--text-primary); font-weight:600;">
                <option value="Pendiente" ${est === 'Pendiente' ? 'selected' : ''}>Pendiente</option>
                <option value="Aceptada" ${est === 'Aceptada' ? 'selected' : ''}>Aceptada</option>
                <option value="Rechazada" ${est === 'Rechazada' ? 'selected' : ''}>Rechazada</option>
              </select>
              <input type="text" value="${_escCotDetalleHtml(c.pedidoSap || '')}" placeholder="No. Pedido SAP" onblur="window.actualizarEstatusCotizacionVinculada('${t.id}', ${idx}, 'pedidoSap', this.value)" style="width:120px; padding:0.22rem 0.45rem; font-size:0.74rem; border-radius:5px; border:1px solid var(--border); background:var(--bg-hover); color:var(--text-primary);" />
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  return `
    <div style="display:flex; flex-direction:column; gap:0.6rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; padding:0.45rem 0.7rem; background:var(--bg-card); border:1px solid var(--border); border-radius:7px; font-size:0.76rem;">
        <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
          <strong style="color:var(--text-primary);">Desglose de Cotizaciones (${resumen.totalCount}):</strong>
          ${resumen.countManoObra > 0 ? `<span style="background:rgba(232,130,12,0.12); color:var(--accent); padding:1px 7px; border-radius:999px; font-weight:700; font-size:0.7rem;">${resumen.countManoObra} Mano de Obra</span>` : ''}
          ${resumen.countEquipos > 0 ? `<span style="background:rgba(14,165,233,0.12); color:#0ea5e9; padding:1px 7px; border-radius:999px; font-weight:700; font-size:0.7rem;">${resumen.countEquipos} Equipo${resumen.countEquipos > 1 ? 's' : ''}</span>` : ''}
        </div>
        ${resumen.tieneMultimoneda ? `<div style="font-size:0.72rem; color:var(--text-muted);">Monedas: ${desgloseParts.join(' + ')}</div>` : ''}
      </div>
      ${cardsHtml}
    </div>
  `;
}

async function actualizarEstatusCotizacionVinculada(ticketId, index, campo, valor) {
  const t = tickets.find(x => x.id === ticketId);
  if (!t) return;

  if (!Array.isArray(t.cotizacionesAdicionales) || t.cotizacionesAdicionales.length === 0) {
    if (t.cotizacionSAP) {
      t.cotizacionesAdicionales = [{
        tipo: 'mano_obra',
        sap: t.cotizacionSAP,
        monto: Number(t.montoCotizacion) || 0,
        montoOriginal: Number(t.montoCotizacion) || 0,
        moneda: 'MXN',
        tipoCambio: 1,
        pdf: t.pdfCotizacion || null,
        estatus: 'Pendiente',
        pedidoSap: t.pedidoSAP || ''
      }];
    } else {
      return;
    }
  }

  const cot = t.cotizacionesAdicionales[index];
  if (!cot) return;

  if (campo === 'estatus') {
    const allowed = ['Pendiente', 'Aceptada', 'Rechazada'];
    const clean = allowed.includes(valor) ? valor : 'Pendiente';
    if (cot.estatus === clean) return;
    cot.estatus = clean;
    if (typeof document !== 'undefined') {
      const badge = document.getElementById(`cot-det-status-badge-${ticketId}-${index}`);
      if (badge) {
        badge.textContent = clean;
        badge.style.color = clean === 'Aceptada' ? '#22c55e' : (clean === 'Rechazada' ? '#ef4444' : '#f59e0b');
        badge.style.background = clean === 'Aceptada' ? 'rgba(34, 197, 94, 0.12)' : (clean === 'Rechazada' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(245, 158, 11, 0.12)');
      }
    }
  } else if (campo === 'pedidoSap') {
    const clean = String(valor || '').trim();
    if ((cot.pedidoSap || '') === clean) return;
    cot.pedidoSap = clean;
  } else {
    return;
  }

  if (window.quickEditandoCotizaciones && Array.isArray(window.quickEditandoCotizaciones[ticketId]) && window.quickEditandoCotizaciones[ticketId][index]) {
    window.quickEditandoCotizaciones[ticketId][index][campo] = cot[campo];
  }

  safeSetJSON('sapi_tickets', tickets);
  if (window.supabaseClient && typeof window.pushToSupabase === 'function') {
    await window.pushToSupabase('tickets', t);
  }
  if (typeof mostrarNotificacion === 'function') {
    mostrarNotificacion(campo === 'estatus' ? `Cotización #${cot.sap || (index + 1)} marcada como ${cot.estatus}.` : `Pedido SAP actualizado en cotización #${cot.sap || (index + 1)}.`, 'success');
  }
}

async function avanzarCotizacionTicket(id) {
  if (typeof document === 'undefined') return;
  const t = tickets.find(x => x.id === id);
  if (!t) return;

  // Si la lista está vacía, intentar vincular los valores actuales
  if (!window.quickEditandoCotizaciones || !window.quickEditandoCotizaciones[id] || window.quickEditandoCotizaciones[id].length === 0) {
    const quickSap = document.getElementById(`quick-cot-sap-${id}`)?.value.trim();
    const quickMontoInput = document.getElementById(`quick-cot-monto-${id}`);
    const quickMontoVal = quickMontoInput ? parseFloat(quickMontoInput.value) : 0;
    if (quickSap || quickMontoVal > 0) {
      await window.vincularNuevaCotizacion(false, id);
    }
  }

  const list = window.quickEditandoCotizaciones ? window.quickEditandoCotizaciones[id] : [];
  const bypassQuote = window.isTemporaryNoQuotePeriodActive && window.isTemporaryNoQuotePeriodActive();
  if (!bypassQuote && (!Array.isArray(list) || list.length === 0)) {
    mostrarNotificacion('Debe vincular al menos una cotización de SAP para este ticket.', 'error');
    return;
  }

  const primaryCot = list[0] || { sap: '', pdf: null, pdfUrl: null };
  const totalMonto = list.length > 0
    ? (typeof window.calcularResumenCotizacionesTicket === 'function'
        ? window.calcularResumenCotizacionesTicket(list).totalMxn
        : list.reduce((sum, c) => sum + (Number(c.monto) || 0), 0))
    : null;

  t.cotizacionSAP = primaryCot.sap;
  t.montoCotizacion = totalMonto;
  t.pdfCotizacion = primaryCot.pdf || primaryCot.pdfUrl || null;
  t.cotizacionesAdicionales = list;
  t.estado = 'Cotización';

  safeSetJSON('sapi_tickets', tickets);
  if (window.supabaseClient) {
    await window.pushToSupabase('tickets', t);
  }
  mostrarNotificacion('Ticket avanzado a Cotización.', 'success');

  if (typeof window.ejecutarAutomatizacion === 'function') {
    window.ejecutarAutomatizacion('Carga de Cotización SAP en ticket', {
      email: t.clienteEmail || t.solicitanteEmail || '',
      nombre_cliente: t.cliente || '',
      folio_ticket: t.folio || t.id,
      monto_cotizacion: totalMonto ? `$${Number(totalMonto).toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '',
      link: window.location.origin + '/cliente'
    });
  }

  cerrarDetalleTicket();
  renderTickets();
  renderStats();
  updateTicketBadge(); updateOrdenesBadge();
}

async function cerrarCotizacionTicket(id) {
  if (typeof document === 'undefined') return;
  const t = tickets.find(x => x.id === id);
  if (!t) return;
  const isGarantiaInterna = t.categoria === 'Garantía Interna';
  let aceptada = 'si';
  if (!isGarantiaInterna) {
    const selAcep = document.querySelector(`input[name="quick-cot-acep-${id}"]:checked`)?.value;
    if (!selAcep) {
      mostrarNotificacion('Debes indicar si fue aceptada o rechazada.', 'warning');
      return;
    }
    aceptada = selAcep;
  }
  let motivo = '';
  let pedidoSAP = '';
  let pdfPedidoBase64 = t.pdfPedido || null;
  let tecnicosAsignados = t.tecnicosAsignados || [];
  let tipoVisitaSeleccionado = 'Servicio';
  
  if (aceptada === 'no') {
    motivo = document.getElementById(`quick-motivo-text-${id}`)?.value.trim();
    if (!motivo) {
      mostrarNotificacion('Debes especificar el motivo del rechazo.', 'warning');
      return;
    }
  } else if (aceptada === 'si') {
    pedidoSAP = document.getElementById(`quick-ped-sap-${id}`)?.value.trim() || '';
    const pdfUpload = document.getElementById(`quick-ped-pdf-${id}`)?.files.length > 0;
    
    const selTipo = document.getElementById(`quick-tipo-${id}`)?.value;
    if (selTipo) {
      tipoVisitaSeleccionado = selTipo;
    }
    
    const bypass = isGarantiaInterna || (window.isTemporaryNoQuotePeriodActive && window.isTemporaryNoQuotePeriodActive()) || (window.currentSession && window.currentSession.viewMode === 'superadmin');
    if (!bypass) {
      if (!pedidoSAP) {
        mostrarNotificacion('Debes ingresar el Número de Pedido SAP.', 'warning');
        return;
      }
      if (!pdfUpload && !pdfPedidoBase64) {
        mostrarNotificacion('Debes adjuntar el archivo PDF del pedido.', 'warning');
        return;
      }
      
      const isBlocked = window._pedidoSapBlockedState && window._pedidoSapBlockedState[id];
      if (isBlocked) {
        mostrarNotificacion('No se puede cerrar el ticket debido a una discrepancia crítica entre el PDF y SAP.', 'error');
        return;
      }
    }
    
    if (pdfUpload) {
      try { pdfPedidoBase64 = await readFileAsBase64(document.getElementById(`quick-ped-pdf-${id}`).files[0]); } catch(e){}
    }
  }
  
  t.cotAceptada = aceptada;
  t.motivoRechazo = motivo;
  t.pedidoSAP = pedidoSAP;
  t.tecnicosAsignados = tecnicosAsignados;
  t.pdfPedido = pdfPedidoBase64;
  t.estado = 'Cerrado';
  
  if (window.supabaseClient) {
    await window.pushToSupabase('tickets', t);
  }
  safeSetJSON('sapi_tickets', tickets);
  
  if (aceptada === 'si') {
    const isRefCat = String(t.categoria || '').toLowerCase().includes('refacci') || (t.folio && t.folio.endsWith('-A'));
    const hasParts = Array.isArray(t.refaccionesSeleccionadas) && t.refaccionesSeleccionadas.length > 0;
    if ((isRefCat || hasParts) && typeof window.asegurarGuiaEnvioParaTicket === 'function') {
      window.asegurarGuiaEnvioParaTicket(t);
    }
    if (typeof window.ejecutarAutomatizacion === 'function') {
      window.ejecutarAutomatizacion('Cotización SAP aceptada por el cliente', {
        email: t.contacto || '',
        nombre_cliente: t.cliente || 'Cliente',
        folio_ticket: t.folio,
        monto_cotizacion: t.montoCotizacion ? window.formatMontoConComas(t.montoCotizacion) : '',
        estatus_ticket: t.estado,
        link: window.location.origin + '/cliente'
      });
    }
    if (window.esTicketDeServicioEnCampo(t)) {
      const ordenExistente = ordenes.find(o => o.soporte === t.id);
      if (!ordenExistente) {
        let modeloStr = '';
        let serieStr = '';
        let marcaStr = '';
        let ecoStr = '';
        let maquinariaId = null;

        if (t.equipo) {
          const maqRes = (typeof window.resolverMaquinariaCompleta === 'function')
            ? window.resolverMaquinariaCompleta(t.equipo, t.cliente)
            : null;
          if (maqRes) {
            modeloStr = maqRes.modeloStr;
            serieStr = maqRes.serieStr;
            marcaStr = maqRes.marcaStr;
            ecoStr = maqRes.ecoStr;
            maquinariaId = maqRes.maquinariaId;
          }
        }

        let newFolio = generarFolioConsecutivo();
        const isTest = isTestData(t) || isTestModeActive();
        if (isTest && newFolio && !newFolio.startsWith('[PRUEBA]')) {
          newFolio = `[PRUEBA] ${newFolio}`;
        }

        let refUtilizadasExtraidas = [];
        let autoReembolsoKm = false;
        let autoNoches = '';
        let autoAlimentacion = '';
        let autoTrasladoCosto = '';

        if (window.supabaseClient) {
          try {
            const orFilters = [`ticket_id.eq.${id}`];
            if (t.folio) orFilters.push(`ticket_id.eq.${t.folio}`);
            if (pedidoSAP) orFilters.push(`folio_sap.eq.${pedidoSAP}`);

            const { data: dbEx } = await window.supabaseClient
              .from('pdf_extracciones_ai')
              .select('conceptos, extras, ruta_servicio, folio_sap')
              .or(orFilters.join(','))
              .order('fecha_extraccion', { ascending: false })
              .limit(1);

            if (dbEx && dbEx.length > 0) {
              const exRow = dbEx[0];
              if (exRow.conceptos && Array.isArray(exRow.conceptos)) {
                refUtilizadasExtraidas = exRow.conceptos.map(c => {
                  let matchedClave = '';
                  const descUpper = (c.descripcion || '').trim().toUpperCase();
                  if (descUpper && typeof refaccionesDb !== 'undefined') {
                    const match = refaccionesDb.find(r => (r.descripcion || '').toUpperCase().trim() === descUpper);
                    if (match) matchedClave = match.codigo || match.id || '';
                  }
                  return {
                    descripcion: c.descripcion || '',
                    cantidad: (c.cantidad || 1).toString(),
                    clave: matchedClave,
                    isFromPdf: true
                  };
                });
              }

              const ext = exRow.extras || [];
              const allItems = [...(exRow.conceptos || []), ...ext];
              const rawTxt = (exRow.ruta_servicio || '').toLowerCase();
              autoReembolsoKm = allItems.some(x => !x.isViajeData && x.descripcion && ((x.descripcion.toLowerCase().includes('reembolso') && (x.descripcion.toLowerCase().includes('km') || x.descripcion.toLowerCase().includes('casetas') || x.descripcion.toLowerCase().includes('kilometraje'))) || x.descripcion.toLowerCase().includes('reembolso km') || x.descripcion.toLowerCase().includes('km de traslado'))) ||
                (rawTxt.includes('reembolso') && (rawTxt.includes('km') || rawTxt.includes('casetas') || rawTxt.includes('kilometraje'))) || rawTxt.includes('reembolso km');

              const viajeData = ext.find(x => x && x.isViajeData);
              if (viajeData) {
                if (viajeData.num_hospedaje) autoNoches = viajeData.num_hospedaje;
                if (viajeData.num_alimento) autoAlimentacion = viajeData.num_alimento;
                if (viajeData.num_traslado) autoTrasladoCosto = viajeData.num_traslado;
              }
            }
          } catch(err) {}
        }
        if (refUtilizadasExtraidas.length === 0 && window._lastPdfPedidoExtracted && window._lastPdfPedidoExtracted.mainArticulos) {
          refUtilizadasExtraidas = window._lastPdfPedidoExtracted.mainArticulos.map(c => {
            let matchedClave = '';
            const descUpper = (c.descripcion || '').trim().toUpperCase();
            if (descUpper && typeof refaccionesDb !== 'undefined') {
              const match = refaccionesDb.find(r => (r.descripcion || '').toUpperCase().trim() === descUpper);
              if (match) matchedClave = match.codigo || match.id || '';
            }
            return {
              descripcion: c.descripcion || '',
              cantidad: (c.cantidad || 1).toString(),
              clave: matchedClave,
              isFromPdf: true
            };
          });
        }
        if (!autoReembolsoKm && window._lastPdfPedidoExtracted) {
          const lpe = window._lastPdfPedidoExtracted;
          const allLpeItems = [...(lpe.articulos || []), ...(lpe.mainArticulos || [])];
          const rawLpe = (lpe.cleanText || '').toLowerCase();
          autoReembolsoKm = allLpeItems.some(x => x.descripcion && ((x.descripcion.toLowerCase().includes('reembolso') && (x.descripcion.toLowerCase().includes('km') || x.descripcion.toLowerCase().includes('casetas') || x.descripcion.toLowerCase().includes('kilometraje'))) || x.descripcion.toLowerCase().includes('reembolso km'))) ||
            (rawLpe.includes('reembolso') && (rawLpe.includes('km') || rawLpe.includes('casetas') || rawLpe.includes('kilometraje'))) || rawLpe.includes('reembolso km');
          if (lpe.detallesViaje) {
            if (!autoNoches && lpe.detallesViaje.num_hospedaje) autoNoches = lpe.detallesViaje.num_hospedaje;
            if (!autoAlimentacion && lpe.detallesViaje.num_alimento) autoAlimentacion = lpe.detallesViaje.num_alimento;
            if (!autoTrasladoCosto && lpe.detallesViaje.num_traslado) autoTrasladoCosto = lpe.detallesViaje.num_traslado;
          }
        }

        let refNecesariasManuales = [];
        if (t.refaccionesSeleccionadas && t.refaccionesSeleccionadas.length > 0) {
          refNecesariasManuales = t.refaccionesSeleccionadas.map(r => ({
            descripcion: r.nombre || r.descripcion || '',
            cantidad: (r.cantidad || 1).toString(),
            clave: r.codigo || r.clave || ''
          }));
        }

        const nuevaOrden = {
          id: newFolio,
          fecha: getLocalDateString(),
          folio: newFolio,
          pedido: pedidoSAP || '',
          cliente: t.cliente || '',
          ubicacion: t.sitio || '',
          ubicacion_sitio: '',
          operador: '', // Se preguntará en sitio
          eco: ecoStr || '',
          horometro: '',
          modelo: modeloStr,
          serie: serieStr,
          marca: marcaStr || '',
          maquinaria_id: maquinariaId || null,
          equipo: t.equipo || '',
          tecnico: tecnicosAsignados.join(', '),
          tecnicosAsignados: tecnicosAsignados,
          soporte: t.folio || t.id,
          ticket_id: t.id,
          ticket_folio: t.folio,
          km_ida: '', km_vuelta: '', km_total: '',
          tipo: tipoVisitaSeleccionado,
          estado: 'Pendiente',
          falla: (t.asunto ? t.asunto + '\n' : '') + (t.descripcion || ''),
          trabajos: '', dictamen: '', condiciones: '',
          observaciones: '', pendientes: '',
          ref_utilizadas: refUtilizadasExtraidas, ref_necesarias: refNecesariasManuales,
          factura_ref: '', factura_mo: '',
          noches: autoNoches,
          alimentacion: autoAlimentacion,
          traslado_costo: autoTrasladoCosto,
          reembolso_km: !!autoReembolsoKm,
          dias: [],
          esPrueba: isTest,
        };

        ordenes.unshift(nuevaOrden);
        safeSetJSON('sapi_ordenes', ordenes);
        if (window.supabaseClient) {
          window.pushToSupabase('ordenes', nuevaOrden);
        }
        mostrarNotificacion('Orden de servicio pre-cargada y generada.', 'success');
        if (typeof renderTabla === 'function') renderTabla('servicios');
      }
    } else {
      mostrarNotificacion(`Ticket de ${t.categoria || 'Garantía / Refacciones'} procesado para Guía de Envío.`, 'info');
    }
  }

  // Asegurar generación automática de Guía de Envío SOLO si el ticket tiene refacciones y pedido confirmado
  if (typeof window.asegurarGuiaEnvioParaTicket === 'function') {
    const isRefCat = String(t.categoria || '').toLowerCase().includes('refacci') || String(t.categoria || '').toLowerCase().includes('garant') || (t.folio && t.folio.endsWith('-A'));
    const hasOrder = (typeof window.ticketTienePedidoOEnvioValido === 'function') ? window.ticketTienePedidoOEnvioValido(t) : (t.pedidoSAP || t.pdfPedido || t.guiaPedido);
    if ((isRefCat || (t.refaccionesSeleccionadas && t.refaccionesSeleccionadas.length > 0)) && hasOrder) {
      window.asegurarGuiaEnvioParaTicket(t);
    }
  }
  
  mostrarNotificacion('Ticket cerrado con éxito.', 'success');
  cerrarDetalleTicket();
  renderTickets();
  updateTicketBadge(); updateOrdenesBadge();
}

function cerrarDetalleTicket(e) {
  if (typeof document === 'undefined') return;
  if (e && (e.target === document.getElementById('modal-ticket-detalle-overlay') || e.target?.classList?.contains('modal-overlay'))) return;
  const overlay = document.getElementById('modal-ticket-detalle-overlay');
  if (overlay) overlay.classList.remove('open');
  if (typeof document.querySelectorAll === 'function') {
    const openDrawers = document.querySelectorAll('.cotizador-drawer.open, .cotizador-drawer-backdrop.open');
    openDrawers.forEach(el => el.classList?.remove('open'));
  }
  document.body.style.overflow = '';
  const fab = document.getElementById('mobile-fab-container');
  if (fab) fab.classList.remove('hidden');
}

async function forzarEstadoTicket(id) {
  if (typeof document === 'undefined') return;
  const isSuperadmin = safeEsUsuarioSuperadmin();
  if (!isSuperadmin) {
    mostrarNotificacion('Acción restringida: Solo los usuarios con rol Superadmin pueden forzar estados de tickets.', 'error');
    return;
  }
  const t = tickets.find(x => x.id === id);
  if (!t) return;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay open';
  overlay.style.zIndex = '99999';
  
  overlay.innerHTML = `
    <div class="modal" style="max-width: 440px; width: 100%; background: var(--bg-card, #1e2130); border: 1px solid var(--border, #2e3248); border-radius: var(--radius, 12px); box-shadow: 0 20px 40px rgba(0,0,0,0.5); display: flex; flex-direction: column; overflow: hidden; animation: slideUp 0.2s ease;">
      <div class="modal-header" style="display: flex; justify-content: space-between; align-items: center; padding: 1.1rem 1.4rem; border-bottom: 1px solid var(--border); background: var(--bg-secondary); flex-shrink: 0;">
        <h3 style="margin: 0; font-size: 1.1rem; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 8px;">
          <i data-lucide="zap" style="color: var(--accent); width: 18px; height: 18px;"></i> Forzar Estado (Superadmin)
        </h3>
        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()" style="background: none; border: none; cursor: pointer; color: var(--text-muted); font-size: 1.2rem; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: var(--radius-sm); transition: var(--transition);">
          <i data-lucide="x" style="width: 18px; height: 18px;"></i>
        </button>
      </div>
      
      <div class="modal-body" style="padding: 1.25rem 1.4rem;">
        <p style="font-size: 0.88rem; color: var(--text-secondary); margin-bottom: 1.25rem; line-height: 1.4;">
          Cambiarás el estado del ticket <strong style="color: var(--text-primary);">${t.folio}</strong> saltando todas las validaciones.
        </p>

        <div class="form-group" style="margin-bottom: 1.5rem;">
          <label style="font-weight: 600; color: var(--text-primary); font-size: 0.85rem; margin-bottom: 0.4rem; display: block;">Nuevo Estado:</label>
          <select id="forzar-estado-select" style="width: 100%; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--bg-secondary); color: var(--text-primary); font-size: 0.88rem;">
            <option value="Abierto" ${t.estado === 'Abierto' ? 'selected' : ''}>Abierto</option>
            <option value="Refacciones" ${t.estado === 'Refacciones' ? 'selected' : ''}>Refacciones</option>
            <option value="Cotización" ${t.estado === 'Cotización' ? 'selected' : ''}>Cotización</option>
            <option value="Cerrado" ${t.estado === 'Cerrado' ? 'selected' : ''}>Cerrado</option>
          </select>
        </div>
        
        <div style="display: flex; justify-content: flex-end; gap: 0.75rem; border-top: 1px solid var(--border); padding-top: 1rem;">
          <button type="button" class="btn-secondary" onclick="this.closest('.modal-overlay').remove()" style="padding: 0.6rem 1.25rem; font-weight: 500; cursor: pointer; background: var(--bg-secondary); border: 1px solid var(--border); color: var(--text-primary); border-radius: var(--radius-sm); transition: var(--transition);">Cancelar</button>
          <button type="button" class="btn-primary" style="padding: 0.6rem 1.35rem; font-weight: 600; cursor: pointer; background: var(--accent); border: 1px solid var(--accent); color: #ffffff; border-radius: var(--radius-sm);" id="btn-forzar-confirmar">Confirmar Cambio</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  if (window.lucide) window.lucide.createIcons({ root: overlay });

  overlay.querySelector('#btn-forzar-confirmar').addEventListener('click', async () => {
    const nuevoEstado = overlay.querySelector('#forzar-estado-select').value;
    const btn = overlay.querySelector('#btn-forzar-confirmar');
    btn.disabled = true;
    btn.innerHTML = '<i class="spin" data-lucide="loader"></i> Aplicando...';
    if (window.lucide) window.lucide.createIcons({ root: btn });

    t.estado = nuevoEstado;
    if (window.supabaseClient) {
      await window.pushToSupabase('tickets', t);
    }
    safeSetJSON('sapi_tickets', tickets);
    mostrarNotificacion(`Estado del ticket forzado a ${nuevoEstado}`, 'success');
    
    overlay.remove();
    cerrarDetalleTicket();
    renderTickets();
    updateTicketBadge(); updateOrdenesBadge();
  });
};

async function forzarCrearOrdenServicio(id) {
  if (typeof document === 'undefined') return;
  const isSuperadmin = safeEsUsuarioSuperadmin();
  const sess = (typeof currentSession !== 'undefined' && currentSession) ? currentSession : (typeof window !== 'undefined' ? window.currentSession : null);
  const isStaff = isSuperadmin || (sess && ['superadmin', 'admin', 'supervisor'].includes(String(sess.viewMode || sess.realRol || sess.rol || '').toLowerCase().trim()));
  
  if (!isStaff) {
    mostrarNotificacion('Acción restringida: Solo administradores y supervisores pueden generar órdenes de servicio.', 'error');
    return;
  }

  let t = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets.find(x => x && (x.id === id || x.folio === id)) : null;
  if (!t) {
    try {
      const local = (typeof safeGetJSON === 'function') ? safeGetJSON('sapi_tickets', []) : JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
      t = local.find(x => x && (x.id === id || x.folio === id));
    } catch(e){}
  }
  if (!t) {
    mostrarNotificacion('No se encontró el ticket seleccionado.', 'error');
    return;
  }

  const existingOrder = typeof window.obtenerOrdenAsociadaTicket === 'function' ? window.obtenerOrdenAsociadaTicket(t) : null;
  if (existingOrder) {
    const continuar = confirm(`Este ticket ya tiene una Orden de Servicio asociada (${existingOrder.folio || existingOrder.id}). ¿Estás seguro de que deseas forzar la creación de OTRA orden de servicio para este ticket?`);
    if (!continuar) return;
  }

  const esRefaccion = (typeof window !== 'undefined' && typeof window.esTicketDeServicioEnCampo === 'function')
    ? !window.esTicketDeServicioEnCampo(t)
    : String(t.categoria || '').toLowerCase().includes('refacci');

  if (esRefaccion && !existingOrder) {
    const continuar = confirm(`Este ticket está clasificado como Refacción ("${t.categoria || 'Refacción'}"). Las refacciones normalmente no generan Órdenes de Servicio sino Guías de Envío.\n\n¿Estás seguro de que deseas forzar la creación de una Orden de Servicio para este ticket?`);
    if (!continuar) return;
  }

  // Obtener lista de máquinas del cliente o catálogo general
  let maquinasOptions = [];
  const clienteNombre = t.cliente || '';
  if (clienteNombre && typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) {
    const cObj = clientesDb.find(c => c.nombre === clienteNombre || c.id === clienteNombre || c.idInterno === clienteNombre || c.rfc === clienteNombre);
    if (cObj && Array.isArray(cObj.maquinas)) {
      maquinasOptions = cObj.maquinas;
    }
  }
  if (maquinasOptions.length === 0 && typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb)) {
    const normCli = String(clienteNombre).toLowerCase().trim();
    if (normCli) {
      maquinasOptions = maquinariaDb.filter(m => String(m.cliente || '').toLowerCase().trim() === normCli);
    }
  }

  // Obtener lista de técnicos disponibles
  const tecsSet = new Set();
  if (typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) {
    tecnicosDb.forEach(tec => {
      const n = (typeof formatNombreCorto === 'function') ? formatNombreCorto(tec.nombre) : tec.nombre;
      if (n) tecsSet.add(n);
    });
  }
  if (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) {
    usuarios.filter(u => ['tecnico', 'supervisor', 'admin', 'superadmin'].includes(u.rol)).forEach(u => {
      const n = (typeof formatNombreCorto === 'function') ? formatNombreCorto(u.nombre) : u.nombre;
      if (n) tecsSet.add(n);
    });
  }
  const listaTecnicos = Array.from(tecsSet).sort();

  // Técnicos preasignados en el ticket
  let tecsAsignadosTicket = [];
  if (Array.isArray(t.tecnicosAsignados) && t.tecnicosAsignados.length > 0) {
    tecsAsignadosTicket = t.tecnicosAsignados;
  } else if (t.asignado) {
    tecsAsignadosTicket = String(t.asignado).split(',').map(s => s.trim()).filter(Boolean);
  }

  const tieneRefacciones = Array.isArray(t.refaccionesSeleccionadas) && t.refaccionesSeleccionadas.length > 0;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay open';
  overlay.style.zIndex = '99999';
  
  overlay.innerHTML = `
    <div class="modal" style="max-width: 580px; width: 100%; max-height: 92vh; background: var(--bg-card, #1e2130); border: 1px solid var(--border, #2e3248); border-radius: var(--radius, 12px); box-shadow: 0 20px 40px rgba(0,0,0,0.5); display: flex; flex-direction: column; overflow: hidden; animation: slideUp 0.2s ease;">
      <div class="modal-header" style="display: flex; justify-content: space-between; align-items: center; padding: 1.1rem 1.4rem; border-bottom: 1px solid var(--border); background: var(--bg-secondary); flex-shrink: 0;">
        <h3 style="margin: 0; font-size: 1.15rem; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 8px;">
          <i data-lucide="file-plus" style="color: #2563eb; width: 20px; height: 20px;"></i> Generar Orden de Servicio
        </h3>
        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()" style="background: none; border: none; cursor: pointer; color: var(--text-muted); font-size: 1.2rem; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: var(--radius-sm); transition: var(--transition);">
          <i data-lucide="x" style="width: 18px; height: 18px;"></i>
        </button>
      </div>

      <div class="modal-body" style="padding: 1.25rem 1.4rem; overflow-y: auto; flex: 1;">
        <div style="background: rgba(37, 99, 235, 0.08); border: 1px solid rgba(37, 99, 235, 0.25); border-radius: 8px; padding: 0.85rem 1rem; margin-bottom: 1.25rem;">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; font-size: 0.85rem;">
            <div><span style="color: var(--text-secondary); font-weight: 500;">Ticket:</span> <strong style="color: var(--text-primary); font-weight: 700;">${t.folio || t.id}</strong></div>
            <div><span style="color: var(--text-secondary); font-weight: 500;">Estado:</span> <span class="badge badge-${typeof badgeTicketEstado === 'function' ? badgeTicketEstado(t) : 'abierto'}">${typeof getTicketEstadoLabel === 'function' ? getTicketEstadoLabel(t) : (t.estado || 'Abierto')}</span></div>
            <div style="grid-column: 1 / -1;"><span style="color: var(--text-secondary); font-weight: 500;">Cliente:</span> <strong style="color: var(--text-primary);">${t.cliente || 'Sin cliente especificado'}</strong> ${t.sitio ? `<span style="color: var(--text-muted); font-size: 0.8rem;">(Sitio: ${t.sitio})</span>` : ''}</div>
            <div style="grid-column: 1 / -1;"><span style="color: var(--text-secondary); font-weight: 500;">Asunto:</span> <span style="color: var(--text-primary); font-weight: 500;">${t.asunto || '—'}</span></div>
          </div>
        </div>

        <form id="form-forzar-orden" onsubmit="event.preventDefault();">
          <div class="form-group" style="margin-bottom: 1.1rem;">
            <label style="font-weight: 600; color: var(--text-primary); font-size: 0.85rem; margin-bottom: 0.35rem; display: block;">Tipo de Visita / Servicio <span style="color: var(--red, #ef4444);">*</span></label>
            <select id="forzar-tipo-servicio" style="width: 100%; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-size: 0.88rem;">
              <option value="Servicio" ${(!t.tipo || t.tipo === 'Servicio') ? 'selected' : ''}>Servicio</option>
              <option value="Servicio preventivo" ${(t.tipo === 'Servicio preventivo' || (t.categoria && t.categoria.includes('Preventivo'))) ? 'selected' : ''}>Servicio preventivo</option>
              <option value="Servicio correctivo" ${(t.tipo === 'Servicio correctivo' || (t.categoria && t.categoria.includes('Correctivo'))) ? 'selected' : ''}>Servicio correctivo</option>
              <option value="Inspección" ${t.tipo === 'Inspección' ? 'selected' : ''}>Inspección</option>
              <option value="Entrega y puesta en marcha" ${(t.tipo === 'Entrega y puesta en marcha' || (t.categoria && t.categoria.includes('Puesta en Marcha'))) ? 'selected' : ''}>Entrega y puesta en marcha</option>
              <option value="Pre-entrega" ${(t.tipo === 'Pre-entrega' || (t.categoria && t.categoria.includes('Pre-Entrega'))) ? 'selected' : ''}>Pre-entrega</option>
              <option value="Garantía" ${(t.tipo === 'Garantía' || (t.categoria && t.categoria.includes('Garantía'))) ? 'selected' : ''}>Garantía</option>
            </select>
          </div>

          <div class="form-group" style="margin-bottom: 1.1rem;">
            <label style="font-weight: 600; color: var(--text-primary); font-size: 0.85rem; margin-bottom: 0.35rem; display: block;">Equipo / Maquinaria</label>
            <input type="text" id="forzar-equipo" value="${(t.equipo && t.equipo !== 'Otra / No registrada') ? t.equipo.replace(/"/g, '&quot;') : ''}" placeholder="Ej. [1234] CIFA K40H (SN: 9876)" style="width: 100%; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-size: 0.88rem;" />
            ${maquinasOptions.length > 0 ? `
              <div style="margin-top: 0.45rem; font-size: 0.78rem; color: var(--text-secondary);">
                <span style="font-weight: 500;">Sugerencias del cliente:</span> 
                <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px;">
                  ${maquinasOptions.slice(0, 6).map(m => {
                    const label = `${m.idInterno ? `[${m.idInterno}] ` : ''}${m.marca || ''} ${m.modelo || ''} (SN: ${m.serie || ''})`.trim();
                    const safeLabel = label.replace(/'/g, "\\'").replace(/"/g, '&quot;');
                    return `<button type="button" style="cursor: pointer; background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--border); font-size: 0.74rem; padding: 4px 8px; border-radius: 4px; font-weight: 500; transition: all 0.15s ease;" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border)'" onclick="document.getElementById('forzar-equipo').value='${safeLabel}'">${label}</button>`;
                  }).join('')}
                </div>
              </div>
            ` : ''}
          </div>

          <div class="form-group" style="margin-bottom: 1.1rem;">
            <label style="font-weight: 600; color: var(--text-primary); font-size: 0.85rem; margin-bottom: 0.35rem; display: block;">Técnicos Asignados</label>
            <div style="max-height: 140px; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0.4rem; background: var(--bg-secondary); display: flex; flex-direction: column; gap: 2px;">
              ${listaTecnicos.length > 0 ? listaTecnicos.map(tec => {
                const checked = tecsAsignadosTicket.some(st => String(st).toLowerCase().trim() === String(tec).toLowerCase().trim() || String(st).includes(tec));
                return `
                  <label style="display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 0.85rem; color: var(--text-primary); transition: background 0.15s ease;" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='transparent'">
                    <input type="checkbox" name="forzar-tecnicos" value="${tec.replace(/"/g, '&quot;')}" ${checked ? 'checked' : ''} style="width: 16px !important; height: 16px !important; min-width: 16px; margin: 0 !important; cursor: pointer; accent-color: #2563eb; flex-shrink: 0;" />
                    <span style="font-weight: 500;">${tec}</span>
                  </label>
                `;
              }).join('') : '<span style="font-size: 0.82rem; color: var(--text-muted); padding: 0.5rem;">No hay técnicos disponibles en la base de datos</span>'}
            </div>
          </div>

          <div class="form-group" style="margin-bottom: 1.1rem;">
            <label style="font-weight: 600; color: var(--text-primary); font-size: 0.85rem; margin-bottom: 0.35rem; display: block;">No. Pedido SAP <span style="font-size: 0.75rem; color: var(--text-muted); font-weight: normal;">(Opcional)</span></label>
            <input type="text" id="forzar-pedido-sap" value="${(t.pedidoSAP || '').replace(/"/g, '&quot;')}" placeholder="Ej. 10245" style="width: 100%; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-size: 0.88rem;" />
          </div>

          <div class="form-group" style="margin-bottom: 1.1rem;">
            <label style="font-weight: 600; color: var(--text-primary); font-size: 0.85rem; margin-bottom: 0.35rem; display: block;">Falla / Descripción del Servicio</label>
            <textarea id="forzar-falla" rows="3" style="width: 100%; padding: 0.65rem 0.8rem; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-size: 0.88rem; resize: vertical;">${((t.asunto ? t.asunto + '\n' : '') + (t.descripcion || '')).replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
          </div>

          ${tieneRefacciones ? `
            <div class="form-group" style="margin-bottom: 1.2rem; background: var(--bg-secondary); border: 1px solid var(--border); border-radius: 6px; padding: 0.75rem 1rem;">
              <label style="display: flex; align-items: center; gap: 10px; font-size: 0.85rem; font-weight: 600; color: var(--text-primary); cursor: pointer;">
                <input type="checkbox" id="forzar-incluir-refacciones" checked style="width: 16px !important; height: 16px !important; min-width: 16px; margin: 0 !important; cursor: pointer; accent-color: #2563eb; flex-shrink: 0;" />
                <span>Copiar ${t.refaccionesSeleccionadas.length} refacción(es) del ticket a la Orden de Servicio</span>
              </label>
            </div>
          ` : ''}

          <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 1.5rem; border-top: 1px solid var(--border); padding-top: 1rem;">
            <button type="button" class="btn-secondary" onclick="this.closest('.modal-overlay').remove()" style="padding: 0.6rem 1.25rem; font-weight: 500; cursor: pointer; background: var(--bg-secondary); border: 1px solid var(--border); color: var(--text-primary); border-radius: var(--radius-sm); transition: var(--transition);">Cancelar</button>
            <button type="button" class="btn-primary" style="padding: 0.6rem 1.35rem; display: inline-flex; align-items: center; gap: 8px; font-weight: 600; cursor: pointer; background: #2563eb; border: 1px solid #1d4ed8; color: #ffffff; border-radius: var(--radius-sm); box-shadow: 0 2px 6px rgba(37, 99, 235, 0.35);" id="btn-forzar-orden-confirmar">
              <i data-lucide="file-plus" style="width: 16px; height: 16px;"></i> Crear y Vincular Orden
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  if (window.lucide) window.lucide.createIcons({ root: overlay });

  overlay.querySelector('#btn-forzar-orden-confirmar').addEventListener('click', async () => {
    const btn = overlay.querySelector('#btn-forzar-orden-confirmar');
    btn.disabled = true;
    btn.innerHTML = '<i class="spin" data-lucide="loader" style="width:16px;height:16px;"></i> Creando Orden...';
    if (window.lucide) window.lucide.createIcons({ root: btn });

    try {
      const tipoVal = overlay.querySelector('#forzar-tipo-servicio').value;
      const equipoVal = overlay.querySelector('#forzar-equipo').value.trim();
      const pedidoVal = overlay.querySelector('#forzar-pedido-sap').value.trim();
      const fallaVal = overlay.querySelector('#forzar-falla').value.trim();
      const incluirRef = overlay.querySelector('#forzar-incluir-refacciones')?.checked;

      const checkedTecs = Array.from(overlay.querySelectorAll('input[name="forzar-tecnicos"]:checked')).map(cb => cb.value);

      // 1. Extraer o asociar datos de maquinaria
      let modeloStr = '';
      let serieStr = '';
      let marcaStr = '';
      let ecoStr = '';
      let maquinariaId = null;

      if (equipoVal) {
        const maqRes = (typeof window.resolverMaquinariaCompleta === 'function')
          ? window.resolverMaquinariaCompleta(equipoVal, t.cliente)
          : null;
        if (maqRes) {
          modeloStr = maqRes.modeloStr;
          serieStr = maqRes.serieStr;
          marcaStr = maqRes.marcaStr;
          ecoStr = maqRes.ecoStr;
          maquinariaId = maqRes.maquinariaId;
        }
      }

      // 2. Refacciones
      let refNecesariasManuales = [];
      if (incluirRef && t.refaccionesSeleccionadas && t.refaccionesSeleccionadas.length > 0) {
        refNecesariasManuales = t.refaccionesSeleccionadas.map(r => ({
          descripcion: r.nombre || r.descripcion || '',
          cantidad: (r.cantidad || 1).toString(),
          clave: r.codigo || r.clave || ''
        }));
      }

      // 3. Folio consecutivo
      let newFolio = (typeof generarFolioConsecutivo === 'function') ? generarFolioConsecutivo() : `OS-${Date.now()}`;
      const isTest = (typeof isTestData === 'function' && isTestData(t)) || (typeof isTestModeActive === 'function' && isTestModeActive());
      if (isTest && newFolio && !newFolio.startsWith('[PRUEBA]')) {
        newFolio = `[PRUEBA] ${newFolio}`;
      }

      // 4. Crear objeto de Orden de Servicio
      const nuevaOrden = {
        id: newFolio,
        fecha: t.fechaCierre || t.fecha || (typeof getLocalDateString === 'function' ? getLocalDateString() : new Date().toISOString().split('T')[0]),
        folio: newFolio,
        pedido: pedidoVal || t.pedidoSAP || '',
        cliente: t.cliente || '',
        ubicacion: t.sitio || '',
        ubicacion_sitio: '',
        operador: '',
        eco: ecoStr || '',
        horometro: t.horometro || '',
        modelo: modeloStr || '',
        serie: serieStr || '',
        marca: marcaStr || '',
        maquinaria_id: maquinariaId || null,
        equipo: equipoVal || t.equipo || '',
        tecnico: checkedTecs.join(', '),
        tecnicosAsignados: checkedTecs,
        soporte: t.folio || t.id,
        ticket_id: t.id,
        ticket_folio: t.folio,
        creadoPor: (typeof window.getCurrentUserDisplayName === 'function') ? window.getCurrentUserDisplayName() : (currentSession?.nombre || 'Usuario'),
        km_ida: '', km_vuelta: '', km_total: '',
        tipo: tipoVal || 'Servicio',
        estado: 'Pendiente',
        falla: fallaVal || ((t.asunto ? t.asunto + '\n' : '') + (t.descripcion || '')),
        trabajos: '', dictamen: '', condiciones: '',
        observaciones: '', pendientes: '',
        ref_utilizadas: [],
        ref_necesarias: refNecesariasManuales,
        factura_ref: '', factura_mo: '',
        noches: '', alimentacion: '', traslado_costo: '',
        dias: [],
        esPrueba: isTest,
        _synced: false
      };

      // 5. Guardar orden
      if (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) {
        ordenes.unshift(nuevaOrden);
      }
      safeSetJSON('sapi_ordenes', ordenes);

      if (window.supabaseClient) {
        await window.pushToSupabase('ordenes', nuevaOrden);
      }

      // 6. Actualizar ticket
      t.ordenId = nuevaOrden.id;
      t.ordenFolio = nuevaOrden.folio;
      
      const adminName = (currentSession && currentSession.nombre) ? currentSession.nombre : 'Superadmin';
      if (!Array.isArray(t.comentariosInternos)) t.comentariosInternos = [];
      t.comentariosInternos.push({
        id: 'com-' + Date.now(),
        usuario: adminName,
        rol: 'superadmin',
        texto: `Se forzó la creación de la Orden de Servicio ${nuevaOrden.folio} vinculada a este ticket.`,
        fecha: new Date().toISOString(),
        leidoPor: [{ usuario: adminName, fecha: new Date().toISOString() }]
      });

      safeSetJSON('sapi_tickets', tickets);
      if (window.supabaseClient) {
        await window.pushToSupabase('tickets', t);
      }

      mostrarNotificacion(`Orden de Servicio ${nuevaOrden.folio} generada y vinculada exitosamente.`, 'success');

      overlay.remove();

      // Refrescar UI
      if (typeof renderTickets === 'function') renderTickets();
      if (typeof renderTabla === 'function') renderTabla('servicios');
      if (typeof updateTicketBadge === 'function') updateTicketBadge();
      if (typeof updateOrdenesBadge === 'function') updateOrdenesBadge();

      // Si el detalle del ticket está abierto, refrescarlo para mostrar el banner de la nueva orden
      const overlayDetalle = document.getElementById('modal-ticket-detalle-overlay');
      if (overlayDetalle && overlayDetalle.classList.contains('open') && typeof verDetalleTicket === 'function') {
        verDetalleTicket(t.id);
      }

    } catch (err) {
      console.error('[ForzarCrearOrden] Error:', err);
      mostrarNotificacion('Error al generar la orden de servicio: ' + err.message, 'error');
      btn.disabled = false;
      btn.innerHTML = '<i data-lucide="file-plus" style="width:16px;height:16px;"></i> Reintentar Creación';
      if (window.lucide) window.lucide.createIcons({ root: btn });
    }
  });
};

export {
  renderComentariosInternosHtml,
  renderCotizadorInternoTicketHtml,
  renderTablaCotizacionTicket,
  toggleCotizadorInterno,
  toggleAsistenteCotizadorTicket,
  actualizarParametroCotizadorTicket,
  cargarConceptosAsistenteEnCotizacion,
  copiarResumenClaraTicket,
  generarDatosExportacionExcel,
  copiarTablaCotizacionExcel,
  descargarCsvCotizacionExcel,
  mostrarModalVistaExcel,
  generarHtmlCotizacionPdf,
  exportarCotizacionInternaPdf,
  mostrarModalExportarCotizacionPdf,
  agregarItemCotizacionTicket,
  eliminarItemCotizacionTicket,
  actualizarItemCotizacionTicket,
  toggleIvaCotizacionTicket,
  buscarRefaccionCatalogoCotizador,
  seleccionarRefaccionCatalogoCotizador,
  importarRefaccionesEnCotizacionTicket,
  recalcularCotizacionTicket,
  guardarCotizacionInternaTicket,
  limpiarCotizacionInternaTicket,
  refrescarCotizadorCompletoTicket,
  activarEdicionCotizacionTicket,
  cancelarEdicionCotizacionTicket,
  COTIZADOR_LINEAS,
  COTIZADOR_DESCUENTOS_CLIENTE,
  COTIZADOR_TARIFAS_CUADRILLA,
  COTIZADOR_TARIFAS_HOSPEDAJE,
  COTIZADOR_PARAMETROS,
  COTIZADOR_DEFAULT_CONFIG,
  aplicarConfigCotizador,
  inicializarConfigCotizador,
  obtenerConfigCotizadorActual,
  switchCommentTab,
  agregarComentarioInterno,
  agregarComentarioExterno,
  verDetalleTicket,
  toggleDescripcionTicket,
  visualizarPdfOnDemand,
  visualizarDestinoPdfActual,
  descargarPdfOnDemand,
  renderCotizacionesVinculadasDetalleHtml,
  actualizarEstatusCotizacionVinculada,
  avanzarCotizacionTicket,
  cerrarCotizacionTicket,
  cerrarDetalleTicket,
  forzarEstadoTicket,
  forzarCrearOrdenServicio,
  adjuntarDocumentoTicketDirecto
};

if (typeof window !== "undefined") {
  window.TicketsDetalle = {
    renderComentariosInternosHtml,
    renderCotizadorInternoTicketHtml,
    renderTablaCotizacionTicket,
    toggleCotizadorInterno,
    toggleAsistenteCotizadorTicket,
    actualizarParametroCotizadorTicket,
    cargarConceptosAsistenteEnCotizacion,
    copiarResumenClaraTicket,
    generarDatosExportacionExcel,
    copiarTablaCotizacionExcel,
    descargarCsvCotizacionExcel,
    mostrarModalVistaExcel,
    generarHtmlCotizacionPdf,
    exportarCotizacionInternaPdf,
    mostrarModalExportarCotizacionPdf,
    agregarItemCotizacionTicket,
    eliminarItemCotizacionTicket,
    actualizarItemCotizacionTicket,
    toggleIvaCotizacionTicket,
    buscarRefaccionCatalogoCotizador,
    seleccionarRefaccionCatalogoCotizador,
    importarRefaccionesEnCotizacionTicket,
    recalcularCotizacionTicket,
    guardarCotizacionInternaTicket,
    limpiarCotizacionInternaTicket,
    refrescarCotizadorCompletoTicket,
    activarEdicionCotizacionTicket,
    cancelarEdicionCotizacionTicket,
    COTIZADOR_LINEAS,
    COTIZADOR_DESCUENTOS_CLIENTE,
    COTIZADOR_TARIFAS_CUADRILLA,
    COTIZADOR_TARIFAS_HOSPEDAJE,
    COTIZADOR_PARAMETROS,
    COTIZADOR_DEFAULT_CONFIG,
    aplicarConfigCotizador,
    inicializarConfigCotizador,
    obtenerConfigCotizadorActual,
    switchCommentTab,
    agregarComentarioInterno,
    agregarComentarioExterno,
    verDetalleTicket,
    toggleDescripcionTicket,
    visualizarPdfOnDemand,
    visualizarDestinoPdfActual,
    descargarPdfOnDemand,
    renderCotizacionesVinculadasDetalleHtml,
    actualizarEstatusCotizacionVinculada,
    avanzarCotizacionTicket,
    cerrarCotizacionTicket,
    cerrarDetalleTicket,
    forzarEstadoTicket,
    forzarCrearOrdenServicio,
    adjuntarDocumentoTicketDirecto
  };
  window.renderComentariosInternosHtml = renderComentariosInternosHtml;
  window.renderCotizadorInternoTicketHtml = renderCotizadorInternoTicketHtml;
  window.renderTablaCotizacionTicket = renderTablaCotizacionTicket;
  window.toggleCotizadorInterno = toggleCotizadorInterno;
  window.toggleAsistenteCotizadorTicket = toggleAsistenteCotizadorTicket;
  window.actualizarParametroCotizadorTicket = actualizarParametroCotizadorTicket;
  window.cargarConceptosAsistenteEnCotizacion = cargarConceptosAsistenteEnCotizacion;
  window.copiarResumenClaraTicket = copiarResumenClaraTicket;
  window.generarDatosExportacionExcel = generarDatosExportacionExcel;
  window.copiarTablaCotizacionExcel = copiarTablaCotizacionExcel;
  window.descargarCsvCotizacionExcel = descargarCsvCotizacionExcel;
  window.mostrarModalVistaExcel = mostrarModalVistaExcel;
  window.generarHtmlCotizacionPdf = generarHtmlCotizacionPdf;
  window.exportarCotizacionInternaPdf = exportarCotizacionInternaPdf;
  window.mostrarModalExportarCotizacionPdf = mostrarModalExportarCotizacionPdf;
  window.agregarItemCotizacionTicket = agregarItemCotizacionTicket;
  window.eliminarItemCotizacionTicket = eliminarItemCotizacionTicket;
  window.actualizarItemCotizacionTicket = actualizarItemCotizacionTicket;
  window.toggleIvaCotizacionTicket = toggleIvaCotizacionTicket;
  window.buscarRefaccionCatalogoCotizador = buscarRefaccionCatalogoCotizador;
  window.seleccionarRefaccionCatalogoCotizador = seleccionarRefaccionCatalogoCotizador;
  window.importarRefaccionesEnCotizacionTicket = importarRefaccionesEnCotizacionTicket;
  window.recalcularCotizacionTicket = recalcularCotizacionTicket;
  window.guardarCotizacionInternaTicket = guardarCotizacionInternaTicket;
  window.limpiarCotizacionInternaTicket = limpiarCotizacionInternaTicket;
  window.refrescarCotizadorCompletoTicket = refrescarCotizadorCompletoTicket;
  window.activarEdicionCotizacionTicket = activarEdicionCotizacionTicket;
  window.cancelarEdicionCotizacionTicket = cancelarEdicionCotizacionTicket;
  window.COTIZADOR_LINEAS = COTIZADOR_LINEAS;
  window.COTIZADOR_DESCUENTOS_CLIENTE = COTIZADOR_DESCUENTOS_CLIENTE;
  window.COTIZADOR_TARIFAS_CUADRILLA = COTIZADOR_TARIFAS_CUADRILLA;
  window.COTIZADOR_TARIFAS_HOSPEDAJE = COTIZADOR_TARIFAS_HOSPEDAJE;
  window.COTIZADOR_PARAMETROS = COTIZADOR_PARAMETROS;
  window.COTIZADOR_DEFAULT_CONFIG = COTIZADOR_DEFAULT_CONFIG;
  window.aplicarConfigCotizador = aplicarConfigCotizador;
  window.inicializarConfigCotizador = inicializarConfigCotizador;
  window.obtenerConfigCotizadorActual = obtenerConfigCotizadorActual;
  window.switchCommentTab = switchCommentTab;
  window.agregarComentarioInterno = agregarComentarioInterno;
  window.agregarComentarioExterno = agregarComentarioExterno;
  window.verDetalleTicket = verDetalleTicket;
  window.toggleDescripcionTicket = toggleDescripcionTicket;
  window.visualizarPdfOnDemand = visualizarPdfOnDemand;
  window.visualizarDestinoPdfActual = visualizarDestinoPdfActual;
  window.descargarPdfOnDemand = descargarPdfOnDemand;
  window.renderCotizacionesVinculadasDetalleHtml = renderCotizacionesVinculadasDetalleHtml;
  window.actualizarEstatusCotizacionVinculada = actualizarEstatusCotizacionVinculada;
  window.avanzarCotizacionTicket = avanzarCotizacionTicket;
  window.cerrarCotizacionTicket = cerrarCotizacionTicket;
  window.cerrarDetalleTicket = cerrarDetalleTicket;
  window.forzarEstadoTicket = forzarEstadoTicket;
  window.forzarCrearOrdenServicio = forzarCrearOrdenServicio;
  window.adjuntarDocumentoTicketDirecto = adjuntarDocumentoTicketDirecto;
}
