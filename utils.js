// ===== SHARED UTILITY FUNCTIONS (Eurorep) =====

// smart UTF-8 decode and common Spanish Mojibake replacements
window.cleanMojibake = function(str) {
  if (typeof str !== 'string' || !str) return str;

  // 1. Try smart UTF-8 decode from character codes (bytes interpreted as Windows-1252/ISO-8859-1)
  if (str.includes('Ã') || str.includes('Â') || str.includes('Âº') || str.includes('Â±')) {
    try {
      const bytes = new Uint8Array(str.length);
      let valid = true;
      for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        if (code > 255) {
          valid = false;
          break;
        }
        bytes[i] = code;
      }
      if (valid) {
        const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return decoded.trim();
      }
    } catch (e) {
      // Ignore error and fall back to replacements
    }
  }

  // 2. Fallback replacements for common Spanish Mojibake patterns
  let fixed = str;
  const replacements = {
    'Ã¡': 'á', 'Ã©': 'é', 'Ã­': 'í', 'Ã³': 'ó', 'Ãº': 'ú', 'Ã\u00b1': 'ñ',
    'Ã ': 'Á', 'Ã‰': 'É', 'Ã ': 'Í', 'Ã“': 'Ó', 'Ãš': 'Ú', 'Ã‘': 'Ñ',
    'Ã¼': 'ü', 'Ãœ': 'Ü',
    'Ãa': 'ía', // Garcia correction
    'Âº': 'º',
    'Â±': '±',
    'Â': ''
  };

  for (const [bad, good] of Object.entries(replacements)) {
    fixed = fixed.split(bad).join(good);
  }

  return fixed.trim();
};

// Normalize strings for search/filtering
window.normStr = function(s) {
  return String(s || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
};

// Helpers de fecha y hora local para México
window.getLocalDateString = function(date = new Date()) {
  const offsetDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000));
  return offsetDate.toISOString().split('T')[0];
};

// Formatea fechas sin lanzar excepciones RangeError
window.safeFormatDate = function(fechaStr, options = { day:'numeric', month:'short' }, defaultVal = 'N/A') {
  if (!fechaStr) return defaultVal;
  
  let cleanStr = String(fechaStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanStr)) {
    cleanStr += 'T12:00:00';
  }
  
  const d = new Date(cleanStr);
  if (isNaN(d.getTime())) return defaultVal;
  try {
    return d.toLocaleDateString('es-MX', options);
  } catch(e) {
    try {
      return d.toLocaleString('es-MX');
    } catch(e2) {
      return defaultVal;
    }
  }
};

