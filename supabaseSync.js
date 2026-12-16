// --- Valid foreign key caches to prevent 409 Conflict / foreign_key_violation ---
window._supaValidSitioIds = window._supaValidSitioIds || new Set();
window._supaValidClienteIds = window._supaValidClienteIds || new Set();
window._supaValidMaquinariaIds = window._supaValidMaquinariaIds || new Set();

try {
  const _sInit = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
  if (Array.isArray(_sInit)) _sInit.forEach(s => s && s.id && window._supaValidSitioIds.add(s.id));
  const _cInit = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
  if (Array.isArray(_cInit)) _cInit.forEach(c => c && c.id && window._supaValidClienteIds.add(c.id));
  const _mInit = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
  if (Array.isArray(_mInit)) _mInit.forEach(m => m && m.id && window._supaValidMaquinariaIds.add(m.id));
} catch (e) {}

// --- Cache TTL Helpers for heavy slowly-changing catalogs (Disk IO & Network optimization) ---
const SAPI_CATALOG_TS_KEY = 'sapi_catalog_sync_ts';
window.SAPI_CATALOG_TTL_MS = {
  refacciones: 6 * 60 * 60 * 1000,         // 6 horas (miles de filas)
  sap_catalogs: 2 * 60 * 60 * 1000,        // 2 horas (cotizaciones_sap + pedidos_sap)
  clientes_sitios_maq: 30 * 60 * 1000,     // 30 minutos (clientes, sitios, maquinaria)
  clara: 15 * 60 * 1000                    // 15 minutos (clara_transactions, clara_cards)
};

function _readCatalogSyncTsMap() {
  try {
    if (typeof localStorage === 'undefined') return {};
    return JSON.parse(localStorage.getItem(SAPI_CATALOG_TS_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}

function isCatalogCacheFresh(cacheKey, ttlMs) {
  if (typeof window !== 'undefined' && window._isSyncManualForced) return false;
  const map = _readCatalogSyncTsMap();
  const lastTs = Number(map[cacheKey] || 0);
  if (!lastTs) return false;
  return (Date.now() - lastTs) < ttlMs;
}

function markCatalogCacheFresh(cacheKey) {
  try {
    if (typeof localStorage === 'undefined') return;
    const map = _readCatalogSyncTsMap();
    map[cacheKey] = Date.now();
    localStorage.setItem(SAPI_CATALOG_TS_KEY, JSON.stringify(map));
  } catch (e) {}
}

window.invalidarCacheCatalogos = function(keys = null) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!keys) {
      localStorage.removeItem(SAPI_CATALOG_TS_KEY);
      return;
    }
    const map = _readCatalogSyncTsMap();
    const list = Array.isArray(keys) ? keys : [keys];
    list.forEach(k => delete map[k]);
    localStorage.setItem(SAPI_CATALOG_TS_KEY, JSON.stringify(map));
  } catch (e) {}
};
window.isCatalogCacheFresh = isCatalogCacheFresh;
window.markCatalogCacheFresh = markCatalogCacheFresh;

// --- Global Helper for Paginated Supabase Fetches (Keyset Cursor on `id` + OFFSET fallback) ---
window.fetchTablePaginated = async (tableName, selectQuery = '*', orderColumn = null, orderAscending = false, queryModifier = null, pageLimit = 1000, timeoutMs = 30000) => {
  const sb = window.supabaseClient;
  if (!sb) {
    console.error(`[Sync] Supabase client not initialized when fetching ${tableName}`);
    return [];
  }
  
  // Tablas con campos JSONB pesados o RLS compleja (tickets) se descargan con orden indexado por clave primaria
  if (tableName === 'tickets') {
    if (selectQuery === '*' && pageLimit > 100) pageLimit = 100;
    if (!orderColumn) {
      orderColumn = 'id';
      orderAscending = true;
    }
  }

  // Usar keyset pagination (gt/lt sobre clave primaria `id`) cuando sea seguro para evitar OFFSET costosos en disco
  const selectsId = selectQuery === '*' || /(?:^|[,\s(])id(?:$|[,\s)])/.test(String(selectQuery || ''));
  const canUseKeyset = orderColumn === 'id' && selectsId;

  let allData = [];
  let fetchMore = true;
  let page = 0;
  let lastCursorId = null;

  while (fetchMore) {
    // Timeout protector por página con reintento automático y nueva instancia de query
    let data = null;
    let error = null;
    let usedKeysetThisPage = false;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        let query = sb.from(tableName).select(selectQuery);
        if (queryModifier) {
          query = queryModifier(query);
        }
        if (orderColumn) {
          query = query.order(orderColumn, { ascending: orderAscending });
        }

        const hasKeysetMethods = canUseKeyset &&
          typeof query.limit === 'function' &&
          (orderAscending ? typeof query.gt === 'function' : typeof query.lt === 'function');

        let fetchPromise;
        if (hasKeysetMethods) {
          usedKeysetThisPage = true;
          if (lastCursorId !== null && lastCursorId !== undefined) {
            query = orderAscending ? query.gt('id', lastCursorId) : query.lt('id', lastCursorId);
          }
          fetchPromise = query.limit(pageLimit);
        } else {
          usedKeysetThisPage = false;
          fetchPromise = query.range(page * pageLimit, (page + 1) * pageLimit - 1);
        }

        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error(`Timeout (${timeoutMs/1000}s) en tabla ${tableName}`)), timeoutMs)
        );
        const res = await Promise.race([fetchPromise, timeoutPromise]);
        data = res.data;
        error = res.error;
        if (!error && data) break;
      } catch (err) {
        error = err;
      }
      if (attempt === 0) {
        await new Promise(r => setTimeout(r, 400));
      }
    }

    if (error) {
      if ((tableName === 'sapi_email_logs' || tableName === 'servicios_preventivos' || tableName === 'servicios_no_preventivos') && (
        error.message?.includes('schema cache') ||
        error.message?.includes('Could not find the table') ||
        error.message?.includes('does not exist') ||
        error.message?.includes('404') ||
        error.code === '42P01' ||
        error.code === 'PGRST204'
      )) {
        if (tableName === 'servicios_preventivos') {
          window.__serviciosPreventivosTableMissing = true;
        }
        if (tableName === 'servicios_no_preventivos') {
          window.__serviciosNoPreventivosTableMissing = true;
        }
        console.warn(`[Sync] Tabla '${tableName}' no disponible aún en el backend remoto. Operando offline con datos locales.`);
        return [];
      }
      console.error(`[Sync] Error cargando ${tableName} página ${page}:`, error.message);
      throw error;
    }
    if (data && data.length > 0) {
      allData = allData.concat(data);
      if (data.length < pageLimit) {
        fetchMore = false;
      } else {
        if (usedKeysetThisPage) {
          const nextCursor = data[data.length - 1]?.id;
          if (nextCursor === null || nextCursor === undefined || nextCursor === lastCursorId) {
            fetchMore = false;
          } else {
            lastCursorId = nextCursor;
            page++;
          }
        } else {
          page++;
        }
      }
    } else {
      fetchMore = false;
    }
  }
  return allData;
};

// --- IndexedDB Helper for Refacciones (unlimited offline storage) ---
window.getSapiIndexedDB = function() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const request = indexedDB.open('SapiOfflineDB', 2);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('catalogs')) {
        db.createObjectStore('catalogs', { keyPath: 'id' });
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = () => resolve(null);
  });
};

window.saveCatalogOffline = async function(catalogKey, dataArray) {
  try {
    const db = await window.getSapiIndexedDB();
    if (db) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('catalogs', 'readwrite');
        const store = tx.objectStore('catalogs');
        const req = store.put({ id: catalogKey, data: dataArray });
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      console.log(`[IndexedDB] Catálogo ${catalogKey} guardado con éxito.`);
      if (typeof window !== 'undefined') {
        if (typeof window.localStorageCache === 'undefined') {
          window.localStorageCache = {};
        }
        window.localStorageCache[catalogKey] = typeof dataArray === 'string' ? dataArray : JSON.stringify(dataArray);
      }
      return;
    }
  } catch (err) {
    console.error(`[IndexedDB] Fallo al guardar catálogo ${catalogKey} en IndexedDB:`, err);
  }
  // Fallback
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(catalogKey, typeof dataArray === 'string' ? dataArray : JSON.stringify(dataArray));
    }
  } catch (err) {
    console.error(`[LocalStorage] Fallo crítico al guardar catálogo ${catalogKey}:`, err);
  }
};

window.loadCatalogOffline = async function(catalogKey, defaultValue = []) {
  if (typeof window !== 'undefined' && window.localStorageCache && window.localStorageCache[catalogKey]) {
    try {
      const cached = window.localStorageCache[catalogKey];
      return typeof cached === 'string' ? JSON.parse(cached) : cached;
    } catch (e) {}
  }
  try {
    const db = await window.getSapiIndexedDB();
    if (db) {
      const result = await new Promise((resolve) => {
        const tx = db.transaction('catalogs', 'readonly');
        const store = tx.objectStore('catalogs');
        const req = store.get(catalogKey);
        req.onsuccess = () => resolve(req.result ? req.result.data : null);
        req.onerror = () => resolve(null);
      });
      if (result) {
        const parsed = typeof result === 'string' ? JSON.parse(result) : result;
        if (typeof window !== 'undefined') {
          if (!window.localStorageCache) window.localStorageCache = {};
          window.localStorageCache[catalogKey] = typeof result === 'string' ? result : JSON.stringify(result);
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error(`[IndexedDB] Fallo al leer catálogo ${catalogKey}:`, err);
  }
  // Fallback
  try {
    if (typeof localStorage !== 'undefined') {
      const local = localStorage.getItem(catalogKey);
      return local ? JSON.parse(local) : defaultValue;
    }
  } catch (e) {}
  return defaultValue;
};

window.saveRefaccionesLocal = async function(refaccionesArray) {
  return window.saveCatalogOffline('sapi_refacciones_db', refaccionesArray);
};

window.loadRefaccionesLocal = async function() {
  return window.loadCatalogOffline('sapi_refacciones_db', []);
};

window.descargarRefaccionesSupabase = async function(options = {}) {
  const sb = window.supabaseClient;
  const force = Boolean(options && options.force) || Boolean(window._isSyncManualForced);
  if (!force && isCatalogCacheFresh('refacciones', window.SAPI_CATALOG_TTL_MS.refacciones)) {
    try {
      const cached = (Array.isArray(window.refaccionesDb) && window.refaccionesDb.length > 0)
        ? window.refaccionesDb
        : (typeof window.loadRefaccionesLocal === 'function' ? await window.loadRefaccionesLocal() : []);
      if (Array.isArray(cached) && cached.length > 0) {
        window.refaccionesDb = cached;
        if (typeof refaccionesDb !== 'undefined') refaccionesDb = cached;
        console.log(`[Sync] Catálogo de refacciones cargado desde caché local TTL (${cached.length} registros).`);
        return cached;
      }
    } catch (eCache) {}
  }
  if (!sb) return [];
  try {
    let allRefacciones = [];
    if (typeof window.fetchTablePaginated === 'function') {
      allRefacciones = await window.fetchTablePaginated('refacciones', '*', 'id', true);
    } else {
      let fetchMore = true;
      let page = 0;
      while (fetchMore) {
        const { data: chunk, error } = await sb.from('refacciones').select('*').order('id', { ascending: true }).range(page * 1000, (page + 1) * 1000 - 1);
        if (!error && chunk && chunk.length > 0) {
          allRefacciones = allRefacciones.concat(chunk);
          if (chunk.length < 1000) fetchMore = false;
          else page++;
        } else {
          fetchMore = false;
        }
      }
    }
    if (allRefacciones && allRefacciones.length > 0) {
      const mapped = allRefacciones.map(r => ({
        id: r.id, codigo: r.codigo, descripcion: r.descripcion, precio: r.precio, moneda: r.moneda, stock: r.stock, 
        marca: r.marca || r.custom_data?.marca || 'N/A', marcaCodigo: r.custom_data?.marcaCodigo || r.marca || r.custom_data?.marca || '', 
        grupo: r.grupo || r.custom_data?.grupo || '', origen: r.origen || r.custom_data?.origen || 'N/A', nombre: r.custom_data?.nombre || r.descripcion,
        ItmsGrpCod: r.itms_grp_cod || r.custom_data?.ItmsGrpCod || r.custom_data?.grupoCode || null
      }));
      window.refaccionesDb = mapped;
      if (typeof refaccionesDb !== 'undefined') {
        refaccionesDb = mapped;
      }
      if (typeof window.saveRefaccionesLocal === 'function') {
        await window.saveRefaccionesLocal(mapped);
      }
      markCatalogCacheFresh('refacciones');
      console.log(`[Sync] Catálogo completo de refacciones descargado y almacenado (${mapped.length} registros).`);
      return mapped;
    }
  } catch (err) {
    console.error('[Sync] Error al descargar catálogo de refacciones:', err);
  }
  return [];
};

// Helpers de serialización de refacciones en el campo 'notas' del ticket
window.extraerRefaccionesDeNotas = function(notasStr) {
  const str = notasStr || '';
  const separator = '=== REFACCIONES ===';
  const idx = str.indexOf(separator);
  if (idx > -1) {
    const notasLimpias = str.substring(0, idx).trim();
    const refaccionesJSON = str.substring(idx + separator.length).trim();
    try {
      const refacciones = JSON.parse(refaccionesJSON);
      return { notasLimpias, refacciones: Array.isArray(refacciones) ? refacciones : [] };
    } catch (e) {
      console.warn("Error parsing refacciones JSON from notes:", e);
      return { notasLimpias: str, refacciones: [] };
    }
  }
  return { notasLimpias: str, refacciones: [] };
};

window.inyectarRefaccionesEnNotas = function(rawOrCleanNotasStr, refacciones) {
  const extracted = window.extraerRefaccionesDeNotas(rawOrCleanNotasStr);
  const clean = (extracted.notasLimpias || '').trim();
  if (!refacciones || refacciones.length === 0) return clean;
  return `${clean}\n\n=== REFACCIONES ===\n${JSON.stringify(refacciones)}`;
};

// Helpers de serialización de cotizaciones en el campo 'notas' del ticket
window.extraerCotizacionesDeNotas = function(notasStr) {
  const str = notasStr || '';
  const separator = '=== COTIZACIONES ===';
  const idx = str.indexOf(separator);
  if (idx > -1) {
    const notasLimpias = str.substring(0, idx).trim();
    const cotizacionesJSON = str.substring(idx + separator.length).trim();
    try {
      const cotizaciones = JSON.parse(cotizacionesJSON);
      return { notasLimpias, cotizaciones: Array.isArray(cotizaciones) ? cotizaciones : [] };
    } catch (e) {
      console.warn("Error parsing cotizaciones JSON from notes:", e);
      return { notasLimpias: str, cotizaciones: [] };
    }
  }
  return { notasLimpias: str, cotizaciones: [] };
};

window.inyectarCotizacionesEnNotas = function(rawOrCleanNotasStr, cotizaciones) {
  const extracted = window.extraerCotizacionesDeNotas(rawOrCleanNotasStr);
  const clean = (extracted.notasLimpias || '').trim();
  if (!cotizaciones || cotizaciones.length === 0) return clean;
  // Nunca almacenar blobs Base64 de PDFs dentro de las notas de texto
  const sanitized = cotizaciones.map(c => {
    if (!c || typeof c !== 'object') return c;
    const { pdf, ...rest } = c;
    return { ...rest, tienePdf: !!pdf };
  });
  return `${clean}\n\n=== COTIZACIONES ===\n${JSON.stringify(sanitized)}`;
};

// Helpers de serialización de cotización interna en el campo 'notas' del ticket
window.extraerCotizacionInternaDeNotas = function(notasStr) {
  const str = notasStr || '';
  const separator = '=== COTIZACION_INTERNA ===';
  const idx = str.indexOf(separator);
  if (idx > -1) {
    const notasLimpias = str.substring(0, idx).trim();
    const cotizacionJSON = str.substring(idx + separator.length).trim();
    try {
      const cotizacionInterna = JSON.parse(cotizacionJSON);
      return { notasLimpias, cotizacionInterna: (cotizacionInterna && typeof cotizacionInterna === 'object') ? cotizacionInterna : null };
    } catch (e) {
      console.warn("Error parsing cotizacion interna JSON from notes:", e);
      return { notasLimpias: str, cotizacionInterna: null };
    }
  }
  return { notasLimpias: str, cotizacionInterna: null };
};

window.inyectarCotizacionInternaEnNotas = function(rawOrCleanNotasStr, cotizacionInterna) {
  const extracted = (typeof window.extraerCotizacionInternaDeNotas === 'function')
    ? window.extraerCotizacionInternaDeNotas(rawOrCleanNotasStr)
    : { notasLimpias: rawOrCleanNotasStr };
  const clean = (extracted.notasLimpias || '').trim();
  if (!cotizacionInterna || !cotizacionInterna.items || cotizacionInterna.items.length === 0) return clean;
  return `${clean}\n\n=== COTIZACION_INTERNA ===\n${JSON.stringify(cotizacionInterna)}`;
};

// ============================================================

// Proteger contra errores fatales de parseo de JSON malformados o corruptos en sincronización
if (typeof JSON !== 'undefined' && !JSON.parse.__isSafeWrapper) {
  (function() {
    const originalParse = JSON.parse;
    JSON.parse = function(text, reviver) {
      try {
        return originalParse.call(JSON, text, reviver);
      } catch (err) {
        if (typeof text === 'string') {
          const trimmed = text.trim();
          if (trimmed.startsWith('[')) return [];
          if (trimmed.startsWith('{')) return {};
        }
        return null;
      }
    };
    JSON.parse.__isSafeWrapper = true;
  })();
}

window.isConnectionVerifiedOnline = false;
window._cacheCotizacionesSap = [];
window._cachePedidosSap = [];
(async () => {
  try {
    window._cacheCotizacionesSap = await window.loadCatalogOffline('eurorep_cotizaciones_sap', []);
    window._cachePedidosSap = await window.loadCatalogOffline('eurorep_pedidos_sap', []);
  } catch (e) {}
})();



window.ensureBackdoorUsers = function(users) {
  if (!Array.isArray(users)) users = [];
  
  let activeSessionId = null;
  try {
    const session = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
    activeSessionId = session.userId;
  } catch (e) {}

  if (activeSessionId === 'tecnico_test') {
    const hasTecnicoTest = users.some(u => u.id === 'tecnico_test');
    if (!hasTecnicoTest) {
      users.push({ id: 'tecnico_test', nombre: 'Técnico de Pruebas', rol: 'tecnico', email: 'tecnico@eurorep.mx', pin: 'tecnico', activo: true, locked: true });
    }
  }
  return users;
};

// ─── Helpers de mapeo camelCase <-> snake_case ───────────────

function padCard(val) {
  const digits = String(val || '').replace(/[^0-9]/g, '');
  return digits ? digits.padStart(4, '0').slice(-4) : '';
}

async function syncTicketCotizacionesPdfs(ticketData) {
  if (!ticketData || !Array.isArray(ticketData.cotizacionesAdicionales) || ticketData.cotizacionesAdicionales.length === 0) {
    return false;
  }
  if (typeof window === 'undefined' || typeof window.uploadBase64ToStorage !== 'function') {
    return false;
  }
  let updated = false;
  const safeTid = String(ticketData.id || ticketData.folio || 'ticket').replace(/[^a-zA-Z0-9_-]/g, '_');
  for (let i = 0; i < ticketData.cotizacionesAdicionales.length; i++) {
    const c = ticketData.cotizacionesAdicionales[i];
    if (!c || typeof c !== 'object') continue;
    if (typeof c.pdf === 'string' && c.pdf.startsWith('data:') && !c.pdfUrl) {
      try {
        const safeSap = String(c.sap || `cot_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_');
        const publicUrl = await window.uploadBase64ToStorage(
          c.pdf,
          'evidencias',
          `cotizaciones/${safeTid}/cot_${safeSap}_${i}_${Date.now()}.pdf`
        );
        if (publicUrl) {
          c.pdfUrl = publicUrl;
          c.tienePdf = true;
          updated = true;
        }
      } catch (err) {
        console.warn('[Storage] Error subiendo PDF de cotización individual:', err?.message || err);
      }
    }
  }
  return updated;
}
window.syncTicketCotizacionesPdfs = syncTicketCotizacionesPdfs;

window.ticketToRow = ticketToRow;
function ticketToRow(t) {
  // Encontrar el ID del cliente por su nombre o preservar el nombre directo
  let clienteId = t.cliente || null;
  try {
    const clientes = (typeof clientesDb !== 'undefined' && Array.isArray(clientesDb) && clientesDb.length > 0)
      ? clientesDb
      : ((typeof window !== 'undefined' && Array.isArray(window.clientesDb) && window.clientesDb.length > 0)
          ? window.clientesDb
          : JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]'));
    const tCliNorm = t.cliente ? String(t.cliente).toLowerCase().trim() : '';
    if (tCliNorm) {
      const match = clientes.find(c => 
        (c.id && String(c.id).toLowerCase().trim() === tCliNorm) ||
        (c.idInterno && String(c.idInterno).toLowerCase().trim() === tCliNorm) ||
        (c.rfc && String(c.rfc).toLowerCase().trim() === tCliNorm) ||
        (c.nombre && String(c.nombre).toLowerCase().trim() === tCliNorm) ||
        (c.nombre && (String(c.nombre).toLowerCase().includes(tCliNorm) || tCliNorm.includes(String(c.nombre).toLowerCase())))
      );
      if (match) {
        clienteId = match.id;
        if (window._supaValidClienteIds && !window._supaValidClienteIds.has(match.id)) {
          window._supaValidClienteIds.add(match.id);
        }
      }
    }
  } catch (e) {}

  // Encontrar el ID del sitio por su nombre
  let sitioId = null;
  try {
    const sitios = (typeof sitiosDb !== 'undefined' && Array.isArray(sitiosDb) && sitiosDb.length > 0)
      ? sitiosDb
      : ((typeof window !== 'undefined' && Array.isArray(window.sitiosDb) && window.sitiosDb.length > 0)
          ? window.sitiosDb
          : JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]'));
    const tSitioNorm = (t.sitio || '').trim().toLowerCase();
    const match = sitios.find(s => {
      if (!s) return false;
      const isCliMatch = !clienteId || s.cliente === clienteId || s.cliente === t.cliente || (s.customData?.clienteNombre && t.cliente && s.customData.clienteNombre.toLowerCase() === t.cliente.toLowerCase());
      const sNameNorm = (s.nombre || '').trim().toLowerCase();
      const sDirNorm = (s.direccion || '').trim().toLowerCase();
      const isSitioMatch = s.nombre === t.sitio || s.direccion === t.sitio || s.id === t.sitio || (tSitioNorm && (sNameNorm === tSitioNorm || sDirNorm === tSitioNorm));
      return isCliMatch && isSitioMatch;
    });
    if (match) {
      sitioId = match.id;
    } else if (t.sitio) {
      const existById = sitios.find(s => s.id === t.sitio);
      if (existById) sitioId = existById.id;
    }
    if (sitioId && isValidUUID(sitioId)) {
      if (window._supaValidSitioIds && !window._supaValidSitioIds.has(sitioId)) {
        if (sitios.some(s => s.id === sitioId)) {
          window._supaValidSitioIds.add(sitioId);
        }
      }
    }
    // Validar formato UUID y existencia para evitar violación de FK tickets_sitio_fkey
    if (sitioId && (!isValidUUID(sitioId) || (window._supaValidSitioIds && window._supaValidSitioIds.size > 0 && !window._supaValidSitioIds.has(sitioId)))) {
      sitioId = null;
    }
  } catch (e) {}

  const baseNotas = t.notas || '';
  let finalNotas = baseNotas;
  finalNotas = window.inyectarCotizacionesEnNotas(finalNotas, t.cotizacionesAdicionales || []);
  if (typeof window.inyectarCotizacionInternaEnNotas === 'function') {
    finalNotas = window.inyectarCotizacionInternaEnNotas(finalNotas, t.cotizacionInterna || null);
  }
  finalNotas = window.inyectarRefaccionesEnNotas(finalNotas, t.refaccionesSeleccionadas || []);
  if (typeof finalNotas === 'string' && finalNotas.includes('data:application/pdf;base64')) {
    finalNotas = finalNotas.replace(/data:application\/pdf;base64,[A-Za-z0-9+/=]+/g, '');
  }

  let prefix = '';
  if (t.horometro) prefix += `[H:${t.horometro}]\n`;
  if (t.destinoPiezas) prefix += `[U:${t.destinoPiezas}]\n`;
  if (t.destinoPrecio) prefix += `[Y:${t.destinoPrecio}]\n`;
  if (t.destinoPdfUrl) prefix += `[Z:${t.destinoPdfUrl}]\n`;
  if (t.envioOmitido) prefix += `[N:1]\n`;
  if (t.envios && t.envios.length > 0) {
    prefix += `[S:${JSON.stringify(t.envios)}]\n`;
    const first = t.envios[0] || {};
    if (first.paqueteria) prefix += `[P:${first.paqueteria}]\n`;
    if (first.guiaPedido) prefix += `[G:${first.guiaPedido}]\n`;
    if (first.fechaPedido) prefix += `[D:${first.fechaPedido}]\n`;
    if (first.fechaEntrega) prefix += `[E:${first.fechaEntrega}]\n`;
  } else {
    if (t.guiaPedido) prefix += `[G:${t.guiaPedido}]\n`;
    if (t.paqueteria) prefix += `[P:${t.paqueteria}]\n`;
    if (t.fechaPedido) prefix += `[D:${t.fechaPedido}]\n`;
    if (t.fechaEntrega) prefix += `[E:${t.fechaEntrega}]\n`;
  }

  const nowIso = new Date().toISOString();
  const fechaMod = (window.getTicketFechaModificacion ? window.getTicketFechaModificacion(t) : null) || t.fechaModificacion || t.fecha_modificacion || t.updated_at || nowIso;
  const modificadoPorVal = (window.getTicketModificadoPor ? window.getTicketModificadoPor(t) : null) || t.modificadoPor || t.modificado_por || t.creadoPor || null;

  const row = {
    id: t.id,
    folio: t.folio,
    fecha: t.fecha,
    fecha_creacion: t.fechaCreacion || new Date().toISOString(),
    fecha_modificacion: fechaMod,
    updated_at: fechaMod,
    modificado_por: modificadoPorVal,
    fecha_cierre: t.fechaCierre || null,
    canal: t.canal || null,
    contacto: t.contacto || null,
    asunto: t.asunto || null,
    cliente: clienteId,
    sitio: sitioId,
    solicitante: t.solicitante || null,
    area: t.area || null,
    categoria: t.categoria || null,
    prioridad: t.prioridad || null,
    asignado: t.asignado || null,
    descripcion: t.descripcion || null,
    equipo: t.equipo || null,
    notas: prefix + finalNotas,
    estado: t.estado || null,
    cotizacion_sap: t.cotizacionSAP || null,
    monto_cotizacion: (t.montoCotizacion !== undefined && t.montoCotizacion !== null)
      ? Number(t.montoCotizacion)
      : (t.cotizacionInterna && t.cotizacionInterna.total !== undefined ? Number(t.cotizacionInterna.total) : null),
    cot_aceptada: t.cotAceptada || null,
    motivo_rechazo: t.motivoRechazo || null,
    pedido_sap: t.pedidoSAP || null,
    comentarios_internos: t.comentariosInternos || [],
    comentarios_clientes: t.comentariosClientes || [],
    cotizacion_interna: (t.cotizacionInterna && typeof t.cotizacionInterna === 'object') ? t.cotizacionInterna : null,
    cot_linea: t.cotizacionInterna?.linea || t.cotLinea || null,
    cot_tipo_cliente: t.cotizacionInterna?.tipoCliente || t.cotTipoCliente || null,
    cot_subtotal: t.cotizacionInterna?.subtotal !== undefined ? Number(t.cotizacionInterna.subtotal) : (t.cotSubtotal !== undefined && t.cotSubtotal !== null ? Number(t.cotSubtotal) : null),
    cot_iva: t.cotizacionInterna?.iva !== undefined ? Number(t.cotizacionInterna.iva) : (t.cotIva !== undefined && t.cotIva !== null ? Number(t.cotIva) : null),
    cot_total: t.cotizacionInterna?.total !== undefined ? Number(t.cotizacionInterna.total) : (t.cotTotal !== undefined && t.cotTotal !== null ? Number(t.cotTotal) : null),
    cot_moneda: t.cotizacionInterna?.moneda || 'MXN',
    cot_descuento_total: t.cotizacionInterna?.descuentoTotal !== undefined ? Number(t.cotizacionInterna.descuentoTotal) : null,
    cot_subtotal_lista: t.cotizacionInterna?.subtotalLista !== undefined ? Number(t.cotizacionInterna.subtotalLista) : null,
    cot_total_costo: (t.cotizacionInterna?.totalCosto !== undefined && t.cotizacionInterna.totalCosto !== null)
      ? Number(t.cotizacionInterna.totalCosto)
      : (Array.isArray(t.cotizacionInterna?.items) ? t.cotizacionInterna.items.reduce((acc, it) => acc + (Number(it.totalCosto) || 0), 0) : null),
    cot_margen_estimado: (t.cotizacionInterna?.margenEstimado !== undefined && t.cotizacionInterna.margenEstimado !== null)
      ? Number(t.cotizacionInterna.margenEstimado)
      : (t.cotizacionInterna?.subtotal !== undefined && Array.isArray(t.cotizacionInterna?.items) ? Number(t.cotizacionInterna.subtotal) - t.cotizacionInterna.items.reduce((acc, it) => acc + (Number(it.totalCosto) || 0), 0) : null),
    clara_combustible: t.cotizacionInterna?.claraCombustible !== undefined ? Number(t.cotizacionInterna.claraCombustible) : null,
    clara_casetas: t.cotizacionInterna?.claraCasetas !== undefined ? Number(t.cotizacionInterna.claraCasetas) : null,
    clara_hospedaje: t.cotizacionInterna?.claraHospedaje !== undefined ? Number(t.cotizacionInterna.claraHospedaje) : null,
    clara_alimentos: t.cotizacionInterna?.claraAlimentos !== undefined ? Number(t.cotizacionInterna.claraAlimentos) : null,
    clara_total: t.cotizacionInterna?.claraTotal !== undefined ? Number(t.cotizacionInterna.claraTotal) : (t.claraTotal !== undefined && t.claraTotal !== null ? Number(t.claraTotal) : null),
    creado_por: (t.creadoPor && String(t.creadoPor).trim() !== '' && t.creadoPor !== '—' && t.creadoPor !== 'null')
      ? String(t.creadoPor).trim()
      : ((typeof window.resolverCreadorTicket === 'function' ? window.resolverCreadorTicket(t) : (t.creado_por || null)) || null),
    horometro: (t.horometro !== undefined && t.horometro !== null && String(t.horometro).trim() !== '')
      ? (parseFloat(String(t.horometro).replace(/[^0-9.]/g, '')) || null)
      : null,
    envios: Array.isArray(t.envios) ? t.envios : [],
    refacciones: Array.isArray(t.refaccionesSeleccionadas) ? t.refaccionesSeleccionadas : [],
    cotizaciones_adicionales: (t.cotizacionesAdicionales || []).map(c => {
      if (!c || typeof c !== 'object') return c;
      const { pdf, pdfGuia, ...rest } = c;
      return { ...rest, tienePdf: !!pdf || !!pdfGuia || !!c.pdfUrl || !!c.tienePdf };
    }),
    es_prueba: !!(t.esPrueba || (t.folio && t.folio.includes('PRUEBA')) || (t.asunto && t.asunto.startsWith('[PRUEBA]')))
  };

  // Solo incluir campos PDF si tienen el Base64/URL real y no un marcador ni null para evitar borrar PDFs existentes en la nube
  if (t.pdfPedido && typeof t.pdfPedido === 'string' && t.pdfPedido !== '__HAS_PDF__' && t.pdfPedido !== 'true') {
    row.pdf_pedido = t.pdfPedido;
  } else if (t._borrarPdfPedido) {
    row.pdf_pedido = null;
  }
  if (t.pdfCotizacion && typeof t.pdfCotizacion === 'string' && t.pdfCotizacion !== '__HAS_PDF__' && t.pdfCotizacion !== 'true') {
    row.pdf_cotizacion = t.pdfCotizacion;
  } else if (t._borrarPdfCotizacion) {
    row.pdf_cotizacion = null;
  }

  return row;
}

function rowToTicket(t, idsWithPedido, idsWithCotizacion) {
  let clienteNombre = t.cliente;
  try {
    const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    const rawVal = t.cliente ? String(t.cliente).toLowerCase().trim() : '';
    if (rawVal) {
      const match = clientes.find(c => 
        (c.id && String(c.id).toLowerCase().trim() === rawVal) ||
        (c.idInterno && String(c.idInterno).toLowerCase().trim() === rawVal) ||
        (c.rfc && String(c.rfc).toLowerCase().trim() === rawVal) ||
        (c.nombre && String(c.nombre).toLowerCase().trim() === rawVal)
      );
      if (match) clienteNombre = match.nombre;
    }
  } catch (e) {}

  // Si no se encontró cliente o viene nulo, intentar resolver con fallback inteligente
  if ((!clienteNombre || clienteNombre === 'Sin Cliente' || clienteNombre === 'Ninguno' || clienteNombre === 'Genérico') && typeof window.resolverClienteTicket === 'function') {
    const resolved = window.resolverClienteTicket(t);
    if (resolved) clienteNombre = resolved;
  }

  let sitioNombre = t.sitio;
  try {
    const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
    const match = sitios.find(s => s.id === t.sitio);
    if (match) sitioNombre = match.nombre || match.direccion;
  } catch (e) {}

  let hasPed = false;
  let hasCot = false;

  if (t.has_pdf_pedido !== undefined) {
    hasPed = t.has_pdf_pedido;
  } else if (idsWithPedido && idsWithPedido.has(t.id)) {
    hasPed = true;
  } else if (t.pdf_pedido && typeof t.pdf_pedido === 'string' && t.pdf_pedido.length > 50) {
    hasPed = true;
  }

  if (t.has_pdf_cotizacion !== undefined) {
    hasCot = t.has_pdf_cotizacion;
  } else if (idsWithCotizacion && idsWithCotizacion.has(t.id)) {
    hasCot = true;
  } else if (t.pdf_cotizacion && typeof t.pdf_cotizacion === 'string' && t.pdf_cotizacion.length > 50) {
    hasCot = true;
  }

  const pdfPedidoVal = hasPed ? '__HAS_PDF__' : null;
  const pdfCotizacionVal = hasCot ? '__HAS_PDF__' : null;

  const extracted = window.extraerRefaccionesDeNotas(t.notas);
  const extractedCotInt = (typeof window.extraerCotizacionInternaDeNotas === 'function')
    ? window.extraerCotizacionInternaDeNotas(extracted.notasLimpias)
    : { notasLimpias: extracted.notasLimpias, cotizacionInterna: null };
  const extractedCot = window.extraerCotizacionesDeNotas(extractedCotInt.notasLimpias);

  const refaccionesVal = (t.refacciones && Array.isArray(t.refacciones) && t.refacciones.length > 0)
    ? t.refacciones
    : extracted.refacciones;

  const cotizacionesVal = (t.cotizaciones_adicionales && Array.isArray(t.cotizaciones_adicionales) && t.cotizaciones_adicionales.length > 0)
    ? t.cotizaciones_adicionales
    : extractedCot.cotizaciones;

  const obj = {
    id: t.id,
    _synced: true,
    folio: t.folio,
    fecha: t.fecha,
    fechaCreacion: t.fecha_creacion,
    fechaModificacion: t.fecha_modificacion || t.updated_at || t.fecha_creacion || t.fecha || null,
    modificadoPor: t.modificado_por || t.creado_por || null,
    fechaCierre: t.fecha_cierre,
    canal: t.canal,
    contacto: t.contacto,
    asunto: t.asunto,
    cliente: clienteNombre,
    sitio: sitioNombre,
    solicitante: t.solicitante,
    area: t.area,
    categoria: t.categoria,
    prioridad: t.prioridad,
    asignado: t.asignado,
    descripcion: t.descripcion,
    equipo: t.equipo,
    notas: extractedCot.notasLimpias,
    cotizacionInterna: (() => {
      if (t.cotizacion_interna && typeof t.cotizacion_interna === 'object' && Object.keys(t.cotizacion_interna).length > 0) {
        return t.cotizacion_interna;
      }
      if (extractedCotInt && extractedCotInt.cotizacionInterna) {
        return extractedCotInt.cotizacionInterna;
      }
      if (t.cot_total !== undefined && t.cot_total !== null && Number(t.cot_total) > 0) {
        return {
          linea: t.cot_linea || 'CON',
          tipoCliente: t.cot_tipo_cliente || 'Externo AAA',
          subtotalLista: Number(t.cot_subtotal_lista || t.cot_subtotal || 0),
          descuentoTotal: Number(t.cot_descuento_total || 0),
          subtotal: Number(t.cot_subtotal || 0),
          iva: Number(t.cot_iva || 0),
          total: Number(t.cot_total || 0),
          moneda: t.cot_moneda || 'MXN',
          totalCosto: Number(t.cot_total_costo || 0),
          margenEstimado: Number(t.cot_margen_estimado || 0),
          claraCombustible: Number(t.clara_combustible || 0),
          claraCasetas: Number(t.clara_casetas || 0),
          claraHospedaje: Number(t.clara_hospedaje || 0),
          claraAlimentos: Number(t.clara_alimentos || 0),
          claraTotal: Number(t.clara_total || 0),
          items: []
        };
      }
      return null;
    })(),
    cotLinea: t.cot_linea || null,
    cotTipoCliente: t.cot_tipo_cliente || null,
    cotSubtotal: (t.cot_subtotal !== undefined && t.cot_subtotal !== null) ? Number(t.cot_subtotal) : null,
    cotIva: (t.cot_iva !== undefined && t.cot_iva !== null) ? Number(t.cot_iva) : null,
    cotTotal: (t.cot_total !== undefined && t.cot_total !== null) ? Number(t.cot_total) : null,
    claraTotal: (t.clara_total !== undefined && t.clara_total !== null) ? Number(t.clara_total) : null,
    refaccionesSeleccionadas: refaccionesVal,
    cotizacionesAdicionales: cotizacionesVal,
    tieneCotManoObra: t.tiene_cot_mano_obra !== undefined
      ? Boolean(t.tiene_cot_mano_obra)
      : (Array.isArray(cotizacionesVal) && cotizacionesVal.some(c => c && c.tipo !== 'equipo')) || Boolean(t.cotizacion_sap && (!Array.isArray(cotizacionesVal) || cotizacionesVal.length === 0)),
    tieneCotEquipos: t.tiene_cot_equipos !== undefined
      ? Boolean(t.tiene_cot_equipos)
      : (Array.isArray(cotizacionesVal) && cotizacionesVal.some(c => c && c.tipo === 'equipo')),
    totalCotManoObraMxn: (t.total_cot_mano_obra_mxn !== undefined && t.total_cot_mano_obra_mxn !== null)
      ? Number(t.total_cot_mano_obra_mxn)
      : (Array.isArray(cotizacionesVal) ? cotizacionesVal.filter(c => c && c.tipo !== 'equipo').reduce((s, c) => s + (Number(c.monto) || 0), 0) : 0),
    totalCotEquiposMxn: (t.total_cot_equipos_mxn !== undefined && t.total_cot_equipos_mxn !== null)
      ? Number(t.total_cot_equipos_mxn)
      : (Array.isArray(cotizacionesVal) ? cotizacionesVal.filter(c => c && c.tipo === 'equipo').reduce((s, c) => s + (Number(c.monto) || 0), 0) : 0),
    estado: t.estado,
    cotizacionSAP: t.cotizacion_sap,
    montoCotizacion: (t.monto_cotizacion !== undefined && t.monto_cotizacion !== null)
      ? Number(t.monto_cotizacion)
      : (t.cot_total !== undefined && t.cot_total !== null ? Number(t.cot_total) : (extractedCotInt.cotizacionInterna?.total || null)),
    cotAceptada: t.cot_aceptada,
    motivoRechazo: t.motivo_rechazo,
    pedidoSAP: t.pedido_sap,
    creadoPor: (t.creado_por && String(t.creado_por).trim() !== '' && t.creado_por !== '—' && t.creado_por !== 'null')
      ? String(t.creado_por).trim()
      : ((typeof window.resolverCreadorTicket === 'function' ? window.resolverCreadorTicket(t) : null) || null),
    comentariosInternos: t.comentarios_internos || [],
    comentariosClientes: t.comentarios_clientes || [],
    tecnicosAsignados: [], // Siempre vacío por diseño relacional de negocio
    pdfPedido: pdfPedidoVal,
    pdfCotizacion: pdfCotizacionVal,
    esPrueba: (t.es_prueba !== undefined && t.es_prueba !== null) ? t.es_prueba : ((t.folio && t.folio.includes('PRUEBA')) || (t.asunto && t.asunto.startsWith('[PRUEBA]')) || false)
  };
  
  obj.horometro = (t.horometro !== undefined && t.horometro !== null) ? String(t.horometro) : '';
  obj.guiaPedido = '';
  obj.paqueteria = '';
  obj.fechaPedido = '';
  obj.fechaEntrega = '';
  obj.destinoPiezas = '';
  obj.destinoPrecio = '';
  obj.destinoPdfUrl = '';
  obj.envios = (t.envios && Array.isArray(t.envios) && t.envios.length > 0) ? t.envios : [];
  
  if (obj.notas) {
    let remainingNotes = obj.notas;
    let matched = true;
    while (remainingNotes && remainingNotes.startsWith('[')) {
      const endIdx = remainingNotes.indexOf(']\n');
      if (endIdx === -1) break;
      const tag = remainingNotes.substring(1, 3);
      const val = remainingNotes.substring(3, endIdx);
      if (tag === 'H:') {
        if (!obj.horometro) obj.horometro = val;
      } else if (tag === 'U:') {
        obj.destinoPiezas = val;
      } else if (tag === 'Y:') {
        obj.destinoPrecio = val;
      } else if (tag === 'Z:') {
        obj.destinoPdfUrl = val;
      } else if (tag === 'G:') {
        obj.guiaPedido = val;
      } else if (tag === 'P:') {
        obj.paqueteria = val;
      } else if (tag === 'D:') {
        obj.fechaPedido = val;
      } else if (tag === 'E:') {
        obj.fechaEntrega = val;
      } else if (tag === 'N:') {
        obj.envioOmitido = (val === '1' || val === 'true');
      } else if (tag === 'S:') {
        try {
          if (!obj.envios || obj.envios.length === 0) obj.envios = JSON.parse(val);
        } catch (e) {
          if (!obj.envios) obj.envios = [];
        }
      } else {
        break;
      }
      remainingNotes = remainingNotes.substring(endIdx + 2);
    }
    obj.notas = remainingNotes;
  }

  // Fallback migration to shipments if legacy single shipment info exists but no envios
  if (!obj.envioOmitido && (!obj.envios || obj.envios.length === 0) && (obj.paqueteria || obj.guiaPedido || obj.fechaPedido || obj.fechaEntrega)) {
    obj.envios = [{
      id: `env-${obj.id || 'tkt'}`,
      ticketId: obj.id,
      ticketFolio: obj.folio || obj.id,
      cliente: obj.cliente || '',
      sitio: obj.sitio || '',
      paqueteria: obj.paqueteria || 'Por Definir',
      guiaPedido: obj.guiaPedido || '',
      fechaPedido: obj.fechaPedido || '',
      fechaEntrega: obj.fechaEntrega || '',
      estatus: obj.guiaPedido ? 'En Tránsito' : 'En Preparación',
      parts: (obj.refaccionesSeleccionadas || []).map(p => ({
        clave: p.clave || p.codigo || '',
        descripcion: p.descripcion || p.nombre || ''
      }))
    }];
  }

  // Clasificar de forma retroactiva como de prueba si contiene comentarios/mensajes de prueba
  if (obj.categoria === 'Soporte General') {
    const hasTestMsg = obj.comentariosClientes && obj.comentariosClientes.some(msg => {
      const text = String(msg && msg.texto || '').toLowerCase();
      return text.includes('prueba') || text.includes('test');
    });
    if (hasTestMsg) {
      obj.esPrueba = true;
    }
  }

  return obj;
}

function getValidDbTecnico(tecnicoStr) {
  if (!tecnicoStr) return null;
  const names = String(tecnicoStr).split(',').map(n => n.trim()).filter(Boolean);
  
  let localUsers = [];
  try {
    localUsers = JSON.parse(localStorage.getItem('eurorep_usuarios') || localStorage.getItem('sapi_usuarios') || '[]');
  } catch (e) {}
  if (!localUsers.length && typeof usuarios !== 'undefined' && Array.isArray(usuarios)) {
    localUsers = usuarios;
  }
  
  let firstMatch = null;
  for (const name of names) {
    const nameNorm = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    // 1. Coincidencia exacta
    let match = localUsers.find(u => u && u.nombre && u.nombre.trim().toLowerCase() === name.toLowerCase());
    // 2. Coincidencia normalizada / subcadena (ej. "Sergio Soria Cervantes" -> "Sergio Soria")
    if (!match) {
      match = localUsers.find(u => {
        if (!u || !u.nombre) return false;
        const uNorm = u.nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
        return uNorm === nameNorm || uNorm.includes(nameNorm) || nameNorm.includes(uNorm);
      });
    }
    // 3. Coincidencia por ID de usuario
    if (!match) {
      match = localUsers.find(u => u && u.id === name);
    }
    if (match && match.nombre) {
      if (match.rol === 'tecnico' || names.length === 1) {
        return match.nombre;
      }
      if (!firstMatch) firstMatch = match.nombre;
    }
  }
  return firstMatch;
}

window.ordenToRow = ordenToRow;
function ordenToRow(o) {
  const customData = { ...o };
  const knownKeys = [
    'id', 'folio', 'cliente', 'ubicacion', 'tipo', 'estado', 'fecha', 'fechaInicio', 'fechaFin', 
    'duracion', 'duracion_minutos', 'evidenciaBase64', 'evidencia_base_64', 'evidencia_url', 'bitacora', 'maquinaria_id', 'sitio_id',
    'firma_tecnico_base64', 'firma_tecnico_nombre', 'firma_tecnico_fecha', 
    'firma_cliente_base64', 'firma_cliente_nombre', 'firma_cliente_fecha', 'evidencias',
    'ubicacion_sitio', 'operador',
    'cierre_papel_pdf', 'cierre_papel_motivo', 'cierre_papel_usuario', 'cierre_papel_fecha',
    'cierre_papel_tecnicos_horas', '_synced', 'firmas', 'fotos', 'checklist', 'pdf', 'pdfFactura', 'xmlFactura'
  ];
  knownKeys.forEach(k => delete customData[k]);
  
  if (o.ref_utilizadas) {
    const pdfFlags = {};
    o.ref_utilizadas.forEach(r => {
      if (r.isFromPdf) pdfFlags[r.descripcion] = true;
    });
    if (Object.keys(pdfFlags).length > 0) {
      customData.pdfRefFlags = pdfFlags;
    }
  }

  // Sanitizar customData eliminando cadenas binarias/base64 gigantes para prevenir timeouts 57014
  for (const k of Object.keys(customData)) {
    const val = customData[k];
    if (typeof val === 'string' && (val.startsWith('data:') || val.length > 15000)) {
      delete customData[k];
    } else if (Array.isArray(val)) {
      customData[k] = val.filter(item => typeof item !== 'string' || (!item.startsWith('data:') && item.length < 15000));
    }
  }
  
  let notasJSON = '';
  try {
    notasJSON = JSON.stringify(customData);
    if (notasJSON.length > 60000) {
      notasJSON = JSON.stringify({ observaciones: customData.observaciones || customData.diagnostico || 'Datos resumidos' });
    }
  } catch (e) {
    notasJSON = '{}';
  }

  // Buscar sitio_id en localStorage
  let sitioId = null;
  try {
    const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
    const match = sitios.find(s => s.cliente === o.cliente && (s.nombre === o.ubicacion || s.direccion === o.ubicacion || s.id === o.ubicacion));
    if (match) sitioId = match.id;
  } catch (e) {}

  // Buscar maquinaria_id en localStorage
  let maquinariaId = o.maquinaria_id || null;
  const matchEqId = String(o.equipo || '').match(/\[([A-Za-z0-9_-]+)\]/);
  if (matchEqId) {
    const eqBracketId = matchEqId[1].trim();
    try {
      const maquinas = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
      const match = maquinas.find(m => m && (m.id === eqBracketId || m.idInterno === eqBracketId));
      if (match) {
        maquinariaId = match.id || eqBracketId;
      } else {
        maquinariaId = eqBracketId;
      }
    } catch (e) {
      maquinariaId = eqBracketId;
    }
  } else if (!maquinariaId) {
    try {
      const maquinas = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
      const match = maquinas.find(m => 
        m.cliente === o.cliente && (
          (o.serie && m.serie === o.serie) || 
          (o.modelo && m.modelo === o.modelo) ||
          (o.equipo && (m.idInterno === o.equipo || m.id === o.equipo || m.serie === o.equipo))
        )
      );
      if (match) maquinariaId = match.id;
    } catch (e) {}
  }

  let clienteId = o.cliente || null;
  try {
    const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    const match = clientes.find(c => c.nombre === o.cliente || c.id === o.cliente);
    if (match) clienteId = match.id;
  } catch (e) {}

  // Solo enviar URLs públicas en campos de evidencia/pdf, no base64 pesado
  let evUrl = o.evidenciaBase64 || o.evidencia_url || null;
  if (evUrl && (evUrl.startsWith('data:') || evUrl.length > 2000)) {
    evUrl = null;
  }

  let pdfUrl = o.cierre_papel_pdf || null;
  if (pdfUrl && (pdfUrl.startsWith('data:') || pdfUrl.length > 2000)) {
    pdfUrl = null;
  }

  let sanitizedEvidencias = {};
  if (o.evidencias && typeof o.evidencias === 'object') {
    sanitizedEvidencias = { ...o.evidencias };
    if (sanitizedEvidencias.fotoInicio && (sanitizedEvidencias.fotoInicio.startsWith('data:') || sanitizedEvidencias.fotoInicio.length > 2000)) {
      delete sanitizedEvidencias.fotoInicio;
    }
    if (sanitizedEvidencias.fotoFin && (sanitizedEvidencias.fotoFin.startsWith('data:') || sanitizedEvidencias.fotoFin.length > 2000)) {
      delete sanitizedEvidencias.fotoFin;
    }
    if (Array.isArray(sanitizedEvidencias.adicionales)) {
      sanitizedEvidencias.adicionales = sanitizedEvidencias.adicionales.filter(img => typeof img === 'string' && !img.startsWith('data:') && img.length < 2000);
    }
  }

  return {
    id: o.id,
    folio: o.folio,
    cliente: clienteId,
    sitio_id: sitioId,
    tecnico: getValidDbTecnico(o.tecnico) || null,
    maquinaria_id: maquinariaId,
    tipo: o.tipo || 'Servicio',
    estado: o.estado || 'Pendiente',
    fecha: o.fecha || new Date().toISOString(),
    fecha_inicio: o.fechaInicio || null,
    fecha_fin: o.fechaFin || null,
    duracion_minutos: o.duracion || null,
    notas: notasJSON,
    horometro: (o.horometro && !isNaN(parseFloat(String(o.horometro).replace(/[^0-9.]/g, '')))) ? parseFloat(String(o.horometro).replace(/[^0-9.]/g, '')) : null,
    horometro_real: (o.horometro_real && !isNaN(parseFloat(String(o.horometro_real).replace(/[^0-9.]/g, '')))) ? parseFloat(String(o.horometro_real).replace(/[^0-9.]/g, '')) : null,
    pedido: o.pedido ? String(o.pedido).trim() : null,
    eco: o.eco ? String(o.eco).trim() : null,
    falla: o.falla || null,
    trabajos: o.trabajos || null,
    dictamen: o.dictamen || null,
    condiciones: o.condiciones || null,
    pendientes: o.pendientes || null,
    observaciones: o.observaciones || null,
    soporte: o.soporte || null,
    tecnicos_asignados: Array.isArray(o.tecnicosAsignados) ? o.tecnicosAsignados : (Array.isArray(o.tecnicos_asignados) ? o.tecnicos_asignados : (o.tecnico ? [o.tecnico] : [])),
    ref_necesarias: Array.isArray(o.ref_necesarias) ? o.ref_necesarias : [],
    ref_utilizadas: Array.isArray(o.ref_utilizadas) ? o.ref_utilizadas : [],
    dias: Array.isArray(o.dias) ? o.dias : (o.dias && typeof o.dias === 'object' ? [o.dias] : []),
    km_total: (o.km_total && !isNaN(parseFloat(String(o.km_total).replace(/[^0-9.]/g, '')))) ? parseFloat(String(o.km_total).replace(/[^0-9.]/g, '')) : null,
    es_prueba: !!(o.esPrueba || o.es_prueba || (o.folio && o.folio.includes('PRUEBA'))),
    evidencia_url: evUrl,
    evidencias: sanitizedEvidencias,
    ubicacion_sitio: o.ubicacion_sitio || null,
    operador: o.operador || null,
    cierre_papel_pdf: pdfUrl,
    cierre_papel_motivo: o.cierre_papel_motivo || null,
    cierre_papel_usuario: o.cierre_papel_usuario || null,
    cierre_papel_fecha: o.cierre_papel_fecha || null,
    cierre_papel_tecnicos_horas: o.cierre_papel_tecnicos_horas || null
  };
}

window.rowToOrden = rowToOrden;
function rowToOrden(o) {
  let extraData = {};
  if (o.notes && o.notes.startsWith('{')) {
    try { extraData = JSON.parse(o.notes); } catch(e) {}
  } else if (o.notas && o.notas.startsWith('{')) {
    try {
      extraData = JSON.parse(o.notas);
    } catch(e) {}
  } else if (o.notas) {
    extraData.observaciones = o.notas;
  }

  // Deducir ubicación (sitio) del ID
  let ubicacion = o.ubicacion || null;
  if (o.sitio_id) {
    try {
      const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
      const match = sitios.find(s => s.id === o.sitio_id);
      if (match) ubicacion = match.nombre || match.direccion;
    } catch (e) {}
  }

  // Deducir modelo, marca, serie, eco de maquinaria del ID
  let modelo = o.modelo || null;
  let serie = extraData.serie || null;
  let marca = extraData.marca || null;
  let eco = extraData.eco || null;

  const matchEqId = String(extraData.equipo || o.equipo || '').match(/\[([A-Za-z0-9_-]+)\]/);
  const eqBracketId = matchEqId ? matchEqId[1].trim() : null;
  const targetMaqId = eqBracketId || o.maquinaria_id;

  if (targetMaqId) {
    try {
      const maquinas = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
      const match = maquinas.find(m => m && (m.id === targetMaqId || m.idInterno === targetMaqId));
      if (match) {
        modelo = match.modelo || modelo;
        serie = match.serie || serie;
        marca = match.marca || marca;
        eco = match.no_economico || match.numeroEconomico || eco;
      }
    } catch (e) {}
  }

  let clienteNombre = o.cliente;
  try {
    const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    const match = clientes.find(c => c.id === o.cliente);
    if (match) clienteNombre = match.nombre;
  } catch (e) {}

  let evidenciasObj = o.evidencias || {};
  if (typeof evidenciasObj === 'string') {
    try {
      evidenciasObj = JSON.parse(evidenciasObj);
    } catch (e) {
      evidenciasObj = {};
    }
  }

  const res = {
    id: o.id,
    _synced: true,
    folio: o.folio, cliente: clienteNombre,
    ubicacion: ubicacion, tecnico: extraData.tecnico || o.tecnico || null,
    tipo: o.tipo, estado: o.estado, fecha: o.fecha,
    fechaInicio: o.fecha_inicio, fechaFin: o.fecha_fin,
    duracion: o.duracion_minutos,
    maquinaria_id: targetMaqId || o.maquinaria_id || null,
    evidenciaBase64: o.evidencia_url || o.evidencia_base_64 || o.evidencia_base64 || null,
    evidencias: evidenciasObj,
    bitacora: [],
    ref_necesarias: [],
    ref_utilizadas: [],
    firma_tecnico_base64: null,
    firma_cliente_base64: null,
    ubicacion_sitio: o.ubicacion_sitio || null,
    operador: o.operador || null,
    cierre_papel_pdf: o.cierre_papel_pdf || null,
    cierre_papel_motivo: o.cierre_papel_motivo || null,
    cierre_papel_usuario: o.cierre_papel_usuario || null,
    cierre_papel_fecha: o.cierre_papel_fecha || null,
    cierre_papel_tecnicos_horas: o.cierre_papel_tecnicos_horas || null,
    ...extraData
  };
  
  if (res.bitacora) delete res.bitacora;
  res.bitacora = [];
  res.ref_necesarias = extraData.ref_necesarias || [];
  res.ref_utilizadas = extraData.ref_utilizadas || [];
  res.evidencias = mergeEvidencias(evidenciasObj, extraData.evidencias);

  if (!res.ubicacion_sitio && extraData.ubicacion_sitio) res.ubicacion_sitio = extraData.ubicacion_sitio;
  if (!res.operador && extraData.operador) res.operador = extraData.operador;

  // Priorizar el modelo deducido o el de extraData si no hay id relacional
  res.modelo = modelo || res.modelo || null;
  res.serie = serie || res.serie || null;
  res.marca = marca || res.marca || null;
  res.eco = eco || res.eco || null;

  // Priorizar columnas dedicadas de la base de datos si existen
  if (o.pedido !== undefined && o.pedido !== null) res.pedido = o.pedido;
  if (o.horometro !== undefined && o.horometro !== null) res.horometro = o.horometro;
  if (o.horometro_real !== undefined && o.horometro_real !== null) res.horometro_real = o.horometro_real;
  if (o.eco !== undefined && o.eco !== null) res.eco = o.eco;
  if (o.falla !== undefined && o.falla !== null) res.falla = o.falla;
  if (o.trabajos !== undefined && o.trabajos !== null) res.trabajos = o.trabajos;
  if (o.dictamen !== undefined && o.dictamen !== null) res.dictamen = o.dictamen;
  if (o.condiciones !== undefined && o.condiciones !== null) res.condiciones = o.condiciones;
  if (o.pendientes !== undefined && o.pendientes !== null) res.pendientes = o.pendientes;
  if (o.observaciones !== undefined && o.observaciones !== null) res.observaciones = o.observaciones;
  if (o.tecnicos_asignados && Array.isArray(o.tecnicos_asignados) && o.tecnicos_asignados.length > 0) {
    const resolver = (typeof resolveTecnicoNombre === 'function') ? resolveTecnicoNombre : (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function' ? window.resolveTecnicoNombre : (typeof getValidDbTecnico === 'function' ? getValidDbTecnico : s => s));
    const seen = new Set();
    res.tecnicosAsignados = [];
    o.tecnicos_asignados.forEach(t => {
      const resolved = resolver(t) || t;
      const norm = (resolved || '').toLowerCase().trim();
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        res.tecnicosAsignados.push(resolved);
      }
    });
  }
  if (o.ref_necesarias && Array.isArray(o.ref_necesarias) && o.ref_necesarias.length > 0) res.ref_necesarias = o.ref_necesarias;
  if (o.ref_utilizadas && Array.isArray(o.ref_utilizadas) && o.ref_utilizadas.length > 0) res.ref_utilizadas = o.ref_utilizadas;
  if (o.dias && Array.isArray(o.dias) && o.dias.length > 0) res.dias = o.dias;
  if (o.km_total !== undefined && o.km_total !== null) res.km_total = o.km_total;
  if (o.es_prueba !== undefined && o.es_prueba !== null) res.esPrueba = o.es_prueba;
  
  return res;
}

window.levantamientoToRow = levantamientoToRow;
function levantamientoToRow(l) {
  // Encontrar el ID del cliente por su nombre
  let clienteId = null;
  try {
    const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    const match = clientes.find(c => c.nombre === l.cliente || c.id === l.cliente);
    if (match) {
      clienteId = match.id;
    } else if (l.cliente) {
      const existById = clientes.find(c => c.id === l.cliente);
      if (existById) clienteId = existById.id;
    }
  } catch (e) {}

  // Encontrar el ID del sitio por su nombre
  let sitioId = null;
  try {
    const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
    const match = sitios.find(s => (s.cliente === clienteId || s.cliente === l.cliente) && (s.nombre === l.sitio || s.direccion === l.sitio || s.id === l.sitio));
    if (match) {
      sitioId = match.id;
    } else if (l.sitio) {
      const existById = sitios.find(s => s.id === l.sitio);
      if (existById) sitioId = existById.id;
    }
  } catch (e) {}

  // Encontrar el ID de la máquina por su serie o idInterno (si existe máquina en l)
  let maquinaId = null;
  try {
    const maquinas = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
    const match = maquinas.find(m => (m.cliente === clienteId || m.cliente === l.cliente) && (m.serie === l.maquina || m.idInterno === l.maquina || m.id === l.maquina));
    if (match) {
      maquinaId = match.id;
    } else if (l.maquina) {
      const existById = maquinas.find(m => m.id === l.maquina);
      if (existById) maquinaId = existById.id;
    }
  } catch (e) {}

  const baseNotas = l.notas_tecnico || '';
  let finalNotas = baseNotas;
  finalNotas = window.inyectarRefaccionesEnNotas(finalNotas, l.refacciones || []);

  const row = {
    id: l.id,
    folio: l.folio,
    cliente: clienteId,
    sitio: sitioId,
    maquina: maquinaId,
    solicitante: l.solicitante || null,
    descripcion: l.descripcion || null,
    fecha_esperada: l.fecha_esperada ? (l.fecha_esperada.length === 10 ? `${l.fecha_esperada}T12:00:00-06:00` : l.fecha_esperada) : null,
    estado: l.estado || 'Pendiente',
    tecnico_asignado: l.tecnico_asignado || null,
    notas_tecnico: finalNotas,
    refacciones: Array.isArray(l.refacciones) ? l.refacciones : [],
    es_prueba: !!(l.esPrueba || l.es_prueba || (l.folio && l.folio.includes('PRUEBA')) || (l.descripcion && l.descripcion.includes('PRUEBA'))),
    evidencias: l.evidencias || {},
    ticket_generado_id: l.ticket_generado_id || null,
    created_at: l.created_at || new Date().toISOString(),
    updated_at: l.updated_at || new Date().toISOString()
  };

  return row;
}

window.rowToLevantamiento = rowToLevantamiento;
function rowToLevantamiento(r) {
  let clienteNombre = r.cliente;
  try {
    const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    const match = clientes.find(c => c.id === r.cliente);
    if (match) clienteNombre = match.nombre;
  } catch (e) {}

  let sitioNombre = r.sitio;
  try {
    const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
    const match = sitios.find(s => s.id === r.sitio);
    if (match) sitioNombre = match.nombre || match.direccion;
  } catch (e) {}

  const extracted = window.extraerRefaccionesDeNotas(r.notas_tecnico);
  const refaccionesVal = (r.refacciones && Array.isArray(r.refacciones) && r.refacciones.length > 0)
    ? r.refacciones
    : extracted.refacciones;

  return {
    id: r.id,
    _synced: true,
    folio: r.folio,
    cliente: clienteNombre,
    sitio: sitioNombre,
    solicitante: r.solicitante || null,
    descripcion: r.descripcion || null,
    fecha_esperada: r.fecha_esperada || null,
    estado: r.estado || 'Pendiente',
    tecnico_asignado: r.tecnico_asignado || null,
    notas_tecnico: extracted.notasLimpias,
    refacciones: refaccionesVal,
    evidencias: r.evidencias || {},
    ticket_generado_id: r.ticket_generado_id || null,
    esPrueba: (r.es_prueba !== undefined && r.es_prueba !== null) ? r.es_prueba : ((r.folio && r.folio.includes('PRUEBA')) || false),
    created_at: r.created_at || null,
    updated_at: r.updated_at || null
  };
}

function rowToRenta(r) {
  return {
    id: r.id,
    _synced: true,
    folio: r.folio,
    cliente: r.cliente,
    sitio: r.sitio,
    maquina_id: r.maquina_id || null,
    equipo: r.equipo,
    serie: r.serie || null,
    fecha_inicio: r.fecha_inicio || null,
    fecha_fin_estimada: r.fecha_fin_estimada || null,
    fecha_devolucion_real: r.fecha_devolucion_real || null,
    estado: r.estado || 'Activa',
    tarifa_tipo: r.tarifa_tipo || 'mensual',
    monto_renta: parseFloat(r.monto_renta) || 0,
    deposito_garantia: parseFloat(r.deposito_garantia) || 0,
    horometro_inicial: parseFloat(r.horometro_inicial) || 0,
    horometro_final: (r.horometro_final != null) ? parseFloat(r.horometro_final) : null,
    limite_horas_mes: parseFloat(r.limite_horas_mes) || 200,
    costo_hora_excedente: parseFloat(r.costo_hora_excedente) || 0,
    asesor_comercial: r.asesor_comercial || null,
    notas: r.notas || null,
    checklist_entrega: r.checklist_entrega || null,
    checklist_devolucion: r.checklist_devolucion || null,
    bolsa_horas_total: (r.bolsa_horas_total != null) ? parseFloat(r.bolsa_horas_total) : 50,
    bolsa_tarifa_excedente: (r.bolsa_tarifa_excedente != null) ? parseFloat(r.bolsa_tarifa_excedente) : 0,
    bolsa_fecha_inicio: r.bolsa_fecha_inicio || null,
    bolsa_notas: r.bolsa_notas || null,
    esPrueba: (r.es_prueba === true || (typeof r.folio === 'string' && r.folio.startsWith('REN-PRUEBA')) || false),
    es_prueba: (r.es_prueba === true || (typeof r.folio === 'string' && r.folio.startsWith('REN-PRUEBA')) || false),
    created_at: r.created_at || null,
    updated_at: r.updated_at || null
  };
}
window.rowToRenta = rowToRenta;

function rentaToRow(r) {
  if (!r) return null;
  return {
    id: r.id || undefined,
    folio: r.folio || null,
    cliente: r.cliente || null,
    sitio: r.sitio || null,
    maquina_id: r.maquina_id || r.maquinaId || null,
    equipo: r.equipo || null,
    serie: r.serie || null,
    fecha_inicio: r.fecha_inicio || r.fechaInicio || null,
    fecha_fin_estimada: r.fecha_fin_estimada || r.fechaFinEstimada || null,
    fecha_devolucion_real: r.fecha_devolucion_real || r.fechaDevolucionReal || null,
    estado: r.estado || 'Activa',
    tarifa_tipo: r.tarifa_tipo || r.tarifaTipo || 'mensual',
    monto_renta: parseFloat(r.monto_renta || r.montoRenta) || 0,
    deposito_garantia: parseFloat(r.deposito_garantia || r.depositoGarantia) || 0,
    horometro_inicial: parseFloat(r.horometro_inicial || r.horometroInicial) || 0,
    horometro_final: (r.horometro_final != null) ? parseFloat(r.horometro_final) : ((r.horometroFinal != null) ? parseFloat(r.horometroFinal) : null),
    limite_horas_mes: parseFloat(r.limite_horas_mes || r.limiteHorasMes) || 200,
    costo_hora_excedente: parseFloat(r.costo_hora_excedente || r.costoHoraExcedente) || 0,
    asesor_comercial: r.asesor_comercial || r.asesorComercial || r.asesor || null,
    notas: r.notas || null,
    checklist_entrega: r.checklist_entrega || r.checklistEntrega || null,
    checklist_devolucion: r.checklist_devolucion || r.checklistDevolucion || null,
    bolsa_horas_total: (r.bolsa_horas_total != null) ? parseFloat(r.bolsa_horas_total) : ((r.bolsaHorasTotal != null) ? parseFloat(r.bolsaHorasTotal) : 50),
    bolsa_tarifa_excedente: (r.bolsa_tarifa_excedente != null) ? parseFloat(r.bolsa_tarifa_excedente) : ((r.bolsaTarifaExcedente != null) ? parseFloat(r.bolsaTarifaExcedente) : 0),
    bolsa_fecha_inicio: r.bolsa_fecha_inicio || r.bolsaFechaInicio || null,
    bolsa_notas: r.bolsa_notas || r.bolsaNotas || null,
    created_at: r.created_at || r.createdAt || new Date().toISOString(),
    updated_at: r.updated_at || new Date().toISOString()
  };
}
window.rentaToRow = rentaToRow;

function rowToServicioPreventivo(r) {
  if (!r) return null;
  return {
    id: r.id,
    _synced: true,
    folio: r.folio,
    renta_id: r.renta_id || null,
    renta_folio: r.renta_folio || null,
    cliente: r.cliente || null,
    sitio: r.sitio || null,
    equipo: r.equipo || null,
    serie: r.serie || null,
    maquina_id: r.maquina_id || null,
    pagado_por: r.pagado_por || 'cliente',
    justificacion_pago: r.justificacion_pago || null,
    monto_mano_obra: parseFloat(r.monto_mano_obra) || 0,
    monto_refacciones: parseFloat(r.monto_refacciones) || 0,
    monto_total_servicio: parseFloat(r.monto_total_servicio) || 0,
    numero_factura_sap: r.numero_factura_sap || null,
    fecha_servicio: r.fecha_servicio || null,
    hora_entrada: r.hora_entrada || null,
    hora_salida: r.hora_salida || null,
    horas_trabajadas: parseFloat(r.horas_trabajadas) || 0,
    horometro_servicio: parseFloat(r.horometro_servicio) || 0,
    proximo_servicio_horometro: (r.proximo_servicio_horometro != null) ? parseFloat(r.proximo_servicio_horometro) : null,
    operador_nombre: r.operador_nombre || null,
    operador_id: r.operador_id || null,
    tipo_operador: r.tipo_operador || 'eurorep',
    supervisor_responsable: r.supervisor_responsable || null,
    tipo_mantenimiento: r.tipo_mantenimiento || '250h',
    checklist_actividades: Array.isArray(r.checklist_actividades) ? r.checklist_actividades : [],
    bitacora_notas: r.bitacora_notas || null,
    estado_equipo: r.estado_equipo || 'Operativo',
    refacciones: Array.isArray(r.refacciones) ? r.refacciones : [],
    evidencias: Array.isArray(r.evidencias) ? r.evidencias : [],
    firma_operador: r.firma_operador || null,
    firma_cliente: r.firma_cliente || null,
    nombre_recibe: r.nombre_recibe || null,
    es_prueba: (r.es_prueba === true || (typeof r.folio === 'string' && r.folio.startsWith('SP-PRUEBA')) || false),
    esPrueba: (r.es_prueba === true || (typeof r.folio === 'string' && r.folio.startsWith('SP-PRUEBA')) || false),
    created_at: r.created_at || null,
    updated_at: r.updated_at || null
  };
}
window.rowToServicioPreventivo = rowToServicioPreventivo;

function servicioPreventivoToRow(s) {
  if (!s) return null;
  return {
    id: (s.id && isValidUUID(s.id)) ? s.id : (s.id ? toValidUUID(s.id) : undefined),
    folio: s.folio || null,
    renta_id: s.renta_id || s.rentaId || null,
    renta_folio: s.renta_folio || s.rentaFolio || null,
    cliente: s.cliente || null,
    sitio: s.sitio || null,
    equipo: s.equipo || null,
    serie: s.serie || null,
    maquina_id: s.maquina_id || s.maquinaId || null,
    pagado_por: s.pagado_por || s.pagadoPor || 'cliente',
    justificacion_pago: s.justificacion_pago || s.justificacionPago || null,
    monto_mano_obra: parseFloat(s.monto_mano_obra || s.montoManoObra) || 0,
    monto_refacciones: parseFloat(s.monto_refacciones || s.montoRefacciones) || 0,
    monto_total_servicio: parseFloat(s.monto_total_servicio || s.montoTotalServicio) || 0,
    numero_factura_sap: s.numero_factura_sap || s.numeroFacturaSap || null,
    fecha_servicio: s.fecha_servicio || s.fechaServicio || null,
    hora_entrada: s.hora_entrada || s.horaEntrada || null,
    hora_salida: s.hora_salida || s.horaSalida || null,
    horas_trabajadas: parseFloat(s.horas_trabajadas || s.horasTrabajadas) || 0,
    horometro_servicio: parseFloat(s.horometro_servicio || s.horometroServicio) || 0,
    proximo_servicio_horometro: (s.proximo_servicio_horometro != null) ? parseFloat(s.proximo_servicio_horometro) : ((s.proximoServicioHorometro != null) ? parseFloat(s.proximoServicioHorometro) : null),
    operador_nombre: s.operador_nombre || s.operadorNombre || null,
    operador_id: s.operador_id || s.operadorId || null,
    tipo_operador: s.tipo_operador || s.tipoOperador || 'eurorep',
    supervisor_responsable: s.supervisor_responsable || s.supervisorResponsable || null,
    tipo_mantenimiento: s.tipo_mantenimiento || s.tipoMantenimiento || '250h',
    checklist_actividades: Array.isArray(s.checklist_actividades || s.checklistActividades) ? (s.checklist_actividades || s.checklistActividades) : [],
    bitacora_notas: s.bitacora_notas || s.bitacoraNotas || null,
    estado_equipo: s.estado_equipo || s.estadoEquipo || 'Operativo',
    refacciones: Array.isArray(s.refacciones) ? s.refacciones : [],
    evidencias: Array.isArray(s.evidencias) ? s.evidencias : [],
    firma_operador: s.firma_operador || s.firmaOperador || null,
    firma_cliente: s.firma_cliente || s.firmaCliente || null,
    nombre_recibe: s.nombre_recibe || s.nombreRecibe || null,
    es_prueba: (s.es_prueba === true || s.esPrueba === true || (typeof s.folio === 'string' && s.folio.startsWith('SP-PRUEBA')) || false),
    created_at: s.created_at || s.createdAt || new Date().toISOString(),
    updated_at: s.updated_at || new Date().toISOString()
  };
}
window.servicioPreventivoToRow = servicioPreventivoToRow;

function rowToServicioNoPreventivo(r) {
  if (!r) return null;
  const descFalla = r.descripcion_falla || r.descripcion_trabajo || '';
  const horo = (r.horometro_servicio != null) ? Number(r.horometro_servicio) : ((r.horometro != null) ? Number(r.horometro) : 0);
  return {
    id: r.id,
    folio: r.folio || 'SNP-AUTO',
    renta_id: r.renta_id || null,
    renta_folio: r.renta_folio || null,
    cliente: r.cliente || 'Sin Cliente',
    sitio: r.sitio || 'Sin Ubicación',
    equipo: r.equipo || 'Sin Equipo',
    serie: r.serie || 'S/N',
    maquina_id: r.maquina_id || null,
    horometro: horo,
    horometro_servicio: horo,
    fecha_servicio: r.fecha_servicio || new Date().toISOString().substring(0, 10),
    hora_inicio: r.hora_inicio || '',
    hora_fin: r.hora_fin || '',
    horas_trabajadas: (r.horas_trabajadas != null) ? Number(r.horas_trabajadas) : 0,
    tecnico_nombre: r.tecnico_nombre || 'Técnico General',
    tecnico_id: r.tecnico_id || null,
    tipo_trabajo: r.tipo_trabajo || 'Correctivo Mecanico',
    sistema_afectado: r.sistema_afectado || 'General',
    descripcion_falla: descFalla,
    descripcion_trabajo: descFalla,
    solucion_aplicada: r.solucion_aplicada || '',
    estado_equipo: r.estado_equipo || 'Operativo',
    refacciones: Array.isArray(r.refacciones) ? r.refacciones : [],
    monto_refacciones: (r.monto_refacciones != null) ? Number(r.monto_refacciones) : 0,
    evidencias: Array.isArray(r.evidencias) ? r.evidencias : [],
    firma_tecnico: r.firma_tecnico || null,
    firma_cliente: r.firma_cliente || null,
    nombre_recibe: r.nombre_recibe || null,
    semana_ano: r.semana_ano || null,
    facturado_semanal: Boolean(r.facturado_semanal),
    aplica_bolsa_horas: (r.aplica_bolsa_horas !== false),
    es_prueba: (r.es_prueba === true || (typeof r.folio === 'string' && r.folio.startsWith('SNP-PRUEBA')) || false),
    esPrueba: (r.es_prueba === true || (typeof r.folio === 'string' && r.folio.startsWith('SNP-PRUEBA')) || false),
    created_at: r.created_at || null,
    updated_at: r.updated_at || null
  };
}
window.rowToServicioNoPreventivo = rowToServicioNoPreventivo;

function servicioNoPreventivoToRow(s) {
  if (!s) return null;
  const descFalla = s.descripcion_falla || s.descripcion_trabajo || s.descripcionTrabajo || s.descripcionFalla || null;
  const horo = parseFloat(s.horometro_servicio != null ? s.horometro_servicio : (s.horometro != null ? s.horometro : 0)) || 0;
  return {
    id: (s.id && isValidUUID(s.id)) ? s.id : (s.id ? toValidUUID(s.id) : undefined),
    folio: s.folio || null,
    renta_id: s.renta_id || s.rentaId || null,
    renta_folio: s.renta_folio || s.rentaFolio || null,
    cliente: s.cliente || null,
    sitio: s.sitio || null,
    equipo: s.equipo || null,
    serie: s.serie || null,
    maquina_id: s.maquina_id || s.maquinaId || null,
    horometro: horo,
    fecha_servicio: s.fecha_servicio || s.fechaServicio || null,
    hora_inicio: s.hora_inicio || s.horaInicio || null,
    hora_fin: s.hora_fin || s.horaFin || null,
    horas_trabajadas: parseFloat(s.horas_trabajadas || s.horasTrabajadas) || 0,
    tecnico_nombre: s.tecnico_nombre || s.tecnicoNombre || null,
    tecnico_id: s.tecnico_id || s.tecnicoId || null,
    tipo_trabajo: s.tipo_trabajo || s.tipoTrabajo || 'Correctivo Mecanico',
    sistema_afectado: s.sistema_afectado || s.sistemaAfectado || 'General',
    descripcion_trabajo: descFalla,
    solucion_aplicada: s.solucion_aplicada || s.solucionAplicada || null,
    estado_equipo: s.estado_equipo || s.estadoEquipo || 'Operativo',
    refacciones: Array.isArray(s.refacciones) ? s.refacciones : [],
    monto_refacciones: parseFloat(s.monto_refacciones || s.montoRefacciones) || 0,
    evidencias: Array.isArray(s.evidencias) ? s.evidencias : [],
    firma_tecnico: s.firma_tecnico || s.firmaTecnico || null,
    firma_cliente: s.firma_cliente || s.firmaCliente || null,
    nombre_recibe: s.nombre_recibe || s.nombreRecibe || null,
    semana_ano: s.semana_ano || s.semanaAno || null,
    facturado_semanal: Boolean(s.facturado_semanal || s.facturadoSemanal),
    aplica_bolsa_horas: (s.aplica_bolsa_horas !== false && s.aplicaBolsaHoras !== false),
    es_prueba: (s.es_prueba === true || s.esPrueba === true || (typeof s.folio === 'string' && s.folio.startsWith('SNP-PRUEBA')) || false),
    created_at: s.created_at || s.createdAt || new Date().toISOString(),
    updated_at: s.updated_at || new Date().toISOString()
  };
}
window.servicioNoPreventivoToRow = servicioNoPreventivoToRow;

function isValidUUID(uuid) {
  if (typeof uuid !== 'string') return false;
  const regex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return regex.test(uuid);
}

function toValidUUID(str) {
  if (!str) return '00000000-0000-4000-8000-000000000000';
  if (typeof str !== 'string') str = String(str);
  if (isValidUUID(str)) return str.toLowerCase();

  let h1 = 0x811c9dc5, h2 = 0xcbf29ce4, h3 = 0x811c9dc5 ^ 0x5bd1e995, h4 = 0x27d4eb2f;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x050c5d17) >>> 0;
    h3 = Math.imul(h3 ^ (ch << 1), 0x265e5a51) >>> 0;
    h4 = Math.imul(h4 ^ (ch << 2), 0x075bc2b1) >>> 0;
  }
  
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0').slice(-8);
  const p2 = ((h2 >>> 16) & 0xffff).toString(16).padStart(4, '0').slice(-4);
  const p3 = ('4' + ((h2 & 0x0fff)).toString(16).padStart(3, '0')).slice(-4);
  const p4 = (((h3 >>> 28) & 0x3 | 0x8).toString(16) + ((h3 >>> 16) & 0x0fff).toString(16).padStart(3, '0')).slice(-4);
  const p5 = ((h3 & 0xffff).toString(16).padStart(4, '0') + (h4 >>> 0).toString(16).padStart(8, '0')).slice(-12);

  return `${p1}-${p2}-${p3}-${p4}-${p5}`.toLowerCase();
}
window.toValidUUID = toValidUUID;
window.isValidUUID = isValidUUID;

function mergeEvidencias(target, source, excludedUrls = []) {
  const excludeSet = new Set(Array.isArray(excludedUrls) ? excludedUrls.map(u => String(u).trim()) : []);
  
  const parseEv = (ev) => {
    if (!ev) return null;
    if (typeof ev === 'string') {
      try { return JSON.parse(ev); } catch (e) { return null; }
    }
    return (typeof ev === 'object') ? ev : null;
  };

  const t = parseEv(target) || {};
  const s = parseEv(source) || {};

  const cleanUrl = (u) => {
    if (!u || typeof u !== 'string') return null;
    const str = u.trim();
    if (!str || str === 'null' || str === 'undefined' || excludeSet.has(str)) return null;
    return str;
  };

  const fotoInicio = cleanUrl(t.fotoInicio) || cleanUrl(s.fotoInicio) || null;
  const fotoFin = cleanUrl(t.fotoFin) || cleanUrl(s.fotoFin) || null;

  const adicionalesSet = new Set();
  const adicionalesList = [];

  const addAdicional = (url) => {
    const cleaned = cleanUrl(url);
    if (cleaned && !adicionalesSet.has(cleaned)) {
      adicionalesSet.add(cleaned);
      adicionalesList.push(cleaned);
    }
  };

  if (Array.isArray(t.adicionales)) t.adicionales.forEach(addAdicional);
  if (Array.isArray(s.adicionales)) s.adicionales.forEach(addAdicional);

  const mergedAdicMeta = {
    ...(s.metadata && s.metadata.adicionales && typeof s.metadata.adicionales === 'object' ? s.metadata.adicionales : {}),
    ...(t.metadata && t.metadata.adicionales && typeof t.metadata.adicionales === 'object' ? t.metadata.adicionales : {})
  };
  excludeSet.forEach(exUrl => {
    if (exUrl && Object.prototype.hasOwnProperty.call(mergedAdicMeta, exUrl)) {
      delete mergedAdicMeta[exUrl];
    }
  });
  const mergedMeta = {};
  const metaInicio = (t.metadata && t.metadata.fotoInicio) || (s.metadata && s.metadata.fotoInicio) || null;
  const metaFin = (t.metadata && t.metadata.fotoFin) || (s.metadata && s.metadata.fotoFin) || null;
  if (fotoInicio && metaInicio) mergedMeta.fotoInicio = metaInicio;
  if (fotoFin && metaFin) mergedMeta.fotoFin = metaFin;
  if (Object.keys(mergedAdicMeta).length > 0) mergedMeta.adicionales = mergedAdicMeta;

  const result = {
    fotoInicio,
    fotoFin,
    adicionales: adicionalesList
  };
  if (Object.keys(mergedMeta).length > 0) {
    result.metadata = mergedMeta;
  }
  return result;
}
window.mergeEvidencias = mergeEvidencias;

function gastoToRow(g) {
  let ordenId = null;
  if (g.ordenFolio) {
    try {
      const ordenes = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
      const match = ordenes.find(o => o.folio === g.ordenFolio || o.id === g.ordenFolio);
      if (match) ordenId = match.id;
    } catch(e) {}
  }

  return {
    id: g.id,
    usuario_id: isValidUUID(g.usuarioId) ? g.usuarioId : null,
    fecha: g.fecha || null,
    categoria: g.categoria || null,
    descripcion: g.descripcion || null,
    monto: Number(g.monto) || 0,
    metodo_pago: g.metodoPago || null,
    clara_tx_id: g.claraTxId || null,
    clara_merchant: g.claraMerchant || null,
    clara_card_last4: g.claraCardLast4 || null,
    orden_id: ordenId,
    uuid_fiscal: g.uuidFiscal || null,
    rfc_emisor: g.rfcEmisor || null,
    pdf_factura: g.pdfFactura || null,
    xml_factura: g.xmlFactura || null,
    evidencia: g.evidencia || null,
    estado: g.estado || 'Pendiente',
    comentarios_aprobacion: g.comentariosAprobacion || null,
    es_prueba: g.esPrueba || false,
    fecha_creacion: g.fechaCreacion || new Date().toISOString(),
    sat_data: g.satData || null
  };
}

function rowToGasto(g) {
  const userList = window.usuarios || (typeof usuarios !== 'undefined' ? usuarios : []);
  const u = userList.find(x => x.id === g.usuario_id);
  const nombreUsr = u ? u.nombre : 'Técnico';

  let ordenFolio = null;
  if (g.orden_id) {
    try {
      const ordenes = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
      const match = ordenes.find(o => o.id === g.orden_id);
      if (match) ordenFolio = match.folio;
    } catch(e) {}
  }

  return {
    id: g.id,
    _synced: true,
    usuarioId: g.usuario_id,
    nombreUsuario: nombreUsr,
    fecha: g.fecha,
    categoria: g.categoria,
    descripcion: g.descripcion,
    monto: g.monto,
    metodoPago: g.metodo_pago,
    claraTxId: g.clara_tx_id,
    claraMerchant: g.clara_merchant,
    claraCardLast4: g.clara_card_last4,
    ordenFolio: ordenFolio,
    uuidFiscal: g.uuid_fiscal,
    rfcEmisor: g.rfc_emisor,
    pdfFactura: g.pdf_factura,
    xmlFactura: g.xml_factura,
    evidencia: g.evidencia,
    estado: g.estado,
    comentariosAprobacion: g.comentarios_aprobacion,
    esPrueba: g.es_prueba,
    fechaCreacion: g.fecha_creacion,
    satData: g.sat_data || null
  };
}

function envioToRow(e) {
  if (!e) return {};
  let ticketId = e.ticketId || e.ticket_id || null;
  let clienteId = null;
  let sitioId = null;

  try {
    const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');

    if (e.cliente) {
      const matchCli = clientes.find(c => c.id === e.cliente || (c.nombre && c.nombre.trim().toLowerCase() === String(e.cliente).trim().toLowerCase()));
      if (matchCli) clienteId = matchCli.id;
    }
    if (e.sitio) {
      const matchSit = sitios.find(s => (s.cliente === clienteId || s.cliente === e.cliente || !s.cliente) && (s.id === e.sitio || (s.nombre && s.nombre.trim().toLowerCase() === String(e.sitio).trim().toLowerCase()) || (s.direccion && s.direccion.trim().toLowerCase() === String(e.sitio).trim().toLowerCase())));
      if (matchSit) {
        sitioId = matchSit.id;
      } else {
        const existById = sitios.find(s => s.id === e.sitio);
        if (existById) sitioId = existById.id;
      }
    }

    if (ticketId) {
      const tickets = JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
      const matchTkt = tickets.find(t => t.id === ticketId || t.folio === ticketId);
      if (matchTkt) ticketId = matchTkt.id;
    }
  } catch(err) {}

  return {
    id: e.id,
    folio: e.folio || null,
    es_prueba: !!(e.esPrueba || e.es_prueba || (typeof isTestData === 'function' && isTestData(e))),
    ticket_id: ticketId,
    cliente: clienteId,
    sitio: sitioId,
    paqueteria: e.paqueteria || 'DHL',
    guia_pedido: e.guiaPedido || e.guia_pedido || null,
    url_rastreo: e.urlRastreo || e.url_rastreo || null,
    fecha_envio: e.fechaEnvio || e.fecha_envio || e.fechaPedido || null,
    fecha_entrega: e.fechaEntrega || e.fecha_entrega || null,
    fecha_llegada: e.fechaLlegada || e.fecha_llegada || null,
    llego: !!e.llego,
    estatus: e.estatus || (e.llego ? 'Entregado' : ((e.guiaPedido || e.guia_pedido) ? 'En Tránsito' : 'En Preparación')),
    parts: e.parts || [],
    pdf_guia: e.pdfGuia || e.pdf_guia || null,
    notas: e.notas || null
  };
}
window.envioToRow = envioToRow;

function rowToEnvio(r) {
  let clienteNombre = '';
  let sitioNombre = '';
  let ticketFolio = '';

  try {
    const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
    const localTickets = JSON.parse(localStorage.getItem('sapi_tickets') || '[]');

    if (r.cliente) {
      const matchCli = clientes.find(c => c.id === r.cliente);
      clienteNombre = matchCli ? matchCli.nombre : r.cliente;
    }
    if (r.sitio) {
      const matchSit = sitios.find(s => s.id === r.sitio);
      sitioNombre = matchSit ? matchSit.nombre : r.sitio;
    }
    if (r.ticket_id) {
      const matchTkt = localTickets.find(t => t.id === r.ticket_id || t.folio === r.ticket_id);
      if (matchTkt) {
        ticketFolio = matchTkt.folio || matchTkt.id;
        if (!clienteNombre) clienteNombre = matchTkt.cliente || '';
        if (!sitioNombre) sitioNombre = matchTkt.sitio || '';
      }
    }
  } catch(err) {}

  return {
    id: r.id,
    folio: r.folio || '',
    esPrueba: !!(r.es_prueba || (typeof isTestData === 'function' && isTestData(r))),
    _synced: true,
    ticketId: r.ticket_id || '',
    ticketFolio: ticketFolio || (r.ticket_id ? (String(r.ticket_id).startsWith('TKT-') ? r.ticket_id : `TKT-${r.ticket_id}`) : 'Directo'),
    cliente: clienteNombre || 'Sin cliente',
    sitio: sitioNombre || 'General',
    paqueteria: r.paqueteria || 'Por Definir',
    guiaPedido: r.guia_pedido || '',
    urlRastreo: r.url_rastreo || '',
    fechaEnvio: r.fecha_envio || '',
    fechaPedido: r.fecha_envio || '',
    fechaEntrega: r.fecha_entrega || '',
    fechaLlegada: r.fecha_llegada || '',
    llego: !!r.llego,
    estatus: r.estatus || (r.llego ? 'Entregado' : (r.guia_pedido ? 'En Tránsito' : 'En Preparación')),
    parts: r.parts || [],
    pdfGuia: r.pdf_guia || '',
    notas: r.notas || ''
  };
}
window.rowToEnvio = rowToEnvio;


function clienteToRow(c) {
  return {
    id: c.id,
    nombre: c.nombre,
    rfc: c.rfc || null,
    email: c.email || null,
    telefono: c.telefono || null,
    id_fiscal: c.idFiscal || null
  };
}

function rowToCliente(c) {
  return {
    id: c.id, nombre: c.nombre, rfc: c.rfc, email: c.email,
    telefono: c.telefono, idFiscal: c.id_fiscal,
    sitios: [], maquinas: [],
    supervisoresAsignados: [], tecnicosAsignados: []
  };
}

function eventoToRow(e) {
  const isEvTest = !!(e.esPrueba || e.isTest || (e.tecnicoNombre && typeof isTestUser === 'function' && isTestUser({ nombre: e.tecnicoNombre })));
  let desc = e.descripcion || null;
  if (isEvTest && desc && !desc.includes('[PRUEBA]')) {
    desc = `[PRUEBA] ${desc}`;
  } else if (isEvTest && !desc) {
    desc = '[PRUEBA]';
  }

  return {
    id: toValidUUID(e.id),
    titulo: e.titulo || 'Evento',
    descripcion: desc,
    fecha_inicio: e.fechaInicio || e.fecha_inicio || e.start || new Date().toISOString(),
    fecha_fin: e.fechaFin || e.fecha_fin || e.end || null,
    todo_el_dia: !!(e.todoElDia || e.todo_el_dia || e.allDay),
    tipo: ['Junta', 'Capacitación', 'Vacaciones', 'Descanso', 'Otro', 'Servicio', 'Levantamiento', 'Traslado'].includes(e.tipo) ? e.tipo : 'Otro',
    tecnico_id: isValidUUID(e.tecnicoId || e.tecnico_id) ? (e.tecnicoId || e.tecnico_id) : null,
    tecnico_nombre: e.tecnicoNombre || e.tecnico_nombre || null,
    creado_por: isValidUUID(e.creadoPor || e.creado_por) ? (e.creadoPor || e.creado_por) : null,
    orden_id: e.ordenId || e.orden_id || null,
    color: e.color || null,
    fecha_creacion: e.fechaCreacion || e.fecha_creacion || new Date().toISOString()
  };
}

function rowToEvento(r) {
  const isEvTest = !!(
    (r.descripcion && (r.descripcion.includes('[PRUEBA]') || r.descripcion.includes('[TEST]'))) ||
    (r.titulo && (r.titulo.includes('[PRUEBA]') || r.titulo.includes('[TEST]'))) ||
    (r.tecnico_nombre && typeof isTestUser === 'function' && isTestUser({ nombre: r.tecnico_nombre }))
  );
  return {
    id: r.id,
    _synced: true,
    titulo: r.titulo,
    descripcion: r.descripcion,
    fechaInicio: r.fecha_inicio,
    start: r.fecha_inicio,
    fechaFin: r.fecha_fin,
    end: r.fecha_fin,
    todoElDia: r.todo_el_dia,
    allDay: r.todo_el_dia,
    tipo: r.tipo,
    tecnicoId: r.tecnico_id,
    tecnicoNombre: r.tecnico_nombre,
    creadoPor: r.creado_por,
    ordenId: r.orden_id,
    color: r.color,
    fechaCreacion: r.fecha_creacion,
    esPrueba: isEvTest,
    isTest: isEvTest
  };
}

function rowToBitacoraEntry(b) {
  if (!b || !b.id) return null;
  const datePortion = b.fecha ? String(b.fecha).substring(0, 10) : '';
  let tecnico = b.tecnico;
  let nota = b.nota || '';
  const hasExplicitBool = typeof b.realizado === 'boolean';
  let realizado = hasExplicitBool ? b.realizado : true;
  let programadoEntrada = b.programado_entrada || null;
  let programadoSalida = b.programado_salida || null;
  let desviacion = b.desviacion || null;
  let asignadoPorName = b.asignado_por || null;
  let fotoEntrada = b.foto_entrada || b.fotoEntrada || null;
  let fotoSalida = b.foto_salida || b.fotoSalida || null;
  let fotoEntradaMeta = b.foto_entrada_meta || b.fotoEntradaMeta || null;
  let fotoSalidaMeta = b.foto_salida_meta || b.fotoSalidaMeta || null;

  if (nota.includes('[Realizado: ')) {
    const match = nota.match(/(?:\r?\n|^)\[Realizado: (.*?)\]/);
    if (match) {
      if (!hasExplicitBool) realizado = match[1] === 'true';
      nota = nota.replace(/(?:\r?\n|^)\[Realizado: (.*?)\]/g, '');
    }
  } else if (!hasExplicitBool) {
    const esPendiente = nota.includes('Programado por supervisor') || nota.includes('Pendiente de llenado');
    realizado = !esPendiente;
  }

  if (nota.includes('[Prog: ')) {
    const match = nota.match(/(?:\r?\n|^)\[Prog: (.*?)-(.*?)\]/);
    if (match) {
      programadoEntrada = match[1];
      programadoSalida = match[2];
      nota = nota.replace(/(?:\r?\n|^)\[Prog: (.*?)-(.*?)\]/g, '');
    }
  }

  if (nota.includes('[Desv: ')) {
    const match = nota.match(/(?:\r?\n|^)\[Desv: (.*?)\]/);
    if (match) {
      desviacion = match[1];
      nota = nota.replace(/(?:\r?\n|^)\[Desv: (.*?)\]/g, '');
    }
  }

  if (nota.includes('[Técnico: ')) {
    const match = nota.match(/(?:\r?\n|^)\[Técnico: (.*?)\]/);
    if (match) {
      if (!tecnico) tecnico = match[1];
      nota = nota.replace(/(?:\r?\n|^)\[Técnico: (.*?)\]/g, '');
    }
  }

  if (nota.includes('[AsignadoPor: ')) {
    const match = nota.match(/(?:\r?\n|^)\[AsignadoPor: (.*?)\]/);
    if (match) {
      if (!asignadoPorName) asignadoPorName = match[1];
      nota = nota.replace(/(?:\r?\n|^)\[AsignadoPor: (.*?)\]/g, '');
    }
  }

  if (nota.includes('[FotoEntrada: ')) {
    const match = nota.match(/(?:\r?\n|^)\[FotoEntrada: ([^\]]+)\]/);
    if (match) {
      if (!fotoEntrada) fotoEntrada = match[1].trim();
      nota = nota.replace(/(?:\r?\n|^)\[FotoEntrada: [^\]]+\]/g, '');
    }
  }

  if (nota.includes('[FotoSalida: ')) {
    const match = nota.match(/(?:\r?\n|^)\[FotoSalida: ([^\]]+)\]/);
    if (match) {
      if (!fotoSalida) fotoSalida = match[1].trim();
      nota = nota.replace(/(?:\r?\n|^)\[FotoSalida: [^\]]+\]/g, '');
    }
  }

  if (nota.includes('[FotoEntradaMeta: ')) {
    const match = nota.match(/(?:\r?\n|^)\[FotoEntradaMeta: (\{[^\r\n]*\})\]/);
    if (match) {
      if (!fotoEntradaMeta) {
        try { fotoEntradaMeta = JSON.parse(match[1]); } catch (_) {}
      }
      nota = nota.replace(/(?:\r?\n|^)\[FotoEntradaMeta: \{[^\r\n]*\}\]/g, '');
    }
  }

  if (nota.includes('[FotoSalidaMeta: ')) {
    const match = nota.match(/(?:\r?\n|^)\[FotoSalidaMeta: (\{[^\r\n]*\})\]/);
    if (match) {
      if (!fotoSalidaMeta) {
        try { fotoSalidaMeta = JSON.parse(match[1]); } catch (_) {}
      }
      nota = nota.replace(/(?:\r?\n|^)\[FotoSalidaMeta: \{[^\r\n]*\}\]/g, '');
    }
  }

  // Solo promover a realizado si había desviación real reportada o si el booleano no venía explícito en false
  if (realizado === false && nota) {
    const notaLimpia = nota.replace(/(?:\r?\n|^)\[.*?\]/g, '').trim();
    const tieneEvidencia = Boolean(desviacion);
    if (tieneEvidencia || (!hasExplicitBool && notaLimpia && !notaLimpia.includes('Programado por supervisor') && !notaLimpia.includes('Pendiente de llenado') && notaLimpia.length > 15)) {
      realizado = true;
    }
  }

  return {
    id: b.id,
    fecha: datePortion,
    tecnico: tecnico,
    nota: nota,
    entrada: b.entrada,
    salida: b.salida,
    hora_inicio: b.hora_inicio,
    horas_traslado: b.horas_traslado,
    programadoHorasTraslado: b.programado_horas_traslado,
    hora_fin_regreso: b.hora_fin_regreso,
    horas_regreso: b.horas_regreso,
    programadoHorasRegreso: b.programado_horas_regreso,
    tipo: b.tipo || 'Servicio',
    realizado: realizado,
    programadoEntrada: programadoEntrada,
    programadoSalida: programadoSalida,
    desviacion: desviacion,
    asignadoPorName: asignadoPorName,
    fotoEntrada: fotoEntrada || null,
    fotoEntradaMeta: fotoEntradaMeta || null,
    fotoSalida: fotoSalida || null,
    fotoSalidaMeta: fotoSalidaMeta || null
  };
}
window.rowToBitacoraEntry = rowToBitacoraEntry;


// ─── Cola de Sincronización Offline ──────────────────────────

function isSameQueueItem(a, b) {
  if (!a || !b) return false;
  if (a.table !== b.table || a.action !== b.action) return false;
  if (a.table === 'roles' || a.table === 'kits_servicio' || a.table === 'kits_servicio_sandbox' || a.table === 'machotes_servicio') return true;
  const aId = a.data ? (a.data.id || a.data.idInterno || a.data.serie || a.data.folio || a.data.numero_cotizacion || a.data.numero_pedido) : (a.id || null);
  const bId = b.data ? (b.data.id || b.data.idInterno || b.data.serie || b.data.folio || b.data.numero_cotizacion || b.data.numero_pedido) : (b.id || null);
  if (aId !== null && bId !== null && aId !== undefined && bId !== undefined) {
    return String(aId) === String(bId);
  }
  if (a.timestamp && b.timestamp) {
    return a.timestamp === b.timestamp;
  }
  return false;
}
window.isSameQueueItem = isSameQueueItem;

function getSyncQueue() {
  try {
    return JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
  } catch(e) {
    return [];
  }
}

function saveSyncQueue(queue) {
  localStorage.setItem('sapi_sync_queue', JSON.stringify(queue));
  updateSyncStatusUI();
  if (Array.isArray(queue) && queue.length > 0 && typeof window.solicitarBackgroundSync === 'function') {
    window.solicitarBackgroundSync('sapi-background-sync');
  }
}

window.limpiarColaSincronizacion = function() {
  localStorage.removeItem('sapi_sync_queue');
  updateSyncStatusUI();
  console.log('[Sync] Cola de sincronización local vaciada manualmente.');
};

// Autodepuración de elementos de prueba corruptos o que han fallado de forma irrecuperable
(function autoSanitizeSyncQueue() {
  try {
    const rawQueue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
    if (Array.isArray(rawQueue) && rawQueue.length > 0) {
      const cleanQueue = rawQueue.filter(item => {
        if (!item || !item.data) return false;
        // Tablas directas en línea (tickets, ordenes) no deben acumularse en la cola offline
        if (item.table === 'ordenes' || item.table === 'tickets') return false;
        const folioStr = String(item.data.folio || item.data.id || '');
        const isTest = folioStr.includes('PRUEBA') || folioStr.includes('TEST');
        if (isTest && (item.retries > 0 || item.lastError)) {
          console.warn('[Sync] Depurando orden de prueba corrupta de la cola local:', folioStr);
          return false;
        }
        return true;
      }).slice(0, 30); // Limitar a máximo 30 elementos para evitar colapso de memoria
      if (cleanQueue.length !== rawQueue.length) {
        localStorage.setItem('sapi_sync_queue', JSON.stringify(cleanQueue));
        console.log(`[Sync] Depuración inicial: ${rawQueue.length - cleanQueue.length} elemento(s) no válidos descartados.`);
      }
    }
  } catch(e) {}
})();

function coalesceSyncQueue(queue) {
  if (!Array.isArray(queue) || queue.length <= 1) return queue || [];
  const map = new Map();
  const result = [];
  
  for (const item of queue) {
    if (!item) continue;
    const itemId = item.data ? (item.data.id || item.data.idInterno || item.data.serie || item.data.folio || item.data.numero_cotizacion || item.data.numero_pedido) : (item.id || null);
    if (itemId && item.table) {
      const key = `${item.table}::${item.action}::${itemId}`;
      if (map.has(key)) {
        const prevIdx = map.get(key);
        result[prevIdx] = item;
      } else {
        map.set(key, result.length);
        result.push(item);
      }
    } else {
      result.push(item);
    }
  }
  return result;
}

function addToSyncQueue(table, action, data) {
  const queue = getSyncQueue();
  const newItem = { table, action, data, timestamp: Date.now() };
  const existingIdx = queue.findIndex(item => isSameQueueItem(item, newItem));
  if (existingIdx > -1) {
    if (queue[existingIdx].action === 'delete' && action === 'upsert') {
      // mantener el delete pendiente si ya está ahí
    } else {
      queue[existingIdx] = newItem;
    }
  } else {
    queue.push(newItem);
  }
  saveSyncQueue(queue);
}
window.addToSyncQueue = addToSyncQueue;

function removeFromSyncQueue(table, id) {
  if (!table || !id) return;
  const queue = getSyncQueue();
  const filtered = queue.filter(item => !(item && item.table === table && item.action === 'upsert' && (item.data?.id === id || item.id === id)));
  if (filtered.length !== queue.length) {
    saveSyncQueue(filtered);
  }
}
window.removeFromSyncQueue = removeFromSyncQueue;

/**
 * Sincroniza de forma prioritaria y no destructiva las firmas de una orden hacia Storage + orden_firmas.
 * - Nunca sobrescribe una firma remota existente con null (salvo marca explícita '__DELETED__').
 * - Falla explícitamente si la subida a Storage o el upsert en orden_firmas fallan (nunca traga el error).
 */
async function syncOrdenFirmaDirecta(item) {
  const sb = window.supabaseClient;
  if (!sb || !item || !item.id) {
    return { ok: false, error: 'Sin cliente Supabase o sin ID de orden' };
  }
  const ordId = item.id;
  let firmaTecUrl = item.firma_tecnico_base64 || null;
  let firmaCliUrl = item.firma_cliente_base64 || null;

  // 1. Recuperar firmas ya guardadas en Supabase para nunca sobrescribir con null desde otro dispositivo
  try {
    const { data: existingFirm } = await sb
      .from('orden_firmas')
      .select('firma_tecnico_url, firma_cliente_url, nombre_firmante, fecha_firma')
      .eq('orden_id', ordId)
      .maybeSingle();
    if (existingFirm) {
      if (firmaTecUrl !== '__DELETED__' && !firmaTecUrl && existingFirm.firma_tecnico_url) {
        firmaTecUrl = existingFirm.firma_tecnico_url;
        item.firma_tecnico_base64 = existingFirm.firma_tecnico_url;
      }
      if (firmaCliUrl !== '__DELETED__' && !firmaCliUrl && existingFirm.firma_cliente_url) {
        firmaCliUrl = existingFirm.firma_cliente_url;
        item.firma_cliente_base64 = existingFirm.firma_cliente_url;
      }
      if (!item.firma_cliente_nombre && existingFirm.nombre_firmante) {
        item.firma_cliente_nombre = existingFirm.nombre_firmante;
      }
    }
  } catch (eExist) {
    console.warn('[Firmas] No se pudo verificar orden_firmas previo:', eExist?.message || eExist);
  }

  if (!firmaTecUrl && !firmaCliUrl && firmaTecUrl !== '__DELETED__' && firmaCliUrl !== '__DELETED__') {
    return { ok: true, skipped: true };
  }

  // 2. Subir firmas base64 a Storage (fallar explícitamente si Storage no devuelve URL)
  if (firmaTecUrl && typeof firmaTecUrl === 'string' && firmaTecUrl.startsWith('data:')) {
    if (typeof window === 'undefined' || typeof window.uploadBase64ToStorage !== 'function') {
      return { ok: false, error: 'uploadBase64ToStorage no disponible' };
    }
    const url = await window.uploadBase64ToStorage(firmaTecUrl, 'evidencias', `firmas/firma_tec_${ordId}.png`);
    if (!url) {
      return { ok: false, error: 'No se pudo subir la firma del técnico a Storage' };
    }
    firmaTecUrl = url;
    item.firma_tecnico_base64 = url;
  }

  if (firmaCliUrl && typeof firmaCliUrl === 'string' && firmaCliUrl.startsWith('data:')) {
    if (typeof window === 'undefined' || typeof window.uploadBase64ToStorage !== 'function') {
      return { ok: false, error: 'uploadBase64ToStorage no disponible' };
    }
    const url = await window.uploadBase64ToStorage(firmaCliUrl, 'evidencias', `firmas/firma_cli_${ordId}.png`);
    if (!url) {
      return { ok: false, error: 'No se pudo subir la firma del cliente a Storage' };
    }
    firmaCliUrl = url;
    item.firma_cliente_base64 = url;
  }

  // 3. Guardar registro en orden_firmas
  const firmaPayload = {
    orden_id: ordId,
    firma_cliente_url: firmaCliUrl === '__DELETED__' ? null : (firmaCliUrl || null),
    nombre_firmante: firmaCliUrl === '__DELETED__' ? null : (item.firma_cliente_nombre || null),
    puesto_firmante: null,
    firma_tecnico_url: firmaTecUrl === '__DELETED__' ? null : (firmaTecUrl || null),
    fecha_firma: item.firma_cliente_fecha || item.firma_tecnico_fecha || new Date().toISOString()
  };

  const { error: upsertFirmErr } = await sb.from('orden_firmas').upsert(firmaPayload, { onConflict: 'orden_id' });
  if (upsertFirmErr) {
    return { ok: false, error: upsertFirmErr.message || 'Error guardando orden_firmas' };
  }

  // 4. Actualizar estado de la orden en Supabase de inmediato si cambió (ej. Completado)
  if (item.estado) {
    try {
      await sb.from('ordenes').update({ estado: item.estado }).eq('id', ordId);
    } catch (eEst) {
      console.warn('[Firmas] No se pudo actualizar estado de orden tras guardar firma:', eEst?.message || eEst);
    }
  }

  // 5. Persistir las URLs definitivas en almacenamiento local
  try {
    const localItems = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
    const idx = localItems.findIndex(i => i && i.id === ordId);
    if (idx > -1) {
      localItems[idx].firma_tecnico_base64 = item.firma_tecnico_base64;
      localItems[idx].firma_cliente_base64 = item.firma_cliente_base64;
      localItems[idx].firma_cliente_nombre = item.firma_cliente_nombre || localItems[idx].firma_cliente_nombre;
      localItems[idx].estado = item.estado || localItems[idx].estado;
      localStorage.setItem('sapi_ordenes', JSON.stringify(localItems));
    }
  } catch (eLoc) {}

  return { ok: true, firmaTecUrl, firmaCliUrl };
}
window.syncOrdenFirmaDirecta = syncOrdenFirmaDirecta;

/**
 * Sube a Supabase Storage cualquier archivo base64 (data:) pendiente en una orden:
 * - evidenciaBase64 (legacy)
 * - evidencias.fotoInicio, evidencias.fotoFin, evidencias.adicionales[]
 * - cierre_papel_pdf
 * - ref_utilizadas[].fotoUrl
 * Persiste en localStorage las URLs definitivas que sí subieron y reporta
 * explícitamente cualquier archivo que haya fallado (ok: false) para nunca perder datos.
 */
async function syncOrdenMediaDirecta(item) {
  if (!item || !item.id) return { ok: true, updatedAny: false, failedFields: [] };
  if (typeof window === 'undefined' || typeof window.uploadBase64ToStorage !== 'function') {
    const hasPendingData =
      (typeof item.evidenciaBase64 === 'string' && item.evidenciaBase64.startsWith('data:')) ||
      (typeof item.cierre_papel_pdf === 'string' && item.cierre_papel_pdf.startsWith('data:')) ||
      (item.evidencias && (
        (typeof item.evidencias.fotoInicio === 'string' && item.evidencias.fotoInicio.startsWith('data:')) ||
        (typeof item.evidencias.fotoFin === 'string' && item.evidencias.fotoFin.startsWith('data:')) ||
        (Array.isArray(item.evidencias.adicionales) && item.evidencias.adicionales.some(u => typeof u === 'string' && u.startsWith('data:')))
      )) ||
      (Array.isArray(item.ref_utilizadas) && item.ref_utilizadas.some(r => r && typeof r.fotoUrl === 'string' && r.fotoUrl.startsWith('data:'))) ||
      (Array.isArray(item.bitacora) && item.bitacora.some(b => b && (
        (typeof b.fotoEntrada === 'string' && b.fotoEntrada.startsWith('data:')) ||
        (typeof b.fotoSalida === 'string' && b.fotoSalida.startsWith('data:'))
      )));
    return { ok: !hasPendingData, updatedAny: false, failedFields: hasPendingData ? ['uploadBase64ToStorage'] : [] };
  }

  const ordId = item.id;
  let updatedAny = false;
  const failedFields = [];

  // 1. Evidencia antigua / fallback
  if (typeof item.evidenciaBase64 === 'string' && item.evidenciaBase64.startsWith('data:')) {
    try {
      const fileName = `orden_${ordId}_${Date.now()}.png`;
      const publicUrl = await window.uploadBase64ToStorage(item.evidenciaBase64, 'evidencias', `ordenes/${fileName}`);
      if (publicUrl) {
        item.evidenciaBase64 = publicUrl;
        updatedAny = true;
      } else {
        failedFields.push('evidenciaBase64');
      }
    } catch (stErr) {
      console.error('[Storage] Error subiendo evidenciaBase64:', stErr);
      failedFields.push('evidenciaBase64');
    }
  }

  // 2. Evidencias fotográficas (fotoInicio, fotoFin, adicionales)
  if (item.evidencias && typeof item.evidencias === 'object') {
    if (typeof item.evidencias.fotoInicio === 'string' && item.evidencias.fotoInicio.startsWith('data:')) {
      try {
        const fileName = `fotoInicio_${ordId}_${Date.now()}.jpg`;
        const publicUrl = await window.uploadBase64ToStorage(item.evidencias.fotoInicio, 'evidencias', `ordenes/${ordId}/${fileName}`);
        if (publicUrl) {
          item.evidencias.fotoInicio = publicUrl;
          updatedAny = true;
        } else {
          failedFields.push('evidencias.fotoInicio');
        }
      } catch (stErr) {
        console.error('[Storage] Error subiendo fotoInicio:', stErr);
        failedFields.push('evidencias.fotoInicio');
      }
    }

    if (typeof item.evidencias.fotoFin === 'string' && item.evidencias.fotoFin.startsWith('data:')) {
      try {
        const fileName = `fotoFin_${ordId}_${Date.now()}.jpg`;
        const publicUrl = await window.uploadBase64ToStorage(item.evidencias.fotoFin, 'evidencias', `ordenes/${ordId}/${fileName}`);
        if (publicUrl) {
          item.evidencias.fotoFin = publicUrl;
          updatedAny = true;
        } else {
          failedFields.push('evidencias.fotoFin');
        }
      } catch (stErr) {
        console.error('[Storage] Error subiendo fotoFin:', stErr);
        failedFields.push('evidencias.fotoFin');
      }
    }

    if (Array.isArray(item.evidencias.adicionales) && item.evidencias.adicionales.length > 0) {
      for (let i = 0; i < item.evidencias.adicionales.length; i++) {
        const imgUrl = item.evidencias.adicionales[i];
        if (typeof imgUrl === 'string' && imgUrl.startsWith('data:')) {
          try {
            const fileName = `adicional_${i}_${ordId}_${Date.now()}.jpg`;
            const publicUrl = await window.uploadBase64ToStorage(imgUrl, 'evidencias', `ordenes/${ordId}/${fileName}`);
            if (publicUrl) {
              item.evidencias.adicionales[i] = publicUrl;
              updatedAny = true;
            } else {
              failedFields.push(`evidencias.adicionales[${i}]`);
            }
          } catch (stErr) {
            console.error('[Storage] Error subiendo foto adicional:', stErr);
            failedFields.push(`evidencias.adicionales[${i}]`);
          }
        }
      }
    }
  }

  // 3. PDF de Cierre en Papel (si quedó guardado como data: por fallo de red/timeout)
  if (typeof item.cierre_papel_pdf === 'string' && item.cierre_papel_pdf.startsWith('data:')) {
    try {
      const fileName = `cierre_papel_${ordId}_${Date.now()}.pdf`;
      const publicUrl = await window.uploadBase64ToStorage(item.cierre_papel_pdf, 'evidencias', `ordenes/${ordId}/${fileName}`);
      if (publicUrl) {
        item.cierre_papel_pdf = publicUrl;
        updatedAny = true;
      } else {
        failedFields.push('cierre_papel_pdf');
      }
    } catch (stErr) {
      console.error('[Storage] Error subiendo cierre_papel_pdf:', stErr);
      failedFields.push('cierre_papel_pdf');
    }
  }

  // 4. Fotografías de refacciones utilizadas guardadas offline como data:
  if (Array.isArray(item.ref_utilizadas) && item.ref_utilizadas.length > 0) {
    for (let i = 0; i < item.ref_utilizadas.length; i++) {
      const ref = item.ref_utilizadas[i];
      if (ref && typeof ref.fotoUrl === 'string' && ref.fotoUrl.startsWith('data:')) {
        try {
          const fileName = `refaccion_${ordId}_${i}_${Date.now()}.jpg`;
          const publicUrl = await window.uploadBase64ToStorage(ref.fotoUrl, 'evidencias', `refacciones/${fileName}`);
          if (publicUrl) {
            ref.fotoUrl = publicUrl;
            updatedAny = true;
          } else {
            failedFields.push(`ref_utilizadas[${i}].fotoUrl`);
          }
        } catch (stErr) {
          console.error('[Storage] Error subiendo foto de refacción:', stErr);
          failedFields.push(`ref_utilizadas[${i}].fotoUrl`);
        }
      }
    }
  }

  // 5. Fotografías de Entrada y Salida de Bitácora guardadas offline como data:
  if (Array.isArray(item.bitacora) && item.bitacora.length > 0) {
    for (let i = 0; i < item.bitacora.length; i++) {
      const bit = item.bitacora[i];
      if (!bit) continue;
      if (typeof bit.fotoEntrada === 'string' && bit.fotoEntrada.startsWith('data:')) {
        try {
          const fileName = `bitacora_entrada_${ordId}_${i}_${Date.now()}.jpg`;
          const publicUrl = await window.uploadBase64ToStorage(bit.fotoEntrada, 'evidencias', `ordenes/${ordId}/${fileName}`);
          if (publicUrl) {
            bit.fotoEntrada = publicUrl;
            updatedAny = true;
          } else {
            failedFields.push(`bitacora[${i}].fotoEntrada`);
          }
        } catch (stErr) {
          console.error('[Storage] Error subiendo foto de entrada de bitácora:', stErr);
          failedFields.push(`bitacora[${i}].fotoEntrada`);
        }
      }
      if (typeof bit.fotoSalida === 'string' && bit.fotoSalida.startsWith('data:')) {
        try {
          const fileName = `bitacora_salida_${ordId}_${i}_${Date.now()}.jpg`;
          const publicUrl = await window.uploadBase64ToStorage(bit.fotoSalida, 'evidencias', `ordenes/${ordId}/${fileName}`);
          if (publicUrl) {
            bit.fotoSalida = publicUrl;
            updatedAny = true;
          } else {
            failedFields.push(`bitacora[${i}].fotoSalida`);
          }
        } catch (stErr) {
          console.error('[Storage] Error subiendo foto de salida de bitácora:', stErr);
          failedFields.push(`bitacora[${i}].fotoSalida`);
        }
      }
    }
  }

  // Persistir en localStorage y memoria cualquier URL que sí se haya subido
  if (updatedAny) {
    try {
      const localOrd = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
      const idx = localOrd.findIndex(o => o && o.id === ordId);
      if (idx > -1) {
        if (item.evidenciaBase64 && !String(item.evidenciaBase64).startsWith('data:')) {
          localOrd[idx].evidenciaBase64 = item.evidenciaBase64;
        }
        if (item.evidencias) {
          localOrd[idx].evidencias = { ...(localOrd[idx].evidencias || {}), ...item.evidencias };
        }
        if (item.cierre_papel_pdf && !String(item.cierre_papel_pdf).startsWith('data:')) {
          localOrd[idx].cierre_papel_pdf = item.cierre_papel_pdf;
        }
        if (Array.isArray(item.ref_utilizadas)) {
          localOrd[idx].ref_utilizadas = item.ref_utilizadas;
        }
        if (Array.isArray(item.bitacora)) {
          localOrd[idx].bitacora = item.bitacora;
        }
        localStorage.setItem('sapi_ordenes', JSON.stringify(localOrd));
      }
    } catch (eLoc) {}
    try {
      const memList = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes : (Array.isArray(window.ordenes) ? window.ordenes : null);
      if (memList) {
        const mIdx = memList.findIndex(o => o && o.id === ordId);
        if (mIdx > -1) {
          if (item.evidenciaBase64 && !String(item.evidenciaBase64).startsWith('data:')) memList[mIdx].evidenciaBase64 = item.evidenciaBase64;
          if (item.evidencias) memList[mIdx].evidencias = { ...(memList[mIdx].evidencias || {}), ...item.evidencias };
          if (item.cierre_papel_pdf && !String(item.cierre_papel_pdf).startsWith('data:')) memList[mIdx].cierre_papel_pdf = item.cierre_papel_pdf;
          if (Array.isArray(item.ref_utilizadas)) memList[mIdx].ref_utilizadas = item.ref_utilizadas;
          if (Array.isArray(item.bitacora)) memList[mIdx].bitacora = item.bitacora;
        }
      }
    } catch (eMem) {}
  }

  return { ok: failedFields.length === 0, updatedAny, failedFields };
}
window.syncOrdenMediaDirecta = syncOrdenMediaDirecta;

window.obtenerSiguienteFolioTicket = async function(esPrueba = false) {
  const sb = window.supabaseClient;
  if (sb && typeof sb.rpc === 'function') {
    try {
      const { data, error } = await sb.rpc('obtener_siguiente_folio_ticket', { p_es_prueba: Boolean(esPrueba) });
      if (!error && data && typeof data === 'string' && data.startsWith(esPrueba ? 'TKT-PRUEBA-' : 'TKT-')) {
        return data;
      }
      if (error) {
        console.warn('[Folio RPC] RPC obtener_siguiente_folio_ticket retornó advertencia:', error.message);
      }
    } catch (e) {
      console.warn('[Folio RPC] Error ejecutando RPC en Supabase:', e);
    }
  }

  // Fallback 1: Si hay cliente Supabase activo, consultar directamente el folio máximo de la tabla tickets
  if (sb) {
    try {
      const yearStr = new Date().getFullYear().toString().slice(-2);
      const prefix = esPrueba ? 'TKT-PRUEBA-' : `TKT-${yearStr}`;
      const { data: maxRows, error: maxErr } = await sb
        .from('tickets')
        .select('folio')
        .like('folio', `${prefix}%`)
        .order('folio', { ascending: false })
        .limit(30);
      
      if (!maxErr && Array.isArray(maxRows) && maxRows.length > 0) {
        let maxNum = 0;
        maxRows.forEach(r => {
          if (r && r.folio && r.folio.startsWith(prefix)) {
            const numPart = parseInt(r.folio.substring(prefix.length), 10);
            if (!isNaN(numPart) && numPart > maxNum) maxNum = numPart;
          }
        });
        if (maxNum > 0) {
          return `${prefix}${(maxNum + 1).toString().padStart(3, '0')}`;
        }
      }
    } catch (e) {
      console.warn('[Folio Supabase Query] Error consultando máximo:', e);
    }
  }

  // Fallback 2 (Offline): Calcular desde la memoria local / localStorage
  const tkts = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets : (JSON.parse(localStorage.getItem('sapi_tickets') || '[]'));
  const yearStr = new Date().getFullYear().toString().slice(-2);
  const prefix = esPrueba ? 'TKT-PRUEBA-' : `TKT-${yearStr}`;
  const ticketsDelAnio = tkts.filter(t => t && t.folio && t.folio.startsWith(prefix));
  let maxConsecutivo = 0;
  ticketsDelAnio.forEach(t => {
    const numStr = t.folio.substring(prefix.length);
    const num = parseInt(numStr, 10);
    if (!isNaN(num) && num > maxConsecutivo) maxConsecutivo = num;
  });
  return `${prefix}${(maxConsecutivo + 1).toString().padStart(3, '0')}`;
};

const _ordenPushQueues = new Map();

window.pushToSupabase = async function(tabla, item, options = {}) {
  if (tabla === 'ordenes' && item && item.id) {
    const key = String(item.id);
    const lastOp = _ordenPushQueues.get(key) || Promise.resolve();
    const currentOp = (async () => {
      await lastOp.catch(() => {});
      return _executePushToSupabase(tabla, item, options);
    })();
    _ordenPushQueues.set(key, currentOp);
    return currentOp;
  }
  return _executePushToSupabase(tabla, item, options);
};

async function _executePushToSupabase(tabla, item, options = {}) {
  // La telemetría es no-crítica: se envía directo sin cola para evitar
  // acumulación de errores "Failed to fetch" en la UI.
  if (tabla === 'sapi_telemetry') {
    const sb = window.supabaseClient;
    if (!sb) return;
    try {
      const sessionRes = await sb.auth.getSession().catch(() => null);
      if (!sessionRes || !sessionRes.data || !sessionRes.data.session) return;
      const payload = {
        id: item.id,
        user_id: item.userId,
        user_name: item.userName,
        user_role: item.userRole,
        action: item.action,
        details: item.details || {},
        timestamp: item.timestamp,
        user_agent: item.userAgent
      };
      sb.from('sapi_telemetry').upsert(payload, { onConflict: 'id' }).then(() => {}).catch(() => {});
    } catch (e) { /* silencioso */ }
    return;
  }

  // Determinar si la operación debe ser ONLINE-ONLY (directa a Supabase sin encolar offline)
  let isOnlineOnly = false;
  
  if (tabla === 'tickets' || tabla === 'ordenes' || tabla === 'ideas_fallas' || tabla === 'envios' || tabla === 'rentas' || tabla === 'servicios_preventivos' || tabla === 'servicios_no_preventivos' || tabla === 'calendario_eventos' || tabla === 'orden_bitacora' || tabla === 'kits_servicio' || tabla === 'kits_servicio_sandbox' || tabla === 'machotes_servicio' || tabla === 'config' || tabla === 'cotizador' || tabla === 'cotizador_config') {
    isOnlineOnly = true;
  }

  if (isOnlineOnly) {
    const sb = window.supabaseClient;
    const isOffline = (typeof navigator !== 'undefined' && !navigator.onLine) || !sb;
    if (isOffline) {
      if (tabla === 'ordenes' || tabla === 'tickets' || tabla === 'levantamientos' || tabla === 'calendario_eventos' || tabla === 'orden_bitacora' || tabla === 'rentas' || tabla === 'servicios_preventivos' || tabla === 'servicios_no_preventivos' || tabla === 'envios' || tabla === 'ideas_fallas' || tabla === 'kits_servicio' || tabla === 'kits_servicio_sandbox' || tabla === 'machotes_servicio' || tabla === 'config' || tabla === 'cotizador') {
        console.warn(`[Direct Push] Sin conexión con la base de datos para guardar en ${tabla}. Encolando en sync queue local.`);
        addToSyncQueue(tabla, 'upsert', item);
        if (typeof window.mostrarNotificacion === 'function' && tabla !== 'calendario_eventos' && tabla !== 'orden_bitacora') {
          window.mostrarNotificacion(`Guardado localmente. Se sincronizará al recuperar conexión.`, 'info');
        }
        return { offlineQueued: true };
      }
      if (typeof window.mostrarNotificacion === 'function') {
        window.mostrarNotificacion(`No hay conexión con la base de datos para guardar en ${tabla}.`, 'error');
      }
      throw new Error('No hay conexión con la base de datos.');
    }
    
    // Protección contra payloads parciales en órdenes (ej. { id, reembolso_km: true }):
    // hidratar con la copia completa local para jamás sobrescribir con nulls en Supabase.
    let mediaSyncOk = true;
    if (tabla === 'ordenes' && item && item.id) {
      if (!item.folio && !item.cliente) {
        try {
          let fullOrd = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes.find(x => x && x.id === item.id) : null;
          if (!fullOrd && Array.isArray(window.ordenes)) fullOrd = window.ordenes.find(x => x && x.id === item.id);
          if (!fullOrd) {
            const locList = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
            fullOrd = locList.find(x => x && x.id === item.id);
          }
          if (fullOrd) {
            item = { ...fullOrd, ...item };
          }
        } catch (eHyd) {}
      }

      // Subir cualquier foto/PDF base64 (evidencias, cierre_papel_pdf, ref_utilizadas) ANTES de que ordenToRow limpie los data:
      try {
        const mediaRes = await syncOrdenMediaDirecta(item);
        if (!mediaRes || !mediaRes.ok) {
          mediaSyncOk = false;
          console.warn('[Direct Push] Algunos archivos multimedia de orden no pudieron subirse a Storage:', mediaRes?.failedFields || []);
        }
      } catch (eMedia) {
        mediaSyncOk = false;
        console.warn('[Direct Push] Error subiendo archivos multimedia de orden:', eMedia?.message || eMedia);
      }
    }

    // Mapear el objeto de negocio a fila de Supabase si aplica
    let targetTabla = tabla;
    let row = item;
    if (tabla === 'kits_servicio' || tabla === 'machotes_servicio') {
      targetTabla = 'config';
      row = { id: 'kits_servicio', data: item, updated_at: new Date().toISOString() };
    } else if (tabla === 'kits_servicio_sandbox') {
      targetTabla = 'config';
      row = { id: 'kits_servicio_sandbox', data: item, updated_at: new Date().toISOString() };
    } else if (tabla === 'cotizador' || tabla === 'cotizador_config') {
      targetTabla = 'config';
      row = { id: 'cotizador', data: item.data !== undefined ? item.data : item, updated_at: new Date().toISOString() };
    } else if (tabla === 'config') {
      if (item && item.id && item.data !== undefined) {
        row = { id: item.id, data: item.data, updated_at: new Date().toISOString() };
      } else {
        row = { id: 'main', data: item, updated_at: new Date().toISOString() };
      }
    } else if (tabla === 'ordenes' && typeof window.ordenToRow === 'function') {
      row = window.ordenToRow(item);
    } else if (tabla === 'tickets' && typeof window.ticketToRow === 'function') {
      await syncTicketCotizacionesPdfs(item);
      row = window.ticketToRow(item);
    } else if (tabla === 'levantamientos' && typeof window.levantamientoToRow === 'function') {
      row = window.levantamientoToRow(item);
    } else if (tabla === 'rentas' && typeof window.rentaToRow === 'function') {
      row = window.rentaToRow(item);
    } else if (tabla === 'servicios_preventivos' && typeof window.servicioPreventivoToRow === 'function') {
      row = window.servicioPreventivoToRow(item);
    } else if (tabla === 'servicios_no_preventivos' && typeof window.servicioNoPreventivoToRow === 'function') {
      row = window.servicioNoPreventivoToRow(item);
    } else if (tabla === 'envios' && typeof window.envioToRow === 'function') {
      row = window.envioToRow(item);
    } else if (tabla === 'calendario_eventos' && typeof eventoToRow === 'function') {
      row = eventoToRow(item);
    }
    
    // Pre-validación proactiva de claves foráneas para evitar HTTP 409 Conflict y violaciones FK
    if (tabla === 'tickets') {
      if (row.sitio) {
        const isUuid = isValidUUID(row.sitio);
        const validSitios = window._supaValidSitioIds || (typeof sitiosDb !== 'undefined' && Array.isArray(sitiosDb) ? new Set(sitiosDb.map(s => s.id).filter(Boolean)) : null);
        if (!isUuid || (validSitios && validSitios.size > 0 && !validSitios.has(row.sitio))) {
          row.sitio = null;
        }
      }
      if (row.cliente) {
        const isUuidCli = isValidUUID(row.cliente);
        const validClientes = window._supaValidClienteIds || (typeof clientes !== 'undefined' && Array.isArray(clientes) ? new Set(clientes.map(c => c.id).filter(Boolean)) : null);
        if (!isUuidCli && (!validClientes || !validClientes.has(row.cliente))) {
          row.cliente = null;
        }
      }
    } else if (tabla === 'ordenes') {
      if (row.sitio_id) {
        const isUuidSitio = isValidUUID(row.sitio_id);
        const validSitios = window._supaValidSitioIds || (typeof sitiosDb !== 'undefined' && Array.isArray(sitiosDb) ? new Set(sitiosDb.map(s => s.id).filter(Boolean)) : null);
        if (!isUuidSitio || (validSitios && validSitios.size > 0 && !validSitios.has(row.sitio_id))) {
          row.sitio_id = null;
        }
      }
      if (row.maquinaria_id) {
        const validMaq = window._supaValidMaquinariaIds || (typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb) ? new Set(maquinariaDb.map(m => m.id).filter(Boolean)) : null);
        if (validMaq && validMaq.size > 0 && !validMaq.has(row.maquinaria_id)) {
          row.maquinaria_id = null;
        }
      }
      if (row.cliente) {
        const isUuidCli = isValidUUID(row.cliente);
        const validClientes = window._supaValidClienteIds || (typeof clientes !== 'undefined' && Array.isArray(clientes) ? new Set(clientes.map(c => c.id).filter(Boolean)) : null);
        if (!isUuidCli && (!validClientes || !validClientes.has(row.cliente))) {
          row.cliente = null;
        }
      }
    }
    
    // Consolidación de evidencias, cierre en papel y estado para órdenes (prevenir pérdida/degradación por dispositivo desactualizado)
    if (tabla === 'ordenes' && row.id) {
      try {
        const { data: dbCurrent } = await sb
          .from('ordenes')
          .select('evidencias, estado, cierre_papel_pdf, cierre_papel_motivo, cierre_papel_usuario, cierre_papel_fecha, cierre_papel_tecnicos_horas')
          .eq('id', row.id)
          .maybeSingle();

        if (dbCurrent) {
          let mergedLocalDirty = false;
          if (dbCurrent.evidencias) {
            const excluded = item._evidenciasEliminadas || [];
            const mergedEv = mergeEvidencias(dbCurrent.evidencias, row.evidencias, excluded);
            row.evidencias = mergedEv;
            if (item && item.evidencias) {
              item.evidencias = { ...mergedEv };
            }
            mergedLocalDirty = true;
          }

          // Proteger cierre_papel_pdf contra sobrescritura con null desde otro dispositivo
          if (dbCurrent.cierre_papel_pdf && !row.cierre_papel_pdf && !item._cierrePapelEliminado) {
            row.cierre_papel_pdf = dbCurrent.cierre_papel_pdf;
            row.cierre_papel_motivo = row.cierre_papel_motivo || dbCurrent.cierre_papel_motivo || null;
            row.cierre_papel_usuario = row.cierre_papel_usuario || dbCurrent.cierre_papel_usuario || null;
            row.cierre_papel_fecha = row.cierre_papel_fecha || dbCurrent.cierre_papel_fecha || null;
            row.cierre_papel_tecnicos_horas = row.cierre_papel_tecnicos_horas || dbCurrent.cierre_papel_tecnicos_horas || null;
            if (item) {
              item.cierre_papel_pdf = row.cierre_papel_pdf;
              item.cierre_papel_motivo = row.cierre_papel_motivo;
              item.cierre_papel_usuario = row.cierre_papel_usuario;
              item.cierre_papel_fecha = row.cierre_papel_fecha;
              item.cierre_papel_tecnicos_horas = row.cierre_papel_tecnicos_horas;
            }
            mergedLocalDirty = true;
          }

          // Proteger estado contra degradación accidental desde un dispositivo sin firmas/cierre sincronizados
          const allowDowngrade = Boolean(options.allowStateDowngrade || (item && item._allowStateDowngrade));
          if (!allowDowngrade && dbCurrent.estado) {
            const stateRank = (st) => {
              const s = String(st || '').trim().toLowerCase();
              if (s === 'cerrada' || s === 'cerrado') return 3;
              if (s === 'completado' || s === 'completada' || s === 'finalizado' || s === 'finalizada') return 2;
              return 1;
            };
            const dbRank = stateRank(dbCurrent.estado);
            const inRank = stateRank(row.estado);
            if (dbRank > inRank) {
              console.warn(`[Direct Push] Protegiendo estado de orden ${row.folio || row.id}: manteniendo '${dbCurrent.estado}' (evitando degradación a '${row.estado}').`);
              row.estado = dbCurrent.estado;
              if (item) item.estado = dbCurrent.estado;
              mergedLocalDirty = true;
            }
          }

          if (mergedLocalDirty) {
            if (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) {
              const oMem = ordenes.find(x => x && x.id === row.id);
              if (oMem) {
                if (row.evidencias) oMem.evidencias = { ...row.evidencias };
                if (row.cierre_papel_pdf) oMem.cierre_papel_pdf = row.cierre_papel_pdf;
                if (row.estado) oMem.estado = row.estado;
              }
            }
            try {
              const localList = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
              const idx = localList.findIndex(x => x && x.id === row.id);
              if (idx > -1) {
                if (row.evidencias) localList[idx].evidencias = { ...row.evidencias };
                if (row.cierre_papel_pdf) localList[idx].cierre_papel_pdf = row.cierre_papel_pdf;
                if (row.estado) localList[idx].estado = row.estado;
                localStorage.setItem('sapi_ordenes', JSON.stringify(localList));
              }
            } catch (eLocal) {}
          }
        }
      } catch (eEv) {
        console.warn('[pushToSupabase] Error consolidando estado/evidencias con la base de datos:', eEv);
      }
    }

    // Upsert directo en la nube por clave primaria ID para evitar sobreescrituras accidentales de folios
    const upsertOptions = (row.id) ? { onConflict: 'id' } : undefined;
    let error = null;
    try {
      const resUpsert = await sb.from(targetTabla).upsert(row, upsertOptions);
      error = resUpsert.error;
    } catch (netErr) {
      error = { message: netErr?.message || 'Failed to fetch', isException: true };
    }

    if (!error && tabla === 'ordenes') {
      delete item._evidenciasEliminadas;
      delete row._evidenciasEliminadas;
    }

    // Si hay error de colisión de unicidad de folio (23505) en tickets
    if (error && (error.code === '23505' || String(error.message || '').toLowerCase().includes('duplicate') || String(error.message || '').toLowerCase().includes('folio')) && tabla === 'tickets') {
      console.warn(`[Direct Push] Colisión de folio detectada en tickets para folio=${row.folio}. Solicitando nuevo folio atómico...`);
      try {
        const nuevoFolio = await window.obtenerSiguienteFolioTicket(item.esPrueba);
        if (nuevoFolio && nuevoFolio !== row.folio) {
          row.folio = nuevoFolio;
          item.folio = nuevoFolio;
          if (typeof tickets !== 'undefined' && Array.isArray(tickets)) {
            const locTkt = tickets.find(t => t && t.id === item.id);
            if (locTkt) locTkt.folio = nuevoFolio;
          }
          const resRetry = await sb.from(tabla).upsert(row, { onConflict: 'id' });
          error = resRetry.error;
          if (!error) {
            console.log(`[Direct Push] Ticket recuperado exitosamente con nuevo folio asignado: ${nuevoFolio}`);
            if (typeof renderTickets === 'function') renderTickets();
          }
        }
      } catch (retryErr) {
        console.error('[Direct Push] Error al intentar resolver colisión de folio:', retryErr);
      }
    }

    // Bucle dinámico de autorecuperación para columnas no migradas en Supabase (PGRST204 / schema cache)
    let colRetries = 0;
    while (error && error.message && (error.message.includes('schema cache') || error.message.includes('column') || error.code === 'PGRST204') && colRetries < 8) {
      colRetries++;
      const match = error.message.match(/['"]([^'"]+)['"]\s+column/i) || 
                    error.message.match(/column\s+['"]([^'"]+)['"]/i) ||
                    error.message.match(/column\s+of\s+['"]([^'"]+)['"]/i);
      const missingCol = match ? match[1] : null;
      
      if (missingCol && row[missingCol] !== undefined) {
        console.warn(`[Direct Push] Columna '${missingCol}' no existe en Supabase (${tabla}). Eliminando y reintentando...`);
        delete row[missingCol];
        const resRetry = await sb.from(tabla).upsert(row);
        error = resRetry.error;
      } else {
        const knownOptionals = [
          'prioridad', 'orden', 'fecha_modificacion', 'updated_at', 'modificado_por', 'fecha_resolucion', 'resolucion', 'resuelto_por', 'archivos',
          'cotizacion_interna', 'cot_linea', 'cot_tipo_cliente', 'cot_subtotal', 'cot_iva', 'cot_total', 'cot_moneda',
          'cot_descuento_total', 'cot_subtotal_lista', 'cot_total_costo', 'cot_margen_estimado',
          'clara_combustible', 'clara_casetas', 'clara_hospedaje', 'clara_alimentos', 'clara_total'
        ];
        let deletedAny = false;
        knownOptionals.forEach(col => {
          if (row[col] !== undefined) {
            delete row[col];
            deletedAny = true;
          }
        });
        if (!deletedAny) break;
        const resRetry = await sb.from(tabla).upsert(row);
        error = resRetry.error;
      }
    }

    // Si hay error de sintaxis UUID (22P02)
    if (error && (error.code === '22P02' || (error.message && (error.message.includes('uuid') || error.message.includes('22P02'))))) {
      console.warn(`[Direct Push] Sintaxis UUID inválida en ${tabla} para id=${row.id}. Convirtiendo a UUID válido y reintentando...`);
      const fallbackRow = { ...row };
      if (tabla === 'calendario_eventos' || !isValidUUID(fallbackRow.id)) {
        fallbackRow.id = toValidUUID(fallbackRow.id);
      }
      if (tabla === 'calendario_eventos' && fallbackRow.creado_por && !isValidUUID(fallbackRow.creado_por)) fallbackRow.creado_por = null;
      if (fallbackRow.tecnico_id && !isValidUUID(fallbackRow.tecnico_id)) fallbackRow.tecnico_id = null;
      const resRetry = await sb.from(tabla).upsert(fallbackRow);
      error = resRetry.error;
    }

    // Si hay error de clave foránea (ej. sitio_fkey, cliente_fkey, creado_por_fkey)
    if (error && (error.code === '23503' || (error.message && error.message.includes('foreign key')))) {
      console.warn(`[Direct Push] Violación de clave foránea en ${tabla}: ${error.message}. Reintentando con claves foráneas neutralizadas...`);
      const fallbackRow = { ...row };
      if (fallbackRow.sitio !== undefined) fallbackRow.sitio = null;
      if (fallbackRow.sitio_id !== undefined) fallbackRow.sitio_id = null;
      if (fallbackRow.cliente !== undefined) fallbackRow.cliente = null;
      if (fallbackRow.ticket_id !== undefined) fallbackRow.ticket_id = null;
      if (fallbackRow.creado_por !== undefined) fallbackRow.creado_por = null;
      if (fallbackRow.tecnico_id !== undefined) fallbackRow.tecnico_id = null;
      if (fallbackRow.orden_id !== undefined) fallbackRow.orden_id = null;
      if (fallbackRow.usuario_id !== undefined) fallbackRow.usuario_id = null;
      if (fallbackRow.usuario !== undefined) fallbackRow.usuario = null;
      const resFallback = await sb.from(tabla).upsert(fallbackRow);
      error = resFallback.error;
    }

    // Si hay statement timeout (57014) por datos pesados: no descartar silenciosamente los campos completos
    let lightweightFallbackUsed = false;
    if (error && (error.code === '57014' || (error.message && error.message.includes('statement timeout')))) {
      if (tabla === 'ordenes') {
        console.warn(`[Direct Push] Statement timeout en ${tabla} para ${row.id || row.folio}. Guardando respaldo ligero y encolando orden completa para reintento...`);
        const lightweightRow = {
          id: row.id,
          folio: row.folio,
          cliente: row.cliente,
          sitio_id: row.sitio_id || null,
          maquinaria_id: row.maquinaria_id || null,
          tecnico: row.tecnico || null,
          tipo: row.tipo || 'Servicio',
          estado: row.estado || 'Pendiente',
          fecha: row.fecha || new Date().toISOString()
        };
        const resFallback = await sb.from(tabla).upsert(lightweightRow);
        error = resFallback.error;
        if (!error) {
          lightweightFallbackUsed = true;
          addToSyncQueue('ordenes', 'upsert', item);
        }
      }
    }

    // Si hay conflicto de clave única por folio (tickets_folio_unique o folio existente con distinto ID), actualizar el registro existente por folio
    if (error && (tabla === 'tickets' || tabla === 'ordenes') && (error.message.includes('tickets_folio_unique') || error.message.includes('duplicate key') || error.message.includes('unique constraint'))) {
      console.warn(`[Direct Push] Conflicto de folio único en ${tabla} para folio ${row.folio || row.id}. Actualizando registro existente por folio...`);
      const keyCol = row.folio ? 'folio' : 'id';
      const keyVal = row.folio || row.id;
      const resUpdate = await sb.from(tabla).update(row).eq(keyCol, keyVal);
      error = resUpdate.error;
    }

    // Si la columna folio o es_prueba aún no existe en Supabase envios (antes de correr la migración 0053), reintentar sin las columnas nuevas
    if (error && tabla === 'envios' && (error.code === '42703' || (error.message && (error.message.includes('column') || error.message.includes('folio') || error.message.includes('es_prueba'))))) {
      console.warn(`[Direct Push] Error de esquema en tabla envios (${error.message}). Reintentando sin folio / es_prueba...`);
      const rowFallback = { ...row };
      delete rowFallback.folio;
      delete rowFallback.es_prueba;
      const resFallbackEnv = await sb.from(tabla).upsert(rowFallback);
      error = resFallbackEnv.error;
    }

    if (error) {
      const isNetworkErr = error.isException || (error.message && (
        error.message.includes('Failed to fetch') ||
        error.message.includes('NetworkError') ||
        error.message.includes('network') ||
        error.message.includes('timeout') ||
        error.message.includes('offline') ||
        error.message.includes('fetch failed') ||
        error.message.includes('AbortError')
      ));
      const isMissingTable = error.message && (
        error.message.includes('schema cache') ||
        error.message.includes('Could not find the table') ||
        error.message.includes('does not exist') ||
        error.message.includes('404') ||
        error.code === '42P01' ||
        error.code === 'PGRST204'
      );
      if ((isNetworkErr || (isMissingTable && (tabla === 'servicios_preventivos' || tabla === 'servicios_no_preventivos' || tabla === 'sapi_email_logs'))) && (tabla === 'ordenes' || tabla === 'tickets' || tabla === 'levantamientos' || tabla === 'calendario_eventos' || tabla === 'orden_bitacora' || tabla === 'rentas' || tabla === 'servicios_preventivos' || tabla === 'servicios_no_preventivos' || tabla === 'envios' || tabla === 'ideas_fallas')) {
        console.warn(`[Direct Push] Error al guardar en ${tabla}: ${error.message}. Encolando en sync queue local...`);
        addToSyncQueue(tabla, 'upsert', item);
        if (typeof window.mostrarNotificacion === 'function' && tabla !== 'calendario_eventos' && tabla !== 'orden_bitacora') {
          window.mostrarNotificacion(`Guardado en el dispositivo (modo offline). Pendiente de sincronización.`, 'info');
        }
        return { offlineQueued: true };
      }
      const isRlsErr = error.code === '42501' || (error.message && (
        error.message.includes('row-level security policy') ||
        error.message.includes('permission denied')
      ));
      const isAuthErr = error.status === 401 || (error.message && (
        error.message.includes('Unauthorized') ||
        error.message.includes('JWT')
      ));

      if (options.silent || isRlsErr || isAuthErr) {
        console.warn(`[Direct Push] Operación en ${tabla} omitida por permisos/sesión (${error.message || 'RLS'}).`);
        throw error;
      }

      console.error(`[Direct Push] Error al guardar en ${tabla}:`, error.message);
      if (typeof window.mostrarNotificacion === 'function') {
        window.mostrarNotificacion(`Error al guardar en ${tabla}: ${error.message}`, 'error');
      }
      throw error;
    }
    
    // Si la tabla es ordenes y tiene bitacora, sincronizar orden_bitacora directamente sin tragar errores
    let bitacoraSyncOk = true;
    if (tabla === 'ordenes' && item && item.bitacora && Array.isArray(item.bitacora)) {
      try {
        const cleanFecha = (f) => {
          if (!f) return new Date().toISOString();
          if (f.includes('T')) return f;
          return `${f}T12:00:00.000Z`;
        };

        const filasBitacora = (item.bitacora || []).map(b => {
          const dbTecnico = getValidDbTecnico(b.tecnico);
          let dbNota = b.nota || '';
          if (b.tecnico && !dbNota.includes('[Técnico: ')) {
            dbNota += `\n[Técnico: ${b.tecnico}]`;
          }
          if (typeof b.realizado !== 'undefined') {
            dbNota += `\n[Realizado: ${!!b.realizado}]`;
          }
          if (b.programadoEntrada && b.programadoSalida) {
            dbNota += `\n[Prog: ${b.programadoEntrada}-${b.programadoSalida}]`;
          }
          if (b.desviacion) {
            dbNota += `\n[Desv: ${b.desviacion}]`;
          }
          if (b.asignadoPorName) {
            dbNota += `\n[AsignadoPor: ${b.asignadoPorName}]`;
          }
          if (b.fotoEntrada && typeof b.fotoEntrada === 'string' && !b.fotoEntrada.startsWith('data:') && !dbNota.includes('[FotoEntrada: ')) {
            dbNota += `\n[FotoEntrada: ${b.fotoEntrada}]`;
          }
          if (b.fotoSalida && typeof b.fotoSalida === 'string' && !b.fotoSalida.startsWith('data:') && !dbNota.includes('[FotoSalida: ')) {
            dbNota += `\n[FotoSalida: ${b.fotoSalida}]`;
          }
          if (b.fotoEntradaMeta && typeof b.fotoEntradaMeta === 'object' && !dbNota.includes('[FotoEntradaMeta: ')) {
            try { dbNota += `\n[FotoEntradaMeta: ${JSON.stringify(b.fotoEntradaMeta)}]`; } catch (_) {}
          }
          if (b.fotoSalidaMeta && typeof b.fotoSalidaMeta === 'object' && !dbNota.includes('[FotoSalidaMeta: ')) {
            try { dbNota += `\n[FotoSalidaMeta: ${JSON.stringify(b.fotoSalidaMeta)}]`; } catch (_) {}
          }
          return {
            id: toValidUUID(b.id),
            orden_id: item.id,
            fecha: cleanFecha(b.fecha),
            tecnico: dbTecnico || null,
            nota: dbNota,
            realizado: typeof b.realizado !== 'undefined' ? !!b.realizado : false,
            asignado_por: b.asignadoPorName || b.asignado_por || null,
            programado_entrada: b.programadoEntrada || b.programado_entrada || null,
            programado_salida: b.programadoSalida || b.programado_salida || null,
            desviacion: b.desviacion || null,
            entrada: b.entrada || null,
            salida: b.salida || null,
            hora_inicio: b.hora_inicio || null,
            horas_traslado: b.horas_traslado || null,
            programado_horas_traslado: b.programadoHorasTraslado || null,
            hora_fin_regreso: b.hora_fin_regreso || null,
            horas_regreso: b.horas_regreso || null,
            programado_horas_regreso: b.programadoHorasRegreso || null,
            tipo: b.tipo || 'Servicio'
          };
        });

        const currentBitIds = filasBitacora.map(f => f.id).filter(Boolean);
        if (currentBitIds.length > 0) {
          // Proteger contra sobreescritura accidental: si en Supabase ya está como realizado=true, no degradar a false
          try {
            const { data: existingBits } = await sb.from('orden_bitacora').select('id, realizado, nota').in('id', currentBitIds);
            if (existingBits && Array.isArray(existingBits) && existingBits.length > 0) {
              const exMap = new Map(existingBits.map(eb => [eb.id, eb]));
              filasBitacora.forEach(f => {
                const ex = exMap.get(f.id);
                if (ex && ex.realizado === true && f.realizado !== true) {
                  f.realizado = true;
                  f.nota = ex.nota;
                }
              });
            }
          } catch (eProt) {
            console.warn('[Direct Push] No se pudo verificar estado previo de bitacoras:', eProt);
          }

          const { error: upsertBitErr } = await sb.from('orden_bitacora').upsert(filasBitacora, { onConflict: 'id' });
          if (upsertBitErr) {
            bitacoraSyncOk = false;
            console.warn('[Direct Push] Error al guardar orden_bitacora en Supabase:', upsertBitErr.message);
            addToSyncQueue('ordenes', 'upsert', item);
          } else {
            // Limpiar de orden_bitacora cualquier asignación pendiente que haya sido eliminada o completada
            try {
              const { data: dbPending } = await sb.from('orden_bitacora')
                .select('id')
                .eq('orden_id', item.id)
                .eq('realizado', false);
              if (dbPending && Array.isArray(dbPending) && dbPending.length > 0) {
                const pendingToDelete = dbPending.filter(p => !currentBitIds.includes(p.id)).map(p => p.id);
                if (pendingToDelete.length > 0) {
                  await sb.from('orden_bitacora').delete().in('id', pendingToDelete);
                }
              }
            } catch (eDelPend) {
              console.warn('[Direct Push] No se pudieron purgar pendientes obsoletos de orden_bitacora:', eDelPend);
            }
          }
        }
      } catch (errBit) {
        bitacoraSyncOk = false;
        console.warn('[Direct Push] Error sincronizando orden_bitacora directa:', errBit);
        addToSyncQueue('ordenes', 'upsert', item);
      }
    }

    // Si la tabla es ordenes y tiene firmas, sincronizar orden_firmas directamente (sin sobrescribir firmas remotas existentes)
    let firmasSyncOk = true;
    if (tabla === 'ordenes' && item) {
      try {
        const resFirma = await syncOrdenFirmaDirecta(item);
        if (!resFirma || !resFirma.ok) {
          firmasSyncOk = false;
          console.warn('[Direct Push] Falló sincronización de orden_firmas:', resFirma?.error || 'Error desconocido');
          addToSyncQueue('ordenes', 'upsert', item);
        }
      } catch (errFirm) {
        firmasSyncOk = false;
        console.warn('[Direct Push] Error sincronizando orden_firmas directa:', errFirm);
        addToSyncQueue('ordenes', 'upsert', item);
      }
    }

    if (tabla === 'ordenes' && !mediaSyncOk) {
      addToSyncQueue('ordenes', 'upsert', item);
    }

    const allSubPartsOk = (tabla !== 'ordenes') || (mediaSyncOk && bitacoraSyncOk && firmasSyncOk && !lightweightFallbackUsed);
    
    // Marcar el elemento local en localStorage como sincronizado (_synced = true) solo si subieron TODAS las partes (media, bitácora y firmas)
    try {
      const storageKey = tabla === 'tickets' ? 'sapi_tickets' : (tabla === 'ordenes' ? 'sapi_ordenes' : (tabla === 'envios' ? 'sapi_envios_db' : null));
      if (storageKey) {
        const localItems = JSON.parse(localStorage.getItem(storageKey) || '[]');
        const idx = localItems.findIndex(i => i.id === item.id);
        if (idx > -1) {
          localItems[idx]._synced = allSubPartsOk;
          if (tabla === 'ordenes' && firmasSyncOk) {
            if (item.firma_tecnico_base64 && !String(item.firma_tecnico_base64).startsWith('data:')) {
              localItems[idx].firma_tecnico_base64 = item.firma_tecnico_base64;
            }
            if (item.firma_cliente_base64 && !String(item.firma_cliente_base64).startsWith('data:')) {
              localItems[idx].firma_cliente_base64 = item.firma_cliente_base64;
            }
          }
          localStorage.setItem(storageKey, JSON.stringify(localItems));
        }
      }
    } catch(e) {}
    
    if (!allSubPartsOk) {
      console.warn(`[Direct Push] Sincronización parcial en ${tabla} (mediaOk=${mediaSyncOk}, bitacoraOk=${bitacoraSyncOk}, firmasOk=${firmasSyncOk}, fallback=${lightweightFallbackUsed}). Encolado para reintento.`);
      return { partialSync: true, mediaSyncOk, bitacoraSyncOk, firmasSyncOk, lightweightFallbackUsed };
    }
    console.log(`[Direct Push] Guardado exitoso directo en la tabla ${tabla}.`);
    return;
  }

  // Añadir a la cola local para estrategia offline-first (tecnicos / otras tablas)
  addToSyncQueue(tabla, 'upsert', item);
  
  // Intentar sincronizar inmediatamente en segundo plano
  processSyncQueue();
};

window.deleteFromSupabase = async function(tabla, id) {
  // Determinar si la operación debe ser ONLINE-ONLY
  let isOnlineOnly = false;
  
  if (tabla === 'tickets' || tabla === 'ordenes' || tabla === 'ideas_fallas' || tabla === 'envios' || tabla === 'rentas' || tabla === 'servicios_preventivos' || tabla === 'servicios_no_preventivos' || tabla === 'calendario_eventos' || tabla === 'orden_bitacora') {
    isOnlineOnly = true;
  }

  if (isOnlineOnly) {
    const sb = window.supabaseClient;
    if (!sb) {
      if (typeof window.mostrarNotificacion === 'function') {
        window.mostrarNotificacion(`No hay conexión con la base de datos para eliminar de ${tabla}.`, 'error');
      }
      throw new Error('No hay conexión con la base de datos.');
    }
    
    // Borrado directo en la nube
    const { error } = await sb.from(tabla).delete().eq('id', id);
    if (error) {
      console.error(`[Direct Delete] Error al eliminar en ${tabla}:`, error.message);
      if (typeof window.mostrarNotificacion === 'function') {
        window.mostrarNotificacion(`Error al eliminar de ${tabla}: ${error.message}`, 'error');
      }
      throw error;
    }
    console.log(`[Direct Delete] Eliminado exitoso directo de la tabla ${tabla}.`);
    return;
  }

  // Añadir borrado a la cola
  addToSyncQueue(tabla, 'delete', { id });
  
  // Intentar sincronizar
  processSyncQueue();
};

let _isProcessingQueue = false;
let syncMutexPromise = null;

function processSyncQueue() {
  const now = Date.now();
  if (_isProcessingQueue && window._lastSyncStartTimestamp && (now - window._lastSyncStartTimestamp > 45000)) {
    console.warn('[Sync Watchdog] Sincronización bloqueada por más de 45 segundos. Forzando liberación del candado...');
    _isProcessingQueue = false;
    syncMutexPromise = null;
  }

  if (syncMutexPromise) return syncMutexPromise;
  
  syncMutexPromise = (async () => {
    try {
      await _processSyncQueueInternal();
    } finally {
      syncMutexPromise = null;
    }
  })();
  
  return syncMutexPromise;
}

async function _processSyncQueueInternal() {
  if (_isProcessingQueue) {
    if (window._isSyncManualForced) {
      if (window.mostrarNotificacion) {
        window.mostrarNotificacion('La sincronización ya está en progreso. Por favor, espera un momento...', 'warning');
      }
    }
    return;
  }
  const sb = window.supabaseClient;
  if (!sb) {
    console.warn('[Sync] SupabaseClient no disponible. Sincronización en espera.');
    updateSyncStatusUI();
    return;
  }

  // Evitar procesar la cola de sincronización si no hay sesión activa en Supabase.
  // Esto previene que se disparen errores de RLS ("violates row-level security policy")
  // al intentar subir datos de forma anónima, y evita que se descarten elementos de la cola.
  try {
    const sessionRes = await sb.auth.getSession().catch(() => null);
    if (!sessionRes || !sessionRes.data || !sessionRes.data.session) {
      console.log('[Sync] No hay sesión activa en Supabase. Sincronización pospuesta hasta iniciar sesión.');
      updateSyncStatusUI();
      return;
    }
  } catch (e) {
    console.error('[Sync] Error al verificar sesión para processSyncQueue:', e);
    updateSyncStatusUI();
    return;
  }

  // Coalescer duplicados antes de procesar
  const rawQueue = getSyncQueue();
  const queue = coalesceSyncQueue(rawQueue);
  if (queue.length !== rawQueue.length) {
    saveSyncQueue(queue);
  }

  if (queue.length === 0) {
    updateSyncStatusUI();
    return;
  }

  if (!navigator.onLine && !window.isConnectionVerifiedOnline) {
    console.log('[Sync] Dispositivo sin conexión. Sincronización en pausa.');
    updateSyncStatusUI();
    return;
  }

  _isProcessingQueue = true;
  window._lastSyncStartTimestamp = Date.now();
  updateSyncStatusUI();

  try {
    let successCount = 0;
    let consecutiveNetworkErrors = 0;
    const MAX_CONSECUTIVE_NETWORK_ERRORS = 3;

    // Snapshot de elementos a procesar en esta pasada (no bloqueante)
    const queueToProcess = [...getSyncQueue()];

    for (let qIdx = 0; qIdx < queueToProcess.length; qIdx++) {
      const item = queueToProcess[qIdx];
      if (!item) continue;

      // Verificar si el item sigue presente en la cola (no fue eliminado manualmente)
      const freshQueue = getSyncQueue();
      const currentIdx = freshQueue.findIndex(q => isSameQueueItem(q, item));
      if (currentIdx === -1) {
        continue;
      }

      if (!navigator.onLine && !window.isConnectionVerifiedOnline) {
        console.log('[Sync] Conexión perdida durante sincronización. Pausando cola.');
        break;
      }

      let payload;
      let error = null;
      let resTabla = item.table;

      try {
        if (item.action === 'upsert') {
          // Pipeline de subida automática a Supabase Storage para archivos binarios (evita guardar base64 en la base de datos)
          if (item.table === 'ordenes') {
            const mediaRes = await syncOrdenMediaDirecta(item.data);
            if (!mediaRes || !mediaRes.ok) {
              throw new Error(`No se pudieron subir todos los archivos multimedia de la orden (${(mediaRes?.failedFields || []).join(', ')})`);
            }
          } else if (item.table === 'gastos') {
            let actualizoGastoLocal = false;
            const gastosMediaFailed = [];
            const localGast = JSON.parse(localStorage.getItem('sapi_gastos') || '[]');
            const idx = localGast.findIndex(g => g.id === item.data.id);

            // Subir Evidencia si es base64
            if (item.data.evidencia && typeof item.data.evidencia === 'string' && item.data.evidencia.startsWith('data:')) {
              try {
                const fileName = `gasto_${item.data.id}_${Date.now()}.png`;
                const publicUrl = await window.uploadBase64ToStorage(item.data.evidencia, 'evidencias', `gastos/${fileName}`);
                if (publicUrl) {
                  item.data.evidencia = publicUrl;
                  if (idx > -1) {
                    localGast[idx].evidencia = publicUrl;
                    actualizoGastoLocal = true;
                  }
                } else {
                  gastosMediaFailed.push('evidencia');
                }
              } catch (stErr) {
                console.error('[Storage] Error en la subida automática de evidencia de gasto:', stErr);
                gastosMediaFailed.push('evidencia');
              }
            }

            // Subir PDF Factura si es base64
            if (item.data.pdfFactura && typeof item.data.pdfFactura === 'string' && item.data.pdfFactura.startsWith('data:')) {
              try {
                const fileName = `factura_${item.data.id}_${Date.now()}.pdf`;
                const publicUrl = await window.uploadBase64ToStorage(item.data.pdfFactura, 'evidencias', `facturas/${fileName}`);
                if (publicUrl) {
                  item.data.pdfFactura = publicUrl;
                  if (idx > -1) {
                    localGast[idx].pdfFactura = publicUrl;
                    actualizoGastoLocal = true;
                  }
                } else {
                  gastosMediaFailed.push('pdfFactura');
                }
              } catch (stErr) {
                console.error('[Storage] Error en la subida automática de PDF de gasto:', stErr);
                gastosMediaFailed.push('pdfFactura');
              }
            }

            // Subir XML Factura si es base64
            if (item.data.xmlFactura && typeof item.data.xmlFactura === 'string' && item.data.xmlFactura.startsWith('data:')) {
              try {
                const fileName = `factura_${item.data.id}_${Date.now()}.xml`;
                const publicUrl = await window.uploadBase64ToStorage(item.data.xmlFactura, 'evidencias', `facturas/${fileName}`);
                if (publicUrl) {
                  item.data.xmlFactura = publicUrl;
                  if (idx > -1) {
                    localGast[idx].xmlFactura = publicUrl;
                    actualizoGastoLocal = true;
                  }
                } else {
                  gastosMediaFailed.push('xmlFactura');
                }
              } catch (stErr) {
                console.error('[Storage] Error en la subida automática de XML de gasto:', stErr);
                gastosMediaFailed.push('xmlFactura');
              }
            }

            if (actualizoGastoLocal) {
              localStorage.setItem('sapi_gastos', JSON.stringify(localGast));
            }
            if (gastosMediaFailed.length > 0) {
              throw new Error(`Error subiendo adjuntos de gasto a Storage (${gastosMediaFailed.join(', ')})`);
            }
          }

          if (item.table === 'tickets') {
            await syncTicketCotizacionesPdfs(item.data);
            payload = ticketToRow(item.data);
          } else if (item.table === 'ordenes') {
            let finalId = item.data.id;
            let finalFolio = item.data.folio;
            
            try {
              // Comprobar si ya existe una orden con este ID en Supabase
              const { data: existingOrd } = await sb.from('ordenes')
                .select('id, cliente, notas')
                .eq('id', finalId)
                .maybeSingle();
                
              if (existingOrd) {
                let existingSoporte = null;
                if (existingOrd.notas) {
                  try {
                    const parsed = JSON.parse(existingOrd.notas);
                    existingSoporte = parsed.soporte || null;
                  } catch (e) {}
                }
                // Si pertenece a otro cliente o soporte, es una colisión de folios offline
                let existingClienteNombre = existingOrd.cliente;
                try {
                  const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
                  const match = clientes.find(c => c.id === existingOrd.cliente);
                  if (match) existingClienteNombre = match.nombre;
                } catch (e) {}

                const esColision = (existingClienteNombre || '').trim().toLowerCase() !== (item.data.cliente || '').trim().toLowerCase() || 
                                   (existingSoporte || '').trim().toLowerCase() !== (item.data.soporte || '').trim().toLowerCase();
                                   
                if (esColision) {
                  console.log(`[Sync] Colisión de folio detectada para ${finalId}. Calculando nuevo folio...`);
                  let todasLasOrd = [];
                  try {
                    todasLasOrd = await window.fetchTablePaginated('ordenes', 'folio');
                  } catch (err) {
                    console.error('[Sync] Error al descargar folios de órdenes para colisión:', err);
                  }
                  const currentYear = new Date().getFullYear().toString().slice(-2);
                  const isTest = (finalFolio && (finalFolio.includes('PRUEBA') || finalFolio.includes('TEST')));
                  const prefix = isTest ? `OS-PRUEBA-` : `OS-${currentYear}`;
                  let maxConsecutivo = 0;
                  
                  (todasLasOrd || []).forEach(o => {
                    if (o.folio && typeof o.folio === 'string') {
                      const cleanFolio = o.folio.replace('[PRUEBA] ', '').replace('[TEST] ', '').trim();
                      if (cleanFolio.startsWith(prefix)) {
                        const numStr = cleanFolio.substring(prefix.length);
                        const num = parseInt(numStr, 10);
                        if (!isNaN(num) && num > maxConsecutivo) maxConsecutivo = num;
                      }
                    }
                  });
                  
                  // Revisar también localmente
                  const localOrdenes = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
                  localOrdenes.forEach(o => {
                    if (o.folio && typeof o.folio === 'string') {
                      const cleanFolio = o.folio.replace('[PRUEBA] ', '').replace('[TEST] ', '').trim();
                      if (cleanFolio.startsWith(prefix)) {
                        const numStr = cleanFolio.substring(prefix.length);
                        const num = parseInt(numStr, 10);
                        if (!isNaN(num) && num > maxConsecutivo) maxConsecutivo = num;
                      }
                    }
                  });
                  
                  maxConsecutivo++;
                  const padded = maxConsecutivo.toString().padStart(3, '0');
                  let nuevoFolio = `${prefix}${padded}`;
                  if (isTest && !nuevoFolio.startsWith('[PRUEBA]')) {
                    nuevoFolio = `[PRUEBA] ${nuevoFolio}`;
                  }
                  
                  console.log(`[Sync] Re-asignando folio colisionado: ${finalFolio} -> ${nuevoFolio}`);
                  
                  const oldId = finalId;
                  finalId = nuevoFolio;
                  finalFolio = nuevoFolio;
                  item.data.id = finalId;
                  item.data.folio = finalFolio;
                  
                  // Actualizar localStorage local
                  try {
                    const ordenesLocales = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
                    const idx = ordenesLocales.findIndex(o => o.id === oldId || o.folio === oldId);
                    if (idx > -1) {
                      ordenesLocales[idx].id = finalId;
                      ordenesLocales[idx].folio = finalFolio;
                      localStorage.setItem('sapi_ordenes', JSON.stringify(ordenesLocales));
                    }
                  } catch (e) {
                    console.error('[Sync] Error al actualizar localOrdenes en colisión:', e);
                  }
                }
              }
            } catch (exErr) {
              console.error('[Sync] Error en validación de colisión de orden:', exErr);
            }
            
            payload = ordenToRow(item.data);
            payload.id = finalId;
            payload.folio = finalFolio;
          } else if (item.table === 'clientes') {
            payload = clienteToRow(item.data);
          } else if (item.table === 'user_roles') {
            if (item.data.id === 'tecnico_test' || item.data.email === 'admin@eurorep.mx') {
              queue.shift();
              saveSyncQueue(queue);
              continue;
            }
            payload = {
              id: item.data.id,
              nombre: item.data.nombre,
              email: item.data.email || `${item.data.id}@temp.com`,
              rol: item.data.rol || 'tecnico',
              activo: item.data.activo !== false,
              empresa: item.data.empresa || null
            };
          } else if (item.table === 'sitios') {
            const lat = (item.data.latitud !== undefined && item.data.latitud !== null && item.data.latitud !== '') ? (parseFloat(item.data.latitud) || null) : ((item.data.customData?.latitud !== undefined && item.data.customData?.latitud !== null && item.data.customData?.latitud !== '') ? (parseFloat(item.data.customData.latitud) || null) : null);
            const lng = (item.data.longitud !== undefined && item.data.longitud !== null && item.data.longitud !== '') ? (parseFloat(item.data.longitud) || null) : ((item.data.customData?.longitud !== undefined && item.data.customData?.longitud !== null && item.data.customData?.longitud !== '') ? (parseFloat(item.data.customData.longitud) || null) : null);
            payload = { 
              id: item.data.id, 
              nombre: item.data.nombre, 
              cliente: item.data.cliente, 
              direccion: item.data.direccion, 
              cp: item.data.cp, 
              ciudad: item.data.ciudad, 
              estado: item.data.estado, 
              latitud: lat,
              longitud: lng,
              custom_data: item.data.customData || { latitud: item.data.latitud || '', longitud: item.data.longitud || '' } 
            };
          } else if (item.table === 'maquinaria') {
            const cleanId = item.data.idInterno || item.data.id || item.data.serie;
            let clienteId = item.data.cliente || null;
            try {
              const clientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
              const match = clientes.find(c => c.nombre === item.data.cliente || c.id === item.data.cliente);
              if (match) clienteId = match.id;
            } catch(e) {}
            
            // Encontrar el ID del sitio por su nombre
            let sitioId = item.data.sitio_id || null;
            if (!sitioId && (item.data.ubicacion || item.data.customData?.ubicacion)) {
              const ubiName = item.data.ubicacion || item.data.customData?.ubicacion;
              try {
                const sitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
                const match = sitios.find(s => s.cliente === clienteId && (s.nombre === ubiName || s.direccion === ubiName || s.id === ubiName));
                if (match) sitioId = match.id;
              } catch (e) {}
            }
            
            const customData = {
              ...(item.data.customData || {}),
              tipo: item.data.tipo || item.data.customData?.tipo || null,
              numeroEconomico: item.data.numeroEconomico || item.data.customData?.numeroEconomico || null,
              numeroMotor: item.data.numeroMotor || item.data.customData?.numeroMotor || null,
              venta: item.data.venta || item.data.customData?.venta || null,
              ubicacion: item.data.ubicacion || item.data.customData?.ubicacion || null,
              latitud: item.data.latitud || item.data.customData?.latitud || null,
              longitud: item.data.longitud || item.data.customData?.longitud || null
            };
            payload = {
              id: cleanId,
              serie: item.data.serie,
              marca: item.data.marca,
              modelo: item.data.modelo,
              anio: item.data.anio ? (parseInt(item.data.anio, 10) || null) : null,
              cliente: clienteId,
              sitio_id: sitioId,
              descripcion: item.data.descripcion,
              custom_data: customData,
              tipo: item.data.tipo || item.data.customData?.tipo || null,
              numero_economico: item.data.numeroEconomico || item.data.customData?.numeroEconomico || null,
              numero_motor: item.data.numeroMotor || item.data.customData?.numeroMotor || null,
              venta: item.data.venta || item.data.customData?.venta || null,
              ubicacion: item.data.ubicacion || item.data.customData?.ubicacion || null,
              latitud: (item.data.latitud !== undefined && item.data.latitud !== null) ? (parseFloat(item.data.latitud) || null) : ((item.data.customData?.latitud !== undefined && item.data.customData?.latitud !== null) ? (parseFloat(item.data.customData.latitud) || null) : null),
              longitud: (item.data.longitud !== undefined && item.data.longitud !== null) ? (parseFloat(item.data.longitud) || null) : ((item.data.customData?.longitud !== undefined && item.data.customData?.longitud !== null) ? (parseFloat(item.data.customData.longitud) || null) : null),
              empresas_vinculadas: Array.isArray(item.data.empresas_vinculadas) ? item.data.empresas_vinculadas : (Array.isArray(item.data.empresasVinculadas) ? item.data.empresasVinculadas : (Array.isArray(customData.empresasVinculadas) ? customData.empresasVinculadas : [])),
              clientes_adicionales: Array.isArray(item.data.clientes_adicionales) ? item.data.clientes_adicionales : (Array.isArray(item.data.clientesAdicionales) ? item.data.clientesAdicionales : (Array.isArray(customData.clientesAdicionales) ? customData.clientesAdicionales : []))
            };
          } else if (item.table === 'refacciones') {
            payload = { 
              id: item.data.id, 
              codigo: item.data.codigo, 
              descripcion: item.data.descripcion, 
              precio: item.data.precio, 
              moneda: item.data.moneda, 
              stock: item.data.stock, 
              marca: item.data.marca || item.data.customData?.marca || null,
              origen: item.data.origen || item.data.customData?.origen || null,
              itms_grp_cod: item.data.itms_grp_cod || item.data.ItmsGrpCod || (item.data.customData?.ItmsGrpCod ? parseInt(item.data.customData.ItmsGrpCod, 10) : null),
              grupo: item.data.grupo || item.data.customData?.grupo || null,
              custom_data: { ...(item.data.customData || {}), marca: item.data.marca, grupo: item.data.grupo, origen: item.data.origen, nombre: item.data.nombre } 
            };
          } else if (item.table === 'gastos') {
            payload = gastoToRow(item.data);
          } else if (item.table === 'sapi_telemetry') {
            payload = {
              id: item.data.id,
              user_id: item.data.userId,
              user_name: item.data.userName,
              user_role: item.data.userRole,
              action: item.data.action,
              details: item.data.details || {},
              timestamp: item.data.timestamp,
              user_agent: item.data.userAgent
            };
          } else if (item.table === 'config') {
            if (item.data && item.data.id && item.data.data !== undefined) {
              payload = { id: item.data.id, data: item.data.data };
            } else {
              payload = { id: 'main', data: item.data };
            }
          } else if (item.table === 'kits_servicio' || item.table === 'machotes_servicio') {
            resTabla = 'config';
            payload = { id: 'kits_servicio', data: item.data };
          } else if (item.table === 'kits_servicio_sandbox') {
            resTabla = 'config';
            payload = { id: 'kits_servicio_sandbox', data: item.data };
          } else if (item.table === 'roles') {
            resTabla = 'config';
            payload = { id: 'roles', data: item.data };
          } else if (item.table === 'calendario_eventos') {
            payload = eventoToRow(item.data);
          } else if (item.table === 'rentas') {
            payload = (typeof window.rentaToRow === 'function') ? window.rentaToRow(item.data) : item.data;
          } else if (item.table === 'servicios_preventivos') {
            payload = (typeof window.servicioPreventivoToRow === 'function') ? window.servicioPreventivoToRow(item.data) : item.data;
          } else if (item.table === 'servicios_no_preventivos') {
            payload = (typeof window.servicioNoPreventivoToRow === 'function') ? window.servicioNoPreventivoToRow(item.data) : item.data;
          } else if (item.table === 'clara_transactions') {
            payload = {
              id: item.data.id,
              fecha: item.data.fecha,
              merchant: item.data.merchant,
              monto: Number(item.data.monto),
              card_last_4: String(item.data.cardLast4 || ''),
              usuario: item.data.usuario || null,
              categoria: item.data.categoria || null,
              fecha_transaccion: item.data.fechaTransaccion || null,
              estado_cuenta: item.data.estadoCuenta || null,
              transaccion: item.data.transaccion || null,
              monto_original: item.data.montoOriginal !== undefined ? Number(item.data.montoOriginal) : null,
              moneda_original: item.data.monedaOriginal || null,
              monto_mxn: item.data.montoMxn !== undefined ? Number(item.data.montoMxn) : null,
              tarjeta: item.data.tarjeta || null,
              alias_tarjeta: item.data.aliasTarjeta || null,
              estado: item.data.estado || null,
              estado_aprobacion: item.data.estadoAprobacion || null,
              nombre_aprobador: item.data.nombreAprobador || null,
              nota_aprobacion: item.data.notaAprobacion || null,
              codigo_autorizacion: item.data.codigoAutorizacion || null,
              categoria_clara: item.data.categoriaClara || null,
              factura_electronica: item.data.facturaElectronica || null,
              factura_autovinculada: item.data.facturaAutovinculada || null,
              archivos_factura: item.data.archivosFactura || null,
              anexos: item.data.anexos || null,
              archivos_anexo: item.data.archivosAnexo || null,
              folio_fiscal: item.data.folioFiscal || null,
              titular: item.data.titular || null,
              grupos: item.data.grupos || null,
              ubicacion: item.data.ubicacion || null,
              etiquetas: item.data.etiquetas || null,
              descripcion: item.data.descripcion || null
            };
          } else if (item.table === 'clara_cards') {
            payload = {
              id: item.data.id,
              alias: item.data.alias || null,
              usuario: item.data.usuario || null,
              correo: item.data.correo || null,
              estado: item.data.estado || null,
              tipo: item.data.tipo || null,
              tarjeta: item.data.tarjeta || null,
              limite: (item.data.limite !== undefined && !isNaN(Number(item.data.limite))) ? Number(item.data.limite) : 0,
              saldo_utilizado: (item.data.saldoUtilizado !== undefined && !isNaN(Number(item.data.saldoUtilizado))) ? Number(item.data.saldoUtilizado) : 0,
              ultima_actualizacion: item.data.ultimaActualizacion || null,
              donde_comprar: item.data.dondeComprar || null,
              usuario_vinculado_id: (item.data.usuarioVinculadoId && item.data.usuarioVinculadoId.trim().length === 36) ? item.data.usuarioVinculadoId.trim() : null
            };
          } else if (item.table === 'levantamientos') {
            payload = levantamientoToRow(item.data);
            // Upload Base64 evidences if any (solo borrar cada clave si su subida fue exitosa; reintentar si alguna falla)
            if (item.data.evidencias_base64 && Object.keys(item.data.evidencias_base64).length > 0) {
              let actualizoLocal = false;
              const failedLevKeys = [];
              const remainingBase64 = {};
              const localLev = JSON.parse(localStorage.getItem('sapi_levantamientos') || '[]');
              const idx = localLev.findIndex(l => l.id === item.data.id);

              if (!payload.evidencias) payload.evidencias = {};
              for (const [k, v] of Object.entries(item.data.evidencias_base64)) {
                if (typeof v === 'string' && v.startsWith('data:')) {
                  try {
                    const url = await window.uploadBase64ToStorage(v, 'evidencias', `levantamientos/${payload.folio}_${k}.jpg`);
                    if (url) {
                      payload.evidencias[k] = url;
                      actualizoLocal = true;
                    } else {
                      failedLevKeys.push(k);
                      remainingBase64[k] = v;
                    }
                  } catch (e) {
                    console.error('[Sync] Error subiendo evidencia de levantamiento:', e);
                    failedLevKeys.push(k);
                    remainingBase64[k] = v;
                  }
                }
              }

              if (actualizoLocal) {
                item.data.evidencias = payload.evidencias;
                if (Object.keys(remainingBase64).length > 0) {
                  item.data.evidencias_base64 = remainingBase64;
                } else {
                  delete item.data.evidencias_base64;
                }

                // Actualizar localStorage
                if (idx > -1) {
                  localLev[idx].evidencias = payload.evidencias;
                  if (Object.keys(remainingBase64).length > 0) {
                    localLev[idx].evidencias_base64 = remainingBase64;
                  } else {
                    delete localLev[idx].evidencias_base64;
                  }
                  localStorage.setItem('sapi_levantamientos', JSON.stringify(localLev));
                }

                // Actualizar estado global en memoria
                if (typeof window.levantamientos !== 'undefined') {
                  const globalIdx = window.levantamientos.findIndex(l => l.id === item.data.id);
                  if (globalIdx > -1) {
                    window.levantamientos[globalIdx].evidencias = payload.evidencias;
                    if (Object.keys(remainingBase64).length > 0) {
                      window.levantamientos[globalIdx].evidencias_base64 = remainingBase64;
                    } else {
                      delete window.levantamientos[globalIdx].evidencias_base64;
                    }
                  }
                }
              }

              if (failedLevKeys.length > 0) {
                throw new Error(`No se pudieron subir evidencias de levantamiento (${failedLevKeys.join(', ')})`);
              }
            }
          } else if (item.table === 'envios') {
            payload = typeof window.envioToRow === 'function' ? window.envioToRow(item.data) : item.data;
          } else {
            payload = item.data;
          }

          let { error: upsertErr } = await sb.from(resTabla).upsert(payload, { onConflict: 'id' });

          // Bucle dinámico de autorecuperación para columnas no migradas en Supabase (PGRST204 / schema cache)
          let queueColRetries = 0;
          while (upsertErr && upsertErr.message && (upsertErr.message.includes('schema cache') || upsertErr.message.includes('column') || upsertErr.code === 'PGRST204') && queueColRetries < 8) {
            queueColRetries++;
            const match = upsertErr.message.match(/['"]([^'"]+)['"]\s+column/i) || 
                          upsertErr.message.match(/column\s+['"]([^'"]+)['"]/i) ||
                          upsertErr.message.match(/column\s+of\s+['"]([^'"]+)['"]/i);
            const missingCol = match ? match[1] : null;
            
            if (missingCol && payload[missingCol] !== undefined) {
              console.warn(`[Sync Queue] Columna '${missingCol}' no existe en Supabase (${resTabla}). Eliminando y reintentando...`);
              delete payload[missingCol];
              const resRetry = await sb.from(resTabla).upsert(payload, { onConflict: 'id' });
              upsertErr = resRetry.error;
            } else {
              const knownOptionals = ['prioridad', 'orden', 'fecha_modificacion', 'updated_at', 'modificado_por', 'fecha_resolucion', 'resolucion', 'resuelto_por', 'archivos'];
              let deletedAny = false;
              knownOptionals.forEach(col => {
                if (payload[col] !== undefined) {
                  delete payload[col];
                  deletedAny = true;
                }
              });
              if (!deletedAny) break;
              const resRetry = await sb.from(resTabla).upsert(payload, { onConflict: 'id' });
              upsertErr = resRetry.error;
            }
          }

          if (upsertErr && (upsertErr.code === '22P02' || (upsertErr.message && (upsertErr.message.includes('uuid') || upsertErr.message.includes('22P02'))))) {
            console.warn(`[Sync Queue] Sintaxis UUID inválida en ${resTabla} para id=${payload.id}. Convirtiendo a UUID válido y reintentando...`);
            const fallbackPayload = { ...payload };
            if (resTabla === 'calendario_eventos' || !isValidUUID(fallbackPayload.id)) {
              fallbackPayload.id = toValidUUID(fallbackPayload.id);
            }
            if (resTabla === 'calendario_eventos' && fallbackPayload.creado_por && !isValidUUID(fallbackPayload.creado_por)) fallbackPayload.creado_por = null;
            if (fallbackPayload.tecnico_id && !isValidUUID(fallbackPayload.tecnico_id)) fallbackPayload.tecnico_id = null;
            const resFallback = await sb.from(resTabla).upsert(fallbackPayload, { onConflict: 'id' });
            upsertErr = resFallback.error;
          }

          if (upsertErr && (upsertErr.code === '23503' || (upsertErr.message && upsertErr.message.includes('foreign key')))) {
            console.warn(`[Sync Queue] Violación FK en ${resTabla}: ${upsertErr.message}. Reintentando con claves foráneas neutralizadas...`);
            const fallbackPayload = { ...payload };
            if (fallbackPayload.sitio !== undefined) fallbackPayload.sitio = null;
            if (fallbackPayload.sitio_id !== undefined) fallbackPayload.sitio_id = null;
            if (fallbackPayload.cliente !== undefined) fallbackPayload.cliente = null;
            if (fallbackPayload.ticket_id !== undefined) fallbackPayload.ticket_id = null;
            if (resTabla === 'calendario_eventos' && fallbackPayload.creado_por !== undefined) fallbackPayload.creado_por = null;
            if (fallbackPayload.tecnico_id !== undefined) fallbackPayload.tecnico_id = null;
            if (fallbackPayload.orden_id !== undefined) fallbackPayload.orden_id = null;
            if (fallbackPayload.usuario_id !== undefined) fallbackPayload.usuario_id = null;
            if (fallbackPayload.usuario !== undefined) fallbackPayload.usuario = null;
            const resFallback = await sb.from(resTabla).upsert(fallbackPayload, { onConflict: 'id' });
            upsertErr = resFallback.error;
          }

          // Si hay statement timeout (57014): mantener el error para reintentar en el siguiente ciclo y jamás descartar el payload completo
          if (upsertErr && (upsertErr.code === '57014' || (upsertErr.message && upsertErr.message.includes('statement timeout')))) {
            console.warn(`[Sync Queue] Statement timeout en ${resTabla} para ${payload.id || payload.folio}. Manteniendo en cola para reintentar sin perder datos.`);
          }
          error = upsertErr;

          if (item.table === 'ordenes' && !error) {
            try {
              const ordId = item.data.id;
              
              // 1. SINCRONIZAR BITÁCORAS DE AVANCES
              const bitacorasMemoria = item.data.bitacora || [];
              const cleanFecha = (f) => {
                if (!f) return new Date().toISOString();
                if (f.length === 10) return `${f}T12:00:00-06:00`;
                return f;
              };
              const filasBitacora = bitacorasMemoria.map(b => {
                const dbTecnico = getValidDbTecnico(b.tecnico);
                let dbNota = b.nota || 'Programado por supervisor.';
                if (!dbTecnico && b.tecnico) {
                  dbNota += `\n[Técnico: ${b.tecnico}]`;
                }
                if (typeof b.realizado !== 'undefined') {
                  dbNota += `\n[Realizado: ${!!b.realizado}]`;
                }
                if (b.programadoEntrada && b.programadoSalida) {
                  dbNota += `\n[Prog: ${b.programadoEntrada}-${b.programadoSalida}]`;
                }
                if (b.desviacion) {
                  dbNota += `\n[Desv: ${b.desviacion}]`;
                }
                if (b.asignadoPorName) {
                  dbNota += `\n[AsignadoPor: ${b.asignadoPorName}]`;
                }
                if (b.fotoEntrada && typeof b.fotoEntrada === 'string' && !b.fotoEntrada.startsWith('data:') && !dbNota.includes('[FotoEntrada: ')) {
                  dbNota += `\n[FotoEntrada: ${b.fotoEntrada}]`;
                }
                if (b.fotoSalida && typeof b.fotoSalida === 'string' && !b.fotoSalida.startsWith('data:') && !dbNota.includes('[FotoSalida: ')) {
                  dbNota += `\n[FotoSalida: ${b.fotoSalida}]`;
                }
                if (b.fotoEntradaMeta && typeof b.fotoEntradaMeta === 'object' && !dbNota.includes('[FotoEntradaMeta: ')) {
                  try { dbNota += `\n[FotoEntradaMeta: ${JSON.stringify(b.fotoEntradaMeta)}]`; } catch (_) {}
                }
                if (b.fotoSalidaMeta && typeof b.fotoSalidaMeta === 'object' && !dbNota.includes('[FotoSalidaMeta: ')) {
                  try { dbNota += `\n[FotoSalidaMeta: ${JSON.stringify(b.fotoSalidaMeta)}]`; } catch (_) {}
                }
                return {
                  id: toValidUUID(b.id),
                  orden_id: ordId,
                  fecha: cleanFecha(b.fecha),
                  tecnico: dbTecnico || null,
                  nota: dbNota,
                  realizado: typeof b.realizado !== 'undefined' ? !!b.realizado : false,
                  asignado_por: b.asignadoPorName || b.asignado_por || null,
                  programado_entrada: b.programadoEntrada || b.programado_entrada || null,
                  programado_salida: b.programadoSalida || b.programado_salida || null,
                  desviacion: b.desviacion || null,
                  entrada: b.entrada || null,
                  salida: b.salida || null,
                  hora_inicio: b.hora_inicio || null,
                  horas_traslado: b.horas_traslado || null,
                  programado_horas_traslado: b.programadoHorasTraslado || null,
                  hora_fin_regreso: b.hora_fin_regreso || null,
                  horas_regreso: b.horas_regreso || null,
                  programado_horas_regreso: b.programadoHorasRegreso || null,
                  tipo: b.tipo || 'Servicio'
                };
              });

              const currentBitIds = filasBitacora.map(f => f.id).filter(Boolean);
              if (currentBitIds.length > 0) {
                try {
                  const { data: existingBits } = await sb.from('orden_bitacora').select('id, realizado, nota').in('id', currentBitIds);
                  if (existingBits && Array.isArray(existingBits) && existingBits.length > 0) {
                    const exMap = new Map(existingBits.map(eb => [eb.id, eb]));
                    filasBitacora.forEach(f => {
                      const ex = exMap.get(f.id);
                      if (ex && ex.realizado === true && f.realizado !== true) {
                        f.realizado = true;
                        f.nota = ex.nota;
                      }
                    });
                  }
                } catch (eProt) {}

                const { error: upsertBitErr } = await sb.from('orden_bitacora').upsert(filasBitacora, { onConflict: 'id' });
                if (upsertBitErr) throw upsertBitErr;

                // Limpiar de orden_bitacora cualquier asignación pendiente que haya sido eliminada o completada
                try {
                  const { data: dbPending } = await sb.from('orden_bitacora')
                    .select('id')
                    .eq('orden_id', ordId)
                    .eq('realizado', false);
                  if (dbPending && Array.isArray(dbPending) && dbPending.length > 0) {
                    const pendingToDelete = dbPending.filter(p => !currentBitIds.includes(p.id)).map(p => p.id);
                    if (pendingToDelete.length > 0) {
                      await sb.from('orden_bitacora').delete().in('id', pendingToDelete);
                    }
                  }
                } catch (eDelPend) {
                  console.warn('[Sync Queue] No se pudieron purgar pendientes obsoletos de orden_bitacora:', eDelPend);
                }
              }

              // 2. SINCRONIZAR REFACCIONES UTILIZADAS Y NECESARIAS
              const refNecesarias = item.data.ref_necesarias || [];
              const refUtilizadas = item.data.ref_utilizadas || [];
              
              // Borrar refacciones previas de esta orden
              const { error: delRefErr } = await sb.from('orden_refacciones').delete().eq('orden_id', ordId);
              if (delRefErr) throw delRefErr;
              
              const refaccionesDb = await window.loadRefaccionesLocal();
              const getRefId = (clave, descripcion) => {
                let match = null;
                if (clave) {
                  match = refaccionesDb.find(r => r.codigo === clave || r.id === clave);
                }
                if (!match && descripcion) {
                  const descClean = descripcion.trim().toLowerCase();
                  match = refaccionesDb.find(r => r.descripcion && r.descripcion.trim().toLowerCase() === descClean);
                }
                return match ? match.id : null;
              };

              const filasRefacciones = [];
              refNecesarias.forEach((r, index) => {
                const refId = getRefId(r.clave || r.codigo, r.descripcion);
                if (refId) {
                  filasRefacciones.push({
                    id: `ref_nec_${ordId}_${index}`,
                    orden_id: ordId,
                    refaccion_id: refId,
                    cantidad: parseInt(r.cantidad || r.cant || 1, 10),
                    precio_unitario: parseFloat(r.precio || r.precioUnitario || 0),
                    estado: r.estado || 'Solicitado',
                    estatus_pedido: r.estatusPedido || 'Por Pedir'
                  });
                } else {
                  console.warn(`[Sync] No se encontró ID para la refacción necesaria: ${r.descripcion} (Clave: ${r.clave})`);
                }
              });
              refUtilizadas.forEach((r, index) => {
                const refId = getRefId(r.clave || r.codigo, r.descripcion);
                if (refId) {
                  filasRefacciones.push({
                    id: `ref_ut_${ordId}_${index}`,
                    orden_id: ordId,
                    refaccion_id: refId,
                    cantidad: parseInt(r.cantidad || r.cant || 1, 10),
                    precio_unitario: parseFloat(r.precio || r.precioUnitario || 0),
                    estado: r.estado || 'Utilizado',
                    estatus_pedido: r.estatusPedido || null
                  });
                } else {
                  console.warn(`[Sync] No se encontró ID para la refacción utilizada: ${r.descripcion} (Clave: ${r.clave})`);
                }
              });

              if (filasRefacciones.length > 0) {
                const { error: insRefErr } = await sb.from('orden_refacciones').insert(filasRefacciones);
                if (insRefErr) throw insRefErr;
              }

              // 3. SUBIDA ASÍNCRONA DE FIRMAS Y PERSISTENCIA RELACIONAL
              const resFirmQueue = await syncOrdenFirmaDirecta(item.data);
              if (!resFirmQueue || !resFirmQueue.ok) {
                throw new Error(resFirmQueue?.error || 'Error sincronizando firmas en Supabase');
              }

              // 4. ALIMENTACIÓN DE HISTORIAL DE HORÓMETROS
              if (item.data.horometro) {
                const horoVal = parseInt(item.data.horometro, 10);
                if (!isNaN(horoVal) && horoVal > 0) {
                  // Mapear maquinaria_id
                  let maqId = null;
                  try {
                    const maquinas = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
                    const match = maquinas.find(m => m.cliente === item.data.cliente && (m.modelo === item.data.modelo || m.id === item.data.modelo));
                    if (match) maqId = match.id;
                  } catch(e){}

                  if (maqId) {
                    let activeUserId = null;
                    try {
                      const session = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
                      activeUserId = session.userId || null;
                    } catch(e){}

                    const horoPayload = {
                      id: `horo_${ordId}`,
                      maquinaria_id: maqId,
                      horometro: horoVal,
                      fecha: item.data.fecha ? item.data.fecha : new Date().toISOString(),
                      orden_id: ordId,
                      usuario_id: isValidUUID(activeUserId) ? activeUserId : null
                    };
                    const { error: upsertHoroErr } = await sb.from('maquinaria_horometros').upsert(horoPayload, { onConflict: 'id' });
                    if (upsertHoroErr) {
                      console.error('[Sync] Error upserting horometro (ignored):', upsertHoroErr);
                    }
                  }
                }
              }

            } catch (ordErr) {
              console.error('[Sync] Error al procesar sub-entidades de orden:', ordErr.message || ordErr);
              error = ordErr;
            }
          }
          if (item.table === 'ordenes' && !error) {
            try {
              const localOrd = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
              const idx = localOrd.findIndex(o => o.id === item.data.id);
              if (idx > -1) {
                localOrd[idx]._synced = true;
                localOrd[idx].firma_tecnico_base64 = item.data.firma_tecnico_base64;
                localOrd[idx].firma_cliente_base64 = item.data.firma_cliente_base64;
                localStorage.setItem('sapi_ordenes', JSON.stringify(localOrd));
                console.log(`[Sync] Marcado orden local como sincronizada y actualizado firmas para ${item.data.id}`);
              }
              if (typeof ordenes !== 'undefined') {
                const idxGlobal = ordenes.findIndex(o => o.id === item.data.id);
                if (idxGlobal > -1) {
                  ordenes[idxGlobal]._synced = true;
                  ordenes[idxGlobal].firma_tecnico_base64 = item.data.firma_tecnico_base64;
                  ordenes[idxGlobal].firma_cliente_base64 = item.data.firma_cliente_base64;
                }
              }
            } catch (loErr) {
              console.error('[Sync] Error al marcar orden local como sincronizada:', loErr);
            }
          }
          if (item.table === 'tickets' && !error) {
            try {
              const localTk = JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
              const idx = localTk.findIndex(t => t.id === item.data.id);
              if (idx > -1) {
                localTk[idx]._synced = true;
                localStorage.setItem('sapi_tickets', JSON.stringify(localTk));
                console.log(`[Sync] Marcado ticket local como sincronizado (_synced: true) para ${item.data.id}`);
              }
            } catch (ltErr) {
              console.error('[Sync] Error al marcar ticket local como sincronizado:', ltErr);
            }
          }
          if (item.table === 'gastos' && !error) {
            try {
              const localGast = JSON.parse(localStorage.getItem('sapi_gastos') || '[]');
              const idx = localGast.findIndex(g => g.id === item.data.id);
              if (idx > -1) {
                localGast[idx]._synced = true;
                localStorage.setItem('sapi_gastos', JSON.stringify(localGast));
                console.log(`[Sync] Marcado gasto local como sincronizado (_synced: true) para ${item.data.id}`);
              }
            } catch (lgErr) {
              console.error('[Sync] Error al marcar gasto local como sincronizado:', lgErr);
            }
          }
          if (item.table === 'levantamientos' && !error) {
            try {
              const localLev = JSON.parse(localStorage.getItem('sapi_levantamientos') || '[]');
              const idx = localLev.findIndex(l => l.id === item.data.id);
              if (idx > -1) {
                localLev[idx]._synced = true;
                localStorage.setItem('sapi_levantamientos', JSON.stringify(localLev));
                if (typeof window.levantamientos !== 'undefined') {
                  const globalIdx = window.levantamientos.findIndex(l => l.id === item.data.id);
                  if (globalIdx > -1) window.levantamientos[globalIdx]._synced = true;
                }
                if (typeof window.renderLevantamientos === 'function') {
                  window.renderLevantamientos();
                }
                console.log(`[Sync] Marcado levantamiento local como sincronizado (_synced: true) para ${item.data.id}`);
              }
            } catch (llErr) {
              console.error('[Sync] Error al marcar levantamiento local como sincronizado:', llErr);
            }
          }
        } else if (item.action === 'delete') {
          let deleteId = item.data ? item.data.id : item.id;
          if (resTabla === 'calendario_eventos' || resTabla === 'auditoria_logs') {
            deleteId = toValidUUID(deleteId);
          }
          let { error: deleteErr } = await sb.from(resTabla).delete().eq('id', deleteId);
          if (deleteErr && (deleteErr.code === '22P02' || (deleteErr.message && deleteErr.message.includes('uuid')))) {
            deleteId = toValidUUID(deleteId);
            const retryRes = await sb.from(resTabla).delete().eq('id', deleteId);
            deleteErr = retryRes.error;
          }
          error = deleteErr;
        }

        if (error) {
          // La telemetría es no-crítica: siempre se descarta silenciosamente sin notificar al usuario.
          if (item.table === 'sapi_telemetry') {
            console.warn('[Sync] Telemetría no enviada, descartando sin notificar:', error.message);
            const q = getSyncQueue();
            const idx = q.findIndex(x => isSameQueueItem(x, item));
            if (idx > -1) { q.splice(idx, 1); saveSyncQueue(q); }
            continue;
          }

          console.error(`[Sync] Error en elemento (${item.table} - ${item.action}):`, error.message);
          
          // Guardar el mensaje de error en este item específico de la cola
          const q = getSyncQueue();
          const targetIdx = q.findIndex(x => isSameQueueItem(x, item));
          if (targetIdx > -1) {
            q[targetIdx].lastError = error.message;
            q[targetIdx].lastErrorCode = error.code || 'N/A';
            q[targetIdx].retries = (q[targetIdx].retries || 0) + 1;
            q[targetIdx].lastAttempt = Date.now();
            saveSyncQueue(q);
          }
          
          const isNetworkError = error.message && (
            error.message.includes('Failed to fetch') ||
            error.message.includes('network') ||
            error.message.includes('timeout') ||
            error.message.includes('connection') ||
            error.message.includes('TypeError') ||
            error.message.includes('fetch') ||
            error.message.includes('schema cache') ||
            error.message.includes('503') ||
            error.message.includes('502') ||
            error.message.includes('Service Unavailable') ||
            error.message.includes('Bad Gateway')
          );

          if (isNetworkError) {
            consecutiveNetworkErrors++;
            if (consecutiveNetworkErrors >= MAX_CONSECUTIVE_NETWORK_ERRORS && !navigator.onLine) {
              console.warn('[Sync] Red totalmente desconectada tras múltiples intentos. Pausando cola.');
              break;
            }
            console.warn(`[Sync] Fallo temporal en ${item.table}. Continuando con los demás elementos de la cola...`);
          } else {
            console.warn(`[Sync] Error permanente en ${item.table}: ${error.message}. Pasando al siguiente elemento.`);
            consecutiveNetworkErrors = 0;

            const isPermanentSchemaError = error.code === '23502' || error.code === '23503' || error.code === '22P02' || error.code === '42P01' || error.code === '400' || (error.message && (error.message.includes('not-null') || error.message.includes('foreign key') || error.message.includes('violates') || error.message.includes('constraint')));
            const folioStr = String(item.data?.folio || item.data?.id || '');
            const isTestItem = folioStr.includes('PRUEBA') || folioStr.includes('TEST');
            const attempts = targetIdx > -1 && q[targetIdx] ? q[targetIdx].retries : 1;

            if (isPermanentSchemaError && (attempts >= 2 || isTestItem)) {
              console.warn(`[Sync] Descartando elemento inválido/huérfano (${item.table} - ${item.action}) tras fallo permanente de esquema: ${error.message}`);
              const currentQ = getSyncQueue();
              const removeIdx = currentQ.findIndex(x => isSameQueueItem(x, item));
              if (removeIdx > -1) {
                currentQ.splice(removeIdx, 1);
                saveSyncQueue(currentQ);
              }
            }
          }

        } else {
          // ÉXITO:
          consecutiveNetworkErrors = 0;
          successCount++;

          // Registrar log de auditoría automática de transacciones críticas
          if (['ordenes', 'tickets', 'gastos'].includes(item.table)) {
            try {
              let activeUserId = null;
              try {
                const session = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
                activeUserId = session.userId || null;
              } catch(e){}
              
              const logPayload = {
                usuario_id: isValidUUID(activeUserId) ? activeUserId : null,
                accion: item.action.toUpperCase(),
                tabla_afectada: item.table,
                registro_id: item.data ? (item.data.id || item.data.folio) : item.id,
                detalles: {
                  folio: item.data ? (item.data.folio || item.data.ordenFolio || null) : null,
                  timestamp: Date.now()
                }
              };
              if (typeof sb.auth.getSession === 'function') {
                const sessionRes = await sb.auth.getSession().catch(() => null);
                if (sessionRes && sessionRes.data && sessionRes.data.session) {
                  sb.from('auditoria_logs').insert(logPayload).then(() => {}).catch(() => {});
                }
              }
            } catch(logErr) {
              console.warn('[Sync] Error al escribir log de auditoria:', logErr.message);
            }
          }

          // Eliminar el elemento sincronizado con éxito de la cola
          const q = getSyncQueue();
          const targetIdx = q.findIndex(x => isSameQueueItem(x, item));
          if (targetIdx > -1) {
            q.splice(targetIdx, 1);
            saveSyncQueue(q);
          }
        }
      } catch (e) {
        console.error(`[Sync] Excepción en processSyncQueue para ${item.table}:`, e.message);
        const q = getSyncQueue();
        const targetIdx = q.findIndex(x => isSameQueueItem(x, item));
        if (targetIdx > -1) {
          q[targetIdx].lastError = e.message;
          q[targetIdx].lastErrorCode = e.code || 'N/A';
          q[targetIdx].retries = (q[targetIdx].retries || 0) + 1;
          q[targetIdx].lastAttempt = Date.now();
          saveSyncQueue(q);
        }
        if (!navigator.onLine) {
          break;
        }
      }
    } // Fin del for

    if (successCount > 0) {
      if (window._isSyncManualForced && typeof window.cargarDatosDeSupabase === 'function') {
        try {
          await window.cargarDatosDeSupabase();
          if (window.mostrarNotificacion) {
            window.mostrarNotificacion('¡Sincronización completada! Se sincronizaron ' + successCount + ' elemento(s) pendiente(s).', 'success');
          }
        } catch (err) {
          console.error('[Sync] Error al recargar datos tras sincronización:', err);
          window.dispatchEvent(new Event('supabase_datos_cargados'));
        }
      } else {
        window.dispatchEvent(new Event('supabase_datos_cargados'));
        if (window._isSyncManualForced) {
          if (window.mostrarNotificacion) {
            window.mostrarNotificacion('¡Sincronización completada! Se sincronizaron ' + successCount + ' elemento(s) pendiente(s).', 'success');
          }
        }
      }
    } else {
      if (window._isSyncManualForced && getSyncQueue().length > 0) {
        if (window.mostrarNotificacion) {
          window.mostrarNotificacion('No se pudo subir ningún elemento. Revisa tu conexión a internet.', 'error');
        }
      }
    }
  } finally {
    _isProcessingQueue = false;
    updateSyncStatusUI();
  }
}

function updateSyncStatusUI() {
  const container = document.getElementById('sync-status-indicator');
  if (!container) return;

  const iconEl = document.getElementById('sync-status-icon');
  const textEl = document.getElementById('sync-status-text');
  const badgeEl = document.getElementById('sync-pending-badge');
  const queue = getSyncQueue();
  const pendingCount = queue.length;
  if (pendingCount > 0) {
    console.log('[Sync] Cola de sincronización pendiente: ' + pendingCount + ' elementos.');
  }

  container.classList.remove('status-online', 'status-syncing', 'status-offline');

  const showOfflineUI = () => {
    container.classList.remove('status-online', 'status-syncing');
    container.classList.add('status-offline');
    if (iconEl) {
      iconEl.setAttribute('data-lucide', 'wifi-off');
      iconEl.style.animation = 'none';
    }
    
    // Leer y formatear la última vez que se sincronizó
    const lastSyncStr = localStorage.getItem('sapi_last_sync_timestamp') || window.lastSyncTimestamp;
    let lastSyncFormatted = '';
    if (lastSyncStr) {
      try {
        const d = new Date(lastSyncStr);
        lastSyncFormatted = ' (' + d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) + ')';
      } catch (e) {}
    }

    if (textEl) textEl.textContent = 'Sin conexión' + lastSyncFormatted;
    
    // Tooltip informativo
    let tooltipMsg = 'Cuando está fuera de línea se podrá ver a qué hora fue la última vez que se sincronizó.';
    if (lastSyncStr) {
      try {
        const d = new Date(lastSyncStr);
        const fullDate = d.toLocaleString('es-MX', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
        tooltipMsg = 'Cuando está fuera de línea se podrá ver a qué hora fue la última vez que se sincronizó. Última sincronización: ' + fullDate;
      } catch (e) {}
    }
    container.setAttribute('title', tooltipMsg);

    if (badgeEl) {
      if (pendingCount > 0) {
        badgeEl.textContent = pendingCount;
        badgeEl.style.display = 'inline-block';
      } else {
        badgeEl.style.display = 'none';
      }
    }
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  };

  const showOnlineUI = () => {
    container.classList.remove('status-offline');
    
    const lastSyncStr = localStorage.getItem('sapi_last_sync_timestamp') || window.lastSyncTimestamp;
    let lastSyncFormatted = 'Nunca';
    if (lastSyncStr) {
      try {
        const d = new Date(lastSyncStr);
        lastSyncFormatted = d.toLocaleString('es-MX', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
      } catch (e) {}
    }
    
    container.setAttribute('title', 'Conectado. Última sincronización: ' + lastSyncFormatted + '. Clic para ver detalles.');
    if (pendingCount > 0) {
      container.classList.add('status-syncing');
      if (iconEl) {
        iconEl.setAttribute('data-lucide', 'refresh-cw');
        iconEl.style.animation = 'spin 2s linear infinite';
      }
      if (textEl) textEl.textContent = _isProcessingQueue ? 'Sincronizando...' : 'Cambios pendientes';
      if (badgeEl) {
        badgeEl.textContent = pendingCount;
        badgeEl.style.display = 'inline-block';
      }
    } else {
      container.classList.add('status-online');
      if (iconEl) {
        iconEl.setAttribute('data-lucide', 'wifi');
        iconEl.style.animation = 'none';
      }
      if (textEl) textEl.textContent = 'Conectado';
      if (badgeEl) {
        badgeEl.style.display = 'none';
      }
    }
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  };

  if (!navigator.onLine && !window.isConnectionVerifiedOnline) {
    showOfflineUI();
    
    // Doble verificación asíncrona de red real (descartar falso negativo de navigator.onLine)
    const pingController = new AbortController();
    const timeoutId = setTimeout(() => pingController.abort(), 2000);
    
    fetch('https://mupevytlssqcbhlmzmcp.supabase.co', {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: pingController.signal
    }).then(() => {
      clearTimeout(timeoutId);
      window.isConnectionVerifiedOnline = true;
      showOnlineUI();
      if (pendingCount > 0 && !_isProcessingQueue) {
        processSyncQueue();
      }
    }).catch(() => {
      clearTimeout(timeoutId);
      window.isConnectionVerifiedOnline = false;
    });
  } else {
    showOnlineUI();
  }
}

window.forzarSincronizacionManual = async function() {
  window._isSyncManualForced = true;

  const trySync = async () => {
    const initialQueue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
    
    // PASO 1: Si hay cambios locales en cola, subirlos a Supabase primero para no perder nada
    if (initialQueue.length > 0) {
      if (window.mostrarNotificacion) {
        window.mostrarNotificacion(`Subiendo ${initialQueue.length} cambio(s) pendiente(s) a Supabase...`, 'info');
      }
      try {
        await processSyncQueue();
      } catch (err) {
        console.error('[Sync] Error al procesar cola de sincronización:', err);
        if (window.mostrarNotificacion) {
          window.mostrarNotificacion('Error al subir cambios pendientes. La caché local se mantuvo segura.', 'error');
        }
        window._isSyncManualForced = false;
        throw err;
      }
    }

    // PASO 2: Verificación de seguridad estricta: Solo renovar caché si no hay cambios pendientes
    const remainingQueue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
    if (remainingQueue.length === 0) {
      console.log('[Sync] Cola vacía. Renovando caché local y reconciliando datos autoritativos desde Supabase...');
      if (window.mostrarNotificacion) {
        window.mostrarNotificacion('Renovando caché y descargando datos limpios desde Supabase...', 'info');
      }

      // Resetear promesas y referencias en memoria para forzar una consulta fresca
      window._syncPromise = null;
      window._isSyncingFromSupabase = false;
      window._supaTickets = null;
      window._supaOrdenes = null;

      if (typeof window.cargarDatosDeSupabase === 'function') {
        try {
          await window.cargarDatosDeSupabase();
          if (window.mostrarNotificacion) {
            window.mostrarNotificacion('✅ Sincronización completada: Caché renovada y datos 100% alineados con el servidor.', 'success');
          }
        } catch (err) {
          console.error('[Sync] Error al descargar datos limpios:', err);
          if (window.mostrarNotificacion) {
            window.mostrarNotificacion('Error al descargar datos: ' + (err?.message || err), 'error');
          }
          throw err;
        } finally {
          window._isSyncManualForced = false;
        }
      } else {
        window._isSyncManualForced = false;
      }
    } else {
      console.warn(`[Sync] Quedaron ${remainingQueue.length} elementos pendientes en cola. Se preserva la caché local.`);
      window._isSyncManualForced = false;
      if (window.mostrarNotificacion) {
        window.mostrarNotificacion(`Se subieron algunos cambios, pero quedan ${remainingQueue.length} pendiente(s). Caché local protegida.`, 'warning');
      }
    }
  };

  if (!navigator.onLine && !window.isConnectionVerifiedOnline) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    
    try {
      await fetch('https://mupevytlssqcbhlmzmcp.supabase.co', {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      window.isConnectionVerifiedOnline = true;
      if (typeof updateSyncStatusUI === 'function') updateSyncStatusUI();
      return await trySync();
    } catch (err) {
      clearTimeout(timeoutId);
      window.isConnectionVerifiedOnline = false;
      if (window.mostrarNotificacion) {
        window.mostrarNotificacion('No se puede sincronizar sin conexión a internet.', 'warning');
      }
      window._isSyncManualForced = false;
      throw new Error('No se puede sincronizar sin conexión a internet.');
    }
  } else {
    return await trySync();
  }
};

window.limpiarColaSincronizacion = function() {
  localStorage.setItem('sapi_sync_queue', '[]');
  if (typeof updateSyncStatusUI === 'function') updateSyncStatusUI();
  console.log('[Sync] Cola de sincronización limpiada manualmente.');
  return 'Cola de sincronización vaciada con éxito.';
};

window.cerrarModalSyncDetalles = function() {
  const modal = document.getElementById('modal-sync-detalles');
  if (modal) modal.classList.remove('open');
  const dynModal = document.getElementById('sapi-dynamic-sync-modal');
  if (dynModal) dynModal.remove();
};

window.ejecutarForzarSyncDesdeModal = function() {
  window.cerrarModalSyncDetalles();
  window.forzarSincronizacionManual();
};

window.forzarReintentoErroresSincronizacion = async function() {
  let queue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
  if (queue.length === 0) {
    if (window.mostrarNotificacion) window.mostrarNotificacion('No hay elementos en la cola.', 'info');
    return;
  }
  
  // Limpiar cualquier error previo y sanear items atascados
  queue.forEach(item => {
    if (item) {
      delete item.lastError;
      delete item.lastErrorCode;
      item.retries = 0;
      if (item.table === 'ordenes' && item.data) {
        if (item.data.evidenciaBase64 && item.data.evidenciaBase64.startsWith('data:')) {
          delete item.data.evidenciaBase64;
        }
        if (item.data.cierre_papel_pdf && item.data.cierre_papel_pdf.startsWith('data:')) {
          delete item.data.cierre_papel_pdf;
        }
      }
    }
  });
  
  localStorage.setItem('sapi_sync_queue', JSON.stringify(queue));
  if (window.mostrarNotificacion) {
    window.mostrarNotificacion('⚡ Forzando sincronización inmediata de cambios pendientes...', 'info');
  }
  
  // Ejecutar procesamiento forzado
  if (typeof window.processSyncQueue === 'function') {
    await window.processSyncQueue();
  }
  if (typeof window.forzarSincronizacionManual === 'function') {
    await window.forzarSincronizacionManual();
  }
  
  // Actualizar modal si está abierto
  const dynamicModal = document.getElementById('sapi-dynamic-sync-modal');
  if (dynamicModal) {
    dynamicModal.remove();
    window.verDetallesSincronizacion();
  }
};
window.descartarErroresSincronizacion = window.forzarReintentoErroresSincronizacion;

window.reintentarItemSincronizacion = async function(table, itemId) {
  let queue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
  const idx = queue.findIndex(q => q.table === table && q.data && (q.data.id === itemId || q.data.idInterno === itemId || q.data.serie === itemId));
  if (idx > -1) {
    delete queue[idx].lastError;
    delete queue[idx].lastErrorCode;
    queue[idx].retries = 0;
    const targetItem = queue.splice(idx, 1)[0];
    queue.unshift(targetItem);
    localStorage.setItem('sapi_sync_queue', JSON.stringify(queue));
    if (typeof window.verDetallesSincronizacion === 'function') {
      window.verDetallesSincronizacion();
    }
    window.forzarSincronizacionManual();
  }
};

window.verDetallesSincronizacion = function() {
  try {
    console.log('[Sync] verDetallesSincronizacion invocado.');
    const queue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
    const conError = queue.filter(item => item && item.lastError).length;
    
    const listaEl = document.getElementById('sync-detalles-lista');
    const titleEl = document.querySelector('#modal-sync-detalles h2');
    const descEl = document.querySelector('#modal-sync-detalles .modal-body p');
    const actionBtn = document.getElementById('btn-import-cards-confirm') || document.querySelector('#modal-sync-detalles .form-actions button.btn-primary');
    
    if (listaEl) {
      listaEl.innerHTML = '';
      if (queue.length === 0) {
        if (titleEl) titleEl.textContent = 'Estado del Sistema';
        if (descEl) descEl.textContent = 'Todos tus cambios locales están sincronizados con la nube. Puedes forzar una descarga completa para obtener las últimas actualizaciones:';
        if (actionBtn) actionBtn.textContent = 'Descargar Nube (Sincronizar)';
        
        const emptyEl = document.createElement('div');
        emptyEl.style.textAlign = 'center';
        emptyEl.style.padding = '1.5rem';
        emptyEl.style.color = 'var(--text-muted)';
        emptyEl.style.fontSize = '0.9rem';
        emptyEl.innerHTML = '<i data-lucide="cloud-lightning" style="width:36px;height:36px;margin:0 auto 0.5rem auto;display:block;color:var(--accent,#e8820c);"></i> No hay cambios locales pendientes.';
        listaEl.appendChild(emptyEl);
      } else {
        if (titleEl) titleEl.textContent = `Cambios Pendientes (${queue.length})`;
        if (descEl) {
          descEl.innerHTML = `Tienes <strong>${queue.length}</strong> cambio${queue.length > 1 ? 's' : ''} local${queue.length > 1 ? 'es' : ''} esperando a subir a Supabase${conError > 0 ? ` (<span style="color:#ef4444; font-weight:700;">${conError} con error</span>)` : ''}:`;
        }
        if (actionBtn) actionBtn.textContent = `Sincronizar Ahora (${queue.length})`;
        
        // Banner para forzar subida si hay items fallidos
        if (conError > 0) {
          const bannerErr = document.createElement('div');
          bannerErr.style.display = 'flex';
          bannerErr.style.justifyContent = 'space-between';
          bannerErr.style.alignItems = 'center';
          bannerErr.style.background = 'rgba(232, 130, 12, 0.08)';
          bannerErr.style.border = '1px solid rgba(232, 130, 12, 0.3)';
          bannerErr.style.borderRadius = '8px';
          bannerErr.style.padding = '0.5rem 0.75rem';
          bannerErr.style.fontSize = '0.78rem';
          bannerErr.style.color = 'var(--accent, #e8820c)';
          bannerErr.style.fontWeight = '600';
          bannerErr.style.marginBottom = '0.5rem';
          bannerErr.innerHTML = `
            <span>⚠️ ${conError} elemento(s) pendientes de forzar subida.</span>
            <button type="button" class="btn-primary" onclick="window.forzarReintentoErroresSincronizacion()" style="padding:0.25rem 0.65rem; font-size:0.75rem;">⚡ Forzar Subida</button>
          `;
          listaEl.appendChild(bannerErr);
        }

        queue.forEach(item => {
          if (!item) return;
          let desc = 'Sin descripción';
          let itemId = null;
          if (item.data) {
            itemId = item.data.id || item.data.idInterno || item.data.serie || item.data.folio;
            desc = item.data.folio || item.data.asunto || item.data.nombre || item.data.razon_social || item.data.titulo || item.data.descripcion || item.data.concepto || item.data.cliente || item.data.id || 'Sin descripción';
          }
          
          const itemEl = document.createElement('div');
          itemEl.style.display = 'flex';
          itemEl.style.flexDirection = 'column';
          itemEl.style.gap = '0.45rem';
          itemEl.style.background = item.lastError ? 'rgba(239, 68, 68, 0.03)' : 'var(--bg-card, #ffffff)';
          itemEl.style.border = item.lastError ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid var(--border, #e5e7eb)';
          itemEl.style.borderRadius = '10px';
          itemEl.style.padding = '0.75rem 0.9rem';
          itemEl.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.04)';
          
          const headerEl = document.createElement('div');
          headerEl.style.display = 'flex';
          headerEl.style.alignItems = 'center';
          headerEl.style.gap = '0.5rem';
          headerEl.style.fontSize = '0.7rem';
          headerEl.style.fontWeight = '700';
          headerEl.style.justifyContent = 'space-between';
          
          const badgeContainer = document.createElement('div');
          badgeContainer.style.display = 'flex';
          badgeContainer.style.alignItems = 'center';
          badgeContainer.style.gap = '0.4rem';
          badgeContainer.style.flexWrap = 'wrap';
          
          const tableBadge = document.createElement('span');
          tableBadge.textContent = item.table;
          tableBadge.style.background = 'rgba(232, 130, 12, 0.08)';
          tableBadge.style.color = 'var(--accent, #e8820c)';
          tableBadge.style.border = '1px solid rgba(232, 130, 12, 0.2)';
          tableBadge.style.padding = '0.15rem 0.45rem';
          tableBadge.style.borderRadius = '6px';
          tableBadge.style.textTransform = 'uppercase';
          tableBadge.style.fontWeight = '700';
          tableBadge.style.fontSize = '0.65rem';
          tableBadge.style.letterSpacing = '0.05em';
          
          const actionBadge = document.createElement('span');
          actionBadge.textContent = item.action;
          actionBadge.style.background = 'var(--bg-hover, #f3f4f6)';
          actionBadge.style.color = 'var(--text-secondary, #4b5563)';
          actionBadge.style.border = '1px solid var(--border, #e5e7eb)';
          actionBadge.style.padding = '0.15rem 0.45rem';
          actionBadge.style.borderRadius = '6px';
          actionBadge.style.textTransform = 'uppercase';
          actionBadge.style.fontWeight = '700';
          actionBadge.style.fontSize = '0.65rem';
          actionBadge.style.letterSpacing = '0.05em';
          
          badgeContainer.appendChild(tableBadge);
          badgeContainer.appendChild(actionBadge);

          if (item.retries > 0) {
            const retriesBadge = document.createElement('span');
            retriesBadge.textContent = `${item.retries} intento${item.retries > 1 ? 's' : ''}`;
            retriesBadge.style.background = 'rgba(100, 116, 139, 0.1)';
            retriesBadge.style.color = 'var(--text-muted, #64748b)';
            retriesBadge.style.padding = '0.15rem 0.4rem';
            retriesBadge.style.borderRadius = '6px';
            retriesBadge.style.fontSize = '0.65rem';
            retriesBadge.style.fontWeight = '600';
            badgeContainer.appendChild(retriesBadge);
          }

          const actionIcons = document.createElement('div');
          actionIcons.style.display = 'flex';
          actionIcons.style.alignItems = 'center';
          actionIcons.style.gap = '0.4rem';

          if (item.lastError && itemId) {
            const retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.innerHTML = '⟳';
            retryBtn.style.background = 'rgba(232, 130, 12, 0.1)';
            retryBtn.style.border = '1px solid rgba(232, 130, 12, 0.25)';
            retryBtn.style.color = 'var(--accent, #e8820c)';
            retryBtn.style.cursor = 'pointer';
            retryBtn.style.fontSize = '0.85rem';
            retryBtn.style.borderRadius = '4px';
            retryBtn.style.padding = '1px 6px';
            retryBtn.title = 'Reintentar este elemento ahora';
            retryBtn.onclick = function() {
              window.reintentarItemSincronizacion(item.table, itemId);
            };
            actionIcons.appendChild(retryBtn);
          }
          
          const deleteBtn = document.createElement('button');
          deleteBtn.type = 'button';
          deleteBtn.innerHTML = '✕';
          deleteBtn.style.background = 'transparent';
          deleteBtn.style.border = 'none';
          deleteBtn.style.color = 'var(--text-muted)';
          deleteBtn.style.cursor = 'pointer';
          deleteBtn.style.fontSize = '0.9rem';
          deleteBtn.style.padding = '0 0.2rem';
          deleteBtn.title = 'Eliminar este cambio pendiente (ignorar)';
          deleteBtn.onclick = function() {
            if (confirm('¿Estás seguro de que deseas ignorar y eliminar este cambio local? Los datos no se subirán a la nube.')) {
              let currentQueue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
              currentQueue = currentQueue.filter(qItem => JSON.stringify(qItem) !== JSON.stringify(item));
              localStorage.setItem('sapi_sync_queue', JSON.stringify(currentQueue));
              window.verDetallesSincronizacion();
              if (window.updateSyncStatusUI) window.updateSyncStatusUI();
            }
          };
          actionIcons.appendChild(deleteBtn);
          
          headerEl.appendChild(badgeContainer);
          headerEl.appendChild(actionIcons);
          
          const bodyEl = document.createElement('div');
          bodyEl.textContent = desc;
          bodyEl.style.fontSize = '0.84rem';
          bodyEl.style.fontWeight = '600';
          bodyEl.style.color = 'var(--text-primary)';
          bodyEl.style.wordBreak = 'break-word';
          bodyEl.style.lineHeight = '1.35';
          
          itemEl.appendChild(headerEl);
          itemEl.appendChild(bodyEl);

          // Si el elemento falló en un intento previo, mostrar el error en rojo
          if (item.lastError) {
            const errEl = document.createElement('div');
            errEl.style.fontSize = '0.72rem';
            errEl.style.color = '#ef4444';
            errEl.style.marginTop = '0.2rem';
            errEl.style.fontWeight = '600';
            errEl.style.background = 'rgba(239, 68, 68, 0.06)';
            errEl.style.border = '1px solid rgba(239, 68, 68, 0.15)';
            errEl.style.padding = '0.3rem 0.5rem';
            errEl.style.borderRadius = '6px';
            errEl.innerHTML = `⚠️ Error: ${item.lastError} ${item.lastErrorCode ? `(Código: ${item.lastErrorCode})` : ''}`;
            itemEl.appendChild(errEl);
          }
          listaEl.appendChild(itemEl);
        });
      }
    }
    
    const modal = document.getElementById('modal-sync-detalles');
    if (modal) {
      console.log('[Sync] Mostrando modal con clase open.');
      modal.classList.add('open');
      if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
      }
    } else {
      console.error('[Sync] No se encontró el modal con id modal-sync-detalles.');
      if (window.mostrarNotificacion) {
        window.mostrarNotificacion('Error: No se encontró el modal de sincronización. Fuerza la recarga (Cmd+Shift+R).', 'error');
      }
    }
  } catch (err) {
    console.error('[Sync] Error al abrir detalles de sincronización:', err);
    if (window.mostrarNotificacion) {
      window.mostrarNotificacion('Error al abrir detalles de sincronización: ' + err.message, 'error');
    }
  }
};

let _onlineDebounceTimer = null;
let _lastTabActiveTime = Date.now();

window.addEventListener('online', () => {
  if (_onlineDebounceTimer) clearTimeout(_onlineDebounceTimer);
  _onlineDebounceTimer = setTimeout(() => {
    console.log('[Network] Conexión restablecida. Iniciando sincronización...');
    window.isConnectionVerifiedOnline = true;
    updateSyncStatusUI();
    processSyncQueue();
    if (!window._isSyncingFromSupabase && typeof migrarDatosASupabase === 'function') {
      migrarDatosASupabase();
    }
  }, 1500);
});

window.addEventListener('offline', () => {
  if (_onlineDebounceTimer) {
    clearTimeout(_onlineDebounceTimer);
    _onlineDebounceTimer = null;
  }
  console.log('[Network] Conexión perdida. Modo local activado.');
  window.isConnectionVerifiedOnline = false;
  updateSyncStatusUI();
});

if (typeof document !== 'undefined') {
  const TAB_RECONCILE_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutos (Realtime ya sincroniza cambios en vivo)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const elapsed = Date.now() - _lastTabActiveTime;
      // Si la pestaña estuvo en reposo u oculta más de 15 minutos, reconciliar con Supabase
      if (elapsed > TAB_RECONCILE_COOLDOWN_MS && !window._isSyncingFromSupabase && typeof migrarDatosASupabase === 'function') {
        console.log(`[Sync] Pestaña reactivada tras ${Math.round(elapsed / 60000)}m en reposo. Reconciliando con Supabase...`);
        _lastTabActiveTime = Date.now();
        migrarDatosASupabase();
      }
    } else {
      _lastTabActiveTime = Date.now();
    }
  });
}

if (window.syncQueueInterval) {
  clearInterval(window.syncQueueInterval);
}
window.syncQueueInterval = setInterval(() => {
  if ((navigator.onLine || window.isConnectionVerifiedOnline) && getSyncQueue().length > 0 && !_isProcessingQueue) {
    processSyncQueue();
  }
}, 30000);

// ─── migrarDatosASupabase: Al iniciar, sube datos locales si la nube está vacía ─

async function migrarDatosASupabase() {
  const sb = window.supabaseClient;
  if (!sb) {
    console.warn('[Supabase] Cliente no disponible al iniciar. Se saltará la migración.');
    return;
  }

  // DESACTIVADO: La migración legacy local->Supabase ya no es necesaria en producción.
  // Evitamos llamadas innecesarias que provocaban errores de RLS (Row-Level Security)
  // en usuarios con roles no-administradores al iniciar la app.
  try {
    await window.cargarDatosDeSupabase();
  } catch (err) {
    console.error('[Supabase] Error cargando datos iniciales:', err.message);
  }
}

// ─── cargarDatosDeSupabase: Descarga la nube a localStorage / variables ─────

window._syncPromise = null;

// LIMPIEZA DE EMERGENCIA: Quitar clara_cards de la cola
try {
  let q = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
  const oldLen = q.length;
  q = q.filter(item => item.table !== 'clara_cards');
  if (q.length !== oldLen) {
    localStorage.setItem('sapi_sync_queue', JSON.stringify(q));
    console.log('[Sync] Se eliminaron clara_cards atascadas de la cola.');
  }
} catch(e) {}

window.cargarDatosDeSupabase = function() {
  if (window._syncPromise) {
    return window._syncPromise;
  }

  window._syncPromise = (async () => {
    const sb = window.supabaseClient;
    if (!sb) {
      window._syncPromise = null;
      return;
    }

    window._isSyncingFromSupabase = true;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('last_sync_error');
    }

    // Asegurar que la sesión de Supabase esté activa antes de realizar consultas.
    // Si no hay sesión activa (ej. expirada en este recargo o backdoor local), 
    // evitamos sobreescribir el caché local con arreglos vacíos por restricciones de RLS.
    try {
      const { data: sessionData } = await sb.auth.getSession();
      const hasSession = !!(sessionData && sessionData.session);
      
      const savedSessionStr = localStorage.getItem('eurorep_session');
      let isBackdoorUser = false;
      if (savedSessionStr) {
        try {
          const saved = JSON.parse(savedSessionStr);
          if (saved && (saved.userId === 'superadmin' || saved.userId === 'tecnico_test')) {
            isBackdoorUser = true;
          }
        } catch(e) {}
      }

      if (!hasSession && !isBackdoorUser && !window._isSyncManualForced) {
        console.warn('[Sync] No hay sesión activa de Supabase ni de desarrollo. Omitiendo descarga para proteger el caché local.');
        window._isSyncingFromSupabase = false;
        window._syncPromise = null;
        window.dispatchEvent(new Event('supabase_datos_cargados'));
        return;
      }
    } catch (e) {
      console.error('[Sync] Error al verificar sesión en cargarDatosDeSupabase:', e);
    }

    let isClientOrEmpresa = false;
    try {
      const session = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
      const rol = String(session.viewMode || '').toLowerCase().trim();
      if (['empresa', 'cliente', 'cliente-consultor'].includes(rol)) {
        isClientOrEmpresa = true;
      }
    } catch (e) {}

    try {
    // ═════════════════════════════════════════════════════════════════════════
    // DESCARGA PARALELA Y CONCURRENTE CON Promise.allSettled
    // ═════════════════════════════════════════════════════════════════════════

    // 1. Configuración, Saldos SAP y Roles
    let saldosSap = {};
    const configPromise = (async () => {
      try {
        let configDb = null;
        let configErr = null;
        try {
          configDb = await fetchTablePaginated('config', '*');
        } catch (err) {
          configErr = err;
        }
        if (configErr) {
          console.error('[Sync] Error al descargar config de Supabase:', configErr.message);
        } else if (configDb && configDb.length > 0) {
          const cotizadorCfg = configDb.find(c => c.id === 'cotizador');
          if (cotizadorCfg && cotizadorCfg.data) {
            localStorage.setItem('eurorep_cotizador_config', JSON.stringify(cotizadorCfg.data));
            if (typeof window.aplicarConfigCotizador === 'function') {
              window.aplicarConfigCotizador(cotizadorCfg.data);
            }
          }
          const mainCfg = configDb.find(c => c.id === 'main');
          if (mainCfg && mainCfg.data) {
            localStorage.setItem('eurorep_config', JSON.stringify(mainCfg.data));
            if (!cotizadorCfg && mainCfg.data.cotizador) {
              localStorage.setItem('eurorep_cotizador_config', JSON.stringify(mainCfg.data.cotizador));
              if (typeof window.aplicarConfigCotizador === 'function') {
                window.aplicarConfigCotizador(mainCfg.data.cotizador);
              }
            }
          }
          const saldosCfg = configDb.find(c => c.id === 'saldos_sap');
          if (saldosCfg && saldosCfg.data) {
            saldosSap = saldosCfg.data;
          }
          const rolesCfg = configDb.find(c => c.id === 'roles');
          if (rolesCfg && rolesCfg.data) {
            localStorage.setItem('sapi_roles_config', JSON.stringify(rolesCfg.data));
            // Re-aplicar roles y permisos dinámicamente en caliente en el frontend
            if (typeof window.cargarRolesDesdeStorage === 'function') {
              window.cargarRolesDesdeStorage();
            }
            if (window.currentSession && window.currentSession.viewMode) {
              if (typeof window.applyRole === 'function') {
                window.applyRole(window.currentSession.viewMode);
              }
            }
          }
          const kitsCfg = configDb.find(c => c.id === 'kits_servicio' || c.id === 'machotes_servicio');
          if (kitsCfg && Array.isArray(kitsCfg.data)) {
            if (typeof safeSetJSON === 'function') {
              safeSetJSON('sapi_kits_servicio', kitsCfg.data);
            } else {
              localStorage.setItem('sapi_kits_servicio', JSON.stringify(kitsCfg.data));
            }
          } else {
            // En modo Real (Producción), si no hay kits en Supabase, la lista oficial inicia vacía []
            if (typeof safeSetJSON === 'function') {
              safeSetJSON('sapi_kits_servicio', []);
            } else {
              localStorage.setItem('sapi_kits_servicio', JSON.stringify([]));
            }
          }

          const kitsSandboxCfg = configDb.find(c => c.id === 'kits_servicio_sandbox');
          if (kitsSandboxCfg && Array.isArray(kitsSandboxCfg.data) && kitsSandboxCfg.data.length > 0) {
            if (typeof safeSetJSON === 'function') {
              safeSetJSON('sapi_kits_servicio_sandbox', kitsSandboxCfg.data);
            } else {
              localStorage.setItem('sapi_kits_servicio_sandbox', JSON.stringify(kitsSandboxCfg.data));
            }
          } else {
            const curSbox = (typeof safeGetJSON === 'function') ? safeGetJSON('sapi_kits_servicio_sandbox', null) : JSON.parse(localStorage.getItem('sapi_kits_servicio_sandbox') || 'null');
            if (!Array.isArray(curSbox) || curSbox.length === 0) {
              const defKits = (typeof KITS_PRECARGADOS_DEFAULT !== 'undefined' && Array.isArray(KITS_PRECARGADOS_DEFAULT)) ? KITS_PRECARGADOS_DEFAULT : [];
              if (defKits.length > 0) {
                if (typeof safeSetJSON === 'function') safeSetJSON('sapi_kits_servicio_sandbox', defKits);
                else localStorage.setItem('sapi_kits_servicio_sandbox', JSON.stringify(defKits));
              }
            }
          }

          if (typeof window.filtrarKitsServicio === 'function') {
            window.filtrarKitsServicio();
          }
        }
      } catch (cfgErr) {
        console.error('[Sync] Excepción al procesar config:', cfgErr.message);
      }
    })();

    // 2. Usuarios y Roles
    const usuariosPromise = (async () => {
      try {
        let usuarios = null;
        let usuariosErr = null;
        try {
          usuarios = await fetchTablePaginated('user_roles', '*');
        } catch (err) {
          usuariosErr = err;
        }
        if (!usuariosErr && usuarios && usuarios.length > 0) {
          let cUsrs = [];
          try {
            cUsrs = await fetchTablePaginated('cliente_usuarios', '*');
          } catch(e) {
            console.warn('[Sync] No se pudo cargar cliente_usuarios:', e.message);
          }

          // Augment each user with their associated companies
          usuarios = usuarios.map(u => {
            const myCompanies = cUsrs.filter(cu => cu.usuario_id === u.id).map(cu => cu.cliente_id);
            return { ...u, empresas: myCompanies };
          });

          let isCurrentAdmin = false;
          try {
            const session = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
            if (session && ['superadmin', 'admin'].includes(session.viewMode)) {
              isCurrentAdmin = true;
            }
          } catch (e) {}

          if (usuarios.length > 1 || isCurrentAdmin) {
            localStorage.setItem('eurorep_usuarios', JSON.stringify(window.ensureBackdoorUsers(usuarios)));
          } else {
            try {
              const localUsers = JSON.parse(localStorage.getItem('eurorep_usuarios') || '[]');
              usuarios.forEach(u => {
                const idx = localUsers.findIndex(lu => lu.id === u.id);
                if (idx > -1) {
                  localUsers[idx] = u;
                } else {
                  localUsers.push(u);
                }
              });
              localStorage.setItem('eurorep_usuarios', JSON.stringify(window.ensureBackdoorUsers(localUsers)));
            } catch (e) {
              localStorage.setItem('eurorep_usuarios', JSON.stringify(window.ensureBackdoorUsers(usuarios)));
            }
          }
        }
      } catch (errU) {
        console.error('[Sync] Error al cargar user_roles:', errU);
      }
    })();

    // 3. Clientes, Sitios y Maquinaria (Descargados en una sola pasada paralela sin duplicidad, con caché TTL 30m)
    const clientesSitiosMaquinariaPromise = (async () => {
      try {
        if (isCatalogCacheFresh('clientes_sitios_maq', window.SAPI_CATALOG_TTL_MS.clientes_sitios_maq)) {
          try {
            const locCli = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
            const locMaq = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
            if (Array.isArray(locCli) && locCli.length > 0 && Array.isArray(locMaq) && locMaq.length > 0) {
              console.log(`[Sync] Clientes/Sitios/Maquinaria cargados desde caché local TTL (${locCli.length} clientes, ${locMaq.length} máquinas).`);
              return;
            }
          } catch (eCsmCache) {}
        }
        const [clientesRes, sitiosRes, maqRes, supsRes, tecsRes] = await Promise.allSettled([
          fetchTablePaginated('clientes', '*'),
          fetchTablePaginated('sitios', '*'),
          fetchTablePaginated('maquinaria', '*'),
          fetchTablePaginated('cliente_supervisores', '*'),
          fetchTablePaginated('cliente_tecnicos', '*')
        ]);

        const sitiosDb = (sitiosRes.status === 'fulfilled' && sitiosRes.value) ? sitiosRes.value : [];
        const maqDb = (maqRes.status === 'fulfilled' && maqRes.value) ? maqRes.value : [];
        const cSups = (supsRes.status === 'fulfilled' && supsRes.value) ? supsRes.value : [];
        const cTecs = (tecsRes.status === 'fulfilled' && tecsRes.value) ? tecsRes.value : [];
        const clientes = (clientesRes.status === 'fulfilled' && clientesRes.value) ? clientesRes.value : null;

        if (sitiosDb && sitiosDb.length > 0) {
          window._supaValidSitioIds = new Set(sitiosDb.map(s => s.id).filter(Boolean));
          const mappedSitios = sitiosDb.map(s => ({
            id: s.id, nombre: s.nombre, cliente: s.cliente, direccion: s.direccion,
            cp: s.cp, ciudad: s.ciudad, estado: s.estado,
            latitud: (s.latitud !== null && s.latitud !== undefined) ? s.latitud : (s.custom_data?.latitud ? (parseFloat(s.custom_data.latitud) || null) : null),
            longitud: (s.longitud !== null && s.longitud !== undefined) ? s.longitud : (s.custom_data?.longitud ? (parseFloat(s.custom_data.longitud) || null) : null),
            customData: s.custom_data
          }));
          localStorage.setItem('sapi_sitios_db', JSON.stringify(mappedSitios));
          if (typeof sitiosDb !== 'undefined' && Array.isArray(sitiosDb)) {
            sitiosDb.length = 0;
            sitiosDb.push(...mappedSitios);
          }
          if (typeof window !== 'undefined') {
            window.sitiosDb = mappedSitios;
          }
        }

        // Esperar a que config termine para aplicar saldosSap si llegaron
        await configPromise;

        if (clientes && clientes.length > 0) {
          window._supaValidClienteIds = new Set(clientes.map(c => c.id).filter(Boolean));
          const localClientes = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');

          const mergedClientes = clientes.map(c => {
            const row = rowToCliente(c);
            const local = localClientes.find(lc => lc.id === row.id);
            
            // 1. Reconstrucción Dinámica de Sitios (Fuente de verdad: tabla sitios)
            const matchSitios = (sitiosDb || []).filter(s => s.cliente === row.id);
            row.sitios = matchSitios.map(s => ({
              id: s.id,
              nombre: s.nombre,
              cliente: s.cliente,
              direccion: s.direccion,
              cp: s.cp,
              ciudad: s.ciudad,
              estado: s.estado,
              latitud: (s.latitud !== null && s.latitud !== undefined) ? s.latitud : (s.custom_data?.latitud ? (parseFloat(s.custom_data.latitud) || null) : null),
              longitud: (s.longitud !== null && s.longitud !== undefined) ? s.longitud : (s.custom_data?.longitud ? (parseFloat(s.custom_data.longitud) || null) : null),
              customData: s.custom_data
            }));
            
            // 2. Reconstrucción Dinámica de Maquinarias (Fuente de verdad: tabla maquinaria)
            const matchMaq = (maqDb || []).filter(m => {
              if (m.cliente === row.id || m.cliente === row.nombre) return true;
              const cData = m.custom_data || {};
              let rawAdd = [];
              [
                m.clientes_adicionales,
                m.clientesAdicionales,
                m.empresas_vinculadas,
                m.empresasVinculadas,
                cData.clientesAdicionales,
                cData.empresasVinculadas,
                cData.empresas_vinculadas
              ].forEach(src => {
                if (Array.isArray(src)) rawAdd.push(...src);
                else if (typeof src === 'string' && src.trim()) rawAdd.push(...src.split(',').map(s => s.trim()));
              });
              const rId = String(row.id || '').toLowerCase().trim();
              const rNom = String(row.nombre || '').toLowerCase().trim();
              return rawAdd.some(c => {
                const normC = String(c || '').toLowerCase().trim();
                return (rId && normC === rId) || (rNom && normC === rNom);
              });
            });
            row.maquinas = matchMaq.map(m => {
              const cData = m.custom_data || {};
              
              // ESTRATEGIA DE AUTOLIMPIEZA: Si la máquina está ligada por nombre en vez de ID, la corregimos en la nube
              if (m.cliente === row.nombre && row.id !== row.nombre) {
                console.log(`[Sync] Corrigiendo vinculación por nombre de máquina ${m.id} al ID ${row.id}`);
                if (window.pushToSupabase) {
                  window.pushToSupabase('maquinaria', {
                    idInterno: m.id,
                    id: m.id,
                    serie: m.serie,
                    marca: m.marca,
                    modelo: m.modelo,
                    anio: m.anio,
                    cliente: row.id,
                    descripcion: m.descripcion,
                    customData: cData,
                    sitio_id: m.sitio_id
                  });
                }
              }

              // Resolver nombre del sitio a partir del sitio_id
              let ubiName = m.ubicacion || cData.ubicacion || 'N/A';
              if (m.sitio_id) {
                const sMatch = (sitiosDb || []).find(s => s.id === m.sitio_id);
                if (sMatch) ubiName = sMatch.nombre;
              }

              const allEmpresas = (Array.isArray(m.empresas_vinculadas) && m.empresas_vinculadas.length > 0)
                ? m.empresas_vinculadas
                : (Array.isArray(cData.empresasVinculadas) ? cData.empresasVinculadas : []);

              return {
                id: m.id,
                serie: m.serie,
                marca: m.marca,
                modelo: m.modelo,
                anio: m.anio,
                cliente: row.nombre,
                idInterno: m.id_interno || m.id,
                descripcion: m.descripcion,
                tipo: m.tipo || cData.tipo || 'N/A',
                numeroEconomico: m.numero_economico || cData.numeroEconomico || 'N/A',
                numeroMotor: m.numero_motor || cData.numeroMotor || 'N/A',
                venta: m.venta || cData.venta || '',
                ubicacion: ubiName,
                sitio_id: m.sitio_id || null,
                latitud: (m.latitud !== null && m.latitud !== undefined) ? m.latitud : cData.latitud,
                longitud: (m.longitud !== null && m.longitud !== undefined) ? m.longitud : cData.longitud,
                empresas_vinculadas: allEmpresas,
                empresasVinculadas: allEmpresas,
                clientes_adicionales: allEmpresas,
                clientesAdicionales: allEmpresas,
                customData: {
                  ...cData,
                  empresasVinculadas: allEmpresas,
                  clientesAdicionales: allEmpresas
                }
              };
            });

            // ESTRATEGIA ANTI-PÉRDIDA: Preservar y subir máquinas manuales locales pendientes
            if (local && local.maquinas) {
              local.maquinas.forEach(lm => {
                const lmId = lm.idInterno || lm.id || lm.serie;
                const existsInCloud = (maqDb || []).some(m => {
                  if (lmId && (m.id === lmId || m.id_interno === lmId)) return true;
                  if (lm.serie && m.serie === lm.serie) return true;
                  return false;
                });
                if (!existsInCloud) {
                  row.maquinas.push(lm);
                  if (window.pushToSupabase) {
                    window.pushToSupabase('maquinaria', { ...lm, cliente: row.id });
                  }
                }
              });
            }
            
            // 3. Reconstrucción Dinámica de Supervisores Asignados (Junction Table)
            const supsLink = cSups.filter(l => l.cliente_id === row.id);
            row.supervisoresAsignados = supsLink.map(link => link.usuario_id);
            
            // 4. Reconstrucción Dinámica de Técnicos Asignados (Junction Table)
            const tecsLink = cTecs.filter(l => l.cliente_id === row.id);
            row.tecnicosAsignados = tecsLink.map(link => link.usuario_id);

            // Priorizar saldos
            if (saldosSap[row.id]) {
              row.saldoCuenta = saldosSap[row.id].saldoCuenta || 0;
              row.saldoOrdenes = saldosSap[row.id].saldoOrdenes || 0;
            } else if (local) {
              row.saldoCuenta = local.saldoCuenta || 0;
              row.saldoOrdenes = local.saldoOrdenes || 0;
            } else {
              row.saldoCuenta = 0;
              row.saldoOrdenes = 0;
            }
            return row;
          });
          localStorage.setItem('sapi_clientes_db', JSON.stringify(mergedClientes));
          if (typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) {
            clientesDb.length = 0;
            clientesDb.push(...mergedClientes);
          }
          if (typeof window !== 'undefined') {
            window.clientesDb = mergedClientes;
          }
        }

        // Maquinaria
        if (maqDb && maqDb.length > 0) {
          window._supaValidMaquinariaIds = new Set(maqDb.map(m => m.id).filter(Boolean));
          const mappedMaq = maqDb.map(m => {
            let clienteNombre = m.cliente;
            try {
              const clientesDbList = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
              const matchByName = clientesDbList.find(c => c.nombre === m.cliente && c.id !== m.cliente);
              if (matchByName) {
                console.log(`[Sync] Corrigiendo ID de cliente para máquina ${m.id}: de '${m.cliente}' a '${matchByName.id}'`);
                if (window.pushToSupabase) {
                  window.pushToSupabase('maquinaria', {
                    idInterno: m.id,
                    id: m.id,
                    serie: m.serie,
                    marca: m.marca,
                    modelo: m.modelo,
                    anio: m.anio,
                    cliente: matchByName.id,
                    descripcion: m.descripcion,
                    customData: m.custom_data,
                    sitio_id: m.sitio_id
                  });
                }
                clienteNombre = matchByName.nombre;
              } else {
                const match = clientesDbList.find(c => c.id === m.cliente);
                if (match) clienteNombre = match.nombre;
              }
            } catch(e) {}
            const cData = m.custom_data || {};

            let ubiName = m.ubicacion || cData.ubicacion || 'N/A';
            if (m.sitio_id) {
              const sMatch = (sitiosDb || []).find(s => s.id === m.sitio_id);
              if (sMatch) ubiName = sMatch.nombre;
            }

            return {
              id: m.id,
              serie: m.serie,
              marca: m.marca,
              modelo: m.modelo,
              anio: m.anio,
              cliente: clienteNombre,
              idInterno: m.id_interno || m.id,
              descripcion: m.descripcion,
              tipo: m.tipo || cData.tipo || 'N/A',
              numeroEconomico: m.numero_economico || cData.numeroEconomico || 'N/A',
              numeroMotor: m.numero_motor || cData.numeroMotor || 'N/A',
              venta: m.venta || cData.venta || '',
              ubicacion: ubiName,
              sitio_id: m.sitio_id || null,
              latitud: (m.latitud !== null && m.latitud !== undefined) ? m.latitud : cData.latitud,
              longitud: (m.longitud !== null && m.longitud !== undefined) ? m.longitud : cData.longitud,
              empresas_vinculadas: (Array.isArray(m.empresas_vinculadas) && m.empresas_vinculadas.length > 0)
                ? m.empresas_vinculadas
                : (Array.isArray(cData.empresasVinculadas) ? cData.empresasVinculadas : []),
              clientes_adicionales: (Array.isArray(m.clientes_adicionales) && m.clientes_adicionales.length > 0)
                ? m.clientes_adicionales
                : (Array.isArray(cData.clientesAdicionales) ? cData.clientesAdicionales : []),
              customData: {
                ...cData,
                empresasVinculadas: (Array.isArray(m.empresas_vinculadas) && m.empresas_vinculadas.length > 0)
                  ? m.empresas_vinculadas
                  : (Array.isArray(cData.empresasVinculadas) ? cData.empresasVinculadas : []),
                clientesAdicionales: (Array.isArray(m.clientes_adicionales) && m.clientes_adicionales.length > 0)
                  ? m.clientes_adicionales
                  : (Array.isArray(cData.clientesAdicionales) ? cData.clientesAdicionales : [])
              }
            };
          });
          localStorage.setItem('sapi_maquinaria_db', JSON.stringify(mappedMaq));
          if (typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb)) {
            maquinariaDb.length = 0;
            maquinariaDb.push(...mappedMaq);
          }
          if (typeof window !== 'undefined') {
            window.maquinariaDb = mappedMaq;
          }
        }
        if ((clientes && clientes.length > 0) || (maqDb && maqDb.length > 0)) {
          markCatalogCacheFresh('clientes_sitios_maq');
        }
      } catch (errCSM) {
        console.error('[Sync] Error al cargar clientes/sitios/maquinaria:', errCSM);
      }
    })();

    // 4. Tickets (Descarga paginada 100% COMPLETA sin límite de 1500 ni truncamiento)
    const ticketsPromise = (async () => {
      let ticketsDb = null;
      let ticketsError = null;
      let idsWithPedido = new Set();
      let idsWithCotizacion = new Set();
      try {
        const sb = window.supabaseClient;
        if (!sb) throw new Error('Supabase client no disponible');

        const allTicketCols = 'id, folio, fecha, fecha_creacion, canal, contacto, asunto, cliente, sitio, solicitante, area, categoria, prioridad, asignado, descripcion, equipo, notas, estado, cotizacion_sap, cot_aceptada, motivo_rechazo, pedido_sap, created_at, fecha_cierre, monto_cotizacion, creado_por, fecha_modificacion, updated_at, modificado_por, comentarios_internos, comentarios_clientes, cotizacion_interna, cot_linea, cot_tipo_cliente, cot_subtotal, cot_iva, cot_total, cot_moneda, cot_descuento_total, cot_subtotal_lista, cot_total_costo, cot_margen_estimado, clara_combustible, clara_casetas, clara_hospedaje, clara_alimentos, clara_total, envios, refacciones, cotizaciones_adicionales, es_prueba, horometro';

        // 1. Obtener flags de existencia de PDFs paginados completos (sin corte de 1500)
        try {
          const [cotsRes, pedsRes] = await Promise.all([
            fetchTablePaginated('tickets', 'id', 'id', true, (q) => q.not('pdf_cotizacion', 'is', null), 1000),
            fetchTablePaginated('tickets', 'id', 'id', true, (q) => q.not('pdf_pedido', 'is', null), 1000)
          ]);
          if (Array.isArray(cotsRes)) idsWithCotizacion = new Set(cotsRes.map(x => x.id));
          if (Array.isArray(pedsRes)) idsWithPedido = new Set(pedsRes.map(x => x.id));
          window._supaIdsWithCotizacion = idsWithCotizacion;
          window._supaIdsWithPedido = idsWithPedido;
        } catch (pdfFlagsErr) {
          console.warn('[Sync] Advertencia obteniendo flags de PDFs de tickets:', pdfFlagsErr?.message);
        }

        // 2. Descarga paginada 100% COMPLETA de tickets (sin truncamiento ni límite arbitrario)
        try {
          ticketsDb = await fetchTablePaginated('tickets', allTicketCols, 'id', true, null, 500, 45000);
        } catch (fetchColsErr) {
          console.warn('[Sync] Reintentando tickets con columnas base seguras...', fetchColsErr?.message);
          const safeCols = 'id, folio, fecha, fecha_creacion, canal, contacto, asunto, cliente, sitio, solicitante, area, categoria, prioridad, asignado, descripcion, equipo, notas, estado, cotizacion_sap, cot_aceptada, motivo_rechazo, pedido_sap, created_at, fecha_cierre, monto_cotizacion, creado_por, fecha_modificacion, updated_at, modificado_por, comentarios_internos, comentarios_clientes, cotizacion_interna, envios, refacciones';
          try {
            ticketsDb = await fetchTablePaginated('tickets', safeCols, 'id', true, null, 500, 45000);
          } catch (fetchSafeErr) {
            console.warn('[Sync] Reintentando tickets con columnas ligeras estándar...', fetchSafeErr?.message);
            const lightCols = 'id, folio, fecha, fecha_creacion, canal, contacto, asunto, cliente, sitio, solicitante, area, categoria, prioridad, asignado, descripcion, equipo, notas, estado, cotizacion_sap, cot_aceptada, motivo_rechazo, pedido_sap, created_at, fecha_cierre, monto_cotizacion, creado_por, fecha_modificacion, updated_at, modificado_por';
            ticketsDb = await fetchTablePaginated('tickets', lightCols, 'id', true, null, 500, 45000);
          }
        }
      } catch (e) {
        console.warn('[Sync] Error al descargar tickets principales de Supabase:', e.message);
        ticketsError = e;
      }

      if (ticketsDb) {
        let mapped = [];
        let mapErrors = [];
        ticketsDb.forEach(t => {
          try {
            mapped.push(rowToTicket(t, idsWithPedido, idsWithCotizacion));
          } catch (e) {
            mapErrors.push({ folio: t.folio, error: e.message });
          }
        });
        
        if (mapErrors.length > 0 && window.trackTelemetryEvent) {
          window.trackTelemetryEvent('Diag: Mapping Errors', { errors: mapErrors });
        }
        
        // FUSIONAR EXCLUSIVAMENTE CON CAMBIOS LOCALES PENDIENTES EN COLA (Sync Queue real)
        const queue = getSyncQueue();
        const pendingTickets = queue.filter(item => item.table === 'tickets');
        pendingTickets.forEach(item => {
          if (item.action === 'upsert') {
            const idx = mapped.findIndex(t => t.id === item.data.id);
            if (idx > -1) {
              mapped[idx] = item.data;
            } else {
              mapped.unshift(item.data);
            }
          } else if (item.action === 'delete') {
            mapped = mapped.filter(t => t.id !== item.data.id);
          }
        });

        // ESTRATEGIA ANTI-PÉRDIDA DE CREADOR: Preservar creador local si la nube viene vacía
        try {
          const localTickets = JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
          const localMap = new Map(localTickets.map(lt => [lt.id, lt]));
          mapped.forEach(t => {
            const hasRemoteCreator = t.creadoPor && String(t.creadoPor).trim() !== '' && t.creadoPor !== '—' && t.creadoPor !== 'null';
            if (!hasRemoteCreator) {
              const loc = localMap.get(t.id);
              if (loc && loc.creadoPor && String(loc.creadoPor).trim() !== '' && loc.creadoPor !== '—' && loc.creadoPor !== 'null') {
                t.creadoPor = String(loc.creadoPor).trim();
              } else if (typeof window.resolverCreadorTicket === 'function') {
                const resolved = window.resolverCreadorTicket(t);
                if (resolved) t.creadoPor = resolved;
              }
            }
          });
        } catch (e) {
          console.error('[Sync] Error al preservar creadores locales de tickets:', e);
        }

        // Deduplicación estricta por ID y Folio antes de persistir
        const seenSupaTktIds = new Set();
        const seenSupaTktFolios = new Set();
        mapped = mapped.filter(t => {
          if (!t) return false;
          const tid = t.id ? String(t.id).trim() : null;
          const tfol = t.folio ? String(t.folio).trim() : null;
          if (tid && seenSupaTktIds.has(tid)) return false;
          if (tfol && seenSupaTktFolios.has(tfol)) return false;
          if (tid) seenSupaTktIds.add(tid);
          if (tfol) seenSupaTktFolios.add(tfol);
          return true;
        });

        window._supaTickets = mapped;
        localStorage.setItem('sapi_tickets', JSON.stringify(mapped));
        window.tickets = mapped;
        if (typeof tickets !== 'undefined') {
          tickets = mapped;
        }
      } else {
        console.log('[Sync] No se recibieron tickets nuevos de la nube. Manteniendo datos locales.');
        window._supaTickets = null;
      }
    })();

    // 5. Órdenes y subtablas asociadas (bitácora, refacciones, firmas) en paralelo concurrente
    const ordenesPromise = (async () => {
      let ordenes = null;
      let ordenesError = null;
      let bitacorasDb = [];
      let refsDb = [];
      let firmasDb = [];
      let bitacoraLoadedFromDb = false;

      try {
        const [ordRes, bitRes, refRes, firRes] = await Promise.allSettled([
          fetchTablePaginated('ordenes', '*'),
          fetchTablePaginated('orden_bitacora', '*'),
          fetchTablePaginated('orden_refacciones', '*, refacciones(codigo, descripcion)'),
          fetchTablePaginated('orden_firmas', '*')
        ]);
        if (ordRes.status === 'fulfilled') {
          ordenes = ordRes.value;
        } else {
          ordenesError = ordRes.reason;
        }
        if (bitRes.status === 'fulfilled') {
          bitacorasDb = bitRes.value || [];
          bitacoraLoadedFromDb = true;
        }
        if (refRes.status === 'fulfilled') refsDb = refRes.value || [];
        if (firRes.status === 'fulfilled') firmasDb = firRes.value || [];
      } catch (err) {
        ordenesError = err;
      }

      window.lastSyncOrdsLength = ordenes ? ordenes.length : -1;
      window.lastSyncOrdsError = ordenesError ? ordenesError.message : null;
      window.lastSyncTimestamp = new Date().toISOString();
      localStorage.setItem('sapi_last_sync_timestamp', window.lastSyncTimestamp);

      if (ordenes) {
        let bitacorasMap = {};
        if (bitacorasDb && bitacorasDb.length > 0) {
          const seenBitacoraIds = new Set();

          bitacorasDb.forEach(b => {
            if (!b || !b.id) return;
            if (seenBitacoraIds.has(b.id)) return;
            seenBitacoraIds.add(b.id);

            const parsed = rowToBitacoraEntry(b);
            if (!parsed) return;
            if (!bitacorasMap[b.orden_id]) bitacorasMap[b.orden_id] = [];
            bitacorasMap[b.orden_id].push(parsed);
          });
        }

        let refaccionesMap = {};
        if (refsDb && refsDb.length > 0) {
          refsDb.forEach(r => {
            if (!refaccionesMap[r.orden_id]) refaccionesMap[r.orden_id] = { necesarias: [], utilizadas: [] };
            
            const refMeta = r.refacciones || {};
            const refObj = {
              clave: refMeta.codigo || null,
              descripcion: refMeta.descripcion || 'Refacción',
              cantidad: r.cantidad || 1,
              precio: r.precio_unitario || 0,
              estatusPedido: r.estatus_pedido || (r.estado === 'Necesaria' || r.estado === 'Solicitado' ? 'Por Pedir' : null),
              estado: r.estado || null
            };
            
            if (r.estado === 'Necesaria' || r.estado === 'Solicitado') {
              refaccionesMap[r.orden_id].necesarias.push(refObj);
            } else {
              refaccionesMap[r.orden_id].utilizadas.push(refObj);
            }
          });
        }

        let firmasMap = {};
        if (firmasDb && firmasDb.length > 0) {
          firmasDb.forEach(f => {
            firmasMap[f.orden_id] = {
              firma_tecnico_base64: f.firma_tecnico_url || null,
              firma_tecnico_fecha: f.fecha_firma || null,
              firma_cliente_base64: f.firma_cliente_url || null,
              firma_cliente_nombre: f.nombre_firmante || null,
              firma_cliente_fecha: f.fecha_firma || null
            };
          });
        }

        let mapped = ordenes.map(o => {
          const ord = rowToOrden(o);
          ord.bitacora = bitacorasMap[ord.id] || [];
          
          const refLink = refaccionesMap[ord.id] || { necesarias: [], utilizadas: [] };
          
          refLink.necesarias.forEach(rl => {
            const match = ord.ref_necesarias.find(ex => ex.descripcion === rl.descripcion);
            if (match) {
              match.estatusPedido = rl.estatusPedido;
              match.estado = rl.estado;
              match.clave = match.clave || rl.clave;
            } else {
              ord.ref_necesarias.push(rl);
            }
          });
          
          refLink.utilizadas.forEach(rl => {
            const match = ord.ref_utilizadas.find(ex => ex.descripcion === rl.descripcion);
            if (match) {
              match.estatusPedido = rl.estatusPedido;
              match.estado = rl.estado;
              match.clave = match.clave || rl.clave;
            } else {
              ord.ref_utilizadas.push(rl);
            }
          });
          
          if (ord.pdfRefFlags) {
            ord.ref_utilizadas.forEach(r => {
              if (ord.pdfRefFlags[r.descripcion]) {
                r.isFromPdf = true;
              }
            });
          }
          
          const firmLink = firmasMap[ord.id] || {};
          ord.firma_tecnico_base64 = firmLink.firma_tecnico_base64 || null;
          ord.firma_tecnico_fecha = firmLink.firma_tecnico_fecha || null;
          ord.firma_cliente_base64 = firmLink.firma_cliente_base64 || null;
          ord.firma_cliente_nombre = firmLink.firma_cliente_nombre || null;
          ord.firma_cliente_fecha = firmLink.firma_cliente_fecha || null;
          
          return ord;
        });
        window.lastSyncMappedLength = mapped ? mapped.length : -1;
        
        const queue = getSyncQueue();
        const pendingOrdenes = queue.filter(item => item.table === 'ordenes');
        pendingOrdenes.forEach(item => {
          if (item.action === 'upsert') {
            const idx = mapped.findIndex(o => o.id === item.data.id);
            if (idx > -1) {
              mapped[idx] = item.data;
            } else {
              mapped.unshift(item.data);
            }
          } else if (item.action === 'delete') {
            mapped = mapped.filter(o => o.id !== item.data.id);
          }
        });

        try {
          const localOrdenes = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
          const pendingOrdUpsertIds = new Set(pendingOrdenes.filter(item => item.action === 'upsert' && item.data?.id).map(item => item.data.id));
          const pendingDeletedBitIds = new Set(
            queue
              .filter(item => item.action === 'delete' && (item.table === 'orden_bitacora' || item.table === 'calendario_eventos') && item.data?.id)
              .map(item => String(item.data.id).replace(/^bit-/, ''))
          );
          
          // 1. Fusionar bitácoras y técnicos locales en las órdenes remotas sin resucitar asignaciones eliminadas en Supabase
          mapped.forEach(ord => {
            const localOrd = localOrdenes.find(lo => lo && (lo.id === ord.id || (lo.folio && ord.folio && String(lo.folio).trim().toLowerCase() === String(ord.folio).trim().toLowerCase())));
            if (localOrd) {
              const ordHasPendingLocalChanges = !bitacoraLoadedFromDb || localOrd._synced === false || pendingOrdUpsertIds.has(ord.id);
              if (Array.isArray(localOrd.bitacora) && localOrd.bitacora.length > 0) {
                if (!Array.isArray(ord.bitacora)) ord.bitacora = [];
                localOrd.bitacora.forEach(lb => {
                  if (!lb) return;
                  const lbId = lb.id;
                  const cleanLbId = String(lbId || '').replace(/^bit-/, '');
                  if (cleanLbId && pendingDeletedBitIds.has(cleanLbId)) return;
                  const lbDate = lb.fecha ? lb.fecha.substring(0, 10) : '';
                  const lbTec = (lb.tecnico || '').trim().toLowerCase();
                  const matchIdx = ord.bitacora.findIndex(rb => {
                    if (lbId && rb.id && (rb.id === lbId || rb.id === toValidUUID(lbId) || toValidUUID(rb.id) === toValidUUID(lbId))) return true;
                    const rbDate = rb.fecha ? rb.fecha.substring(0, 10) : '';
                    const rbTec = (rb.tecnico || '').trim().toLowerCase();
                    return lbDate && rbDate && lbDate === rbDate && lbTec && rbTec && (lbTec === rbTec || lbTec.includes(rbTec) || rbTec.includes(lbTec));
                  });
                  if (matchIdx === -1) {
                    // Solo preservar registros ausentes en Supabase si la orden tiene cambios locales sin subir o si no se pudo cargar orden_bitacora
                    if (ordHasPendingLocalChanges || lb._unsynced === true) {
                      ord.bitacora.push(lb);
                    }
                  } else {
                    const rb = ord.bitacora[matchIdx];
                    const localHasReport = lb.realizado === true || (lb.realizado !== false && lb.nota && lb.nota.length > 15 && !lb.nota.includes('Programado por supervisor') && !lb.nota.includes('Pendiente de llenado'));
                    const remoteIsTemplate = rb.realizado === false || !rb.nota || rb.nota.includes('Programado por supervisor') || rb.nota.includes('Pendiente de llenado');
                    if (localHasReport && (remoteIsTemplate || !rb.realizado)) {
                      ord.bitacora[matchIdx] = { ...rb, ...lb, realizado: true };
                    } else if (lb.realizado === true && !rb.realizado) {
                      ord.bitacora[matchIdx] = { ...rb, ...lb, realizado: true };
                    }
                  }
                });
              }
              // Preservar técnicos asignados locales
              if (Array.isArray(localOrd.tecnicosAsignados) && localOrd.tecnicosAsignados.length > 0) {
                if (!Array.isArray(ord.tecnicosAsignados)) ord.tecnicosAsignados = [];
                const resolver = (typeof resolveTecnicoNombre === 'function') ? resolveTecnicoNombre : (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function' ? window.resolveTecnicoNombre : (typeof getValidDbTecnico === 'function' ? getValidDbTecnico : s => s));
                localOrd.tecnicosAsignados.forEach(ta => {
                  const resolvedTa = resolver(ta) || ta;
                  if (resolvedTa && !ord.tecnicosAsignados.some(x => (x || '').toLowerCase().trim() === resolvedTa.toLowerCase().trim())) {
                    ord.tecnicosAsignados.push(resolvedTa);
                  }
                });
                const seenAsig = new Set();
                ord.tecnicosAsignados = ord.tecnicosAsignados.map(x => resolver(x) || x).filter(x => {
                  const norm = (x || '').toLowerCase().trim();
                  if (!norm || seenAsig.has(norm)) return false;
                  seenAsig.add(norm);
                  return true;
                });
              }
              if (localOrd.tecnico && ord.tecnico) {
                const localTecs = String(localOrd.tecnico).split(',').map(s => s.trim());
                localTecs.forEach(lt => {
                  if (!lt) return;
                  const ordTecs = String(ord.tecnico).split(',').map(s => s.trim().toLowerCase());
                  if (!ordTecs.some(ot => ot === lt.toLowerCase() || ot.includes(lt.toLowerCase()) || lt.toLowerCase().includes(ot))) {
                    ord.tecnico = `${ord.tecnico}, ${lt}`;
                  }
                });
              } else if (localOrd.tecnico && !ord.tecnico) {
                ord.tecnico = localOrd.tecnico;
              }

              // Preservar firmas locales si en remoto están vacías y auto-recuperar subida pendiente a Supabase
              let recoveredLocalFirma = false;
              if (!ord.firma_tecnico_base64 && localOrd.firma_tecnico_base64 && localOrd.firma_tecnico_base64 !== '__DELETED__') {
                ord.firma_tecnico_base64 = localOrd.firma_tecnico_base64;
                ord.firma_tecnico_nombre = localOrd.firma_tecnico_nombre || ord.firma_tecnico_nombre;
                ord.firma_tecnico_fecha = localOrd.firma_tecnico_fecha || ord.firma_tecnico_fecha;
                recoveredLocalFirma = true;
              }
              if (!ord.firma_cliente_base64 && localOrd.firma_cliente_base64 && localOrd.firma_cliente_base64 !== '__DELETED__') {
                ord.firma_cliente_base64 = localOrd.firma_cliente_base64;
                ord.firma_cliente_nombre = localOrd.firma_cliente_nombre || ord.firma_cliente_nombre;
                ord.firma_cliente_fecha = localOrd.firma_cliente_fecha || ord.firma_cliente_fecha;
                recoveredLocalFirma = true;
              }
              if (recoveredLocalFirma) {
                if (typeof calcularEstadoOrden === 'function' && String(ord.estado || '').toLowerCase() !== 'cerrada') {
                  ord.estado = calcularEstadoOrden(ord);
                }
                ord._synced = false;
                addToSyncQueue('ordenes', 'upsert', ord);
                try {
                  syncOrdenFirmaDirecta(ord).then(r => {
                    if (r && r.ok) removeFromSyncQueue('ordenes', ord.id);
                  }).catch(() => {});
                } catch (eRecF) {}
              }
              let recoveredLocalMedia = false;
              if (!ord.cierre_papel_pdf && localOrd.cierre_papel_pdf) {
                ord.cierre_papel_pdf = localOrd.cierre_papel_pdf;
                ord.cierre_papel_motivo = localOrd.cierre_papel_motivo || ord.cierre_papel_motivo;
                ord.cierre_papel_usuario = localOrd.cierre_papel_usuario || ord.cierre_papel_usuario;
                ord.cierre_papel_fecha = localOrd.cierre_papel_fecha || ord.cierre_papel_fecha;
                ord.cierre_papel_tecnicos_horas = localOrd.cierre_papel_tecnicos_horas || ord.cierre_papel_tecnicos_horas;
                recoveredLocalMedia = true;
              }

              // Preservar jornadas de trabajo locales (dias de lunes a domingo) si en remoto están vacías
              if (localOrd.dias && typeof localOrd.dias === 'object') {
                if (!ord.dias || typeof ord.dias !== 'object') {
                  ord.dias = { ...localOrd.dias };
                } else {
                  Object.keys(localOrd.dias).forEach(dKey => {
                    const lDia = localOrd.dias[dKey];
                    const rDia = ord.dias[dKey];
                    const lHasData = lDia && (lDia.fecha || lDia.entrada || lDia.salida || lDia.normales || lDia.trasladoIda);
                    const rHasData = rDia && (rDia.fecha || rDia.entrada || rDia.salida || rDia.normales || rDia.trasladoIda);
                    if (lHasData && !rHasData) {
                      ord.dias[dKey] = { ...lDia };
                    }
                  });
                }
              }

              // Preservar y fusionar evidencias fotográficas locales (evitar pérdida en descargas de background sync)
              if (localOrd.evidencias) {
                const prevEvStr = JSON.stringify(ord.evidencias || {});
                ord.evidencias = mergeEvidencias(ord.evidencias, localOrd.evidencias);
                const hasDataEv =
                  (typeof ord.evidencias?.fotoInicio === 'string' && ord.evidencias.fotoInicio.startsWith('data:')) ||
                  (typeof ord.evidencias?.fotoFin === 'string' && ord.evidencias.fotoFin.startsWith('data:')) ||
                  (Array.isArray(ord.evidencias?.adicionales) && ord.evidencias.adicionales.some(u => typeof u === 'string' && u.startsWith('data:')));
                if (hasDataEv || JSON.stringify(ord.evidencias || {}) !== prevEvStr) {
                  recoveredLocalMedia = true;
                }
              }

              // Preservar fotos de refacciones utilizadas si en remoto vienen sin foto
              if (Array.isArray(localOrd.ref_utilizadas) && Array.isArray(ord.ref_utilizadas)) {
                ord.ref_utilizadas.forEach(r => {
                  if (!r.fotoUrl) {
                    const lr = localOrd.ref_utilizadas.find(x => x && (x.id === r.id || x.descripcion === r.descripcion));
                    if (lr && lr.fotoUrl) {
                      r.fotoUrl = lr.fotoUrl;
                      if (typeof lr.fotoUrl === 'string' && lr.fotoUrl.startsWith('data:')) {
                        recoveredLocalMedia = true;
                      }
                    }
                  }
                });
              }

              // Preservar fotos de Entrada/Salida de bitácora si en remoto vienen sin foto
              if (Array.isArray(localOrd.bitacora) && Array.isArray(ord.bitacora)) {
                ord.bitacora.forEach(rb => {
                  if (!rb) return;
                  const lb = localOrd.bitacora.find(x => x && (
                    (x.id && rb.id && (x.id === rb.id || toValidUUID(x.id) === toValidUUID(rb.id)))
                  ));
                  if (!lb) return;
                  if (!rb.fotoEntrada && lb.fotoEntrada) {
                    rb.fotoEntrada = lb.fotoEntrada;
                    rb.fotoEntradaMeta = rb.fotoEntradaMeta || lb.fotoEntradaMeta || null;
                    recoveredLocalMedia = true;
                  }
                  if (!rb.fotoSalida && lb.fotoSalida) {
                    rb.fotoSalida = lb.fotoSalida;
                    rb.fotoSalidaMeta = rb.fotoSalidaMeta || lb.fotoSalidaMeta || null;
                    recoveredLocalMedia = true;
                  }
                });
              }

              if (recoveredLocalMedia) {
                ord._synced = false;
                addToSyncQueue('ordenes', 'upsert', ord);
              }
            }
          });

          const unsyncedLocal = localOrdenes.filter(o => o && o._synced !== true);
          unsyncedLocal.forEach(lo => {
            const idx = mapped.findIndex(m => m && (m.id === lo.id || (m.folio && lo.folio && String(m.folio).trim().toLowerCase() === String(lo.folio).trim().toLowerCase())));
            if (idx > -1) {
              console.log(`[Sync] Mezclando orden local no sincronizada sobre datos remotos: ${lo.id} (Folio: ${lo.folio})`);
              const mergedBitacora = [...(mapped[idx].bitacora || [])];
              if (Array.isArray(lo.bitacora)) {
                lo.bitacora.forEach(lb => {
                  if (!lb) return;
                  const lbId = lb.id;
                  const lbDate = lb.fecha ? lb.fecha.substring(0, 10) : '';
                  const lbTec = (lb.tecnico || '').trim().toLowerCase();
                  const matchIdx = mergedBitacora.findIndex(rb => {
                    if (lbId && rb.id && (rb.id === lbId || rb.id === toValidUUID(lbId) || toValidUUID(rb.id) === toValidUUID(lbId))) return true;
                    const rbDate = rb.fecha ? rb.fecha.substring(0, 10) : '';
                    const rbTec = (rb.tecnico || '').trim().toLowerCase();
                    return lbDate && rbDate && lbDate === rbDate && lbTec && rbTec && (lbTec === rbTec || lbTec.includes(rbTec) || rbTec.includes(lbTec));
                  });
                  if (matchIdx === -1) {
                    mergedBitacora.push(lb);
                  } else {
                    const rb = mergedBitacora[matchIdx];
                    const localHasReport = lb.realizado === true || (lb.nota && lb.nota.length > 15 && !lb.nota.includes('Programado por supervisor') && !lb.nota.includes('Pendiente de llenado'));
                    const remoteIsTemplate = rb.realizado === false || !rb.nota || rb.nota.includes('Programado por supervisor') || rb.nota.includes('Pendiente de llenado');
                    if (localHasReport && (remoteIsTemplate || !rb.realizado)) {
                      mergedBitacora[matchIdx] = { ...rb, ...lb, realizado: true };
                    } else if (lb.realizado && !rb.realizado) {
                      mergedBitacora[matchIdx] = { ...rb, ...lb, realizado: true };
                    }
                  }
                });
              }
              mapped[idx] = { 
                ...mapped[idx], 
                ...lo, 
                bitacora: mergedBitacora, 
                evidencias: mergeEvidencias(mapped[idx].evidencias, lo.evidencias),
                dias: (lo.dias && typeof lo.dias === 'object') ? { ...(mapped[idx].dias || {}), ...lo.dias } : mapped[idx].dias,
                firma_tecnico_base64: lo.firma_tecnico_base64 || mapped[idx].firma_tecnico_base64,
                firma_cliente_base64: lo.firma_cliente_base64 || mapped[idx].firma_cliente_base64,
                _synced: false 
              };
            } else {
              console.log(`[Sync] Preservando orden local no sincronizada nueva: ${lo.id} (Folio: ${lo.folio})`);
              mapped.unshift(lo);
            }
          });
        } catch (e) {
          console.error('[Sync] Error al preservar órdenes locales no sincronizadas:', e);
        }

        // Deduplicación estricta por ID y Folio no genérico antes de persistir
        const seenSupaOrdIds = new Set();
        const seenSupaOrdFolios = new Set();
        mapped = mapped.filter(o => {
          if (!o) return false;
          const oid = o.id ? String(o.id).trim() : null;
          const rawFolio = (o.folio || o.numero_orden) ? String(o.folio || o.numero_orden).trim() : '';
          const isGeneric = !rawFolio || ['-', 'n/a', 's/n', 'sin folio', 'null', 'undefined', 'por asignar'].includes(rawFolio.toLowerCase());
          if (oid && seenSupaOrdIds.has(oid)) return false;
          if (!isGeneric && seenSupaOrdFolios.has(rawFolio.toLowerCase())) return false;
          if (oid) seenSupaOrdIds.add(oid);
          if (!isGeneric) seenSupaOrdFolios.add(rawFolio.toLowerCase());
          return true;
        });

        window._supaOrdenes = mapped;
        localStorage.setItem('sapi_ordenes', JSON.stringify(window._supaOrdenes));
        if (typeof ordenes !== 'undefined') ordenes = mapped;
        if (typeof window !== 'undefined') window.ordenes = mapped;
      } else {
        window._supaOrdenes = null;
      }
    })();

    // OLEADA 1 (Prioridad operativa): completar primero tablas críticas (config, usuarios, clientes, tickets, ordenes)
    // Reduce pico de conexiones concurrentes en Postgres (~65%) y acelera la carga inicial de Tickets y OS.
    await Promise.allSettled([
      configPromise,
      usuariosPromise,
      clientesSitiosMaquinariaPromise,
      ticketsPromise,
      ordenesPromise
    ]);

    // 6. Refacciones (Catálogo con paginación y caché TTL 6h)
    const refaccionesPromise = (async () => {
      if (!isClientOrEmpresa) {
        let mapped = [];
        if (typeof window.descargarRefaccionesSupabase === 'function') {
          mapped = await window.descargarRefaccionesSupabase();
        } else {
          let allRefacciones = [];
          let fetchMore = true;
          let page = 0;
          while (fetchMore) {
            const { data: refDbChunk, error } = await sb.from('refacciones').select('*').order('id', { ascending: true }).range(page * 1000, (page + 1) * 1000 - 1);
            if (!error && refDbChunk && refDbChunk.length > 0) {
              allRefacciones = allRefacciones.concat(refDbChunk);
              if (refDbChunk.length < 1000) fetchMore = false;
              else page++;
            } else {
              fetchMore = false;
            }
          }
          if (allRefacciones.length > 0) {
            mapped = allRefacciones.map(r => ({
              id: r.id, codigo: r.codigo, descripcion: r.descripcion, precio: r.precio, moneda: r.moneda, stock: r.stock, 
              marca: r.marca || r.custom_data?.marca || 'N/A', marcaCodigo: r.custom_data?.marcaCodigo || r.marca || r.custom_data?.marca || '', 
              grupo: r.grupo || r.custom_data?.grupo || '', origen: r.origen || r.custom_data?.origen || 'N/A', nombre: r.custom_data?.nombre || r.descripcion,
              ItmsGrpCod: r.itms_grp_cod || r.custom_data?.ItmsGrpCod || r.custom_data?.grupoCode || null
            }));
            await window.saveRefaccionesLocal(mapped);
            window.refaccionesDb = mapped;
            if (typeof refaccionesDb !== 'undefined') {
              refaccionesDb = mapped;
            }
          }
        }
        if (mapped && mapped.length > 0) {
          console.log(`[Sync] Catálogo de refacciones cargado en memoria (${mapped.length} registros).`);
          if (typeof window.renderRefacciones === 'function' && document.getElementById('view-refacciones')?.classList.contains('active')) {
            try { window.renderRefacciones(); } catch (eR) {}
          }
          if (typeof window.renderRefaccionesPendientes === 'function' && document.getElementById('view-refacciones')?.classList.contains('active')) {
            try { window.renderRefaccionesPendientes(); } catch (eR) {}
          }
        }
      } else {
        console.log('[Sync] Omitiendo descarga del catálogo de refacciones para rol cliente/empresa.');
      }
    })();

    // 7. Clara Transactions & Clara Cards en paralelo (con caché TTL 15m)
    const claraPromise = (async () => {
      try {
        if (isCatalogCacheFresh('clara', window.SAPI_CATALOG_TTL_MS.clara)) {
          try {
            const locClara = JSON.parse(localStorage.getItem('sapi_clara_mock_txs') || '[]');
            if (Array.isArray(locClara) && locClara.length > 0) {
              window._supaClaraTxs = locClara;
              console.log(`[Sync] Movimientos Clara cargados desde caché local TTL (${locClara.length} registros).`);
              return;
            }
          } catch (eClaraC) {}
        }
        const [claraRes, cardsRes] = await Promise.allSettled([
          fetchTablePaginated('clara_transactions', '*'),
          fetchTablePaginated('clara_cards', '*')
        ]);

        if (claraRes.status === 'fulfilled' && claraRes.value) {
          const claraDb = claraRes.value;
          const mappedClara = claraDb.map(row => ({
            id: row.id,
            fecha: row.fecha ? row.fecha.split('T')[0] : '',
            merchant: row.merchant,
            monto: Number(row.monto),
            cardLast4: padCard(row.card_last_4),
            usuario: row.usuario || 'Técnico Asignado',
            categoria: row.categoria || 'Otros',
            fechaTransaccion: row.fecha_transaccion,
            estadoCuenta: row.estado_cuenta,
            transaccion: row.transaccion,
            montoOriginal: Number(row.monto_original || 0),
            monedaOriginal: row.moneda_original,
            montoMxn: Number(row.monto_mxn || 0),
            tarjeta: padCard(row.tarjeta),
            aliasTarjeta: row.alias_tarjeta,
            estado: row.estado,
            estadoAprobacion: row.estado_aprobacion,
            nombreAprobador: row.nombre_aprobador,
            notaAprobacion: row.nota_aprobacion,
            codigoAutorizacion: row.codigo_autorizacion,
            categoriaClara: row.categoria_clara,
            facturaElectronica: row.factura_electronica,
            facturaAutovinculada: row.factura_autovinculada,
            archivosFactura: row.archivos_factura,
            anexos: row.anexos,
            archivosAnexo: row.archivos_anexo,
            folioFiscal: row.folio_fiscal,
            titular: row.titular,
            grupos: row.grupos,
            ubicacion: row.ubicacion,
            etiquetas: row.etiquetas,
            descripcion: row.descripcion
          }));

          let localTxs = [];
          try {
            localTxs = JSON.parse(localStorage.getItem('sapi_clara_mock_txs') || '[]');
          } catch(e) {}
          
          const dbIds = new Set(mappedClara.map(t => t.id));
          const pendingUploads = localTxs.filter(t => t && t.id && !dbIds.has(t.id));
          
          if (pendingUploads.length > 0) {
            console.log(`[Sync] Detectadas ${pendingUploads.length} transacciones Clara locales no sincronizadas. Conservando y re-intentando subir.`);
            pendingUploads.forEach(t => {
              mappedClara.push(t);
              if (window.pushToSupabase) {
                window.pushToSupabase('clara_transactions', t);
              }
            });
          }

          window._supaClaraTxs = mappedClara;
          localStorage.setItem('sapi_clara_mock_txs', JSON.stringify(mappedClara));
        }

        if (cardsRes.status === 'fulfilled' && cardsRes.value) {
          const cardsDb = cardsRes.value;
          const mappedCards = cardsDb.map(row => ({
            id: row.id,
            alias: row.alias,
            usuario: row.usuario,
            correo: row.correo,
            estado: row.estado,
            tipo: row.tipo,
            tarjeta: padCard(row.tarjeta),
            limite: Number(row.limite || 0),
            saldoUtilizado: Number(row.saldo_utilizado || 0),
            ultimaActualizacion: row.ultima_actualizacion,
            dondeComprar: row.donde_comprar,
            usuarioVinculadoId: row.usuario_vinculado_id || null
          }));

          let localCards = [];
          try {
            localCards = JSON.parse(localStorage.getItem('sapi_clara_cards') || '[]');
          } catch(e) {}

          const dbCardIds = new Set(mappedCards.map(c => c.id));
          const pendingCards = localCards.filter(c => c && c.id && !dbCardIds.has(c.id));

          if (pendingCards.length > 0) {
            console.log(`[Sync] Detectadas ${pendingCards.length} tarjetas Clara locales no sincronizadas. Conservando y re-intentando subir.`);
            pendingCards.forEach(c => {
              mappedCards.push(c);
              if (window.pushToSupabase) {
                window.pushToSupabase('clara_cards', c);
              }
            });
          }

          window._supaClaraCards = mappedCards;
          localStorage.setItem('sapi_clara_cards', JSON.stringify(mappedCards));
        }
        if ((claraRes.status === 'fulfilled' && claraRes.value) || (cardsRes.status === 'fulfilled' && cardsRes.value)) {
          markCatalogCacheFresh('clara');
        }
      } catch (errCards) {
        console.warn('[Sync] Excepción al procesar datos de Clara:', errCards.message);
      }
    })();

    // 8. Gastos
    const gastosPromise = (async () => {
      let mappedGastos = [];
      try {
        let gastosDb = null;
        let gastosErr = null;
        try {
          gastosDb = await fetchTablePaginated('gastos', '*');
        } catch (err) {
          gastosErr = err;
        }
        if (!gastosErr && gastosDb && gastosDb.length > 0) {
          mappedGastos = gastosDb.map(rowToGasto);
        }
      } catch (errG) {
        console.warn('[Sync] Tabla de gastos no disponible en Supabase (o RLS activa). Cargando local.', errG.message);
      }
      
      const localGastos = JSON.parse(localStorage.getItem('sapi_gastos') || '[]');
      let mergedGastos = mappedGastos.length > 0 ? mappedGastos : localGastos;
      
      const queueForGastos = getSyncQueue();
      const pendingGastos = queueForGastos.filter(item => item.table === 'gastos');
      pendingGastos.forEach(item => {
        if (item.action === 'upsert') {
          const idx = mergedGastos.findIndex(g => g.id === item.data.id);
          if (idx > -1) {
            mergedGastos[idx] = item.data;
          } else {
            mergedGastos.unshift(item.data);
          }
        } else if (item.action === 'delete') {
          mergedGastos = mergedGastos.filter(g => g.id !== item.data.id);
        }
      });

      if (mappedGastos.length > 0) {
        try {
          const unsyncedLocal = localGastos.filter(g => g && g._synced !== true);
          unsyncedLocal.forEach(lg => {
            const exists = mergedGastos.some(m => m.id === lg.id);
            if (!exists) {
              console.log(`[Sync] Preservando gasto local no sincronizado: ${lg.id}`);
              mergedGastos.push(lg);
            }
          });
        } catch (e) {
          console.error('[Sync] Error al preservar gastos locales no sincronizados:', e);
        }
      }

      window._supaGastos = mergedGastos;
      localStorage.setItem('sapi_gastos', JSON.stringify(mergedGastos));
    })();

    // 9. Levantamientos
    const levantamientosPromise = (async () => {
      try {
        let levantamientosDb = null;
        let levErr = null;
        try {
          levantamientosDb = await fetchTablePaginated('levantamientos', '*');
        } catch (err) {
          levErr = err;
        }
        if (levantamientosDb && !levErr) {
          const mapped = levantamientosDb.map(rowToLevantamiento);
          localStorage.setItem('sapi_levantamientos', JSON.stringify(mapped));
          if (typeof window.levantamientos !== 'undefined') {
            window.levantamientos = mapped;
          }
        } else if (levErr) {
          console.error('[Sync] Error loading levantamientos:', levErr);
        }
      } catch (e) {
        console.error('[Sync] Exception loading levantamientos:', e);
      }
    })();

    // 10. Rentas de Maquinaria
    const rentasPromise = (async () => {
      try {
        let rentasDb = null;
        let renErr = null;
        try {
          rentasDb = await fetchTablePaginated('rentas', '*');
        } catch (err) {
          renErr = err;
        }
        if (rentasDb && !renErr) {
          let localRentas = [];
          try { localRentas = JSON.parse(localStorage.getItem('sapi_rentas') || '[]'); } catch(e){}
          const mapped = rentasDb.map(rowToRenta);
          if (mapped.length === 0 && localRentas.length > 0) {
            console.log(`[Sync] Migrando ${localRentas.length} rentas locales a Supabase...`);
            for (const lr of localRentas) {
              if (window.pushToSupabase) window.pushToSupabase('rentas', lr);
            }
          } else {
            localStorage.setItem('sapi_rentas', JSON.stringify(mapped));
            window.rentas = mapped;
            if (typeof window.renderRentas === 'function' && document.getElementById('view-rentas')?.classList.contains('active')) {
              window.renderRentas();
            }
          }
        } else if (renErr) {
          console.warn('[Sync] Aviso cargando tabla rentas (usando datos locales):', renErr.message);
        }
      } catch (e) {
        console.warn('[Sync] Excepción al sincronizar rentas:', e);
      }
    })();

    // 10.1. Servicios Preventivos en Rentas
    const serviciosPreventivosPromise = (async () => {
      try {
        let localSP = [];
        try { localSP = JSON.parse(localStorage.getItem('sapi_servicios_preventivos') || '[]'); } catch(e){}

        let spDb = null;
        let spErr = null;
        try {
          spDb = await fetchTablePaginated('servicios_preventivos', '*');
        } catch (err) {
          spErr = err;
        }

        if (window.__serviciosPreventivosTableMissing) {
          window.serviciosPreventivos = localSP;
          if (typeof window.renderServiciosPreventivos === 'function' && document.getElementById('view-rentas')?.classList.contains('active')) {
            window.renderServiciosPreventivos();
          }
          return;
        }

        if (spDb && !spErr) {
          let mapped = spDb.map(rowToServicioPreventivo);
          if (mapped.length === 0 && localSP.length > 0) {
            console.log(`[Sync] Migrando ${localSP.length} servicios preventivos locales a Supabase...`);
            for (const lsp of localSP) {
              if (window.pushToSupabase) window.pushToSupabase('servicios_preventivos', lsp);
            }
          } else {
            const pendingSP = getSyncQueue().filter(item => item && item.table === 'servicios_preventivos');
            pendingSP.forEach(item => {
              if (item.action === 'upsert' && item.data && item.data.id) {
                const idx = mapped.findIndex(x => x && x.id === item.data.id);
                if (idx > -1) mapped[idx] = item.data;
                else mapped.unshift(item.data);
              } else if (item.action === 'delete' && item.data && item.data.id) {
                mapped = mapped.filter(x => x && x.id !== item.data.id);
              }
            });
            localStorage.setItem('sapi_servicios_preventivos', JSON.stringify(mapped));
            window.serviciosPreventivos = mapped;
            if (typeof window.renderServiciosPreventivos === 'function' && document.getElementById('view-rentas')?.classList.contains('active')) {
              window.renderServiciosPreventivos();
            }
          }
        } else if (spErr) {
          console.warn('[Sync] Aviso cargando tabla servicios_preventivos (usando datos locales):', spErr.message);
          window.serviciosPreventivos = localSP;
        }
      } catch (e) {
        console.warn('[Sync] Excepción al sincronizar servicios preventivos:', e);
      }
    })();

    // 10.2. Servicios NO Preventivos en Rentas (Bolsa de Horas y Bitácora)
    const serviciosNoPreventivosPromise = (async () => {
      try {
        let localSNP = [];
        try { localSNP = JSON.parse(localStorage.getItem('sapi_servicios_no_preventivos') || '[]'); } catch(e){}

        let snpDb = null;
        let snpErr = null;
        try {
          snpDb = await fetchTablePaginated('servicios_no_preventivos', '*');
        } catch (err) {
          snpErr = err;
        }

        if (window.__serviciosNoPreventivosTableMissing) {
          window.serviciosNoPreventivos = localSNP;
          if (typeof window.renderServiciosNoPreventivos === 'function' && document.getElementById('view-rentas')?.classList.contains('active')) {
            window.renderServiciosNoPreventivos();
          }
          return;
        }

        if (snpDb && !snpErr) {
          let mapped = snpDb.map(rowToServicioNoPreventivo);
          if (mapped.length === 0 && localSNP.length > 0) {
            console.log(`[Sync] Migrando ${localSNP.length} servicios no preventivos locales a Supabase...`);
            for (const lsnp of localSNP) {
              if (window.pushToSupabase) window.pushToSupabase('servicios_no_preventivos', lsnp);
            }
          } else {
            const pendingSNP = getSyncQueue().filter(item => item && item.table === 'servicios_no_preventivos');
            pendingSNP.forEach(item => {
              if (item.action === 'upsert' && item.data && item.data.id) {
                const idx = mapped.findIndex(x => x && x.id === item.data.id);
                if (idx > -1) mapped[idx] = item.data;
                else mapped.unshift(item.data);
              } else if (item.action === 'delete' && item.data && item.data.id) {
                mapped = mapped.filter(x => x && x.id !== item.data.id);
              }
            });
            localStorage.setItem('sapi_servicios_no_preventivos', JSON.stringify(mapped));
            window.serviciosNoPreventivos = mapped;
            if (typeof window.renderServiciosNoPreventivos === 'function' && document.getElementById('view-rentas')?.classList.contains('active')) {
              window.renderServiciosNoPreventivos();
            }
          }
        } else if (snpErr) {
          console.warn('[Sync] Aviso cargando tabla servicios_no_preventivos (usando datos locales):', snpErr.message);
          window.serviciosNoPreventivos = localSNP;
        }
      } catch (e) {
        console.warn('[Sync] Excepción al sincronizar servicios no preventivos:', e);
      }
    })();

    // 11. Envíos y Guías de Paquetería
    const enviosPromise = (async () => {
      try {
        let enviosDb = null;
        let envErr = null;
        try {
          enviosDb = await fetchTablePaginated('envios', '*');
        } catch (err) {
          envErr = err;
        }
        if (enviosDb && !envErr) {
          const mapped = enviosDb.filter(r => r && r.ticket_id).map(rowToEnvio);
          localStorage.setItem('sapi_envios_db', JSON.stringify(mapped));
          if (typeof window.sapiEnviosDb !== 'undefined') {
            window.sapiEnviosDb = mapped;
          }
          // Esperar a que tickets terminen de mapear
          await ticketsPromise;
          try {
            const localTickets = JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
            let tktChanged = false;
            mapped.forEach(env => {
              if (env.ticketId) {
                const t = localTickets.find(x => x.id === env.ticketId || x.folio === env.ticketId);
                if (t) {
                  if (!t.envios) t.envios = [];
                  const existIdx = t.envios.findIndex(x => x.id === env.id);
                  if (existIdx >= 0) {
                    t.envios[existIdx] = env;
                  } else {
                    t.envios.push(env);
                  }
                  tktChanged = true;
                }
              }
            });
            if (tktChanged) {
              localStorage.setItem('sapi_tickets', JSON.stringify(localTickets));
              if (typeof tickets !== 'undefined') window.tickets = localTickets;
              if (window._supaTickets) window._supaTickets = localTickets;
            }
          } catch(e) {}

          if (typeof window.renderEnvios === 'function' && document.getElementById('view-envios')?.classList.contains('active')) {
            window.renderEnvios();
          }
        }
      } catch (e) {
        console.warn('[Sync] Tabla envios no disponible o en migración:', e.message);
      }
    })();

    // 12. Eventos de Calendario Administrativos
    const eventosPromise = (async () => {
      let mappedEventos = [];
      try {
        let eventosDb = null;
        let eventosErr = null;
        try {
          eventosDb = await fetchTablePaginated('calendario_eventos', '*');
        } catch (err) {
          eventosErr = err;
        }
        if (!eventosErr && eventosDb && eventosDb.length > 0) {
          mappedEventos = eventosDb.map(rowToEvento);
        }
      } catch (errEv) {
        console.warn('[Sync] Tabla de calendario_eventos no disponible en Supabase (o RLS activa). Cargando local.', errEv.message);
      }

      const localEventos = JSON.parse(localStorage.getItem('sapi_calendario_eventos') || '[]');
      let mergedEventos = mappedEventos.length > 0 ? mappedEventos : localEventos;

      const queueForEventos = getSyncQueue();
      const pendingEventos = queueForEventos.filter(item => item.table === 'calendario_eventos');
      pendingEventos.forEach(item => {
        if (item.action === 'upsert') {
          const idx = mergedEventos.findIndex(e => e.id === item.data.id);
          if (idx > -1) {
            mergedEventos[idx] = item.data;
          } else {
            mergedEventos.unshift(item.data);
          }
        } else if (item.action === 'delete') {
          mergedEventos = mergedEventos.filter(e => e.id !== item.data.id);
        }
      });

      if (mappedEventos.length > 0) {
        try {
          const unsyncedLocal = localEventos.filter(e => e && e._synced !== true);
          unsyncedLocal.forEach(le => {
            const exists = mergedEventos.some(m => m.id === le.id);
            if (!exists) {
              console.log(`[Sync] Preservando evento local no sincronizado: ${le.id}`);
              mergedEventos.push(le);
            }
          });
        } catch (e) {
          console.error('[Sync] Error al preservar eventos locales no sincronizados:', e);
        }
      }

      window._supaCalendarioEventos = mergedEventos;
      localStorage.setItem('sapi_calendario_eventos', JSON.stringify(mergedEventos));
    })();

    // 13. Catálogos SAP (Cotizaciones y Pedidos, con caché TTL 2h)
    const sapCatalogsPromise = (async () => {
      if (isCatalogCacheFresh('sap_catalogs', window.SAPI_CATALOG_TTL_MS.sap_catalogs)) {
        try {
          const cachedCot = (Array.isArray(window._cacheCotizacionesSap) && window._cacheCotizacionesSap.length > 0)
            ? window._cacheCotizacionesSap
            : (typeof window.loadCatalogOffline === 'function' ? await window.loadCatalogOffline('eurorep_cotizaciones_sap', []) : []);
          const cachedPed = (Array.isArray(window._cachePedidosSap) && window._cachePedidosSap.length > 0)
            ? window._cachePedidosSap
            : (typeof window.loadCatalogOffline === 'function' ? await window.loadCatalogOffline('eurorep_pedidos_sap', []) : []);
          if ((Array.isArray(cachedCot) && cachedCot.length > 0) || (Array.isArray(cachedPed) && cachedPed.length > 0)) {
            window._cacheCotizacionesSap = cachedCot;
            window._cachePedidosSap = cachedPed;
            console.log(`[Sync] Catálogos SAP cargados desde caché local TTL (${cachedCot.length} cotizaciones, ${cachedPed.length} pedidos).`);
            return;
          }
        } catch (eSapCache) {}
      }

      let sapDownloadedAny = false;
      try {
        let cotizaciones = null;
        let cotizacionesErr = null;
        try {
          cotizaciones = await fetchTablePaginated('cotizaciones_sap', '*', 'numero_cotizacion', false);
        } catch (err) {
          cotizacionesErr = err;
        }
        if (!cotizacionesErr && cotizaciones) {
          window._cacheCotizacionesSap = cotizaciones;
          await window.saveCatalogOffline('eurorep_cotizaciones_sap', cotizaciones);
          sapDownloadedAny = true;
        }
      } catch (errCot) {
        console.warn('[Sync] Error al cargar cotizaciones_sap:', errCot);
      }

      try {
        let pedidos = null;
        let pedidosErr = null;
        try {
          pedidos = await fetchTablePaginated('pedidos_sap', '*', 'numero_pedido', false);
        } catch (err) {
          pedidosErr = err;
        }
        if (!pedidosErr && pedidos) {
          window._cachePedidosSap = pedidos;
          await window.saveCatalogOffline('eurorep_pedidos_sap', pedidos);
          sapDownloadedAny = true;
        }
      } catch (errPed) {
        console.warn('[Sync] Error al cargar pedidos_sap:', errPed);
      }

      if (sapDownloadedAny) {
        markCatalogCacheFresh('sap_catalogs');
      }
    })();

    // 14. Ideas y Fallas (Solo Superadmins)
    const ideasFallasPromise = (async () => {
      try {
        const session = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
        const isSuper = session && (session.realRol === 'superadmin' || session.viewMode === 'superadmin');
        if (isSuper) {
          let ideasFallas = null;
          let ideasFallasErr = null;
          try {
            ideasFallas = await fetchTablePaginated('ideas_fallas', '*');
          } catch (err) {
            ideasFallasErr = err;
          }
          if (!ideasFallasErr && ideasFallas) {
            localStorage.setItem('sapi_ideas_fallas', JSON.stringify(ideasFallas));
            if (typeof window.ideasFallasDb !== 'undefined') {
              window.ideasFallasDb = ideasFallas;
            }
          }
        }
      } catch (errIf) {
        console.warn('[Sync] Error al cargar ideas_fallas:', errIf);
      }
    })();

    // Telemetry events: Ahora se consultan bajo demanda cuando el admin abre el módulo de telemetría
    window.fetchTelemetryFromSupabase = async function(limitCount = 200) {
      const client = window.supabaseClient;
      if (!client) return;
      try {
        const { data: telemetryDb, error: telemetryErr } = await client
          .from('sapi_telemetry')
          .select('*')
          .limit(limitCount)
          .order('timestamp', { ascending: false });

        if (!telemetryErr && telemetryDb && telemetryDb.length > 0) {
          const mapped = telemetryDb.map(t => ({
            id: t.id,
            userId: t.user_id,
            userName: t.user_name,
            userRole: t.user_role,
            action: t.action,
            details: t.details || {},
            timestamp: t.timestamp,
            userAgent: t.user_agent
          }));
          localStorage.setItem('sapi_telemetry_events', JSON.stringify(mapped));
          if (typeof window.renderTelemetryDashboard === 'function') {
            window.renderTelemetryDashboard();
          }
        }
      } catch (errT) {
        console.warn('[Telemetry] Error al consultar telemetría de Supabase:', errT.message);
      }
    };

    // OLEADA 2 (Módulos secundarios y catálogos pesados con caché TTL)
    await Promise.allSettled([
      refaccionesPromise,
      claraPromise,
      gastosPromise,
      levantamientosPromise,
      rentasPromise,
      serviciosPreventivosPromise,
      serviciosNoPreventivosPromise,
      enviosPromise,
      eventosPromise,
      sapCatalogsPromise,
      ideasFallasPromise
    ]);

    // Historial de Correos (Bandeja de Correo y Notificaciones - gestionado localmente)
    try {
      const localLogs = (typeof safeGetJSON === 'function') ? safeGetJSON('sapi_email_logs', []) : JSON.parse(localStorage.getItem('sapi_email_logs') || '[]');
      if (Array.isArray(localLogs) && localLogs.length > 0) {
        window._sapiEmailLogs = localLogs;
      }
    } catch (errEmail) {
      // Ignorar
    }

  } catch (error) {
    console.error('[Supabase] Error cargando datos:', error.message);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('last_sync_error', error.message + '\n' + error.stack);
    }
  } finally {
    window._isSyncingFromSupabase = false;
    window._syncPromise = null;
    window.dispatchEvent(new Event('supabase_datos_cargados'));
    console.log('[Supabase] ✅ Carga completa. Evento "supabase_datos_cargados" disparado.');
  }
  })();

  return window._syncPromise;
}

// ─── Realtime Subscriptions ──────────────────────────────────────────────────
function setupRealtime() {
  if (!window.supabaseClient) {
    console.warn('[Realtime] Cliente de Supabase no inicializado aún. Reintentando en 2 segundos...');
    setTimeout(setupRealtime, 2000);
    return;
  }

  const handleUpdate = async (tableName, payload) => {
    try {
      console.log(`[Supabase Realtime] Cambio detectado en la tabla: ${tableName}. Evento: ${payload?.eventType || 'SELECT_FALLBACK'}`);
      
      let data = [];
      let isFallback = !payload || !payload.eventType;

      if (isFallback) {
        let dbData = [];
        try {
          dbData = await window.fetchTablePaginated(tableName, '*');
        } catch (error) {
          throw error;
        }
        data = dbData || [];
      }

      if (tableName === 'tickets') {
        let mapped = [];
        if (!isFallback) {
          const current = window._supaTickets || JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
          if (payload.eventType === 'DELETE') {
            mapped = current.filter(t => t.id !== payload.old.id);
          } else {
            const idsPed = window._supaIdsWithPedido || idsWithPedido || new Set();
            const idsCot = window._supaIdsWithCotizacion || idsWithCotizacion || new Set();
            const ticket = rowToTicket(payload.new, idsPed, idsCot);
            const idx = current.findIndex(t => t.id === ticket.id);
            if (idx > -1) {
              const oldTicket = current[idx];
              // Preservar creador si payload remoto viene nulo o vacío
              if ((!ticket.creadoPor || ticket.creadoPor === '—') && oldTicket.creadoPor && oldTicket.creadoPor !== '—') {
                ticket.creadoPor = oldTicket.creadoPor;
              }
              // Preservar marcadores PDF de tickets si el payload remoto no los trae
              if (!ticket.pdfPedido && oldTicket.pdfPedido) ticket.pdfPedido = oldTicket.pdfPedido;
              if (!ticket.pdfCotizacion && oldTicket.pdfCotizacion) ticket.pdfCotizacion = oldTicket.pdfCotizacion;
              // Comparar comentarios internos nuevos para notificaciones
              if (ticket.comentariosInternos && ticket.comentariosInternos.length > 0) {
                const oldComments = oldTicket.comentariosInternos || [];
                ticket.comentariosInternos.forEach(c => {
                  const alreadyExists = oldComments.some(oc => oc.fecha === c.fecha && oc.usuario === c.usuario);
                  if (!alreadyExists) {
                    if (typeof window.generarNotificacionComentarioInterno === 'function') {
                      window.generarNotificacionComentarioInterno(ticket, c);
                    }
                  }
                });
              }
              current[idx] = ticket;
            } else {
              // Si es un ticket nuevo y trae comentarios, notificarlos
              if (ticket.comentariosInternos && ticket.comentariosInternos.length > 0) {
                ticket.comentariosInternos.forEach(c => {
                  if (typeof window.generarNotificacionComentarioInterno === 'function') {
                    window.generarNotificacionComentarioInterno(ticket, c);
                  }
                });
              }
              current.unshift(ticket);
            }
            mapped = current;
          }
        } else {
          // Fallback (carga completa de la tabla)
          const current = window._supaTickets || JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
          const idsPed = window._supaIdsWithPedido || idsWithPedido || new Set();
          const idsCot = window._supaIdsWithCotizacion || idsWithCotizacion || new Set();
          mapped = data.map(r => rowToTicket(r, idsPed, idsCot));
          
          mapped.forEach(ticket => {
            const oldTicket = current.find(t => t.id === ticket.id);
            if (oldTicket && ticket.comentariosInternos && ticket.comentariosInternos.length > 0) {
              const oldComments = oldTicket.comentariosInternos || [];
              ticket.comentariosInternos.forEach(c => {
                const alreadyExists = oldComments.some(oc => oc.fecha === c.fecha && oc.usuario === c.usuario);
                if (!alreadyExists) {
                  if (typeof window.generarNotificacionComentarioInterno === 'function') {
                    window.generarNotificacionComentarioInterno(ticket, c);
                  }
                }
              });
            }
          });
        }

        // Deduplicación estricta por ID y Folio
        const seenIds = new Set();
        const seenFols = new Set();
        mapped = mapped.filter(t => {
          if (!t) return false;
          const tid = t.id ? String(t.id).trim() : null;
          const tfol = t.folio ? String(t.folio).trim() : null;
          if (tid && seenIds.has(tid)) return false;
          if (tfol && seenFols.has(tfol)) return false;
          if (tid) seenIds.add(tid);
          if (tfol) seenFols.add(tfol);
          return true;
        });

        localStorage.setItem('sapi_tickets', JSON.stringify(mapped));
        window._supaTickets = mapped;
        window.tickets = mapped;
        if (typeof tickets !== 'undefined') {
          tickets = mapped;
        }

      } else if (tableName === 'ordenes') {
        let mapped = [];
        const current = window._supaOrdenes || JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
        const mergeSubEntities = (orden, oldOrd) => {
          if (!oldOrd) return orden;
          orden.ref_necesarias = (orden.ref_necesarias && orden.ref_necesarias.length > 0) ? orden.ref_necesarias : (oldOrd.ref_necesarias || []);
          orden.ref_utilizadas = (orden.ref_utilizadas && orden.ref_utilizadas.length > 0) ? orden.ref_utilizadas : (oldOrd.ref_utilizadas || []);
          orden.bitacora = oldOrd.bitacora || [];
          if (!orden.firma_tecnico_base64) orden.firma_tecnico_base64 = oldOrd.firma_tecnico_base64;
          if (!orden.firma_cliente_base64) orden.firma_cliente_base64 = oldOrd.firma_cliente_base64;
          if (!orden.firma_cliente_nombre) orden.firma_cliente_nombre = oldOrd.firma_cliente_nombre;
          if (!orden.firma_cliente_fecha) orden.firma_cliente_fecha = oldOrd.firma_cliente_fecha;
          if (!orden.firma_tecnico_fecha) orden.firma_tecnico_fecha = oldOrd.firma_tecnico_fecha;
          if (!orden.evidencias || Object.keys(orden.evidencias).length === 0) {
            orden.evidencias = oldOrd.evidencias || {};
          }
          return orden;
        };
        if (!isFallback) {
          if (payload.eventType === 'DELETE') {
            mapped = current.filter(o => o.id !== payload.old.id);
          } else {
            const orden = rowToOrden(payload.new);
            const idx = current.findIndex(o => o.id === orden.id);
            if (idx > -1) {
              current[idx] = mergeSubEntities(orden, current[idx]);
            } else {
              current.unshift(orden);
            }
            mapped = current;
          }
        } else {
          const oldById = new Map((current || []).filter(o => o && o.id).map(o => [o.id, o]));
          mapped = (data || []).map(row => {
            const orden = rowToOrden(row);
            return mergeSubEntities(orden, oldById.get(orden.id));
          });
        }
        localStorage.setItem('sapi_ordenes', JSON.stringify(mapped));
        window._supaOrdenes = mapped;
        window.ordenes = mapped;
        if (typeof ordenes !== 'undefined') {
          ordenes = mapped;
        }

      } else if (tableName === 'orden_bitacora') {
        const current = window._supaOrdenes || JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
        let affectedOrdId = null;
        if (!isFallback) {
          if (payload.eventType === 'DELETE') {
            const delId = payload.old && payload.old.id;
            const cleanDelId = String(delId || '').replace(/^bit-/, '');
            if (cleanDelId) {
              current.forEach(o => {
                if (o && Array.isArray(o.bitacora)) {
                  const beforeLen = o.bitacora.length;
                  o.bitacora = o.bitacora.filter(b => b && b.id !== delId && String(b.id || '').replace(/^bit-/, '') !== cleanDelId);
                  if (o.bitacora.length !== beforeLen) affectedOrdId = o.id;
                }
              });
            }
          } else if (payload.new) {
            const entry = rowToBitacoraEntry(payload.new);
            const targetOrdId = payload.new.orden_id;
            if (entry && targetOrdId) {
              const ord = current.find(o => o && o.id === targetOrdId);
              if (ord) {
                if (!Array.isArray(ord.bitacora)) ord.bitacora = [];
                const cleanEntryId = String(entry.id || '').replace(/^bit-/, '');
                const bIdx = ord.bitacora.findIndex(b => b && (b.id === entry.id || String(b.id || '').replace(/^bit-/, '') === cleanEntryId));
                if (bIdx > -1) {
                  ord.bitacora[bIdx] = { ...ord.bitacora[bIdx], ...entry };
                } else {
                  ord.bitacora.push(entry);
                }
                affectedOrdId = ord.id;
              }
            }
          }
        } else if (Array.isArray(data)) {
          const bitMap = {};
          data.forEach(row => {
            const parsed = rowToBitacoraEntry(row);
            if (!parsed || !row.orden_id) return;
            if (!bitMap[row.orden_id]) bitMap[row.orden_id] = [];
            bitMap[row.orden_id].push(parsed);
          });
          current.forEach(o => {
            if (o && o.id) o.bitacora = bitMap[o.id] || [];
          });
          affectedOrdId = window.currentDetalleOrdenId || null;
        }
        localStorage.setItem('sapi_ordenes', JSON.stringify(current));
        window._supaOrdenes = current;
        window.ordenes = current;
        if (typeof ordenes !== 'undefined') {
          ordenes = current;
        }
        if (affectedOrdId && typeof document !== 'undefined') {
          if (window.currentDetalleOrdenId === affectedOrdId && document.getElementById('modal-detalle-overlay')?.classList.contains('open')) {
            if (typeof window.verDetalle === 'function') window.verDetalle(affectedOrdId);
          }
          if (document.getElementById('view-calendario')?.classList.contains('active') && typeof window.renderCalendario === 'function') {
            window.renderCalendario();
          }
        }

      } else if (tableName === 'orden_firmas') {
        const current = window._supaOrdenes || JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
        let affectedOrdId = null;
        const applyFirmaRow = (f) => {
          if (!f || !f.orden_id) return;
          const ord = current.find(o => o && o.id === f.orden_id);
          if (!ord) return;
          if (f.firma_tecnico_url) {
            ord.firma_tecnico_base64 = f.firma_tecnico_url;
            ord.firma_tecnico_fecha = f.fecha_firma || ord.firma_tecnico_fecha;
          } else if (f.firma_tecnico_url === null && ord.firma_tecnico_base64 && !String(ord.firma_tecnico_base64).startsWith('data:')) {
            ord.firma_tecnico_base64 = null;
          }
          if (f.firma_cliente_url) {
            ord.firma_cliente_base64 = f.firma_cliente_url;
            ord.firma_cliente_nombre = f.nombre_firmante || ord.firma_cliente_nombre;
            ord.firma_cliente_fecha = f.fecha_firma || ord.firma_cliente_fecha;
          } else if (f.firma_cliente_url === null && ord.firma_cliente_base64 && !String(ord.firma_cliente_base64).startsWith('data:')) {
            ord.firma_cliente_base64 = null;
          }
          if (typeof calcularEstadoOrden === 'function' && String(ord.estado || '').toLowerCase() !== 'cerrada') {
            ord.estado = calcularEstadoOrden(ord);
          }
          affectedOrdId = ord.id;
        };
        if (!isFallback) {
          if (payload.eventType !== 'DELETE' && payload.new) {
            applyFirmaRow(payload.new);
          }
        } else if (Array.isArray(data)) {
          data.forEach(applyFirmaRow);
          affectedOrdId = window.currentDetalleOrdenId || affectedOrdId;
        }
        localStorage.setItem('sapi_ordenes', JSON.stringify(current));
        window._supaOrdenes = current;
        window.ordenes = current;
        if (typeof ordenes !== 'undefined') {
          ordenes = current;
        }
        if (affectedOrdId && typeof document !== 'undefined') {
          if (window.currentDetalleOrdenId === affectedOrdId && document.getElementById('modal-detalle-overlay')?.classList.contains('open')) {
            if (typeof window.verDetalle === 'function') window.verDetalle(affectedOrdId);
          }
        }

      } else if (tableName === 'clara_transactions') {
        let mappedClara = [];
        const mapTx = row => ({
          id: row.id,
          fecha: row.fecha ? row.fecha.split('T')[0] : '',
          merchant: row.merchant,
          monto: Number(row.monto),
          cardLast4: padCard(row.card_last_4),
          usuario: row.usuario || 'Técnico Asignado',
          categoria: row.categoria || 'Otros',
          fechaTransaccion: row.fecha_transaccion,
          estadoCuenta: row.estado_cuenta,
          transaccion: row.transaccion,
          montoOriginal: Number(row.monto_original || 0),
          monedaOriginal: row.moneda_original,
          montoMxn: Number(row.monto_mxn || 0),
          tarjeta: padCard(row.tarjeta),
          aliasTarjeta: row.alias_tarjeta,
          estado: row.estado,
          estadoAprobacion: row.estado_aprobacion,
          nombreAprobador: row.nombre_aprobador,
          notaAprobacion: row.nota_aprobacion,
          codigoAutorizacion: row.codigo_autorizacion,
          categoriaClara: row.categoria_clara,
          facturaElectronica: row.factura_electronica,
          facturaAutovinculada: row.factura_autovinculada,
          archivosFactura: row.archivos_factura,
          anexos: row.anexos,
          archivosAnexo: row.archivos_anexo,
          folioFiscal: row.folio_fiscal,
          titular: row.titular,
          grupos: row.grupos,
          ubicacion: row.ubicacion,
          etiquetas: row.etiquetas,
          descripcion: row.descripcion
        });

        if (!isFallback) {
          const current = window._supaClaraTxs || JSON.parse(localStorage.getItem('sapi_clara_mock_txs') || '[]');
          if (payload.eventType === 'DELETE') {
            mappedClara = current.filter(t => t.id !== payload.old.id);
          } else {
            const tx = mapTx(payload.new);
            const idx = current.findIndex(t => t.id === tx.id);
            if (idx > -1) {
              current[idx] = tx;
            } else {
              current.unshift(tx);
            }
            mappedClara = current;
          }
        } else {
          mappedClara = data.map(mapTx);
        }
        localStorage.setItem('sapi_clara_mock_txs', JSON.stringify(mappedClara));
        window._supaClaraTxs = mappedClara;

      } else if (tableName === 'calendario_eventos') {
        let mapped = [];
        if (!isFallback) {
          const current = window._supaCalendarioEventos || JSON.parse(localStorage.getItem('sapi_calendario_eventos') || '[]');
          if (payload.eventType === 'DELETE') {
            mapped = current.filter(e => e.id !== payload.old.id);
          } else {
            const evento = rowToEvento(payload.new);
            const idx = current.findIndex(e => e.id === evento.id);
            if (idx > -1) {
              current[idx] = evento;
            } else {
              current.unshift(evento);
            }
            mapped = current;
          }
        } else {
          mapped = data.map(rowToEvento);
        }
        localStorage.setItem('sapi_calendario_eventos', JSON.stringify(mapped));
        window._supaCalendarioEventos = mapped;

      } else if (tableName === 'ideas_fallas') {
        let mapped = [];
        if (!isFallback) {
          const current = JSON.parse(localStorage.getItem('sapi_ideas_fallas') || '[]');
          if (payload.eventType === 'DELETE') {
            mapped = current.filter(i => i.id !== payload.old.id);
          } else {
            const idea = payload.new;
            const idx = current.findIndex(i => i.id === idea.id);
            if (idx > -1) {
              current[idx] = idea;
            } else {
              current.unshift(idea);
            }
            mapped = current;
          }
        } else {
          mapped = data;
        }
        localStorage.setItem('sapi_ideas_fallas', JSON.stringify(mapped));
        if (typeof window.ideasFallasDb !== 'undefined') {
          window.ideasFallasDb = mapped;
        }
        if (typeof window.renderIdeasFallasList === 'function') {
          window.renderIdeasFallasList();
        }
      }

      if (tableName === 'envios') {
        let mappedEnvios = [];
        const current = JSON.parse(localStorage.getItem('sapi_envios_db') || '[]');
        if (!isFallback) {
          if (payload.eventType === 'DELETE') {
            mappedEnvios = current.filter(e => e.id !== payload.old.id);
          } else {
            const envio = rowToEnvio(payload.new);
            const idx = current.findIndex(e => e.id === envio.id);
            if (idx > -1) {
              current[idx] = envio;
            } else {
              current.unshift(envio);
            }
            mappedEnvios = current;
          }
        } else {
          mappedEnvios = data.map(rowToEnvio);
        }
        localStorage.setItem('sapi_envios_db', JSON.stringify(mappedEnvios));
        if (typeof window.sapiEnviosDb !== 'undefined') {
          window.sapiEnviosDb = mappedEnvios;
        }

        if (typeof window.renderEnvios === 'function') {
          window.renderEnvios();
        }
      }

      if (tableName === 'config') {
        if (!isFallback && payload.new) {
          const cfgId = payload.new.id;
          const cfgData = payload.new.data;
          if (cfgId === 'cotizador' && cfgData) {
            localStorage.setItem('eurorep_cotizador_config', JSON.stringify(cfgData));
            if (typeof window.aplicarConfigCotizador === 'function') {
              window.aplicarConfigCotizador(cfgData);
            }
            if (typeof window.cargarConfigCotizador === 'function') {
              window.cargarConfigCotizador();
            }
          } else if (cfgId === 'main' && cfgData) {
            localStorage.setItem('eurorep_config', JSON.stringify(cfgData));
            if (cfgData.cotizador) {
              localStorage.setItem('eurorep_cotizador_config', JSON.stringify(cfgData.cotizador));
              if (typeof window.aplicarConfigCotizador === 'function') {
                window.aplicarConfigCotizador(cfgData.cotizador);
              }
              if (typeof window.cargarConfigCotizador === 'function') {
                window.cargarConfigCotizador();
              }
            }
          } else if (cfgId === 'roles' && cfgData) {
            localStorage.setItem('sapi_roles_config', JSON.stringify(cfgData));
            if (typeof window.cargarRolesDesdeStorage === 'function') window.cargarRolesDesdeStorage();
            if (window.currentSession && window.currentSession.viewMode && typeof window.applyRole === 'function') {
              window.applyRole(window.currentSession.viewMode);
            }
          } else if ((cfgId === 'kits_servicio' || cfgId === 'machotes_servicio') && cfgData) {
            if (typeof safeSetJSON === 'function') {
              safeSetJSON('sapi_kits_servicio', cfgData);
            } else {
              localStorage.setItem('sapi_kits_servicio', JSON.stringify(cfgData));
            }
            if (typeof window.filtrarKitsServicio === 'function') {
              window.filtrarKitsServicio();
            }
          } else if (cfgId === 'kits_servicio_sandbox' && cfgData) {
            if (typeof safeSetJSON === 'function') {
              safeSetJSON('sapi_kits_servicio_sandbox', cfgData);
            } else {
              localStorage.setItem('sapi_kits_servicio_sandbox', JSON.stringify(cfgData));
            }
            if (typeof window.filtrarKitsServicio === 'function') {
              window.filtrarKitsServicio();
            }
          }
        }
      }

      if (tableName === 'sapi_email_logs') {
        let logs = [];
        try {
          logs = (typeof safeGetJSON === 'function') ? safeGetJSON('sapi_email_logs', []) : JSON.parse(localStorage.getItem('sapi_email_logs') || '[]');
        } catch(e) { logs = []; }

        if (!isFallback && payload) {
          if (payload.eventType === 'DELETE' && payload.old) {
            logs = logs.filter(l => l.id !== payload.old.id);
          } else if (payload.eventType === 'INSERT' && payload.new) {
            const idx = logs.findIndex(l => l.id === payload.new.id);
            if (idx === -1) logs.unshift(payload.new);
            else logs[idx] = payload.new;
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const idx = logs.findIndex(l => l.id === payload.new.id);
            if (idx > -1) logs[idx] = payload.new;
            else logs.unshift(payload.new);
          }
        } else {
          logs = data || [];
        }

        logs.sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
        if (typeof safeSetJSON === 'function') {
          safeSetJSON('sapi_email_logs', logs);
        } else {
          localStorage.setItem('sapi_email_logs', JSON.stringify(logs));
        }

        if (typeof window.renderChatSoporteEmpresa === 'function') {
          const soporteView = document.getElementById('view-chat-soporte');
          if (soporteView && soporteView.classList.contains('active')) {
            window.renderChatSoporteEmpresa();
          }
        }
      }

      if (tableName === 'rentas') {
        let rentasArr = [];
        try {
          rentasArr = JSON.parse(localStorage.getItem('sapi_rentas') || '[]');
        } catch(e) { rentasArr = []; }

        if (!isFallback && payload) {
          if (payload.eventType === 'DELETE' && payload.old) {
            rentasArr = rentasArr.filter(r => r.id !== payload.old.id);
          } else if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
            const mapped = rowToRenta(payload.new);
            const idx = rentasArr.findIndex(r => r.id === mapped.id);
            if (idx >= 0) rentasArr[idx] = mapped;
            else rentasArr.unshift(mapped);
          }
        } else if (data) {
          rentasArr = data.map(rowToRenta);
        }
        localStorage.setItem('sapi_rentas', JSON.stringify(rentasArr));
        window.rentas = rentasArr;
        if (typeof window.renderRentas === 'function') {
          window.renderRentas();
        }
        if (typeof window.doRender === 'function') {
          window.doRender();
        }
      }

      if (tableName === 'servicios_preventivos') {
        let spArr = [];
        try {
          spArr = JSON.parse(localStorage.getItem('sapi_servicios_preventivos') || '[]');
        } catch(e) { spArr = []; }

        if (!isFallback && payload) {
          if (payload.eventType === 'DELETE' && payload.old) {
            spArr = spArr.filter(s => s.id !== payload.old.id);
          } else if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
            const mapped = rowToServicioPreventivo(payload.new);
            const idx = spArr.findIndex(s => s.id === mapped.id);
            if (idx >= 0) spArr[idx] = mapped;
            else spArr.unshift(mapped);
          }
        } else if (data) {
          spArr = data.map(rowToServicioPreventivo);
        }
        localStorage.setItem('sapi_servicios_preventivos', JSON.stringify(spArr));
        window.serviciosPreventivos = spArr;
        if (typeof window.renderServiciosPreventivos === 'function') {
          window.renderServiciosPreventivos();
        }
        if (typeof window.actualizarBadgesServiciosPreventivos === 'function') {
          window.actualizarBadgesServiciosPreventivos();
        }
      }

      if (tableName === 'servicios_no_preventivos') {
        let snpArr = [];
        try {
          snpArr = JSON.parse(localStorage.getItem('sapi_servicios_no_preventivos') || '[]');
        } catch(e) { snpArr = []; }

        if (!isFallback && payload) {
          if (payload.eventType === 'DELETE' && payload.old) {
            snpArr = snpArr.filter(s => s.id !== payload.old.id);
          } else if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
            const mapped = rowToServicioNoPreventivo(payload.new);
            const idx = snpArr.findIndex(s => s.id === mapped.id);
            if (idx >= 0) snpArr[idx] = mapped;
            else snpArr.unshift(mapped);
          }
        } else if (data) {
          snpArr = data.map(rowToServicioNoPreventivo);
        }
        localStorage.setItem('sapi_servicios_no_preventivos', JSON.stringify(snpArr));
        window.serviciosNoPreventivos = snpArr;
        if (typeof window.renderServiciosNoPreventivos === 'function') {
          window.renderServiciosNoPreventivos();
        }
      }
      
      if (window._realtimeUiDispatchTimer) {
        clearTimeout(window._realtimeUiDispatchTimer);
      }
      window._realtimeUiDispatchTimer = setTimeout(() => {
        window._realtimeUiDispatchTimer = null;
        window.dispatchEvent(new Event('supabase_datos_cargados'));
      }, 300);
    } catch (e) {
      console.error(`[Realtime] Error al procesar actualización de la tabla ${tableName}:`, e.message);
    }
  };

  try {
    // Si no hay sesión de usuario activa, no abrir canal en vivo para proteger conexiones de Supabase
    const sessionStr = localStorage.getItem('eurorep_session');
    if (!sessionStr) {
      return;
    }

    if (window.supabaseRealtimeChannel) {
      window.supabaseClient.removeChannel(window.supabaseRealtimeChannel);
    }
    window.supabaseRealtimeChannel = window.supabaseClient.channel('custom-all-channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, (payload) => handleUpdate('tickets', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ordenes' }, (payload) => handleUpdate('ordenes', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orden_bitacora' }, (payload) => handleUpdate('orden_bitacora', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orden_firmas' }, (payload) => handleUpdate('orden_firmas', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rentas' }, (payload) => handleUpdate('rentas', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'servicios_preventivos' }, (payload) => handleUpdate('servicios_preventivos', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'servicios_no_preventivos' }, (payload) => handleUpdate('servicios_no_preventivos', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'envios' }, (payload) => handleUpdate('envios', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendario_eventos' }, (payload) => handleUpdate('calendario_eventos', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ideas_fallas' }, (payload) => handleUpdate('ideas_fallas', payload))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'config' }, (payload) => handleUpdate('config', payload));
      
    window.supabaseRealtimeChannel.subscribe();
  } catch (err) {
    console.error('[Realtime] Excepción al suscribirse al canal en tiempo real:', err.message);
  }
}

window.setupRealtime = setupRealtime;

// ─── Arrancar cuando el DOM esté listo ───────────────────────────────────────
function arrancarSync() {
  // Limpiar cualquier elemento de prueba en la cola de sincronización para evitar fallos
  try {
    const queue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
    const filtered = queue.filter(item => {
      if (item && item.data) {
        const isTest = item.data.isTest || item.data.esPrueba || item.data.id === 'gasto_seed_1';
        if (isTest) return false;
      }
      // La telemetría nunca se encola: limpiar items rezagados de versiones anteriores
      if (item && item.table === 'sapi_telemetry') return false;
      return true;
    });
    if (filtered.length !== queue.length) {
      localStorage.setItem('sapi_sync_queue', JSON.stringify(filtered));
      console.log(`[Sync] Limpiados ${queue.length - filtered.length} elementos de la cola offline (pruebas + telemetría rezagada).`);
    }
  } catch (e) {
    console.warn('[Sync] Error al limpiar cola de pruebas:', e);
  }

  setTimeout(() => {
    migrarDatosASupabase();
    if (localStorage.getItem('eurorep_session')) {
      setupRealtime();
    }
    updateSyncStatusUI();
    processSyncQueue();
  }, 300);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', arrancarSync);
} else {
  arrancarSync();
}

// Convert base64 data URL to Blob for binary storage upload
window.base64ToBlob = async function(base64Data) {
  try {
    if (!base64Data || typeof base64Data !== 'string' || !base64Data.startsWith('data:') || base64Data.includes('mockevidence') || base64Data.length < 30) {
      console.warn('[Storage] Skipping conversion: invalid or mock base64 data URL.');
      return null;
    }
    const res = await fetch(base64Data);
    return await res.blob();
  } catch (err) {
    console.error('[Storage] Error converting base64 to blob:', err);
    return null;
  }
};

window.uploadBase64ToStorage = async function(base64Data, bucketName, filePath) {
  const sb = window.supabaseClient;
  if (!sb) {
    console.warn('[Storage] SupabaseClient not available.');
    return null;
  }

  // Sanitizar el filePath para evitar caracteres prohibidos en Supabase Storage
  let sanitizedPath = decodeURIComponent(filePath || ''); // Convertir %20 a espacios reales primero
  sanitizedPath = sanitizedPath.replace(/[^a-zA-Z0-9_\-\/\.]/g, '_'); // Reemplazar TODO lo que no sea seguro por _

  try {
    const blob = await window.base64ToBlob(base64Data);
    if (!blob) return null;

    // Upload blob to Supabase Storage bucket
    let { data, error } = await sb.storage.from(bucketName).upload(sanitizedPath, blob, {
      cacheControl: '3600',
      upsert: true
    });

    // Si falla por RLS en UPDATE o conflicto, reintentar con ruta única con timestamp
    if (error && (error.message?.includes('violates row-level security') || error.message?.includes('Duplicate') || error.statusCode === 400)) {
      const extMatch = sanitizedPath.match(/\.([a-zA-Z0-9]+)$/);
      const ext = extMatch ? `.${extMatch[1]}` : '';
      const uniquePath = sanitizedPath.replace(/\.[a-zA-Z0-9]+$/, '') + `_${Date.now()}` + ext;
      const retryRes = await sb.storage.from(bucketName).upload(uniquePath, blob, {
        cacheControl: '3600',
        upsert: false
      });
      if (!retryRes.error) {
        data = retryRes.data;
        sanitizedPath = uniquePath;
        error = null;
      }
    }

    if (error) {
      console.warn('[Storage] Error uploading to bucket:', error.message);
      return null;
    }

    // Get public URL
    const { data: { publicUrl } } = sb.storage.from(bucketName).getPublicUrl(sanitizedPath);
    return publicUrl;
  } catch (err) {
    console.error('[Storage] Exception during upload:', err);
    return null;
  }
};
window.verDetallesSincronizacion = function() {
  try {
    if (!document.getElementById('sapi-sync-spinner-style')) {
      const styleEl = document.createElement('style');
      styleEl.id = 'sapi-sync-spinner-style';
      styleEl.textContent = `
        @keyframes sapi-spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `;
      document.head.appendChild(styleEl);
    }

    const queue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
    const oldModal = document.getElementById('sapi-dynamic-sync-modal');
    if (oldModal) oldModal.remove();

    let isSyncing = false;

    const overlay = document.createElement('div');
    overlay.id = 'sapi-dynamic-sync-modal';
    overlay.style.position = 'fixed';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100vw';
    overlay.style.height = '100vh';
    overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.75)';
    overlay.style.backdropFilter = 'blur(5px)';
    overlay.style.zIndex = '9999999';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.padding = '1rem';
    
    overlay.onclick = function(e) {
      if (e.target === overlay) overlay.remove();
    };

    const modal = document.createElement('div');
    modal.style.backgroundColor = 'var(--bg-card, #ffffff)';
    modal.style.borderRadius = '16px';
    modal.style.width = '100%';
    modal.style.maxWidth = '550px';
    modal.style.boxShadow = '0 25px 50px -12px rgba(0, 0, 0, 0.5)';
    modal.style.border = '1px solid var(--border, #e5e7eb)';
    modal.style.display = 'flex';
    modal.style.flexDirection = 'column';
    modal.style.overflow = 'hidden';
    modal.style.color = 'var(--text-primary, #111827)';

    const header = document.createElement('div');
    header.style.padding = '1.25rem 1.5rem';
    header.style.borderBottom = '1px solid var(--border, #e5e7eb)';
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    
    const title = document.createElement('h2');
    title.textContent = queue.length === 0 ? 'Estado del Sistema' : 'Cambios Pendientes (' + queue.length + ')';
    title.style.margin = '0';
    title.style.fontSize = '1.25rem';
    title.style.fontWeight = '700';
    
    const closeBtn = document.createElement('button');
    closeBtn.textContent = '✕';
    closeBtn.style.background = 'transparent';
    closeBtn.style.border = 'none';
    closeBtn.style.fontSize = '1.2rem';
    closeBtn.style.cursor = 'pointer';
    closeBtn.style.color = 'var(--text-secondary, #6b7280)';
    closeBtn.onclick = () => {
      overlay.remove();
    };
    
    header.appendChild(title);
    header.appendChild(closeBtn);

    const body = document.createElement('div');
    body.style.padding = '1.5rem';
    body.style.maxHeight = '60vh';
    body.style.overflowY = 'auto';
    
    const renderBodyContent = (currentQueue) => {
      if (currentQueue.length === 0) {
        return `
          <div style="text-align:center; color:var(--text-muted, #6b7280); padding: 2rem 1rem;">
            <i data-lucide="check-circle" style="width:48px;height:48px;margin:0 auto 1rem auto;display:block;color:var(--green,#10b981);"></i>
            <p style="margin:0; font-size:1.05rem; font-weight:500;">Todos tus cambios locales están guardados.</p>
          </div>
        `;
      } else {
        let html = `
          <p style="margin:0 0 1rem 0; font-size:0.9rem; color:var(--text-secondary, #4b5563);">
            Los siguientes cambios se realizaron localmente y están esperando a subir:
          </p>
          <div style="display:flex; flex-direction:column; gap:0.75rem;">
        `;
        currentQueue.forEach((item, index) => {
          let desc = 'Sin descripción';
          if (item && item.data) {
            desc = item.data.folio || item.data.asunto || item.data.nombre || item.data.cliente || item.data.id || 'Registro en ' + item.table;
          }
          html += `
            <div style="border:1px solid var(--border, #e5e7eb); border-radius:10px; padding:1rem; background-color:var(--bg-hover, #f9fafb);">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
                <div style="display:flex; gap:0.5rem;">
                  <span style="font-size:0.7rem; font-weight:700; background:rgba(232,130,12,0.1); color:var(--accent,#e8820c); padding:0.2rem 0.5rem; border-radius:6px; border:1px solid rgba(232,130,12,0.2);">${item.table || 'DESCONOCIDO'}</span>
                  <span style="font-size:0.7rem; font-weight:700; background:#e5e7eb; color:#4b5563; padding:0.2rem 0.5rem; border-radius:6px;">${item.action || 'UPSERT'}</span>
                </div>
                <button class="sapi-del-queue-btn" data-index="${index}" style="background:transparent; border:none; color:var(--text-muted, #9ca3af); cursor:pointer; font-size:1rem; padding:0 0.2rem;" title="Eliminar este cambio pendiente">✕</button>
              </div>
              <div style="font-size:0.85rem; font-weight:600; word-break:break-word;">${desc}</div>
              ${item.lastError ? `
                <div style="font-size:0.72rem; color:#ef4444; margin-top:0.4rem; font-weight:600; background:rgba(239, 68, 68, 0.05); border:1px solid rgba(239, 68, 68, 0.12); padding:0.4rem 0.5rem; border-radius:6px; display:flex; gap:0.4rem; align-items:flex-start;">
                  <i data-lucide="alert-triangle" style="width:14px;height:14px;flex-shrink:0;margin-top:0.1rem;"></i>
                  <span>Error: ${item.lastError} ${item.lastErrorCode ? `(Código: ${item.lastErrorCode})` : ''}</span>
                </div>
              ` : ''}
            </div>
          `;
        });
        html += `</div>`;
        return html;
      }
    };

    // Agregar banner de estado de sincronización (Online/Offline)
    const isOffline = !navigator.onLine && !window.isConnectionVerifiedOnline;
    const lastSyncStr = localStorage.getItem('sapi_last_sync_timestamp') || window.lastSyncTimestamp;
    let lastSyncFormatted = 'Nunca';
    if (lastSyncStr) {
      try {
        const d = new Date(lastSyncStr);
        lastSyncFormatted = d.toLocaleString('es-MX', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
      } catch (e) {
        lastSyncFormatted = lastSyncStr;
      }
    }

    const statusBanner = document.createElement('div');
    statusBanner.style.marginBottom = '1.25rem';
    statusBanner.style.padding = '0.85rem 1rem';
    statusBanner.style.borderRadius = '10px';
    statusBanner.style.fontSize = '0.85rem';
    statusBanner.style.color = 'var(--text-secondary, #4b5563)';
    statusBanner.style.display = 'flex';
    statusBanner.style.gap = '0.5rem';
    statusBanner.style.alignItems = 'flex-start';

    if (isOffline) {
      statusBanner.style.backgroundColor = 'rgba(232, 130, 12, 0.05)';
      statusBanner.style.border = '1px solid rgba(232, 130, 12, 0.2)';
      statusBanner.innerHTML = `
        <i data-lucide="wifi-off" style="width:16px; height:16px; color:var(--accent,#e8820c); flex-shrink:0; margin-top:0.1rem;"></i>
        <div>
          <span style="font-weight:600; color:var(--text-primary,#111827);">Modo fuera de línea</span>
          <div style="margin-top:0.2rem;">Cuando está fuera de línea se podrá ver a qué hora fue la última vez que se sincronizó.</div>
          <div style="margin-top:0.4rem; font-size:0.78rem; font-weight:700; color:var(--accent,#e8820c);">Última sincronización: ${lastSyncFormatted}</div>
        </div>
      `;
    } else {
      statusBanner.style.backgroundColor = 'rgba(16, 185, 129, 0.05)';
      statusBanner.style.border = '1px solid rgba(16, 185, 129, 0.2)';
      statusBanner.innerHTML = `
        <i data-lucide="wifi" style="width:16px; height:16px; color:var(--green,#10b981); flex-shrink:0; margin-top:0.1rem;"></i>
        <div>
          <span style="font-weight:600; color:var(--text-primary,#111827);">Conectado a Supabase</span>
          <div style="margin-top:0.2rem;">El sistema se encuentra sincronizado en tiempo real.</div>
          <div style="margin-top:0.4rem; font-size:0.78rem; font-weight:700; color:var(--green,#10b981);">Última sincronización: ${lastSyncFormatted}</div>
        </div>
      `;
    }
    body.appendChild(statusBanner);

    const bodyContentContainer = document.createElement('div');
    bodyContentContainer.innerHTML = renderBodyContent(queue);
    body.appendChild(bodyContentContainer);
    
    const footer = document.createElement('div');
    footer.style.padding = '1rem 1.5rem';
    footer.style.borderTop = '1px solid var(--border, #e5e7eb)';
    footer.style.display = 'flex';
    footer.style.justifyContent = 'space-between';
    footer.style.alignItems = 'center';
    footer.style.gap = '0.75rem';
    footer.style.backgroundColor = 'var(--bg-body, #f3f4f6)';

    const footerLeft = document.createElement('div');
    footerLeft.style.display = 'flex';
    footerLeft.style.gap = '0.5rem';

    const footerRight = document.createElement('div');
    footerRight.style.display = 'flex';
    footerRight.style.gap = '0.75rem';
    
    const closeAction = document.createElement('button');
    closeAction.textContent = 'Cerrar';
    closeAction.className = 'btn-secondary';
    closeAction.onclick = () => {
      overlay.remove();
      if (isSyncing && window.mostrarNotificacion) {
        window.mostrarNotificacion('La sincronización continúa en segundo plano...', 'info');
      }
    };
    
    const syncAction = document.createElement('button');
    syncAction.textContent = 'Sincronizar Ahora';
    syncAction.className = 'btn-primary';

    const updateFooterButtons = (currentQueue) => {
      footerLeft.innerHTML = '';
      if (currentQueue && currentQueue.length > 0) {
        const forzarBtn = document.createElement('button');
        forzarBtn.innerHTML = '<span style="margin-right:4px;">⚡</span> Forzar Sincronización';
        forzarBtn.className = 'btn-secondary';
        forzarBtn.style.color = 'var(--accent, #e8820c)';
        forzarBtn.style.borderColor = 'rgba(232, 130, 12, 0.4)';
        forzarBtn.style.backgroundColor = 'rgba(232, 130, 12, 0.06)';
        forzarBtn.style.fontSize = '0.82rem';
        forzarBtn.style.fontWeight = '600';
        forzarBtn.style.padding = '0.45rem 0.85rem';
        forzarBtn.title = 'Reintentar y forzar la subida de todos los cambios pendientes';
        forzarBtn.onclick = async () => {
          overlay.remove();
          await window.forzarReintentoErroresSincronizacion();
        };
        footerLeft.appendChild(forzarBtn);
      }
    };

    updateFooterButtons(queue);

    const setupDeleteHandlers = () => {
      const delBtns = overlay.querySelectorAll('.sapi-del-queue-btn');
      delBtns.forEach(btn => {
        btn.onclick = function(e) {
          if (confirm('¿Seguro que deseas eliminar este cambio local? Se perderán los datos.')) {
            const idx = parseInt(this.getAttribute('data-index'), 10);
            let currentQueue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
            currentQueue.splice(idx, 1);
            localStorage.setItem('sapi_sync_queue', JSON.stringify(currentQueue));
            overlay.remove();
            window.verDetallesSincronizacion();
            if (window.updateSyncStatusUI) window.updateSyncStatusUI();
          }
        };
      });
    };

    syncAction.onclick = async () => {
      if (isSyncing) return;
      isSyncing = true;

      // Mantener controles de cierre SIEMPRE habilitados para permitir al usuario trabajar libremente
      closeBtn.disabled = false;
      closeBtn.style.opacity = '1';
      closeBtn.style.cursor = 'pointer';
      closeAction.disabled = false;
      closeAction.style.opacity = '1';
      closeAction.style.cursor = 'pointer';

      // Cambiar botón a estado de carga
      syncAction.disabled = true;
      syncAction.style.opacity = '0.85';
      syncAction.style.cursor = 'wait';
      syncAction.innerHTML = '<span style="display:inline-block;width:14px;height:14px;border:2px solid #ffffff;border-top-color:transparent;border-radius:50%;animation:sapi-spin 0.8s linear infinite;margin-right:8px;vertical-align:-2px;"></span> Sincronizando...';

      // Actualizar banner con indicador de carga
      statusBanner.style.backgroundColor = 'rgba(232, 130, 12, 0.08)';
      statusBanner.style.border = '1px solid rgba(232, 130, 12, 0.3)';
      statusBanner.innerHTML = `
        <span style="display:inline-block;width:18px;height:18px;border:2.5px solid var(--accent, #e8820c);border-top-color:transparent;border-radius:50%;animation:sapi-spin 0.8s linear infinite;flex-shrink:0;margin-top:0.15rem;"></span>
        <div>
          <span style="font-weight:700; color:var(--text-primary,#111827);">Sincronizando con Supabase...</span>
          <div id="sync-modal-progress-text" style="margin-top:0.2rem; font-size:0.82rem; color:var(--text-secondary,#4b5563);">Subiendo cambios locales, renovando caché y descargando datos frescos. Por favor, espera...</div>
        </div>
      `;

      try {
        if (typeof window.forzarSincronizacionManual === 'function') {
          await window.forzarSincronizacionManual();
        }

        // Obtener nueva hora de sincronización
        const newLastSyncStr = localStorage.getItem('sapi_last_sync_timestamp') || new Date().toISOString();
        let newLastSyncFormatted = newLastSyncStr;
        try {
          const d = new Date(newLastSyncStr);
          newLastSyncFormatted = d.toLocaleString('es-MX', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
          });
        } catch (e) {}

        // Actualizar banner a éxito
        statusBanner.style.backgroundColor = 'rgba(16, 185, 129, 0.08)';
        statusBanner.style.border = '1px solid rgba(16, 185, 129, 0.3)';
        statusBanner.innerHTML = `
          <i data-lucide="check-circle" style="width:18px; height:18px; color:var(--green,#10b981); flex-shrink:0; margin-top:0.1rem;"></i>
          <div>
            <span style="font-weight:700; color:var(--green,#10b981);">¡Sincronización y Caché Actualizadas!</span>
            <div style="margin-top:0.2rem; font-size:0.82rem;">Caché local renovada y datos 100% alineados con el servidor.</div>
            <div style="margin-top:0.4rem; font-size:0.78rem; font-weight:700; color:var(--green,#10b981);">Última sincronización: ${newLastSyncFormatted}</div>
          </div>
        `;

        const updatedQueue = JSON.parse(localStorage.getItem('sapi_sync_queue') || '[]');
        title.textContent = updatedQueue.length === 0 ? 'Estado del Sistema' : 'Cambios Pendientes (' + updatedQueue.length + ')';
        bodyContentContainer.innerHTML = renderBodyContent(updatedQueue);
        updateFooterButtons(updatedQueue);

        // Re-habilitar controles
        isSyncing = false;
        closeBtn.disabled = false;
        closeBtn.style.opacity = '1';
        closeBtn.style.cursor = 'pointer';
        closeAction.disabled = false;
        closeAction.style.opacity = '1';
        closeAction.style.cursor = 'pointer';

        syncAction.disabled = false;
        syncAction.style.opacity = '1';
        syncAction.style.cursor = 'pointer';
        syncAction.textContent = 'Sincronizar de nuevo';

        setupDeleteHandlers();
      } catch (err) {
        console.error('[Sync Modal] Error durante sincronización manual:', err);
        isSyncing = false;
        closeBtn.disabled = false;
        closeBtn.style.opacity = '1';
        closeBtn.style.cursor = 'pointer';
        closeAction.disabled = false;
        closeAction.style.opacity = '1';
        closeAction.style.cursor = 'pointer';

        syncAction.disabled = false;
        syncAction.style.opacity = '1';
        syncAction.style.cursor = 'pointer';
        syncAction.textContent = 'Reintentar Sincronización';

        statusBanner.style.backgroundColor = 'rgba(239, 68, 68, 0.08)';
        statusBanner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
        statusBanner.innerHTML = `
          <i data-lucide="alert-triangle" style="width:18px; height:18px; color:#ef4444; flex-shrink:0; margin-top:0.1rem;"></i>
          <div>
            <span style="font-weight:700; color:#ef4444;">Error al sincronizar</span>
            <div style="margin-top:0.2rem; font-size:0.82rem; color:#ef4444;">${err.message || 'No se pudo completar la sincronización. Verifica tu conexión a internet.'}</div>
          </div>
        `;
      } finally {
        if (window.lucide && typeof window.lucide.createIcons === 'function') {
          window.lucide.createIcons();
        }
      }
    };
    
    footerRight.appendChild(closeAction);
    footerRight.appendChild(syncAction);
    footer.appendChild(footerLeft);
    footer.appendChild(footerRight);

    modal.appendChild(header);
    modal.appendChild(body);
    modal.appendChild(footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    setupDeleteHandlers();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }

  } catch (err) {
    console.error('[Sync] Excepción:', err);
    alert('Error abriendo modal: ' + err.message);
  }
};