// Formatea fechas y horas de forma amigable (DD/MM/YYYY HH:MM o DD/MM/YYYY)
window.formatFechaHoraAmigable = function(dateStr) {
  if (!dateStr) return '—';
  if (dateStr.includes('T00:00:00')) {
    const datePortion = dateStr.split('T')[0];
    const parts = datePortion.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  if (dateStr.includes('T')) {
    const d = new Date(dateStr);
    if (!isNaN(d)) {
      const pad = (num) => String(num).padStart(2, '0');
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
  }
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    if (parts[0].length === 4) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

// Determina si un usuario es de prueba/sandbox
window.isTestUser = function(user) {
  if (!user) return false;
  const name = (user.nombre || '').toLowerCase();
  const email = (user.email || '').toLowerCase();
  return name.includes('prueba') || name.includes('test') || email.includes('prueba') || email.includes('test');
};

// Obtiene la fecha de última modificación de un ticket con fallbacks inteligentes
window.getTicketFechaModificacion = function(t) {
  if (!t || typeof t !== 'object') return null;
  if (t.fechaModificacion) return t.fechaModificacion;
  if (t.fecha_modificacion) return t.fecha_modificacion;
  if (t.updated_at) return t.updated_at;
  
  // Si tiene comentarios internos recientes, verificar la última fecha
  if (Array.isArray(t.comentariosInternos) && t.comentariosInternos.length > 0) {
    const last = t.comentariosInternos[t.comentariosInternos.length - 1];
    if (last && last.fecha) return last.fecha;
  }
  
  // Si tiene comentarios de clientes recientes, verificar la última fecha
  if (Array.isArray(t.comentariosClientes) && t.comentariosClientes.length > 0) {
    const last = t.comentariosClientes[t.comentariosClientes.length - 1];
    if (last && last.fecha) return last.fecha;
  }
  
  return t.fechaCreacion || t.fecha || t.created_at || null;
};

// Obtiene el nombre del usuario actualmente autenticado o activo en el contexto
window.getCurrentUserDisplayName = function() {
  try {
    if (typeof currentSession !== 'undefined' && currentSession) {
      if (currentSession.nombre && String(currentSession.nombre).trim()) return String(currentSession.nombre).trim();
      if (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) {
        const u = usuarios.find(x => x && (x.id === currentSession.userId || x.id === currentSession.realUserId));
        if (u && u.nombre && String(u.nombre).trim()) return String(u.nombre).trim();
      }
      if (currentSession.userId === 'superadmin' || currentSession.realRol === 'superadmin' || currentSession.viewMode === 'superadmin') {
        return 'Super Administrador';
      }
      if (currentSession.empresa && String(currentSession.empresa).trim()) return String(currentSession.empresa).trim();
    }
    if (typeof currentClienteSession !== 'undefined' && currentClienteSession) {
      if (currentClienteSession.contacto) return currentClienteSession.contacto;
      if (currentClienteSession.nombre) return currentClienteSession.nombre;
      if (currentClienteSession.empresa) return currentClienteSession.empresa;
    }
    const sess = (typeof safeGetJSON === 'function') ? safeGetJSON('eurorep_session', null) : JSON.parse(localStorage.getItem('eurorep_session') || 'null');
    if (sess) {
      if (sess.nombre && String(sess.nombre).trim()) return String(sess.nombre).trim();
      if (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) {
        const u = usuarios.find(x => x && (x.id === sess.userId || x.id === sess.realUserId));
        if (u && u.nombre && String(u.nombre).trim()) return String(u.nombre).trim();
      }
      if (sess.userId === 'superadmin') return 'Super Administrador';
    }
  } catch (e) {}
  return 'Usuario';
};

// Determina con máxima certeza si el usuario activo es estrictamente Superadmin
window.esUsuarioSuperadmin = function() {
  try {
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

    // 1. Si la vista activa actual NO es superadmin (o es admin, supervisor, tecnico, empresa, consulta), NUNCA autorizar
    if (viewMode !== 'superadmin') return false;

    // 2. Si el usuario existe en el catálogo de usuarios, verificar que su rol en base de datos sea superadmin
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

    // 3. Prohibición estricta si el rol real del usuario es cualquier rol operativo común
    if (['admin', 'supervisor', 'tecnico', 'empresa', 'cliente', 'cliente-consultor', 'consulta'].includes(realRol)) {
      return false;
    }

    // 4. Debe tener viewMode superadmin Y rol real o userId superadmin
    return (viewMode === 'superadmin' && (realRol === 'superadmin' || userId === 'superadmin' || !realRol));
  } catch (err) {
    console.error('[Auth] Error verificando rol superadmin:', err);
    return false;
  }
};


// Resuelve UUIDs y extrae un único nombre humano limpio para campos de autor (Creado por / Modificado por)
window.sanitizarUsuarioUnico = function(rawStr) {
  if (!rawStr) return '';
  const str = String(rawStr).trim();
  if (!str || str === '—' || str === 'null' || str === 'undefined') return '';

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const parts = str.split(',').map(p => p.trim()).filter(Boolean);
  if (parts.length === 0) return '';

  let usersList = [];
  let tecsList = [];
  try {
    usersList = (typeof usuarios !== 'undefined' && Array.isArray(usuarios))
      ? usuarios
      : ((typeof window !== 'undefined' && Array.isArray(window.usuarios))
        ? window.usuarios
        : ((typeof safeGetJSON === 'function') ? safeGetJSON('sapi_usuarios', []) : JSON.parse(localStorage.getItem('sapi_usuarios') || '[]')));
  } catch (e) {}
  try {
    tecsList = (typeof tecnicos !== 'undefined' && Array.isArray(tecnicos))
      ? tecnicos
      : ((typeof window !== 'undefined' && Array.isArray(window.tecnicos))
        ? window.tecnicos
        : ((typeof safeGetJSON === 'function') ? safeGetJSON('sapi_tecnicos', []) : JSON.parse(localStorage.getItem('sapi_tecnicos') || '[]')));
  } catch (e) {}

  const resolveToken = (tok) => {
    if (!tok || tok === '—' || tok === 'null') return '';
    if (uuidRe.test(tok)) {
      const u = usersList.find(x => x && (x.id === tok || x.user_id === tok));
      if (u && (u.nombre || u.name)) return String(u.nombre || u.name).trim();
      const tc = tecsList.find(x => x && (x.id === tok || x.user_id === tok));
      if (tc && (tc.nombre || tc.name)) return String(tc.nombre || tc.name).trim();
      return '';
    }
    return tok;
  };

  for (const p of parts) {
    const resolved = resolveToken(p);
    if (resolved) return resolved;
  }
  return '';
};

// Obtiene el nombre del usuario que realizó la última modificación del ticket con fallbacks inteligentes
window.getTicketModificadoPor = function(t) {
  if (!t || typeof t !== 'object') return '—';
  const clean = (v) => (typeof window.sanitizarUsuarioUnico === 'function' ? window.sanitizarUsuarioUnico(v) : String(v || '').trim());

  const m1 = clean(t.modificadoPor);
  if (m1) return m1;
  const m2 = clean(t.modificado_por);
  if (m2) return m2;
  const m3 = clean(t.ultimoModificadoPor);
  if (m3) return m3;
  
  // Si tiene comentarios internos recientes, tomar el autor del último comentario
  if (Array.isArray(t.comentariosInternos) && t.comentariosInternos.length > 0) {
    const last = t.comentariosInternos[t.comentariosInternos.length - 1];
    if (last && (last.usuario || last.autor)) {
      const cLast = clean(last.usuario || last.autor);
      if (cLast) return cLast;
    }
  }
  
  // Si tiene comentarios de clientes recientes, tomar el autor del último comentario
  if (Array.isArray(t.comentariosClientes) && t.comentariosClientes.length > 0) {
    const last = t.comentariosClientes[t.comentariosClientes.length - 1];
    if (last && (last.usuario || last.autor || last.cliente)) {
      const cLast = clean(last.usuario || last.autor || last.cliente);
      if (cLast) return cLast;
    }
  }
  
  return clean(t.creadoPor || t.creado_por) || clean(t.solicitante) || clean(t.usuario) || '—';
};

// Resuelve el creador original de un ticket con máxima fidelidad y fallbacks relacionales
window.resolverCreadorTicket = function(t) {
  if (!t || typeof t !== 'object') return '';
  const clean = (v) => (typeof window.sanitizarUsuarioUnico === 'function' ? window.sanitizarUsuarioUnico(v) : String(v || '').trim());

  // 1. Directo de creadoPor o creado_por (sanitizado: sin UUIDs ni listas de múltiples técnicos)
  const dir1 = clean(t.creadoPor);
  if (dir1) return dir1;
  const dir2 = clean(t.creado_por);
  if (dir2) return dir2;

  // 2. Si proviene o está asociado a una Orden de Servicio
  try {
    const ordenesList = (typeof ordenes !== 'undefined' && Array.isArray(ordenes))
      ? ordenes
      : ((typeof safeGetJSON === 'function') ? safeGetJSON('sapi_ordenes', []) : JSON.parse(localStorage.getItem('sapi_ordenes') || '[]'));

    if (Array.isArray(ordenesList) && ordenesList.length > 0) {
      const matchOrden = ordenesList.find(o => {
        if (!o) return false;
        if (t.folio && (o.id === t.folio || o.folio === t.folio)) return true;
        if (t.asunto && o.folio && t.asunto.includes(o.folio)) return true;
        if (t.descripcion && o.folio && t.descripcion.includes(o.folio)) return true;
        if (o.soporte && (o.soporte === t.id || o.soporte === t.folio)) return true;
        return false;
      });

      if (matchOrden) {
        const ordCreador = clean(matchOrden.creadoPor || matchOrden.creado_por);
        if (ordCreador) return ordCreador;
        const ordTecnico = clean(matchOrden.tecnico);
        if (ordTecnico) return ordTecnico;
      }
    }
  } catch (e) {}

  // 3. Revisar primer comentario interno cronológico (quien registró la primera acción)
  try {
    const coms = t.comentariosInternos || t.comentarios_internos || [];
    if (Array.isArray(coms) && coms.length > 0) {
      const first = coms[0];
      if (first && (first.usuario || first.autor)) {
        const autorCom = clean(first.usuario || first.autor);
        if (autorCom && autorCom !== 'Sistema' && autorCom !== 'Usuario') {
          return autorCom;
        }
      }
    }
  } catch (e) {}

  // 4. Si el solicitante coincide con un usuario interno de la empresa (staff/técnico/admin)
  try {
    const usersList = (typeof usuarios !== 'undefined' && Array.isArray(usuarios))
      ? usuarios
      : ((typeof safeGetJSON === 'function') ? safeGetJSON('sapi_usuarios', []) : JSON.parse(localStorage.getItem('sapi_usuarios') || '[]'));

    if (t.solicitante && String(t.solicitante).trim()) {
      const solNorm = String(t.solicitante).trim().toLowerCase();
      const matchUser = usersList.find(u => u && u.nombre && u.nombre.toLowerCase().trim() === solNorm);
      if (matchUser && matchUser.nombre) return matchUser.nombre;
    }
  } catch (e) {}

  // 5. Fallback a modificadoPor si no tiene modificaciones posteriores
  const modClean = clean(t.modificadoPor || t.modificado_por);
  if (modClean && modClean !== 'Usuario') {
    const fc = t.fechaCreacion || t.fecha_creacion || t.fecha;
    const fm = t.fechaModificacion || t.fecha_modificacion;
    if (!fm || fc === fm) {
      return modClean;
    }
  }

  return '';
};

// Helper para convertir URLs de imágenes a Base64 Data URI con soporte Supabase Storage, Fetch Blob y Canvas
window.urlToDataUri = async function(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed === '__DELETED__') return null;
  if (trimmed.startsWith('data:image')) return trimmed;

  // Intento 1: Descarga directa mediante Supabase Storage Client (evita restricciones de CORS)
  if (window.supabaseClient && trimmed.includes('/evidencias/')) {
    try {
      const parts = trimmed.split('/evidencias/');
      let filePath = parts[1] || '';
      if (filePath) {
        filePath = decodeURIComponent(filePath.split('?')[0]);
        const { data: blob, error } = await window.supabaseClient.storage.from('evidencias').download(filePath);
        if (!error && blob && blob.size > 0) {
          const dataUri = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
          if (dataUri && dataUri.startsWith('data:image')) return dataUri;
        }
      }
    } catch (err) {
      console.warn('[urlToDataUri] Supabase storage download fallback:', err);
    }
  }

  // Intento 2: Fetch como Blob estándar
  try {
    const res = await fetch(trimmed, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob && blob.size > 0) {
        const dataUri = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
        if (dataUri && dataUri.startsWith('data:image')) return dataUri;
      }
    }
  } catch (err) {
    console.warn('[urlToDataUri] Fetch blob fallback:', err);
  }

  // Intento 3: Fetch con cache-busting
  if (trimmed.startsWith('http')) {
    try {
      const cbUrl = trimmed.includes('?') ? `${trimmed}&_t=${Date.now()}` : `${trimmed}?_t=${Date.now()}`;
      const res = await fetch(cbUrl, { mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0) {
          const dataUri = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
          if (dataUri && dataUri.startsWith('data:image')) return dataUri;
        }
      }
    } catch (err) {
      console.warn('[urlToDataUri] Fetch cb fallback:', err);
    }
  }

  // Intento 4: Elemento Image con crossOrigin y Canvas
  try {
    const dataUri = await new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width || 300;
          canvas.height = img.naturalHeight || img.height || 200;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/jpeg', 0.95));
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = reject;
      img.src = trimmed;
    });
    if (dataUri && dataUri.startsWith('data:image')) return dataUri;
  } catch (err) {
    console.warn('[urlToDataUri] Canvas conversion fallback:', err);
  }

  return trimmed;
};

// Escape HTML special characters
window.escapeHTML = function(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

// Helper para calcular días transcurridos
window.calcularDiasJunta = function(fechaStr) {
  if (!fechaStr) return 0;
  try {
    const d = new Date(fechaStr);
    if (isNaN(d.getTime())) return 0;
    const diffMs = new Date() - d;
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  } catch(e) {
    return 0;
  }
};

window.formatearTiempoRelativoJunta = function(dias, fechaStr) {
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Ayer (1 día)';
  if (dias < 7) return `Hace ${dias} días`;
  if (dias < 14) return `Hace ${dias} días (1 sem)`;
  if (dias < 30) return `Hace ${dias} días (${Math.floor(dias/7)} sem)`;
  return `Hace ${dias} días (${Math.floor(dias/30)} meses)`;
};

window.normalizarTextoJunta = function(str) {
  return String(str || '')
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
};

window.unificarNombreUsuario = function(rawNombre) {
  if (!rawNombre) return 'Sin Asignar';
  const trimmedRaw = String(rawNombre).trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmedRaw);

  // 0. Si es un UUID o ID, resolverlo inmediatamente
  if (isUuid || (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function')) {
    let resolved = null;
    if (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function') {
      resolved = window.resolveTecnicoNombre(trimmedRaw);
    } else if (typeof resolveTecnicoNombre === 'function') {
      resolved = resolveTecnicoNombre(trimmedRaw);
    }
    if (resolved && resolved !== trimmedRaw) return String(resolved).trim();
  }

  let allUsers = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : (typeof window !== 'undefined' && Array.isArray(window.usuarios) ? window.usuarios : []);
  if (!allUsers.length && typeof localStorage !== 'undefined') {
    try {
      allUsers = JSON.parse(localStorage.getItem('eurorep_usuarios') || localStorage.getItem('sapi_usuarios') || '[]');
    } catch(e) {}
  }
  const idMatch = allUsers.find(u => u && (u.id === trimmedRaw || u.user_id === trimmedRaw));
  if (idMatch && idMatch.nombre) return idMatch.nombre.trim();

  let allTecs = (typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) ? tecnicosDb : (typeof window !== 'undefined' && Array.isArray(window.tecnicosDb) ? window.tecnicosDb : []);
  const tecIdMatch = allTecs.find(t => t && (t.id === trimmedRaw || t.user_id === trimmedRaw));
  if (tecIdMatch && tecIdMatch.nombre) return tecIdMatch.nombre.trim();

  const norm = String(rawNombre)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  if (!norm || norm === 'sin asignar' || norm === 'por definir' || norm === '-' || norm === 'sin_asignar') {
    return 'Sin Asignar';
  }

  // 1. Buscar coincidencia en array de usuarios
  if (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) {
    const userMatch = usuarios.find(u => u && u.nombre && String(u.nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() === norm);
    if (userMatch && userMatch.nombre) return userMatch.nombre.trim();

    const normWords = norm.split(/\s+/).filter(w => w.length > 2);
    if (normWords.length >= 2) {
      const fuzzyUser = usuarios.find(u => {
        if (!u || !u.nombre) return false;
        const uNormWords = String(u.nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().split(/\s+/).filter(w => w.length > 2);
        const matches = normWords.filter(w => uNormWords.includes(w));
        return matches.length >= 2;
      });
      if (fuzzyUser && fuzzyUser.nombre) return fuzzyUser.nombre.trim();
    }
  }

  // 2. Buscar coincidencia en array de tecnicosDb
  if (typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) {
    const tecMatch = tecnicosDb.find(t => t && t.nombre && String(t.nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() === norm);
    if (tecMatch && tecMatch.nombre) return tecMatch.nombre.trim();

    const normWords = norm.split(/\s+/).filter(w => w.length > 2);
    if (normWords.length >= 2) {
      const fuzzyTec = tecnicosDb.find(t => {
        if (!t || !t.nombre) return false;
        const tNormWords = String(t.nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().split(/\s+/).filter(w => w.length > 2);
        const matches = normWords.filter(w => tNormWords.includes(w));
        return matches.length >= 2;
      });
      if (fuzzyTec && fuzzyTec.nombre) return fuzzyTec.nombre.trim();
    }
  }

  return String(rawNombre).trim();
};

window.PAQUETERIAS_CONOCIDAS = [
  'dhl', 'fedex', 'estafeta', 'paquetexpress', 'redpack', 'castores', 'tres guerras', 'tresguerras', 'ups', 'paqueteria', 'por definir'
];

window.esNombrePaqueteria = function(nombre) {
  if (!nombre) return false;
  const n = String(typeof nombre === 'object' ? (nombre.nombre || nombre.name || '') : nombre).toLowerCase().trim();
  if (!n) return false;
  return window.PAQUETERIAS_CONOCIDAS.some(p => n === p || n.startsWith(p + ' ') || n.startsWith(p + ' express'));
};

window.esResponsableExcluidoOperativo = function(nombre) {
  if (!nombre) return false;
  const str = typeof nombre === 'object' ? (nombre.nombre || nombre.name || nombre.usuario || '') : String(nombre);
  const n = window.normalizarTextoJunta(str);
  if (!n) return false;
  if (n === 'pablo besoy' || n === 'pablo besoy trigueros' || n === 'besoy') {
    return true;
  }
  if (window.esNombrePaqueteria(str)) return true;
  if (typeof isTestUser === 'function' && isTestUser({ nombre: str })) return true;
  return false;
};

window.obtenerInfoRolUsuario = function(nombre) {
  if (!nombre) return { rol: 'sin_asignar', label: 'Sin Asignar', color: '#ef4444', icon: 'user-x' };
  const rawStr = String(nombre).trim();
  const nombreLimpio = (typeof window.unificarNombreUsuario === 'function') ? window.unificarNombreUsuario(rawStr) : rawStr;
  
  const norm = window.normalizarTextoJunta(nombreLimpio);
  if (norm === 'sin asignar' || norm === 'por definir' || norm === '-' || norm === '' || norm === 'sin_asignar' || window.esNombrePaqueteria(nombreLimpio)) {
    return { rol: 'sin_asignar', label: 'Sin Asignar', color: '#ef4444', icon: 'user-x' };
  }

  if (norm === 'pablo besoy' || norm === 'pablo besoy trigueros' || norm === 'besoy') {
    return { rol: 'superadmin', label: 'Super Admin', color: '#E8820C', icon: 'shield-alert' };
  }

  if (norm.includes('almacen') || norm.includes('compras') || norm.includes('logistica')) {
    return { rol: 'almacen', label: 'Almacén y Compras', color: '#0284c7', icon: 'package' };
  }

  let user = null;
  if (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) {
    user = usuarios.find(u => u && ((u.nombre && window.normalizarTextoJunta(u.nombre) === norm) || u.id === rawStr || u.user_id === rawStr));
    if (!user) {
      const normWords = norm.split(/\s+/).filter(w => w.length > 2);
      if (normWords.length > 0) {
        user = usuarios.find(u => {
          if (!u || !u.nombre) return false;
          const uNormWords = window.normalizarTextoJunta(u.nombre).split(/\s+/).filter(w => w.length > 2);
          const matches = normWords.filter(w => uNormWords.includes(w));
          return matches.length >= 2 || (normWords.length === 1 && matches.length === 1);
        });
      }
    }
  }

  if (user && user.rol) {
    const rolKey = String(user.rol).toLowerCase();
    let label = 'Técnico';
    let color = '#10b981';
    let icon = 'wrench';

    if (rolKey === 'superadmin') {
      label = 'Super Admin';
      color = '#E8820C';
      icon = 'shield-alert';
    } else if (rolKey === 'admin') {
      label = 'Administrador';
      color = '#4f8ef7';
      icon = 'shield';
    } else if (rolKey === 'supervisor') {
      label = 'Supervisor';
      color = '#ca8a04';
      icon = 'user-check';
    } else if (rolKey === 'tecnico') {
      label = 'Técnico';
      color = '#10b981';
      icon = 'wrench';
    } else if (rolKey === 'empresa') {
      label = 'Cliente';
      color = '#8b5cf6';
      icon = 'building';
    } else if (rolKey === 'consulta') {
      label = 'Solo Consulta';
      color = '#64748b';
      icon = 'eye';
    } else {
      const conf = (typeof ROLES !== 'undefined' && ROLES[rolKey]) ? ROLES[rolKey] : null;
      label = conf ? conf.label : (rolKey.charAt(0).toUpperCase() + rolKey.slice(1));
      color = conf ? conf.color : '#10b981';
    }

    return { rol: rolKey, label, color, icon };
  }

  if (typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) {
    let isTec = tecnicosDb.some(t => t && ((t.nombre && (
      window.normalizarTextoJunta(t.nombre) === norm || 
      window.normalizarTextoJunta(t.nombre).includes(norm) || 
      norm.includes(window.normalizarTextoJunta(t.nombre)) ||
      (typeof formatNombreCorto === 'function' && window.normalizarTextoJunta(formatNombreCorto(t.nombre)) === norm)
    )) || t.id === rawStr || t.user_id === rawStr));
    if (!isTec) {
      const normWords = norm.split(/\s+/).filter(w => w.length > 2);
      if (normWords.length > 0) {
        isTec = tecnicosDb.some(t => {
          if (!t || !t.nombre) return false;
          const tNormWords = window.normalizarTextoJunta(t.nombre).split(/\s+/).filter(w => w.length > 2);
          const matches = normWords.filter(w => tNormWords.includes(w));
          return matches.length >= 2 || (normWords.length === 1 && matches.length === 1);
        });
      }
    }
    if (isTec) {
      return { rol: 'tecnico', label: 'Técnico', color: '#10b981', icon: 'wrench' };
    }
  }

  return { rol: 'tecnico', label: 'Técnico', color: '#10b981', icon: 'wrench' };
};

window.extraerListaResponsables = function(raw) {
  if (!raw) return ['Sin Asignar'];
  const rawStr = String(raw).trim();
  if (!rawStr || rawStr === '-' || rawStr.toLowerCase() === 'sin asignar' || rawStr.toLowerCase() === 'sin_asignar') {
    return ['Sin Asignar'];
  }
  const parts = rawStr.split(/[,;/]+/).map(s => s.trim()).filter(Boolean);
  const resolvedParts = parts.map(p => (typeof window.unificarNombreUsuario === 'function' ? window.unificarNombreUsuario(p) : p));
  const validParts = resolvedParts.filter(s => s !== '-' && s.toLowerCase() !== 'sin asignar' && s.toLowerCase() !== 'sin_asignar' && !window.esNombrePaqueteria(s) && !window.esResponsableExcluidoOperativo(s));
  return validParts.length > 0 ? Array.from(new Set(validParts)) : ['Sin Asignar'];
};

window.esSupervisorOAdmin = function(nombre) {
  if (!nombre) return false;
  const isPaq = (typeof window.esNombrePaqueteria === 'function') ? window.esNombrePaqueteria(nombre) : false;
  const isExcl = (typeof window.esResponsableExcluidoOperativo === 'function') ? window.esResponsableExcluidoOperativo(nombre) : false;
  if (isPaq || isExcl) return false;

  const norm = (typeof window.normalizarTextoJunta === 'function') ? window.normalizarTextoJunta(nombre) : String(nombre || '').toLowerCase().trim();
  if (!norm || norm === 'sin asignar' || norm === 'por definir' || norm === '-' || norm === 'sin_asignar' || norm.includes('almacen') || norm.includes('compras') || norm.includes('logistica')) {
    return false;
  }

  const info = (typeof window.obtenerInfoRolUsuario === 'function') ? window.obtenerInfoRolUsuario(nombre) : null;
  if (info && (info.rol === 'supervisor' || info.rol === 'admin' || info.rol === 'superadmin')) {
    return true;
  }

  if (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) {
    const user = usuarios.find(u => u && u.nombre && (
      (typeof window.normalizarTextoJunta === 'function' ? window.normalizarTextoJunta(u.nombre) : String(u.nombre).toLowerCase().trim()) === norm
    ));
    if (user && user.rol && ['supervisor', 'admin', 'superadmin'].includes(String(user.rol).toLowerCase())) {
      return true;
    }
  }

  return false;
};

window.esTecnicoCampo = function(nombre) {
  if (!nombre) return false;
  if (window.esSupervisorOAdmin && window.esSupervisorOAdmin(nombre)) return false;

  const isPaq = (typeof window.esNombrePaqueteria === 'function') ? window.esNombrePaqueteria(nombre) : false;
  const isExcl = (typeof window.esResponsableExcluidoOperativo === 'function') ? window.esResponsableExcluidoOperativo(nombre) : false;
  if (isPaq || isExcl) return false;

  const norm = (typeof window.normalizarTextoJunta === 'function') ? window.normalizarTextoJunta(nombre) : String(nombre || '').toLowerCase().trim();
  if (!norm || norm === 'sin asignar' || norm === 'por definir' || norm === '-' || norm === 'sin_asignar' || norm.includes('almacen') || norm.includes('compras') || norm.includes('logistica')) {
    return false;
  }

  const info = (typeof window.obtenerInfoRolUsuario === 'function') ? window.obtenerInfoRolUsuario(nombre) : null;
  if (info && info.rol === 'tecnico') {
    return true;
  }

  if (typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) {
    if (tecnicosDb.some(t => t && t.nombre && (
      (typeof window.normalizarTextoJunta === 'function' ? window.normalizarTextoJunta(t.nombre) : String(t.nombre).toLowerCase().trim()) === norm
    ))) {
      return true;
    }
  }

  return true;
};

window._unificarNombreUsuarioBase = window.unificarNombreUsuario;
window._obtenerInfoRolUsuarioBase = window.obtenerInfoRolUsuario;
window._extraerListaResponsablesBase = window.extraerListaResponsables;
window._esSupervisorOAdminBase = window.esSupervisorOAdmin;
window._esTecnicoCampoBase = window.esTecnicoCampo;

const _loadedScripts = new Set();
window.loadScriptOnDemand = function(src) {
  if (typeof document === 'undefined') return Promise.resolve();
  if (_loadedScripts.has(src)) return Promise.resolve();
  return new Promise(function(resolve, reject) {
    var existing = document.querySelector('script[src="' + src + '"]');
    if (existing) {
      _loadedScripts.add(src);
      return resolve();
    }
    var s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = function() {
      _loadedScripts.add(src);
      resolve();
    };
    s.onerror = function(err) { reject(err); };
    document.body.appendChild(s);
  });
};

window.solicitarBackgroundSync = async function(tag) {
  tag = tag || 'sapi-background-sync';
  if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'SyncManager' in window) {
    try {
      var reg = await navigator.serviceWorker.ready;
      if (reg.sync && typeof reg.sync.register === 'function') {
        await reg.sync.register(tag);
        console.log('[Offline Sync] Tarea en segundo plano registrada:', tag);
        return true;
      }
    } catch (err) {
      console.warn('[Offline Sync] Error al registrar Background Sync:', err);
    }
  }
  return false;
};

window.registrarListenerBackgroundSync = function(callback) {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    var handler = function(event) {
      if (event.data && event.data.type === 'BACKGROUND_SYNC_TRIGGERED') {
        if (typeof callback === 'function') {
          callback(event.data);
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return function() {
      navigator.serviceWorker.removeEventListener('message', handler);
    };
  }
  return function() {};
};

window.verificarConexionRed = async function(timeoutMs) {
  timeoutMs = timeoutMs || 3000;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (typeof fetch === 'undefined') {
    return true;
  }
  try {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timeoutId = controller ? setTimeout(function() { controller.abort(); }, timeoutMs) : null;
    var options = { method: 'HEAD', cache: 'no-store' };
    if (controller) options.signal = controller.signal;
    
    var res = await fetch('/sw.js?ping=' + Date.now(), options);
    if (timeoutId) clearTimeout(timeoutId);
    return res.ok || res.status === 304;
  } catch (err) {
    return typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : false;
  }
};

window.obtenerEstadoOffline = function() {
  var isOnline = (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') ? navigator.onLine : true;
  var queueCount = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      var q = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
      queueCount = Array.isArray(q) ? q.length : 0;
    } catch (e) {}
  }
  var bgSyncSupported = typeof window !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'SyncManager' in window;
  return {
    online: isOnline,
    queueCount: queueCount,
    backgroundSyncSupported: Boolean(bgSyncSupported)
  };
};

window.debounce = function(fn, delay) {
  if (typeof delay === 'undefined') delay = 250;
  var timer = null;
  return function() {
    var context = this;
    var args = arguments;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function() {
      timer = null;
      fn.apply(context, args);
    }, delay);
  };
};

window.debouncedCall = function(key, fn, delay) {
  if (typeof delay === 'undefined') delay = 250;
  var globalObj = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
  if (!globalObj) {
    fn();
    return;
  }
  if (!globalObj._debouncedCallTimers) {
    globalObj._debouncedCallTimers = new Map();
  }
  if (globalObj._debouncedCallTimers.has(key)) {
    clearTimeout(globalObj._debouncedCallTimers.get(key));
  }
  var timer = setTimeout(function() {
    globalObj._debouncedCallTimers.delete(key);
    fn();
  }, delay);
  globalObj._debouncedCallTimers.set(key, timer);
};

window.compressImageFile = function(file, options) {
  if (!options) options = {};
  var maxWidth = options.maxWidth || 1600;
  var maxHeight = options.maxHeight || 1600;
  var quality = typeof options.quality === 'number' ? options.quality : 0.82;
  var mimeType = options.mimeType || 'image/jpeg';

  if (typeof FileReader === 'undefined') {
    return Promise.resolve('');
  }

  var isImage = file && file.type && file.type.indexOf('image/') === 0 && file.type.indexOf('svg') === -1;
  if (!isImage || typeof Image === 'undefined' || typeof document === 'undefined') {
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function() { resolve(reader.result); };
      reader.onerror = function(err) { reject(err); };
      reader.readAsDataURL(file);
    });
  }

  return new Promise(function(resolve, reject) {
    var reader = new FileReader();
    reader.onerror = function(err) { reject(err); };
    reader.onload = function(e) {
      var img = new Image();
      img.onerror = function() {
        resolve(e.target.result);
      };
      img.onload = function() {
        try {
          var width = img.width || 1;
          var height = img.height || 1;

          if (width > maxWidth || height > maxHeight) {
            if (width / maxWidth > height / maxHeight) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            } else {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          var ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(e.target.result);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          var compressedDataUrl = canvas.toDataURL(mimeType, quality);
          if (compressedDataUrl && compressedDataUrl.length > 0) {
            resolve(compressedDataUrl);
          } else {
            resolve(e.target.result);
          }
        } catch (canvasErr) {
          console.warn('[compressImageFile] Fallback a original por error en Canvas:', canvasErr);
          resolve(e.target.result);
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
};

if (typeof window !== 'undefined') {
  window.debouncedRenderRefacciones = window.debounce(function() {
    if (typeof window.renderRefacciones === 'function') window.renderRefacciones();
    else if (typeof renderRefacciones === 'function') renderRefacciones();
  }, 250);

  window.debouncedRenderTickets = window.debounce(function() {
    if (typeof window.renderTickets === 'function') window.renderTickets();
    else if (typeof renderTickets === 'function') renderTickets();
  }, 250);

  window.debouncedRenderOrdenes = window.debounce(function() {
    if (typeof window.renderTabla === 'function') window.renderTabla();
    else if (typeof renderTabla === 'function') renderTabla();
  }, 250);

  window.debouncedFiltrarOrdenes = window.debounce(function(view) {
    if (typeof window.filtrarOrdenes === 'function') window.filtrarOrdenes(view);
    else if (typeof filtrarOrdenes === 'function') filtrarOrdenes(view);
  }, 250);

  window.debouncedRenderMaquinaria = window.debounce(function() {
    if (typeof window.renderMaquinaria === 'function') window.renderMaquinaria();
    else if (typeof renderMaquinaria === 'function') renderMaquinaria();
  }, 250);

  window.debouncedRenderGastos = window.debounce(function() {
    if (typeof window.renderGastos === 'function') window.renderGastos();
    else if (typeof renderGastos === 'function') renderGastos();
  }, 250);

  window.debouncedRenderSitios = window.debounce(function() {
    if (typeof window.renderSitios === 'function') window.renderSitios();
    else if (typeof renderSitios === 'function') renderSitios();
  }, 250);

  window.debouncedRenderLevantamientos = window.debounce(function() {
    if (typeof window.renderLevantamientos === 'function') window.renderLevantamientos();
    else if (typeof renderLevantamientos === 'function') renderLevantamientos();
  }, 250);

  window.debouncedRenderRentas = window.debounce(function() {
    if (typeof window.renderRentas === 'function') window.renderRentas();
  }, 250);

  window.debouncedRenderEnvios = window.debounce(function() {
    if (typeof window.renderEnvios === 'function') window.renderEnvios();
  }, 250);

  window.mergeEvidencias = mergeEvidencias;
}

function mergeEvidencias(target, source, excludedUrls) {
  var excludeSet = new Set(Array.isArray(excludedUrls) ? excludedUrls.map(function(u) { return String(u).trim(); }) : []);
  
  var parseEv = function(ev) {
    if (!ev) return null;
    if (typeof ev === 'string') {
      try { return JSON.parse(ev); } catch (e) { return null; }
    }
    return (typeof ev === 'object') ? ev : null;
  };

  var t = parseEv(target) || {};
  var s = parseEv(source) || {};

  var cleanUrl = function(u) {
    if (!u || typeof u !== 'string') return null;
    var str = u.trim();
    if (!str || str === 'null' || str === 'undefined' || excludeSet.has(str)) return null;
    return str;
  };

  var fotoInicio = cleanUrl(t.fotoInicio) || cleanUrl(s.fotoInicio) || null;
  var fotoFin = cleanUrl(t.fotoFin) || cleanUrl(s.fotoFin) || null;

  var adicionalesSet = new Set();
  var adicionalesList = [];

  var addAdicional = function(url) {
    var cleaned = cleanUrl(url);
    if (cleaned && !adicionalesSet.has(cleaned)) {
      adicionalesSet.add(cleaned);
      adicionalesList.push(cleaned);
    }
  };

  if (Array.isArray(t.adicionales)) t.adicionales.forEach(addAdicional);
  if (Array.isArray(s.adicionales)) s.adicionales.forEach(addAdicional);

  var mergedAdicMeta = Object.assign(
    {},
    (s.metadata && s.metadata.adicionales && typeof s.metadata.adicionales === 'object') ? s.metadata.adicionales : {},
    (t.metadata && t.metadata.adicionales && typeof t.metadata.adicionales === 'object') ? t.metadata.adicionales : {}
  );
  excludeSet.forEach(function(exUrl) {
    if (exUrl && Object.prototype.hasOwnProperty.call(mergedAdicMeta, exUrl)) {
      delete mergedAdicMeta[exUrl];
    }
  });
  var mergedMeta = {};
  var metaInicio = (t.metadata && t.metadata.fotoInicio) || (s.metadata && s.metadata.fotoInicio) || null;
  var metaFin = (t.metadata && t.metadata.fotoFin) || (s.metadata && s.metadata.fotoFin) || null;
  if (fotoInicio && metaInicio) mergedMeta.fotoInicio = metaInicio;
  if (fotoFin && metaFin) mergedMeta.fotoFin = metaFin;
  if (Object.keys(mergedAdicMeta).length > 0) mergedMeta.adicionales = mergedAdicMeta;

  var result = {
    fotoInicio: fotoInicio,
    fotoFin: fotoFin,
    adicionales: adicionalesList
  };
  if (Object.keys(mergedMeta).length > 0) {
    result.metadata = mergedMeta;
  }
  return result;
}
if (typeof window !== 'undefined') window.mergeEvidencias = mergeEvidencias;

function sincronizarAsteriscosCamposObligatorios(container) {
  var root = typeof container === 'string' ? document.getElementById(container) : (container || document);
  if (!root || !root.querySelectorAll) return;
  var requiredInputs = root.querySelectorAll('input[required], select[required], textarea[required]');
  requiredInputs.forEach(function(input) {
    var parent = input.closest('.form-group') || input.parentElement;
    if (!parent) return;
    var label = parent.querySelector('label');
    if (!label) return;
    if (label.querySelector('.required-asterisk')) return;
    if (label.textContent.indexOf('*') !== -1) {
      label.innerHTML = label.innerHTML.replace(/\s*\*\s*/g, ' <span class="required-asterisk">*</span>');
    } else {
      label.insertAdjacentHTML('beforeend', ' <span class="required-asterisk">*</span>');
    }
  });
}
if (typeof window !== 'undefined') window.sincronizarAsteriscosCamposObligatorios = sincronizarAsteriscosCamposObligatorios;

function matchMaquinaHelper(m, name) {
  if (!m || !name) return false;
  var cleanName = String(name).trim();
  if (!cleanName) return false;

  var cleanId = String(m.idInterno || m.id || '').trim();
  var isUUID = cleanId.length > 30 && cleanId.indexOf('-') !== -1;
  var normCleanId = (!isUUID && cleanId) ? cleanId.toUpperCase() : '';

  // 1. Prioridad absoluta: Si name tiene un ID entre corchetes ej: "[FI26032] ...", es la clave definitiva
  var bracketMatch = cleanName.match(/\[([A-Za-z0-9_-]+)\]/);
  if (bracketMatch) {
    var bracketId = bracketMatch[1].toUpperCase().trim();
    if (normCleanId) {
      return normCleanId === bracketId;
    }
  }

  // 2. Si name coincide exactamente con el ID interno
  if (normCleanId && cleanName.toUpperCase() === normCleanId) {
    return true;
  }

  // 3. Comparación completa de nombre formateado
  var MARCAS_RENDER = {
    'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA',
    'MTM':'MTM','MCN':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS',
    'CNF':'CONFORMS','TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER',
    'FIO':'FIORI','EVE':'EVERDIGM','POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL',
    'MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG','HYU':'HYUNDAI EVERDIGM',
    'HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'
  };
  var idDisplay = normCleanId ? '[' + normCleanId + '] ' : '';
  var mFullName = MARCAS_RENDER[(m.marca || '').toUpperCase()] || m.marca || '';
  var mName = (idDisplay + mFullName + ' ' + (m.modelo || '') + ' (SN: ' + (m.serie || '') + ')').trim();

  var normA = cleanName.toUpperCase().replace(/\s+/g, ' ');
  var normB = mName.toUpperCase().replace(/\s+/g, ' ');
  if (normA === normB) return true;

  // 4. Comparación por número de serie exacto dentro de (SN: ...)
  var mSerieNorm = String(m.serie || '').toUpperCase().trim();
  var isGenericSerie = !mSerieNorm || ['SN', 'S/N', 'SIN NUMERO', 'SIN NÚMERO', 'N/A', 'NA', 'PENDIENTE', '—', '-', '0'].indexOf(mSerieNorm) !== -1;

  var snMatch = cleanName.match(/\(SN:\s*([^)]+)\)/i);
  if (snMatch && !isGenericSerie) {
    var extractedSn = snMatch[1].toUpperCase().trim();
    if (extractedSn && extractedSn === mSerieNorm) {
      var mModeloNorm = String(m.modelo || '').toUpperCase().trim();
      if (!mModeloNorm || normA.indexOf(mModeloNorm) !== -1) {
        return true;
      }
    }
  }

  // 5. Si name coincide exactamente con la serie real (no genérica)
  if (!isGenericSerie && cleanName.toUpperCase() === mSerieNorm) {
    return true;
  }

  // 6. Comparación sin corchetes de marca + modelo + serie
  var simpleName = (mFullName + ' ' + (m.modelo || '') + ' (SN: ' + (m.serie || '') + ')').toUpperCase().replace(/\s+/g, ' ').trim();
  if (simpleName && normA === simpleName) return true;

  return false;
}
if (typeof window !== 'undefined') window.matchMaquinaHelper = matchMaquinaHelper;

function resolverMaquinariaCompleta(equipoStr, clienteNombre) {
  if (!equipoStr || typeof equipoStr !== 'string' || !equipoStr.trim() || equipoStr === 'Otra / No registrada' || equipoStr === 'General / No especificada') {
    return { modeloStr: '', serieStr: '', marcaStr: '', ecoStr: '', maquinariaId: null };
  }

  var rawMaqs = (typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb)) ? maquinariaDb : ((typeof window !== 'undefined' && Array.isArray(window.maquinariaDb)) ? window.maquinariaDb : []);
  var rawClis = (typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) ? clientesDb : ((typeof window !== 'undefined' && Array.isArray(window.clientesDb)) ? window.clientesDb : []);

  var eqNames = equipoStr.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
  var modelosArr = [];
  var seriesArr = [];
  var marcasArr = [];
  var ecosArr = [];
  var primerMaqId = null;

  eqNames.forEach(function(eqName) {
    var maq = null;
    var bracketMatch = eqName.match(/\[([A-Za-z0-9_-]+)\]/);
    var bracketId = bracketMatch ? bracketMatch[1].toUpperCase().trim() : '';

    // A) Búsqueda por ID entre corchetes si existe
    if (bracketId) {
      if (clienteNombre) {
        var clientObj = rawClis.find(function(c) { return c && c.nombre && c.nombre.toLowerCase().trim() === String(clienteNombre).toLowerCase().trim(); });
        if (clientObj && Array.isArray(clientObj.maquinas)) {
          maq = clientObj.maquinas.find(function(m) { return String(m.idInterno || m.id || '').toUpperCase().trim() === bracketId; });
        }
      }
      if (!maq) {
        rawClis.forEach(function(c) {
          if (!maq && c && Array.isArray(c.maquinas)) {
            var found = c.maquinas.find(function(m) { return String(m.idInterno || m.id || '').toUpperCase().trim() === bracketId; });
            if (found) maq = found;
          }
        });
      }
      if (!maq && Array.isArray(rawMaqs)) {
        maq = rawMaqs.find(function(m) { return String(m.idInterno || m.id || '').toUpperCase().trim() === bracketId; });
      }
    }

    // B) Búsqueda por matchMaquinaHelper
    if (!maq) {
      if (clienteNombre) {
        var cObj = rawClis.find(function(c) { return c && c.nombre && c.nombre.toLowerCase().trim() === String(clienteNombre).toLowerCase().trim(); });
        if (cObj && Array.isArray(cObj.maquinas)) {
          maq = cObj.maquinas.find(function(m) { return matchMaquinaHelper(m, eqName); });
        }
      }
    }
    if (!maq) {
      rawClis.forEach(function(c) {
        if (!maq && c && Array.isArray(c.maquinas)) {
          var found = c.maquinas.find(function(m) { return matchMaquinaHelper(m, eqName); });
          if (found) maq = found;
        }
      });
    }
    if (!maq && Array.isArray(rawMaqs)) {
      maq = rawMaqs.find(function(m) { return matchMaquinaHelper(m, eqName); });
    }

    if (maq) {
      if (maq.modelo) modelosArr.push(maq.modelo);
      if (maq.serie) seriesArr.push(maq.serie);
      if (maq.marca) marcasArr.push(maq.marca);
      if (maq.no_economico || maq.numeroEconomico) ecosArr.push(maq.no_economico || maq.numeroEconomico);
      if (!primerMaqId) primerMaqId = maq.id || maq.idInterno || bracketId || null;
    } else {
      // C) Descomposición sintáctica de reserva si no se encuentra en la base de datos
      var s = '';
      var left = eqName;
      if (eqName.indexOf('(SN: ') !== -1) {
        var parts = eqName.split('(SN: ');
        s = parts[1].replace(')', '').trim();
        left = parts[0].trim();
      }
      if (left.startsWith('[') && left.indexOf(']') !== -1) {
        var bId = left.substring(1, left.indexOf(']')).trim();
        if (!primerMaqId && bId) primerMaqId = bId;
        left = left.substring(left.indexOf(']') + 1).trim();
      }

      var deducedBrand = '';
      var upperLeft = left.toUpperCase();
      var upperId = (bracketId || primerMaqId || '').toUpperCase();
      if (upperLeft.indexOf('FIORI') !== -1 || upperId.startsWith('FI')) deducedBrand = 'FIORI';
      else if (upperLeft.indexOf('RUBBLE MASTER') !== -1 || upperId.startsWith('RU')) deducedBrand = 'RUBBLE MASTER';
      else if (upperLeft.indexOf('PUTZMEISTER') !== -1 || upperId.startsWith('PT')) deducedBrand = 'PUTZMEISTER';
      else if (upperLeft.indexOf('SCHWING') !== -1 || upperId.startsWith('SC')) deducedBrand = 'SCHWING';
      else if (upperLeft.indexOf('CASAGRANDE') !== -1 || upperId.startsWith('CA')) deducedBrand = 'CASAGRANDE';
      else if (upperLeft.indexOf('EVERDIGM') !== -1 || upperId.startsWith('EV')) deducedBrand = 'EVERDIGM';
      else if (upperLeft.indexOf('CIFA') !== -1 || upperId.startsWith('CI')) deducedBrand = 'CIFA';

      var cleanModel = left;
      if (deducedBrand) {
        var reg = new RegExp('^' + deducedBrand + '\\s*', 'i');
        cleanModel = cleanModel.replace(reg, '').trim();
      }

      if (cleanModel) modelosArr.push(cleanModel);
      if (s) seriesArr.push(s);
      if (deducedBrand) marcasArr.push(deducedBrand);
    }
  });

  return {
    modeloStr: Array.from(new Set(modelosArr)).join(', '),
    serieStr: Array.from(new Set(seriesArr)).join(', '),
    marcaStr: Array.from(new Set(marcasArr)).join(', '),
    ecoStr: Array.from(new Set(ecosArr)).join(', '),
    maquinariaId: primerMaqId
  };
}
if (typeof window !== 'undefined') {
  window.resolverMaquinariaCompleta = resolverMaquinariaCompleta;
  window.matchMaquinaHelper = matchMaquinaHelper;
}
if (typeof globalThis !== 'undefined') {
  globalThis.resolverMaquinariaCompleta = resolverMaquinariaCompleta;
  globalThis.matchMaquinaHelper = matchMaquinaHelper;
}


