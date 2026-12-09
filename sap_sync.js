/**
 * Módulo de Integración y Sincronización SAP Business One - Eurorep / SAPI
 * Versión empaquetada para navegador vanilla.
 * Carga las utilidades de catálogos SAP, validación y sincronización de cotizaciones/pedidos
 * y OCR/IA de PDFs directamente en el objeto global (window).
 */

(function(global) {
  'use strict';

  // Configuración de API SAP
  const API_CONFIG = {
    USE_SAP_BACKEND: true,
    BASE_URL: 'https://eurorep-api.onrender.com/api',
    // URL del backend local expuesto via Cloudflare Tunnel
    LOCAL_URL: typeof localStorage !== 'undefined' ? (localStorage.getItem('eurorep_local_api_url') || null) : null
  };

  // Helpers de acceso seguro
  function _getSb() {
    if (typeof global !== 'undefined' && global.supabaseClient) return global.supabaseClient;
    return null;
  }

  function _getConfigData() {
    if (typeof configData !== 'undefined' && configData) return configData;
    if (typeof global !== 'undefined' && global.configData) return global.configData;
    return {};
  }

  function _getClientesDb() {
    if (typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) return clientesDb;
    if (typeof global !== 'undefined' && Array.isArray(global.clientesDb)) return global.clientesDb;
    return [];
  }

  function _setClientesDb(val) {
    if (typeof clientesDb !== 'undefined') clientesDb = val;
    if (typeof global !== 'undefined') global.clientesDb = val;
  }

  function _getRefaccionesDb() {
    if (typeof refaccionesDb !== 'undefined' && Array.isArray(refaccionesDb)) return refaccionesDb;
    if (typeof global !== 'undefined' && Array.isArray(global.refaccionesDb)) return global.refaccionesDb;
    return [];
  }

  function _setRefaccionesDb(val) {
    if (typeof refaccionesDb !== 'undefined') refaccionesDb = val;
    if (typeof global !== 'undefined') global.refaccionesDb = val;
  }

  function _getTecnicosDb() {
    if (typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) return tecnicosDb;
    if (typeof global !== 'undefined' && Array.isArray(global.tecnicosDb)) return global.tecnicosDb;
    return [];
  }

  function _setTecnicosDb(val) {
    if (typeof tecnicosDb !== 'undefined') tecnicosDb = val;
    if (typeof global !== 'undefined') global.tecnicosDb = val;
  }

  function _getSitiosDb() {
    if (typeof sitiosDb !== 'undefined' && Array.isArray(sitiosDb)) return sitiosDb;
    if (typeof global !== 'undefined' && Array.isArray(global.sitiosDb)) return global.sitiosDb;
    return [];
  }

  function _setSitiosDb(val) {
    if (typeof sitiosDb !== 'undefined') sitiosDb = val;
    if (typeof global !== 'undefined') global.sitiosDb = val;
  }

  function _getMaquinariaDb() {
    if (typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb)) return maquinariaDb;
    if (typeof global !== 'undefined' && Array.isArray(global.maquinariaDb)) return global.maquinariaDb;
    return [];
  }

  function _setMaquinariaDb(val) {
    if (typeof maquinariaDb !== 'undefined') maquinariaDb = val;
    if (typeof global !== 'undefined') global.maquinariaDb = val;
  }

  function _getTickets() {
    if (typeof window !== 'undefined' && Array.isArray(window.tickets) && window.tickets.length > 0) return window.tickets;
    if (typeof tickets !== 'undefined' && Array.isArray(tickets)) return tickets;
    if (typeof global !== 'undefined' && Array.isArray(global.tickets)) return global.tickets;
    if (typeof window !== 'undefined' && Array.isArray(window.tickets)) return window.tickets;
    return [];
  }

  function _notify(msg, tipo = 'info') {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion(msg, tipo);
    } else if (typeof global !== 'undefined' && typeof global.mostrarNotificacion === 'function') {
      global.mostrarNotificacion(msg, tipo);
    } else {
      console.log(`[${tipo.toUpperCase()}] ${msg}`);
    }
  }

  // ==========================================
  // 1. CLIENTE Y COMUNICACIÓN SAP API
  // ==========================================

  async function fetchSapApi(endpoint, options = {}) {
    const localUrl = API_CONFIG.LOCAL_URL;
    if (localUrl) {
      try {
        const url = `${localUrl}${endpoint}`;
        let opt = { ...options };
        if (typeof AbortController !== 'undefined') {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 6000);
          opt.signal = controller.signal;
          const res = await fetch(url, opt);
          clearTimeout(timeoutId);
          if (res.ok) return res;
        } else {
          const res = await fetch(url, opt);
          if (res.ok) return res;
        }
      } catch (e) {
        console.warn(`Local SAP API failed for ${endpoint}:`, e.message);
      }
    }
    
    const url = `${API_CONFIG.BASE_URL}${endpoint}`;
    return fetch(url, options);
  }

  async function fetchClientesSAP() {
    if (!API_CONFIG.USE_SAP_BACKEND) return _getClientesDb();
    
    try {
      const cfg = _getConfigData();
      let path = `/clientes`;
      if (cfg && cfg.queryClientes) {
        path += `?queryCode=${encodeURIComponent(cfg.queryClientes)}`;
      }
      const response = await fetchSapApi(path);
      const sapData = await response.json();
      
      if (!response.ok || !Array.isArray(sapData)) {
        const errMsg = sapData?.error || sapData?.message || `Error del servidor: ${response.status}`;
        throw new Error(errMsg);
      }
      
      const map = (cfg.mappings && cfg.mappings.clientes) ? cfg.mappings.clientes : {
        id: 'CardCode', nombre: 'CardName', rfc: 'LicTradNum', email: 'E_Mail', grupoSinergia: 'U_OK_Grupo', saldoCuenta: 'Balance'
      };

      const clientesMapeados = sapData.map(bp => {
        const clienteObj = {
          id: bp[map.id] || '',
          createdAt: new Date().toISOString(),
          nombre: bp[map.nombre] || 'Sin Nombre',
          rfc: bp[map.rfc] || 'Genérico',
          ubicacion: '', 
          contacto: '', 
          telefono: '',
          email: bp[map.email] || '', 
          grupoSinergia: bp[map.grupoSinergia] || 'N/A', 
          saldoCuenta: parseFloat(bp.Balance) || parseFloat(bp[map.saldoCuenta]) || 0,
          saldoOrdenes: parseFloat(bp.OrdersBal) || 0,
          maquinas: [],
          supervisoresAsignados: [],
          tecnicosAsignados: []
        };

        if (map.customCols && map.customCols.length > 0) {
          clienteObj.customData = {};
          map.customCols.forEach(col => {
            clienteObj.customData[col.label] = bp[col.key] || '';
          });
        }

        return clienteObj;
      });
      
      return clientesMapeados;
    } catch (error) {
      console.error('Error conectando al puente SAP:', error);
      _notify(`⚠️ SAP: ${error.message}`, 'warning');
      return null;
    }
  }

  async function fetchRefaccionesSAP() {
    if (!API_CONFIG.USE_SAP_BACKEND) return _getRefaccionesDb();
    
    try {
      const cfg = _getConfigData();
      if (!cfg || !cfg.queryRefacciones) {
        return _getRefaccionesDb();
      }

      const MARCAS_FALLBACK = {
        'ETP': 'ESSER TWIN PIPES', 'BCR': 'BCR', 'PTZ': 'PUTZMEISTER', 'SCH': 'SCHWING',
        'CIF': 'CIFA', 'MTM': 'MTM', 'MCN': 'MCNELIUS', 'LON': 'LONDON', 'CAS': 'CASAGRANDE',
        'OTM': 'OTRAS MARCAS', 'CNF': 'CONFORMS', 'TFB': 'TEUFELBERGER', 'RBC': 'REBEL CRUSHER',
        'RBM': 'RUBBLE MASTER', 'FIO': 'FIORI', 'EVE': 'EVERDIGM', 'POR': 'PORTAFILL',
        'SIM': 'SIMEM', 'TUR': 'TURBOSOL', 'MBC': 'MB CUCHARAS', 'DOR': 'DORNER',
        'KNK': 'KINGKONG', 'HYU': 'HYUNDAI EVERDIGM', 'HER': 'HERRAMIENTA',
        'EBS': 'EBOSS', 'RCR': 'RUBBLE CRUSHER'
      };
      let marcaMap = { ...MARCAS_FALLBACK };
      try {
        const marcaRes = await fetchSapApi(`/sap/udo/OK_MARCA`);
        const marcaJson = await marcaRes.json();
        const udoItems = marcaJson.data || [];
        if (udoItems.length > 0) {
          udoItems.forEach(m => {
            const code = (m.Code || m.code || '').trim().toUpperCase();
            const name = m.Name || m.name || '';
            if (code && name) marcaMap[code] = name;
          });
          console.log(`✅ UDO @OK_MARCA cargado: ${udoItems.length} marcas`);
        }
      } catch(e) {
        console.warn('UDO no disponible, usando mapa de marcas de respaldo:', e.message);
      }

      const path = `/sap/queries/${encodeURIComponent(cfg.queryRefacciones)}/execute?_t=${Date.now()}`;
      const response = await fetchSapApi(path);
      const jsonRes = await response.json();
      const sapData = jsonRes.data || [];
      
      const map = (cfg.mappings && cfg.mappings.refacciones) ? cfg.mappings.refacciones : {
        id: 'ItemCode', nombre: 'ItemName', grupo: 'ItmsGrpNam', precio: 'Price', stock: 'OnHand', origen: 'Origen'
      };

      const refaccionesMapeadas = sapData.map(item => {
        const idInternoVal = item[map.id] || item.ItemCode || '';
        
        const marcaCodigo = (item.U_MARCA || item.MarcaCode || '').trim().toUpperCase();
        const marcaNombre = item.Name || marcaMap[marcaCodigo] || (marcaCodigo || 'N/A');

        let origenCalculado = item[map.origen] || item.Origen || '';
        if (!origenCalculado && idInternoVal) {
          origenCalculado = idInternoVal.toUpperCase().endsWith('N') ? 'Nacional' : 'Importado';
        }
        origenCalculado = origenCalculado || 'N/A';

        const refObj = {
          id: idInternoVal,
          codigo: idInternoVal,
          idInterno: idInternoVal,
          nombre: item[map.nombre] || item.ItemName || 'Sin Nombre',
          descripcion: item[map.nombre] || item.ItemName || 'Sin Nombre',
          marca: marcaNombre,
          marcaCodigo: marcaCodigo,
          grupo: item[map.grupo] || item.ItmsGrpNam || item.Grupo || '',
          ItmsGrpCod: item.ItmsGrpCod || item.GrupoCode || null,
          precio: item[map.precio] || item.Price || 0,
          moneda: item[map.moneda] || 'MXN',
          stock: item[map.stock] || item.OnHand || 0,
          origen: origenCalculado
        };

        if (map.customCols && map.customCols.length > 0) {
          refObj.customData = {};
          map.customCols.forEach(col => {
            refObj.customData[col.label] = item[col.key] || '';
          });
        }

        return refObj;
      });
      
      return refaccionesMapeadas;
    } catch (error) {
      console.error('Error conectando al puente SAP para refacciones:', error);
      return _getRefaccionesDb();
    }
  }

  async function fetchTecnicosSAP() {
    if (!API_CONFIG.USE_SAP_BACKEND) return _getTecnicosDb();
    
    try {
      const path = `/tecnicos?_t=${Date.now()}`;
      const response = await fetchSapApi(path);
      if (!response.ok) return _getTecnicosDb();
      const sapData = await response.json();
      
      const tecnicosMapeados = sapData.map(t => ({
        id: t.SlpCode || '',
        nombre: t.SlpName || 'Sin Nombre',
        memo: t.Memo || '',
        tipoUsuario: t.TipoUsuario || '',
        celular: t.Celular || ''
      }));
      return tecnicosMapeados;
    } catch (err) {
      console.error("Error fetchTecnicosSAP:", err);
      return _getTecnicosDb();
    }
  }

  async function fetchSitiosSAP() {
    if (!API_CONFIG.USE_SAP_BACKEND) return _getSitiosDb();
    const cfg = _getConfigData();
    if (!cfg || !cfg.querySitios) return _getSitiosDb();
    
    try {
      const queryCode = encodeURIComponent(cfg.querySitios);
      const path = `/sap/queries/${queryCode}/execute?_t=${Date.now()}`;
      const response = await fetchSapApi(path);
      if (!response.ok) return _getSitiosDb();
      const jsonRes = await response.json();
      const sapData = jsonRes.data || (Array.isArray(jsonRes) ? jsonRes : []);
      
      const map = (cfg.mappings && cfg.mappings.sitios) ? cfg.mappings.sitios : {
        id: 'Address', nombre: 'Street', cliente: 'BPCode', direccion: 'Block', cp: 'ZipCode', ciudad: 'City'
      };
      
      const sitiosMapeados = sapData.map(s => {
        const sitioObj = {
          id: s[map.id] || s.Address || s.AddressName || '',
          nombre: s[map.nombre] || s.AddressName || s.Street || s.Address || 'Sitio Sin Nombre',
          cliente: s[map.clienteId || map.cliente] || s.BPCode || s.CardCode || s.Cliente || s.CardName || '',
          direccion: s[map.direccion] || s.Block || s.Street || '',
          cp: s[map.cp] || s.ZipCode || '',
          ciudad: s[map.ciudad] || s.City || ''
        };
        if (map.customCols && map.customCols.length > 0) {
          sitioObj.customData = {};
          map.customCols.forEach(col => {
            sitioObj.customData[col.label] = s[col.key] || '';
          });
        }
        return sitioObj;
      });
      return sitiosMapeados;
    } catch (err) {
      console.error("Error fetchSitiosSAP:", err);
      return _getSitiosDb();
    }
  }

  async function fetchMaquinariaSAP() {
    if (!API_CONFIG.USE_SAP_BACKEND) return _getMaquinariaDb();
    const cfg = _getConfigData();
    if (!cfg || !cfg.queryMaquinaria) return _getMaquinariaDb();
    
    try {
      const queryCode = encodeURIComponent(cfg.queryMaquinaria);
      const path = `/sap/queries/${queryCode}/execute?_t=${Date.now()}`;
      const response = await fetchSapApi(path);
      if (!response.ok) return _getMaquinariaDb();
      const jsonRes = await response.json();
      const sapData = jsonRes.data || (Array.isArray(jsonRes) ? jsonRes : []);
      
      const map = (cfg.mappings && cfg.mappings.maquinaria) ? cfg.mappings.maquinaria : {
        id: 'ManufacturerSerialNum', itemcode: 'ItemCode', desc: 'ItemDescription', cliente: 'CustomerCode'
      };
      
      const maquinariaMapeada = sapData.map(m => {
        const maqObj = {
          serie: m[map.id] || '',
          marca: '',
          modelo: m[map.itemcode] || '',
          anio: '',
          cliente: m[map.cliente] || '',
          idInterno: m[map.itemcode] || '',
          descripcion: m[map.desc] || ''
        };
        if (map.customCols && map.customCols.length > 0) {
          maqObj.customData = {};
          map.customCols.forEach(col => {
            maqObj.customData[col.label] = m[col.key] || '';
          });
        }
        return maqObj;
      });
      return maquinariaMapeada;
    } catch (err) {
      console.error("Error fetchMaquinariaSAP:", err);
      return _getMaquinariaDb();
    }
  }

  // ==========================================
  // 2. SINCRONIZACIÓN DE CATÁLOGOS SAP
  // ==========================================

  let hasSyncedSAPThisSession = false;
  let isSincronizandoSAP = false;
  const _syncingModules = {};

  async function forzarSincronizacionSAP() {
    if (isSincronizandoSAP) return;
    
    const icons = typeof document !== 'undefined' ? document.querySelectorAll('.icon-sync-sap') : [];
    icons.forEach(i => i.classList.add('rotating'));
    isSincronizandoSAP = true;
    
    try {
      const currentCli = _getClientesDb();
      const newDataCli = await fetchClientesSAP();
      if (newDataCli) {
        newDataCli.forEach(newCli => {
          const oldCli = currentCli.find(c => c.nombre === newCli.nombre || c.id === newCli.id);
          if (oldCli) {
            if (oldCli.maquinas) newCli.maquinas = oldCli.maquinas;
            if (oldCli.sitios) newCli.sitios = oldCli.sitios;
            if (oldCli.contactos) newCli.contactos = oldCli.contactos;
            if (oldCli.logo) newCli.logo = oldCli.logo;
          }
        });
        currentCli.forEach(oldCli => {
          if (!newDataCli.some(nc => nc.nombre === oldCli.nombre || nc.id === oldCli.id)) {
            newDataCli.push(oldCli);
          }
        });
        _setClientesDb(newDataCli);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('sapi_clientes_db', JSON.stringify(newDataCli));
        }
        if (typeof global !== 'undefined' && global.pushToSupabase) {
          for (const c of newDataCli) global.pushToSupabase('clientes', c);
        }
        hasSyncedSAPThisSession = true;
      } else {
        _notify('⚠️ Fallo al sincronizar clientes con SAP.', 'error');
      }

      const newDataRef = await fetchRefaccionesSAP();
      if (newDataRef && newDataRef.length > 0) {
        _setRefaccionesDb(newDataRef);
        if (typeof global !== 'undefined' && typeof global.saveRefaccionesLocal === 'function') {
          await global.saveRefaccionesLocal(newDataRef);
        }
        if (typeof global !== 'undefined' && global.pushToSupabase) {
          for (const r of newDataRef) {
            if (r.id) global.pushToSupabase('refacciones', r);
          }
        }
      }
      
      const newDataTec = await fetchTecnicosSAP();
      if (newDataTec && newDataTec.length > 0) {
        _setTecnicosDb(newDataTec);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('sapi_tecnicos_db', JSON.stringify(newDataTec));
        }
      }
      
      const newDataSitios = await fetchSitiosSAP();
      if (newDataSitios && newDataSitios.length > 0) {
        _setSitiosDb(newDataSitios);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('sapi_sitios_db', JSON.stringify(newDataSitios));
        }
        if (typeof global !== 'undefined' && global.pushToSupabase) {
          for (const s of newDataSitios) if (s.id) global.pushToSupabase('sitios', s);
        }
      }
      
      const newDataMaquinaria = await fetchMaquinariaSAP();
      if (newDataMaquinaria && newDataMaquinaria.length > 0) {
        _setMaquinariaDb(newDataMaquinaria);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('sapi_maquinaria_db', JSON.stringify(newDataMaquinaria));
        }
        if (typeof global !== 'undefined' && global.pushToSupabase) {
          for (const m of newDataMaquinaria) if (m.id) global.pushToSupabase('maquinaria', m);
        }
      }
      
      _notify('✅ Catálogos sincronizados con SAP y guardados en la nube.', 'success');
    } catch (error) {
      console.error("Error SAP:", error);
      _notify('⚠️ Error al conectar con SAP B1. Usando caché de Supabase.', 'error');
    } finally {
      isSincronizandoSAP = false;
      icons.forEach(i => i.classList.remove('rotating'));
      if (typeof renderClientes === 'function') renderClientes();
      else if (typeof global !== 'undefined' && typeof global.renderClientes === 'function') global.renderClientes();
      if (typeof global !== 'undefined' && typeof global.renderRefacciones === 'function') global.renderRefacciones();
      else if (typeof renderRefacciones === 'function') renderRefacciones();
      if (typeof renderTecnicos === 'function') renderTecnicos();
      else if (typeof global !== 'undefined' && typeof global.renderTecnicos === 'function') global.renderTecnicos();
      if (typeof renderSitios === 'function') renderSitios();
      else if (typeof global !== 'undefined' && typeof global.renderSitios === 'function') global.renderSitios();
      if (typeof renderMaquinaria === 'function') renderMaquinaria();
      else if (typeof global !== 'undefined' && typeof global.renderMaquinaria === 'function') global.renderMaquinaria();
      if (typeof renderUsuariosList === 'function') renderUsuariosList();
      else if (typeof global !== 'undefined' && typeof global.renderUsuariosList === 'function') global.renderUsuariosList();
    }
  }

  async function sincronizarModuloSAP(modulo, btnEl) {
    if (_syncingModules[modulo]) return;
    _syncingModules[modulo] = true;
    const origHTML = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.innerHTML = '<i data-lucide="loader" class="btn-icon rotating"></i> Sincronizando SAP...';
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    const localUrl = API_CONFIG.LOCAL_URL;
    if (localUrl) {
      try {
        _notify(`⏳ Conectando a SAP vía servidor local...`, 'info');
        const resp = await fetch(`${localUrl}/sync-all?modulo=${modulo}`, { signal: AbortSignal.timeout(90000) });
        if (resp.ok) {
          const result = await resp.json();
          if (typeof global !== 'undefined' && global.cargarDatosDeSupabase) {
            await global.cargarDatosDeSupabase();
          }
          const total = result[modulo] || 0;
          _notify(`✅ ${modulo.charAt(0).toUpperCase() + modulo.slice(1)}: ${total} registros actualizados desde SAP.`, 'success');
          _syncingModules[modulo] = false;
          if (btnEl) { btnEl.innerHTML = origHTML; if (typeof lucide !== 'undefined') lucide.createIcons(); }
          return;
        }
      } catch (localErr) {
        console.warn('Backend local no disponible, usando método directo:', localErr.message);
      }
    }

    try {
      if (modulo === 'clientes') {
        const currentCli = _getClientesDb();
        const data = await fetchClientesSAP();
        if (data && data.length > 0) {
          data.forEach(nc => {
            const old = currentCli.find(c => c.id === nc.id || c.nombre === nc.nombre);
            if (old) { if (old.maquinas) nc.maquinas = old.maquinas; if (old.logo) nc.logo = old.logo; }
          });
          currentCli.forEach(old => { if (!data.some(nc => nc.id === old.id || nc.nombre === old.nombre)) data.push(old); });
          _setClientesDb(data);
          if (typeof localStorage !== 'undefined') localStorage.setItem('sapi_clientes_db', JSON.stringify(data));
          if (typeof global !== 'undefined' && global.pushToSupabase) for (const c of data) global.pushToSupabase('clientes', c);
          if (typeof renderClientes === 'function') renderClientes();
          else if (typeof global !== 'undefined' && typeof global.renderClientes === 'function') global.renderClientes();
          _notify(`✅ Clientes actualizados (${data.length} registros) y guardados en la nube.`, 'success');
        }
      } else if (modulo === 'refacciones') {
        const data = await fetchRefaccionesSAP();
        if (data && data.length > 0) {
          _setRefaccionesDb(data);
          if (typeof global !== 'undefined' && typeof global.saveRefaccionesLocal === 'function') {
            await global.saveRefaccionesLocal(data);
          }
          if (typeof global !== 'undefined' && global.pushToSupabase) for (const r of data) if (r.id) global.pushToSupabase('refacciones', r);
          if (typeof global !== 'undefined' && typeof global.renderRefacciones === 'function') global.renderRefacciones();
          else if (typeof renderRefacciones === 'function') renderRefacciones();
          _notify(`✅ Refacciones actualizadas (${data.length} registros) y guardadas en la nube.`, 'success');
        }
      } else if (modulo === 'maquinaria') {
        const data = await fetchMaquinariaSAP();
        if (data && data.length > 0) {
          _setMaquinariaDb(data);
          if (typeof localStorage !== 'undefined') localStorage.setItem('sapi_maquinaria_db', JSON.stringify(data));
          if (typeof global !== 'undefined' && global.pushToSupabase) for (const m of data) if (m.id) global.pushToSupabase('maquinaria', m);
          if (typeof renderMaquinaria === 'function') renderMaquinaria();
          else if (typeof global !== 'undefined' && typeof global.renderMaquinaria === 'function') global.renderMaquinaria();
          _notify(`✅ Maquinaria actualizada (${data.length} registros) y guardada en la nube.`, 'success');
        }
      } else if (modulo === 'sitios') {
        const data = await fetchSitiosSAP();
        if (data && data.length > 0) {
          _setSitiosDb(data);
          if (typeof localStorage !== 'undefined') localStorage.setItem('sapi_sitios_db', JSON.stringify(data));
          if (typeof global !== 'undefined' && global.pushToSupabase) for (const s of data) if (s.id) global.pushToSupabase('sitios', s);
          if (typeof renderSitios === 'function') renderSitios();
          else if (typeof global !== 'undefined' && typeof global.renderSitios === 'function') global.renderSitios();
          _notify(`✅ Sitios actualizados (${data.length} registros) y guardados en la nube.`, 'success');
        }
      } else if (modulo === 'tecnicos') {
        const data = await fetchTecnicosSAP();
        if (data && data.length > 0) {
          _setTecnicosDb(data);
          if (typeof localStorage !== 'undefined') localStorage.setItem('sapi_tecnicos_db', JSON.stringify(data));
          if (typeof renderUsuariosList === 'function') renderUsuariosList();
          else if (typeof global !== 'undefined' && typeof global.renderUsuariosList === 'function') global.renderUsuariosList();
          _notify(`✅ Técnicos actualizados (${data.length} registros).`, 'success');
        }
      }
    } catch (err) {
      _notify(`⚠️ No se pudo actualizar ${modulo} desde SAP. Usando caché de Supabase.`, 'error');
    } finally {
      _syncingModules[modulo] = false;
      if (btnEl) { btnEl.innerHTML = origHTML; if (typeof lucide !== 'undefined') lucide.createIcons(); }
    }
  }

  async function sincronizarUnCliente() {
    const clientName = (typeof currentViewClientName !== 'undefined' && currentViewClientName)
      ? currentViewClientName
      : (typeof global !== 'undefined' ? global.currentViewClientName : '');

    if (!clientName) return;
    const icon = typeof document !== 'undefined' ? document.getElementById('icon-sync-single') : null;
    if (icon) icon.classList.add('rotating');
    
    try {
      const newData = await fetchClientesSAP();
      if (newData && newData.length > 0) {
        _setClientesDb(newData);
        if (typeof localStorage !== 'undefined') localStorage.setItem('sapi_clientes_db', JSON.stringify(newData));
        _notify('Datos del cliente actualizados desde SAP.', 'success');
        if (typeof verDetalleCliente === 'function') verDetalleCliente(clientName);
        else if (typeof global !== 'undefined' && typeof global.verDetalleCliente === 'function') global.verDetalleCliente(clientName);
        if (typeof renderClientes === 'function') renderClientes();
        else if (typeof global !== 'undefined' && typeof global.renderClientes === 'function') global.renderClientes();
      }
    } catch (error) {
      console.error("Error SAP single:", error);
      _notify('Error al actualizar desde SAP B1.', 'error');
    } finally {
      if (icon) icon.classList.remove('rotating');
    }
  }

  // Sincronización en GitHub Actions / Serverless
  async function sincronizarConGitHub(modulo = 'all', btnEl = null) {
    if (typeof window !== 'undefined' && window._sapSyncRunning) {
      if (typeof _notify === 'function') _notify('⏳ Ya hay una sincronización en curso. Por favor espera un momento.', 'info');
      return;
    }
    if (typeof window !== 'undefined') window._sapSyncRunning = true;

    const origHTML = btnEl ? btnEl.innerHTML : '';
    const finishSync = () => {
      if (typeof window !== 'undefined') window._sapSyncRunning = false;
      if (btnEl) {
        btnEl.innerHTML = origHTML;
        btnEl.disabled = false;
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }
    };

    if (btnEl) { 
      btnEl.innerHTML = '<i data-lucide="loader" class="btn-icon rotating"></i> Conectando SAP...'; 
      btnEl.disabled = true;
      if (typeof lucide !== 'undefined') lucide.createIcons(); 
    }

    // 1. INTENTO DE SINCRONIZACIÓN DIRECTA Y ULTRA-RÁPIDA VÍA RENDER (3 a 5 seg)
    try {
      const backendUrl = API_CONFIG.BASE_URL; // 'https://eurorep-api.onrender.com/api'
      if (backendUrl && (modulo === 'refacciones' || modulo === 'clientes' || modulo === 'sitios' || modulo === 'cotizaciones' || modulo === 'pedidos' || modulo === 'all')) {
        if (btnEl) {
          btnEl.innerHTML = '<i data-lucide="loader" class="btn-icon rotating"></i> SAP en vivo...';
          if (typeof lucide !== 'undefined') lucide.createIcons();
        }
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 20000);
        const fastResp = await fetch(`${backendUrl}/sync-all?modulo=${encodeURIComponent(modulo)}`, {
          method: 'GET',
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (fastResp.ok) {
          const fastData = await fastResp.json();
          if (fastData && fastData.ok && !fastData[`${modulo}_error`]) {
            const duracion = fastData.duracion_ms ? `${(fastData.duracion_ms / 1000).toFixed(1)}s` : '';
            const cantidad = fastData[modulo] ? ` (${fastData[modulo]} registros)` : '';
            if (typeof _notify === 'function') _notify(`✅ Sincronización SAP en vivo completada${duracion ? ` en ${duracion}` : ''}${cantidad}.`, 'success');

            if (typeof window !== 'undefined' && window.cargarDatosDeSupabase) {
              await window.cargarDatosDeSupabase();
            }
            if (modulo === 'refacciones' && typeof window !== 'undefined' && typeof window.descargarRefaccionesSupabase === 'function') {
              const data = await window.descargarRefaccionesSupabase();
              if (data && data.length > 0 && typeof window.renderRefacciones === 'function') {
                window.renderRefacciones();
              }
            }
            if ((modulo === 'cotizaciones' || modulo === 'all') && typeof window !== 'undefined' && window.validarCotizacionConSAP) {
              window.validarCotizacionConSAP(true);
              const activeInlineStatusEl = document.querySelector('[id^="quick-sap-validation-status-"]');
              if (activeInlineStatusEl) {
                const activeInlineTransitionId = activeInlineStatusEl.id.replace('quick-sap-validation-status-', '');
                window.validarCotizacionConSAP(false, activeInlineTransitionId);
              }
            }
            if ((modulo === 'pedidos' || modulo === 'all') && typeof window !== 'undefined') {
              if (window.poblarPedidosDropdown) {
                window.poblarPedidosDropdown(true, null, document.getElementById('t-pedido-sap')?.value || '');
              }
              if (window.validarPedidoConSAP) {
                window.validarPedidoConSAP(true);
                const activeQuickPedEl = document.querySelector('[id^="quick-ped-sap-"]');
                if (activeQuickPedEl) {
                  const activeQuickTicketId = activeQuickPedEl.id.replace('quick-ped-sap-', '');
                  window.validarPedidoConSAP(false, activeQuickTicketId);
                }
              }
            }
            finishSync();
            return;
          }
        }
      }
    } catch (directErr) {
      console.warn('[Sync] Backend directo no disponible o con timeout, recurriendo a GitHub Actions:', directErr.message);
    }

    try {
      const headers = {
        'Content-Type': 'application/json',
        'X-Sapi-Client-Token': 'SapiSecuredClientToken'
      };
      
      const sb = _getSb();
      if (sb && sb.auth) {
        const { data: { session } } = await sb.auth.getSession();
        if (session) {
          headers['Authorization'] = `Bearer ${session.access_token}`;
        }
      }

      const triggerTime = new Date().getTime();

      const resp = await fetch('/api/trigger-sync', {
        method: 'POST',
        headers,
        body: JSON.stringify({ modulo })
      });

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || `Error ${resp.status}`);
      }

      _notify(`⏳ Sincronización iniciada en SAP. Procesando datos...`, 'info');
      if (btnEl) {
        btnEl.innerHTML = '<i data-lucide="loader" class="btn-icon rotating"></i> Procesando SAP...';
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }

      let targetRunId = null;
      let attempts = 0;
      const maxAttempts = 40;

      const pollStatus = setInterval(async () => {
        attempts++;
        if (attempts > maxAttempts) {
          clearInterval(pollStatus);
          _notify('⚠️ Tiempo de espera agotado. Verifica la actualización en unos minutos.', 'warning');
          finishSync();
          return;
        }

        try {
          const statusResp = await fetch('/api/sync-status', {
            method: 'POST',
            headers
          });

          if (statusResp.ok) {
            const run = await statusResp.json();
            const runCreatedTime = new Date(run.created_at).getTime();

            if (!targetRunId) {
              if (run.status !== 'completed' || (runCreatedTime > triggerTime - 120000)) {
                targetRunId = run.id;
                console.log(`[Sync] Detectado workflow run activo: ID ${targetRunId}, Estado: ${run.status}`);
              }
            }

            if (targetRunId && run.id === targetRunId) {
              if (btnEl) {
                btnEl.innerHTML = `<i data-lucide="loader" class="btn-icon rotating"></i> SAP: ${run.status === 'in_progress' ? 'Procesando' : run.status}...`;
                if (typeof lucide !== 'undefined') lucide.createIcons();
              }

              if (run.status === 'completed') {
                clearInterval(pollStatus);
                if (run.conclusion === 'success') {
                  _notify('⏳ Recargando base de datos...', 'info');
                  if (typeof global !== 'undefined' && global.cargarDatosDeSupabase) {
                    await global.cargarDatosDeSupabase();
                  }
                  if (modulo === 'refacciones' && typeof window !== 'undefined' && typeof window.descargarRefaccionesSupabase === 'function') {
                    const data = await window.descargarRefaccionesSupabase();
                    if (data && data.length > 0 && typeof window.renderRefacciones === 'function') {
                      window.renderRefacciones();
                    }
                  }
                  _notify('✅ Sincronización SAP finalizada con éxito.', 'success');
                  if (typeof global !== 'undefined' && global.validarCotizacionConSAP) {
                    global.validarCotizacionConSAP(true);
                    const activeInlineStatusEl = document.querySelector('[id^="quick-sap-validation-status-"]');
                    if (activeInlineStatusEl) {
                      const activeInlineTransitionId = activeInlineStatusEl.id.replace('quick-sap-validation-status-', '');
                      global.validarCotizacionConSAP(false, activeInlineTransitionId);
                    }
                  }
                  if (typeof global !== 'undefined' && global.poblarPedidosDropdown) {
                    global.poblarPedidosDropdown(true, null, document.getElementById('t-pedido-sap')?.value || '');
                    const activeQuickPedEl = document.querySelector('[id^="quick-ped-sap-"]');
                    if (activeQuickPedEl) {
                      const activeQuickTicketId = activeQuickPedEl.id.replace('quick-ped-sap-', '');
                      global.poblarPedidosDropdown(false, activeQuickTicketId, activeQuickPedEl.value || '');
                    }
                  }
                  if (typeof global !== 'undefined' && global.validarPedidoConSAP) {
                    global.validarPedidoConSAP(true);
                    const activeQuickPedEl = document.querySelector('[id^="quick-ped-sap-"]');
                    if (activeQuickPedEl) {
                      const activeQuickTicketId = activeQuickPedEl.id.replace('quick-ped-sap-', '');
                      global.validarPedidoConSAP(false, activeQuickTicketId);
                    }
                  }
                } else {
                  _notify(`❌ Sincronización SAP fallida: ${run.conclusion || 'desconocido'}`, 'error');
                }
                finishSync();
              }
            }
          }
        } catch (err) {
          console.warn('Error sondeando estado de sync:', err);
        }
      }, 5000);

      function finishSync() {
        if (typeof window !== 'undefined') window._sapSyncRunning = false;
        if (btnEl) {
          btnEl.innerHTML = origHTML;
          btnEl.disabled = false;
          if (typeof lucide !== 'undefined') lucide.createIcons();
        }
      }

    } catch(e) {
      if (typeof window !== 'undefined') window._sapSyncRunning = false;
      if (modulo === 'refacciones' && typeof window !== 'undefined' && typeof window.descargarRefaccionesSupabase === 'function') {
        _notify('Recargando catálogo directamente desde Supabase...', 'info');
        try {
          const data = await window.descargarRefaccionesSupabase();
          if (data && data.length > 0) {
            _notify(`✅ Catálogo actualizado desde Supabase (${data.length} refacciones).`, 'success');
            if (typeof window.renderRefacciones === 'function') window.renderRefacciones();
            if (btnEl) {
              btnEl.innerHTML = origHTML;
              btnEl.disabled = false;
              if (typeof lucide !== 'undefined') lucide.createIcons();
            }
            return;
          }
        } catch (subErr) {
          console.warn('[sincronizarConGitHub] Falló recarga directa de refacciones:', subErr);
        }
      }
      _notify(`❌ Error al disparar sync: ${e.message}`, 'error');
      if (btnEl) {
        btnEl.innerHTML = origHTML;
        btnEl.disabled = false;
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }
    }
  }

  // ==========================================
  // SINCRONIZACIÓN INCREMENTAL SAP (DELTA SYNC)
  // ==========================================
  let _deltaSyncIntervalId = null;

  async function ejecutarDeltaSyncSAP(btnElOrOptions = null) {
    if (typeof window !== 'undefined' && window._sapDeltaSyncRunning) {
      if (typeof _notify === 'function') _notify('⏳ Sincronización Delta SAP ya en curso...', 'info');
      return { ok: false, error: 'already_running' };
    }

    let btnEl = null;
    let silent = false;
    let modulos = 'all';
    let sinceParam = null;

    if (btnElOrOptions) {
      if ((typeof Element !== 'undefined' && btnElOrOptions instanceof Element) || (typeof HTMLElement !== 'undefined' && btnElOrOptions instanceof HTMLElement) || (btnElOrOptions && btnElOrOptions.tagName)) {
        btnEl = btnElOrOptions;
      } else if (typeof btnElOrOptions === 'object') {
        btnEl = btnElOrOptions.btnEl || null;
        silent = Boolean(btnElOrOptions.silent);
        modulos = btnElOrOptions.modulos || 'all';
        sinceParam = btnElOrOptions.since || null;
      }
    }

    // Comprobar selectores en DOM si no se pasaron como opciones
    if (!sinceParam && typeof document !== 'undefined') {
      const windowEl = document.getElementById('cfg-sap-delta-window');
      if (windowEl && windowEl.value) {
        const val = Number(windowEl.value);
        if (val > 0) {
          sinceParam = new Date(Date.now() - val * 60 * 60 * 1000).toISOString();
        } else if (val === -1 && typeof localStorage !== 'undefined') {
          sinceParam = localStorage.getItem('sapi_last_sap_delta_sync') || null;
        }
      }
    }

    if (modulos === 'all' && typeof document !== 'undefined') {
      const modEl = document.getElementById('cfg-sap-delta-modulos');
      if (modEl && modEl.value) {
        modulos = modEl.value;
      }
    }

    if (typeof window !== 'undefined') window._sapDeltaSyncRunning = true;

    const origHTML = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.innerHTML = '<i data-lucide="loader" class="btn-icon rotating"></i> Delta SAP...';
      btnEl.disabled = true;
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    try {
      let sinceIso = sinceParam;
      if (!sinceIso) {
        const lastSync = typeof localStorage !== 'undefined' ? localStorage.getItem('sapi_last_sap_delta_sync') : null;
        if (lastSync) {
          sinceIso = lastSync;
        } else {
          sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        }
      }

      const queryParams = new URLSearchParams({
        since: sinceIso,
        modulos: modulos
      });

      const endpoint = `/sap/delta-sync?${queryParams.toString()}`;
      let response = null;

      try {
        response = await fetchSapApi(endpoint);
      } catch (errApi) {
        try {
          response = await fetch(`/api${endpoint}`);
        } catch (errRel) {
          throw new Error(`No se pudo conectar con el servidor SAP: ${errApi.message}`);
        }
      }

      if (!response || !response.ok) {
        const errJson = response ? await response.json().catch(() => ({})) : {};
        throw new Error(errJson.error || errJson.message || `Error HTTP ${response ? response.status : 'desconocido'}`);
      }

      const resultado = await response.json();
      if (!resultado || !resultado.ok) {
        throw new Error(resultado?.error || 'Respuesta inválida del servidor SAP');
      }

      const nowIso = new Date().toISOString();
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('sapi_last_sap_delta_sync', nowIso);
      }

      // 1. Cotizaciones
      const cots = resultado.items?.cotizaciones || [];
      if (cots.length > 0) {
        let cotsCache = (typeof global !== 'undefined' && Array.isArray(global._cacheCotizacionesSap)) ? global._cacheCotizacionesSap : _cacheCotizacionesSap;
        if (!Array.isArray(cotsCache)) cotsCache = [];
        cots.forEach(c => {
          const idx = cotsCache.findIndex(x => String(x.numero_cotizacion) === String(c.numero_cotizacion));
          if (idx >= 0) {
            cotsCache[idx] = { ...cotsCache[idx], ...c };
          } else {
            cotsCache.unshift(c);
          }
        });
        _cacheCotizacionesSap = cotsCache;
        if (typeof global !== 'undefined') {
          global._cacheCotizacionesSap = cotsCache;
          if (typeof global.saveCatalogOffline === 'function') {
            await global.saveCatalogOffline('eurorep_cotizaciones_sap', cotsCache);
          }
        }
      }

      // 2. Pedidos
      const peds = resultado.items?.pedidos || [];
      if (peds.length > 0) {
        let pedsCache = (typeof global !== 'undefined' && Array.isArray(global._cachePedidosSap)) ? global._cachePedidosSap : _cachePedidosSap;
        if (!Array.isArray(pedsCache)) pedsCache = [];
        peds.forEach(p => {
          const idx = pedsCache.findIndex(x => String(x.numero_pedido) === String(p.numero_pedido));
          if (idx >= 0) {
            pedsCache[idx] = { ...pedsCache[idx], ...p };
          } else {
            pedsCache.unshift(p);
          }
        });
        _cachePedidosSap = pedsCache;
        if (typeof global !== 'undefined') {
          global._cachePedidosSap = pedsCache;
          if (typeof global.saveCatalogOffline === 'function') {
            await global.saveCatalogOffline('eurorep_pedidos_sap', pedsCache);
          }
        }
      }

      // 3. Refacciones
      const refs = resultado.items?.refacciones || [];
      if (refs.length > 0) {
        let refsDb = _getRefaccionesDb();
        if (Array.isArray(refsDb)) {
          refs.forEach(r => {
            const idx = refsDb.findIndex(x => String(x.id || x.codigo) === String(r.id || r.codigo));
            if (idx >= 0) {
              refsDb[idx] = { ...refsDb[idx], ...r };
            } else {
              refsDb.unshift(r);
            }
          });
          _setRefaccionesDb(refsDb);
          if (typeof global !== 'undefined' && typeof global.saveCatalogOffline === 'function') {
            await global.saveCatalogOffline('eurorep_refacciones', refsDb);
          }
          if (typeof window !== 'undefined' && typeof window.renderRefacciones === 'function') {
            try { window.renderRefacciones(); } catch (e) {}
          }
        }
      }

      // 4. Clientes
      const clis = resultado.items?.clientes || [];
      if (clis.length > 0) {
        let clisDb = _getClientesDb();
        if (Array.isArray(clisDb)) {
          clis.forEach(c => {
            const idx = clisDb.findIndex(x => String(x.id) === String(c.id));
            if (idx >= 0) {
              clisDb[idx] = { ...clisDb[idx], ...c };
            } else {
              clisDb.unshift(c);
            }
          });
          _setClientesDb(clisDb);
          if (typeof global !== 'undefined' && typeof global.saveCatalogOffline === 'function') {
            await global.saveCatalogOffline('eurorep_clientes', clisDb);
          }
          if (typeof window !== 'undefined' && typeof window.renderClientes === 'function') {
            try { window.renderClientes(); } catch (e) {}
          }
        }
      }

      // 5. Refrescar componentes UI reactivamente
      const doc = typeof document !== 'undefined' ? document : (typeof window !== 'undefined' ? window.document : null);
      if (doc && typeof doc.getElementById === 'function') {
        if (cots.length > 0 && typeof window !== 'undefined' && typeof window.poblarCotizacionesDropdown === 'function') {
          const el = doc.getElementById('t-cotizacion-sap');
          if (el) window.poblarCotizacionesDropdown(true, null, el.value || '');
        }
        if (peds.length > 0 && typeof window !== 'undefined' && typeof window.poblarPedidosDropdown === 'function') {
          const el = doc.getElementById('t-pedido-sap');
          if (el) window.poblarPedidosDropdown(true, null, el.value || '');
        }
      }
      actualizarIndicadoresDeltaSyncUI(resultado);
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('sap:delta-sync-completed', { detail: resultado }));
        } catch (e) {}
      }

      const totalCambios = (resultado.cambios?.cotizaciones || 0) +
                           (resultado.cambios?.pedidos || 0) +
                           (resultado.cambios?.refacciones || 0) +
                           (resultado.cambios?.clientes || 0);

      const msTxt = resultado.duracion_ms ? ` (${resultado.duracion_ms}ms)` : '';

      if (!silent && typeof _notify === 'function') {
        if (totalCambios > 0) {
          _notify(`⚡ Delta Sync completado${msTxt}: ${totalCambios} cambios actualizados en tiempo real.`, 'success');
        } else {
          _notify(`⚡ Delta Sync SAP${msTxt}: Todo al día. 0 cambios detectados.`, 'info');
        }
      }

      return resultado;
    } catch (err) {
      console.error('[DeltaSync] Error:', err);
      if (!silent && typeof _notify === 'function') {
        _notify(`❌ Error en Delta Sync SAP: ${err.message}`, 'error');
      }
      return { ok: false, error: err.message };
    } finally {
      if (typeof window !== 'undefined') window._sapDeltaSyncRunning = false;
      if (btnEl) {
        btnEl.innerHTML = origHTML;
        btnEl.disabled = false;
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }
    }
  }

  function iniciarDeltaSyncAutomatico(intervaloMinutos = 5) {
    detenerDeltaSyncAutomatico();
    const mins = Math.max(1, Number(intervaloMinutos) || 5);
    _deltaSyncIntervalId = setInterval(async () => {
      try {
        await ejecutarDeltaSyncSAP({ silent: true });
      } catch (e) {
        console.warn('[DeltaSync Auto] Error periódico:', e.message);
      }
    }, mins * 60 * 1000);

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sapi_auto_delta_sync_enabled', 'true');
      localStorage.setItem('sapi_auto_delta_sync_interval', mins.toString());
    }
    actualizarIndicadoresDeltaSyncUI();
    return true;
  }

  function detenerDeltaSyncAutomatico() {
    if (_deltaSyncIntervalId) {
      clearInterval(_deltaSyncIntervalId);
      _deltaSyncIntervalId = null;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('sapi_auto_delta_sync_enabled', 'false');
    }
    actualizarIndicadoresDeltaSyncUI();
    return true;
  }

  function obtenerEstadoDeltaSync() {
    const activo = Boolean(_deltaSyncIntervalId);
    const intervaloMinutos = (typeof localStorage !== 'undefined' && localStorage.getItem('sapi_auto_delta_sync_interval'))
      ? Number(localStorage.getItem('sapi_auto_delta_sync_interval'))
      : 5;
    const ultimoSync = typeof localStorage !== 'undefined' ? localStorage.getItem('sapi_last_sap_delta_sync') : null;
    return {
      activo,
      intervaloMinutos,
      ultimoSync
    };
  }

  function toggleDeltaSyncAuto(checked) {
    const doc = typeof document !== 'undefined' ? document : (typeof window !== 'undefined' ? window.document : null);
    if (checked) {
      const select = doc && typeof doc.getElementById === 'function' ? doc.getElementById('cfg-sap-delta-interval-select') : null;
      const mins = select ? Number(select.value) || 5 : 5;
      iniciarDeltaSyncAutomatico(mins);
      if (typeof _notify === 'function') _notify(`⏱️ Sincronización automática activa cada ${mins} minutos.`, 'success');
    } else {
      detenerDeltaSyncAutomatico();
      if (typeof _notify === 'function') _notify('⏹️ Sincronización automática desactivada.', 'info');
    }
  }

  function actualizarIndicadoresDeltaSyncUI(resultado = null) {
    const doc = typeof document !== 'undefined' ? document : (typeof window !== 'undefined' ? window.document : null);
    if (!doc || typeof doc.getElementById !== 'function') return;

    const lastTimeEl = doc.getElementById('sap-delta-last-time');
    if (lastTimeEl) {
      const lastSync = typeof localStorage !== 'undefined' ? localStorage.getItem('sapi_last_sap_delta_sync') : null;
      if (lastSync) {
        try {
          const d = new Date(lastSync);
          const fechaStr = d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
          const horaStr = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          lastTimeEl.textContent = `${fechaStr}, ${horaStr}`;
        } catch (e) {
          lastTimeEl.textContent = lastSync;
        }
      } else {
        lastTimeEl.textContent = 'Nunca sincronizado';
      }
    }

    const changesBadge = doc.getElementById('sap-delta-records-badge');
    if (changesBadge) {
      if (resultado && resultado.cambios) {
        const total = (resultado.cambios.cotizaciones || 0) +
                      (resultado.cambios.pedidos || 0) +
                      (resultado.cambios.refacciones || 0) +
                      (resultado.cambios.clientes || 0);
        if (total > 0) {
          changesBadge.textContent = `+${total} actualizados`;
          changesBadge.style.background = 'rgba(16, 185, 129, 0.15)';
          changesBadge.style.color = '#10b981';
        } else {
          changesBadge.textContent = 'Al día (0 cambios)';
          changesBadge.style.background = 'rgba(59, 130, 246, 0.15)';
          changesBadge.style.color = '#2563eb';
        }
      }
    }

    const autoSwitch = doc.getElementById('cfg-sap-delta-auto-switch');
    const estado = obtenerEstadoDeltaSync();
    if (autoSwitch) {
      autoSwitch.checked = estado.activo;
    }
    const freqText = doc.getElementById('sap-delta-freq-text');
    if (freqText) {
      freqText.textContent = estado.activo ? `Cada ${estado.intervaloMinutos} min` : 'Manual';
    }

    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  /**
   * Recarga el catálogo de refacciones directamente desde Supabase hacia IndexedDB (1-2s).
   * No consulta SAP; ideal cuando los datos ya están en la nube.
   */
  async function recargarCatalogoRefacciones(btnEl = null) {
    const origHTML = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.innerHTML = '<i data-lucide="loader" class="btn-icon rotating"></i> Recargando...';
      btnEl.disabled = true;
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }
    try {
      if (typeof _notify === 'function') _notify('⏳ Descargando catálogo desde la nube...', 'info');
      if (typeof window !== 'undefined' && typeof window.descargarRefaccionesSupabase === 'function') {
        const data = await window.descargarRefaccionesSupabase();
        if (typeof window.renderRefacciones === 'function') window.renderRefacciones();
        if (typeof _notify === 'function') _notify(`✅ Catálogo actualizado (${data?.length || 0} refacciones).`, 'success');
      }
    } catch (err) {
      if (typeof _notify === 'function') _notify(`❌ Error al recargar catálogo: ${err.message}`, 'error');
    } finally {
      if (btnEl) {
        btnEl.innerHTML = origHTML;
        btnEl.disabled = false;
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }
    }
  }

  /**
   * Consulta un artículo específico directamente en SAP en tiempo real (<500ms),
   * lo guarda en Supabase y actualiza la vista local.
   */
  async function sincronizarRefaccionEnVivo(itemCode, btnEl = null) {
    const cleanCode = (itemCode || '').trim();
    if (!cleanCode) return;
    const origHTML = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.innerHTML = '<i data-lucide="loader" class="btn-icon rotating"></i> SAP...';
      btnEl.disabled = true;
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }
    try {
      if (typeof _notify === 'function') _notify(`Consultando artículo "${cleanCode}" en SAP...`, 'info');
      const resp = await fetch(`${API_CONFIG.BASE_URL}/sap/items/${encodeURIComponent(cleanCode)}/sync`);
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${resp.status}`);
      }
      const resData = await resp.json();
      if (resData.ok && resData.item) {
        if (typeof window !== 'undefined') {
          if (!Array.isArray(window.refaccionesDb)) window.refaccionesDb = [];
          const idx = window.refaccionesDb.findIndex(r => r.codigo === cleanCode || r.id === cleanCode);
          if (idx >= 0) {
            window.refaccionesDb[idx] = { ...window.refaccionesDb[idx], ...resData.item };
          } else {
            window.refaccionesDb.unshift(resData.item);
          }
          if (typeof window.saveRefaccionesLocal === 'function') {
            await window.saveRefaccionesLocal(window.refaccionesDb);
          }
          if (typeof window.renderRefacciones === 'function') {
            window.renderRefacciones();
          }
        }
        if (typeof _notify === 'function') _notify(`✅ Refacción ${cleanCode} actualizada desde SAP: "${resData.item.descripcion}"`, 'success');
      }
    } catch (err) {
      if (typeof _notify === 'function') _notify(`❌ No se pudo actualizar refacción desde SAP: ${err.message}`, 'error');
    } finally {
      if (btnEl) {
        btnEl.innerHTML = origHTML;
        btnEl.disabled = false;
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }
    }
  }

  // ==========================================
  // 3. VALIDACIÓN, VINCULACIÓN Y COTIZACIONES
  // ==========================================

  let _cacheCotizacionesSap = [];
  let _cachePedidosSap = [];

  if (typeof global !== 'undefined') {
    global._cacheCotizacionesSap = global._cacheCotizacionesSap || [];
    global._cachePedidosSap = global._cachePedidosSap || [];
    _cacheCotizacionesSap = global._cacheCotizacionesSap;
    _cachePedidosSap = global._cachePedidosSap;

    (async () => {
      try {
        if (typeof global.loadCatalogOffline === 'function') {
          if (!_cacheCotizacionesSap || _cacheCotizacionesSap.length === 0) {
            global._cacheCotizacionesSap = await global.loadCatalogOffline('eurorep_cotizaciones_sap', []);
            _cacheCotizacionesSap = global._cacheCotizacionesSap;
          }
          if (!_cachePedidosSap || _cachePedidosSap.length === 0) {
            global._cachePedidosSap = await global.loadCatalogOffline('eurorep_pedidos_sap', []);
            _cachePedidosSap = global._cachePedidosSap;
          }
        }
      } catch (e) {}
    })();
  }

  const COT_TIPOS_CAMBIO_DEFAULT = { MXN: 1, USD: 18.50, EUR: 20.20 };

  function _getGlobalRef() {
    if (typeof window !== 'undefined') return window;
    if (typeof global !== 'undefined') return global;
    if (typeof globalThis !== 'undefined') return globalThis;
    return {};
  }

  function _escCotHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function obtenerTiposCambioCotizacion() {
    const base = { ...COT_TIPOS_CAMBIO_DEFAULT };
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('eurorep_cot_tipos_cambio');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Number(parsed.USD) > 0) base.USD = Number(parsed.USD);
          if (parsed && Number(parsed.EUR) > 0) base.EUR = Number(parsed.EUR);
        }
      }
    } catch (e) {}
    base.MXN = 1;
    return base;
  }

  function guardarTipoCambioCotizacion(moneda, tc) {
    const cur = String(moneda || 'MXN').toUpperCase();
    const rate = Number(tc);
    if ((cur !== 'USD' && cur !== 'EUR') || !(rate > 0)) return obtenerTiposCambioCotizacion();
    const current = obtenerTiposCambioCotizacion();
    current[cur] = Math.round(rate * 10000) / 10000;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('eurorep_cot_tipos_cambio', JSON.stringify(current));
      }
    } catch (e) {}
    return current;
  }

  function calcularMontoMxnCotizacion(montoOriginal, moneda = 'MXN', tipoCambio = null) {
    const cur = ['MXN', 'USD', 'EUR'].includes(String(moneda || 'MXN').toUpperCase())
      ? String(moneda || 'MXN').toUpperCase()
      : 'MXN';
    const rates = obtenerTiposCambioCotizacion();
    const tc = cur === 'MXN' ? 1 : (Number(tipoCambio) > 0 ? Number(tipoCambio) : (rates[cur] || 1));
    const orig = Math.max(0, Number(montoOriginal) || 0);
    const montoMxn = Math.round(orig * tc * 100) / 100;
    return { moneda: cur, tipoCambio: tc, montoOriginal: Math.round(orig * 100) / 100, montoMxn };
  }

  function formatearMonedaCotizacion(val, moneda = 'MXN') {
    const cur = ['MXN', 'USD', 'EUR'].includes(String(moneda || 'MXN').toUpperCase())
      ? String(moneda || 'MXN').toUpperCase()
      : 'MXN';
    const num = Number(val) || 0;
    try {
      const formatted = new Intl.NumberFormat('es-MX', { style: 'currency', currency: cur }).format(num);
      return `${formatted} ${cur}`;
    } catch (e) {
      return `$${num.toFixed(2)} ${cur}`;
    }
  }

  function calcularResumenCotizacionesTicket(list) {
    const arr = Array.isArray(list) ? list : [];
    const desgloseMonedas = { MXN: 0, USD: 0, EUR: 0 };
    let totalMxn = 0;
    let countManoObra = 0;
    let countEquipos = 0;

    arr.forEach(c => {
      if (!c) return;
      const tipo = c.tipo === 'equipo' ? 'equipo' : 'mano_obra';
      if (tipo === 'equipo') countEquipos++;
      else countManoObra++;

      const cur = ['MXN', 'USD', 'EUR'].includes(String(c.moneda || 'MXN').toUpperCase())
        ? String(c.moneda || 'MXN').toUpperCase()
        : 'MXN';
      const orig = (c.montoOriginal !== undefined && c.montoOriginal !== null) ? (Number(c.montoOriginal) || 0) : (Number(c.monto) || 0);
      const tc = cur === 'MXN' ? 1 : (Number(c.tipoCambio) > 0 ? Number(c.tipoCambio) : (obtenerTiposCambioCotizacion()[cur] || 1));
      const mxn = (c.monto !== undefined && c.monto !== null && (cur === 'MXN' || c.montoOriginal !== undefined))
        ? (Number(c.monto) || 0)
        : Math.round(orig * tc * 100) / 100;

      desgloseMonedas[cur] = Math.round((desgloseMonedas[cur] + orig) * 100) / 100;
      totalMxn = Math.round((totalMxn + mxn) * 100) / 100;
    });

    const tieneMultimoneda = desgloseMonedas.USD > 0 || desgloseMonedas.EUR > 0;
    return {
      totalMxn,
      countManoObra,
      countEquipos,
      totalCount: arr.length,
      desgloseMonedas,
      tieneMultimoneda
    };
  }

  function _getCotFormKeys(isModal, ticketId) {
    const key = isModal ? 'modal' : `quick_${ticketId}`;
    const pfx = isModal ? 't-cot' : 'quick-cot';
    const sfx = isModal ? '' : `-${ticketId}`;
    return { key, pfx, sfx };
  }

  function _getCotFormState(isModal, ticketId) {
    const g = _getGlobalRef();
    if (!g._cotFormState) g._cotFormState = {};
    const { key } = _getCotFormKeys(isModal, ticketId);
    if (!g._cotFormState[key]) {
      g._cotFormState[key] = { tipo: 'mano_obra', aditamentos: [], editingIndex: -1 };
    }
    return g._cotFormState[key];
  }

  function seleccionarTipoCotizacionForm(isModal = true, ticketId = null, tipo = 'mano_obra') {
    const state = _getCotFormState(isModal, ticketId);
    const normalized = tipo === 'equipo' ? 'equipo' : 'mano_obra';
    state.tipo = normalized;
    if (typeof document === 'undefined') return;
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);

    const btnMo = document.getElementById(`${pfx}-tipo-btn-mo${sfx}`);
    const btnEq = document.getElementById(`${pfx}-tipo-btn-eq${sfx}`);
    const eqFields = document.getElementById(`${pfx}-equipo-fields${sfx}`);
    const btnVincular = document.getElementById(isModal ? 'btn-modal-vincular-cotizacion' : `btn-quick-vincular-cotizacion-${ticketId}`);
    const isEq = normalized === 'equipo';

    if (btnMo) {
      btnMo.style.background = !isEq ? 'var(--accent)' : 'var(--bg-card)';
      btnMo.style.color = !isEq ? '#ffffff' : 'var(--text-secondary)';
      btnMo.style.borderColor = !isEq ? 'var(--accent)' : 'var(--border)';
      btnMo.style.fontWeight = !isEq ? '700' : '600';
    }
    if (btnEq) {
      btnEq.style.background = isEq ? '#0ea5e9' : 'var(--bg-card)';
      btnEq.style.color = isEq ? '#ffffff' : 'var(--text-secondary)';
      btnEq.style.borderColor = isEq ? '#0ea5e9' : 'var(--border)';
      btnEq.style.fontWeight = isEq ? '700' : '600';
    }
    if (eqFields) {
      eqFields.style.display = isEq ? 'flex' : 'none';
    }
    const montoGrid = document.getElementById(`${pfx}-monto-grid${sfx}`);
    const montoLabel = document.getElementById(`${pfx}-monto-label${sfx}`);
    const monedaWrap = document.getElementById(`${pfx}-moneda-wrap${sfx}`);
    const tcWrap = document.getElementById(`${pfx}-tc-wrap${sfx}`);
    const monedaEl = document.getElementById(`${pfx}-moneda${sfx}`);
    if (montoGrid) {
      montoGrid.style.gridTemplateColumns = isEq ? '1.5fr 0.85fr 0.85fr' : '1fr';
    }
    if (montoLabel) {
      montoLabel.textContent = isEq ? 'Monto de Cotización *' : 'Monto de Cotización (MXN $) *';
    }
    if (monedaWrap) {
      monedaWrap.style.display = isEq ? '' : 'none';
    }
    if (tcWrap) {
      tcWrap.style.display = isEq ? '' : 'none';
    }
    if (!isEq && monedaEl) {
      monedaEl.value = 'MXN';
      actualizarMonedaCotizacionForm(isModal, ticketId);
    }
    if (btnVincular) {
      const editPrefix = state.editingIndex >= 0 ? 'Guardar Cambios en Cotización' : (isEq ? 'Vincular Cotización de Equipo' : 'Vincular Cotización de Mano de Obra / Viáticos');
      btnVincular.innerHTML = `<i data-lucide="${state.editingIndex >= 0 ? 'save' : 'plus-circle'}" style="width:14px; height:14px;"></i> ${editPrefix}`;
    }
    renderAditamentosCotizacionForm(isModal, ticketId);
    actualizarPreviewMxnCotizacionForm(isModal, ticketId);
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function actualizarMonedaCotizacionForm(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);
    const monedaEl = document.getElementById(`${pfx}-moneda${sfx}`);
    const tcEl = document.getElementById(`${pfx}-tc${sfx}`);
    const tcWrap = document.getElementById(`${pfx}-tc-wrap${sfx}`);
    if (!monedaEl) return;

    const cur = String(monedaEl.value || 'MXN').toUpperCase();
    const rates = obtenerTiposCambioCotizacion();
    if (tcEl) {
      if (cur === 'MXN') {
        tcEl.value = '1';
        tcEl.disabled = true;
        if (tcWrap) tcWrap.style.opacity = '0.6';
      } else {
        tcEl.disabled = false;
        if (tcWrap) tcWrap.style.opacity = '1';
        if (!tcEl.value || Number(tcEl.value) === 1 || tcEl.dataset.lastCurrency !== cur) {
          tcEl.value = String(rates[cur] || (cur === 'EUR' ? 20.20 : 18.50));
        }
      }
      tcEl.dataset.lastCurrency = cur;
    }
    actualizarPreviewMxnCotizacionForm(isModal, ticketId);
  }

  function actualizarPreviewMxnCotizacionForm(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);
    const montoInputId = isModal ? 't-cotizacion-monto' : `quick-cot-monto-${ticketId}`;
    const monedaEl = document.getElementById(`${pfx}-moneda${sfx}`);
    const tcEl = document.getElementById(`${pfx}-tc${sfx}`);
    const previewEl = document.getElementById(`${pfx}-mxn-preview${sfx}`);
    const montoEl = document.getElementById(montoInputId);

    const cur = monedaEl ? String(monedaEl.value || 'MXN').toUpperCase() : 'MXN';
    const tcVal = tcEl ? parseFloat(tcEl.value) : 1;
    const origVal = montoEl ? (parseFloat(montoEl.value) || 0) : 0;

    if ((cur === 'USD' || cur === 'EUR') && tcVal > 0) {
      guardarTipoCambioCotizacion(cur, tcVal);
    }

    if (previewEl) {
      if (cur !== 'MXN' && origVal > 0) {
        const calc = calcularMontoMxnCotizacion(origVal, cur, tcVal);
        previewEl.style.display = 'inline-flex';
        previewEl.innerHTML = `Equivalente: <strong style="margin-left:4px;">${formatearMonedaCotizacion(calc.montoMxn, 'MXN')}</strong> <span style="opacity:0.8; margin-left:4px;">(TC $${calc.tipoCambio})</span>`;
      } else {
        previewEl.style.display = 'none';
        previewEl.innerHTML = '';
      }
    }
  }

  function recalcularMontoEquipoCotizacionForm(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const state = _getCotFormState(isModal, ticketId);
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);
    const cantEl = document.getElementById(`${pfx}-eq-cantidad${sfx}`);
    const precioEl = document.getElementById(`${pfx}-eq-precio${sfx}`);
    const montoInputId = isModal ? 't-cotizacion-monto' : `quick-cot-monto-${ticketId}`;
    const montoEl = document.getElementById(montoInputId);

    const cant = Math.max(1, parseFloat(cantEl?.value) || 1);
    const precio = Math.max(0, parseFloat(precioEl?.value) || 0);
    const sumAdit = (state.aditamentos || []).reduce((acc, a) => acc + ((Number(a.cantidad) || 1) * (Number(a.monto) || 0)), 0);
    const total = Math.round((cant * precio + sumAdit) * 100) / 100;

    if (montoEl && total > 0) {
      montoEl.value = total.toFixed(2);
    }
    actualizarPreviewMxnCotizacionForm(isModal, ticketId);
  }

  function renderAditamentosCotizacionForm(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const state = _getCotFormState(isModal, ticketId);
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);
    const listEl = document.getElementById(`${pfx}-eq-aditamentos-list${sfx}`);
    if (!listEl) return;

    const adits = Array.isArray(state.aditamentos) ? state.aditamentos : [];
    const monedaEl = document.getElementById(`${pfx}-moneda${sfx}`);
    const cur = monedaEl ? String(monedaEl.value || 'MXN').toUpperCase() : 'MXN';

    if (adits.length === 0) {
      listEl.innerHTML = `<div style="font-size:0.74rem; color:var(--text-muted); font-style:italic; padding:0.25rem 0;">Sin aditamentos, accesorios o kits agregados.</div>`;
      return;
    }

    listEl.innerHTML = adits.map((a, idx) => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; background:var(--bg-card); border:1px solid var(--border); border-radius:5px; padding:0.35rem 0.55rem; font-size:0.76rem;">
        <div style="flex:1; min-width:0;">
          <span style="font-weight:700; color:#0ea5e9;">${a.cantidad || 1}x</span>
          <span style="color:var(--text-primary); margin-left:4px;">${_escCotHtml(a.descripcion)}</span>
          <span style="color:var(--text-muted); margin-left:6px; font-size:0.72rem;">${Number(a.monto) > 0 ? formatearMonedaCotizacion((Number(a.cantidad) || 1) * Number(a.monto), cur) : '(Incluido)'}</span>
        </div>
        <button type="button" onclick="window.eliminarAditamentoCotizacionForm(${isModal}, '${ticketId || ''}', ${idx})" style="background:none; border:none; color:#ef4444; cursor:pointer; padding:2px; display:inline-flex;" title="Quitar aditamento">
          <i data-lucide="x" style="width:13px; height:13px;"></i>
        </button>
      </div>
    `).join('');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function agregarAditamentoCotizacionForm(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const state = _getCotFormState(isModal, ticketId);
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);
    const descEl = document.getElementById(`${pfx}-eq-adit-desc${sfx}`);
    const cantEl = document.getElementById(`${pfx}-eq-adit-cant${sfx}`);
    const montoEl = document.getElementById(`${pfx}-eq-adit-monto${sfx}`);

    const desc = (descEl?.value || '').trim();
    if (!desc) {
      _notify('Escribe la descripción del aditamento, accesorio o kit.', 'warning');
      return;
    }
    const cant = Math.max(1, parseInt(cantEl?.value, 10) || 1);
    const monto = Math.max(0, parseFloat(montoEl?.value) || 0);

    if (!Array.isArray(state.aditamentos)) state.aditamentos = [];
    state.aditamentos.push({ descripcion: desc, cantidad: cant, monto });

    if (descEl) descEl.value = '';
    if (cantEl) cantEl.value = '1';
    if (montoEl) montoEl.value = '';

    renderAditamentosCotizacionForm(isModal, ticketId);
    recalcularMontoEquipoCotizacionForm(isModal, ticketId);
  }

  function eliminarAditamentoCotizacionForm(isModal = true, ticketId = null, idx = 0) {
    const state = _getCotFormState(isModal, ticketId);
    if (!Array.isArray(state.aditamentos)) return;
    state.aditamentos.splice(idx, 1);
    renderAditamentosCotizacionForm(isModal, ticketId);
    recalcularMontoEquipoCotizacionForm(isModal, ticketId);
  }

  function _resetCotizacionEquipoFormFields(isModal, ticketId) {
    const state = _getCotFormState(isModal, ticketId);
    state.aditamentos = [];
    state.editingIndex = -1;
    if (typeof document === 'undefined') return;
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);

    const idsToClear = [
      `${pfx}-eq-marca${sfx}`, `${pfx}-eq-modelo${sfx}`, `${pfx}-eq-anio${sfx}`,
      `${pfx}-eq-precio${sfx}`, `${pfx}-eq-entrega${sfx}`, `${pfx}-eq-vigencia${sfx}`,
      `${pfx}-eq-pago${sfx}`, `${pfx}-eq-garantia${sfx}`, `${pfx}-eq-lugar${sfx}`,
      `${pfx}-eq-notas${sfx}`, `${pfx}-eq-adit-desc${sfx}`, `${pfx}-eq-adit-monto${sfx}`
    ];
    idsToClear.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const cantEl = document.getElementById(`${pfx}-eq-cantidad${sfx}`);
    if (cantEl) cantEl.value = '1';
    const aditCantEl = document.getElementById(`${pfx}-eq-adit-cant${sfx}`);
    if (aditCantEl) aditCantEl.value = '1';
    const condEl = document.getElementById(`${pfx}-eq-condicion${sfx}`);
    if (condEl) condEl.value = 'Nuevo';
    const linEl = document.getElementById(`${pfx}-eq-linea${sfx}`);
    if (linEl) linEl.value = 'CON';
    const monEl = document.getElementById(`${pfx}-moneda${sfx}`);
    if (monEl) monEl.value = 'MXN';
    actualizarMonedaCotizacionForm(isModal, ticketId);
    renderAditamentosCotizacionForm(isModal, ticketId);
    seleccionarTipoCotizacionForm(isModal, ticketId, state.tipo);
  }

  function editarLinkedCotizacion(isModal = true, ticketId = null, index = 0) {
    if (typeof document === 'undefined') return;
    const g = _getGlobalRef();
    const list = isModal ? (g.editandoCotizaciones || []) : (g.quickEditandoCotizaciones ? g.quickEditandoCotizaciones[ticketId] : []);
    if (!Array.isArray(list) || !list[index]) return;

    const c = list[index];
    const state = _getCotFormState(isModal, ticketId);
    state.editingIndex = index;
    const tipo = c.tipo === 'equipo' ? 'equipo' : 'mano_obra';
    state.aditamentos = (tipo === 'equipo' && c.equipoData && Array.isArray(c.equipoData.aditamentos))
      ? JSON.parse(JSON.stringify(c.equipoData.aditamentos))
      : [];

    seleccionarTipoCotizacionForm(isModal, ticketId, tipo);

    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);
    const sapEl = document.getElementById(isModal ? 't-cotizacion-sap' : `quick-cot-sap-${ticketId}`);
    if (sapEl && c.sap) {
      if (!Array.from(sapEl.options || []).some(o => o.value === c.sap)) {
        const opt = document.createElement('option');
        opt.value = c.sap;
        opt.textContent = c.sap;
        sapEl.appendChild(opt);
      }
      sapEl.value = c.sap;
    }

    const monEl = document.getElementById(`${pfx}-moneda${sfx}`);
    const tcEl = document.getElementById(`${pfx}-tc${sfx}`);
    const cur = c.moneda || 'MXN';
    if (monEl) monEl.value = cur;
    actualizarMonedaCotizacionForm(isModal, ticketId);
    if (tcEl && cur !== 'MXN' && Number(c.tipoCambio) > 0) {
      tcEl.value = String(c.tipoCambio);
    }

    const montoEl = document.getElementById(isModal ? 't-cotizacion-monto' : `quick-cot-monto-${ticketId}`);
    if (montoEl) {
      montoEl.value = String((c.montoOriginal !== undefined && c.montoOriginal !== null) ? c.montoOriginal : (c.monto || ''));
    }

    if (tipo === 'equipo' && c.equipoData) {
      const eq = c.equipoData;
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v != null ? String(v) : ''; };
      setVal(`${pfx}-eq-marca${sfx}`, eq.marca || '');
      setVal(`${pfx}-eq-modelo${sfx}`, eq.modelo || '');
      setVal(`${pfx}-eq-linea${sfx}`, eq.linea || 'CON');
      setVal(`${pfx}-eq-condicion${sfx}`, eq.condicion || 'Nuevo');
      setVal(`${pfx}-eq-anio${sfx}`, eq.anio || '');
      setVal(`${pfx}-eq-cantidad${sfx}`, eq.cantidad || 1);
      setVal(`${pfx}-eq-precio${sfx}`, eq.precioUnitario || '');
      setVal(`${pfx}-eq-entrega${sfx}`, eq.tiempoEntrega || '');
      setVal(`${pfx}-eq-vigencia${sfx}`, eq.vigencia || '');
      setVal(`${pfx}-eq-pago${sfx}`, eq.formaPago || '');
      setVal(`${pfx}-eq-garantia${sfx}`, eq.garantia || '');
      setVal(`${pfx}-eq-lugar${sfx}`, eq.lugarEntrega || '');
      setVal(`${pfx}-eq-notas${sfx}`, eq.notas || '');
    }

    renderAditamentosCotizacionForm(isModal, ticketId);
    actualizarPreviewMxnCotizacionForm(isModal, ticketId);
    _notify(`Editando cotización ${c.sap || '#' + (index + 1)}. Modifica los campos y haz clic en Guardar Cambios.`, 'info');
  }

  function renderLinkedCotizaciones(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const containerId = isModal ? 'linked-cotizaciones-container' : `quick-linked-cotizaciones-container-${ticketId}`;
    const container = document.getElementById(containerId);
    if (!container) return;

    const g = _getGlobalRef();
    const list = isModal ? (g.editandoCotizaciones || []) : (g.quickEditandoCotizaciones ? g.quickEditandoCotizaciones[ticketId] : []);
    if (!Array.isArray(list)) return;

    if (list.length === 0) {
      container.innerHTML = `
        <div style="text-align:center; color:var(--text-muted); padding:1rem; border:1px dashed var(--border); border-radius:6px; font-size:0.8rem; font-style:italic; width:100%;">
          No hay cotizaciones vinculadas aún. Selecciona el tipo (Mano de Obra o Equipos) y vincula una o más cotizaciones.
        </div>
      `;
      togglePasarCotizacionBtn(isModal, ticketId, false);
      return;
    }

    const resumen = calcularResumenCotizacionesTicket(list);
    const desgloseParts = [];
    if (resumen.desgloseMonedas.MXN > 0) desgloseParts.push(formatearMonedaCotizacion(resumen.desgloseMonedas.MXN, 'MXN'));
    if (resumen.desgloseMonedas.USD > 0) desgloseParts.push(formatearMonedaCotizacion(resumen.desgloseMonedas.USD, 'USD'));
    if (resumen.desgloseMonedas.EUR > 0) desgloseParts.push(formatearMonedaCotizacion(resumen.desgloseMonedas.EUR, 'EUR'));

    let html = `
      <div style="display:flex; flex-direction:column; gap:0.55rem; margin-bottom:0.75rem; width:100%;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.4rem; background:linear-gradient(135deg, rgba(232,130,12,0.08) 0%, rgba(14,165,233,0.06) 100%); border:1px solid var(--border); border-radius:7px; padding:0.5rem 0.75rem;">
          <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap; font-size:0.75rem;">
            <strong style="color:var(--text-primary);">${resumen.totalCount} cotización${resumen.totalCount === 1 ? '' : 'es'}</strong>
            ${resumen.countManoObra > 0 ? `<span style="background:rgba(232,130,12,0.12); color:var(--accent); border:1px solid rgba(232,130,12,0.28); padding:1px 6px; border-radius:99px; font-weight:700; font-size:0.68rem;">🔧 ${resumen.countManoObra} Mano de Obra</span>` : ''}
            ${resumen.countEquipos > 0 ? `<span style="background:rgba(14,165,233,0.12); color:#0284c7; border:1px solid rgba(14,165,233,0.28); padding:1px 6px; border-radius:99px; font-weight:700; font-size:0.68rem;">🚜 ${resumen.countEquipos} Equipo${resumen.countEquipos === 1 ? '' : 's'}</span>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:0.82rem; font-weight:800; color:var(--accent);">Total: ${formatearMonedaCotizacion(resumen.totalMxn, 'MXN')}</div>
            ${resumen.tieneMultimoneda ? `<div style="font-size:0.68rem; color:var(--text-muted);">${desgloseParts.join(' · ')}</div>` : ''}
          </div>
        </div>
    `;

    list.forEach((c, idx) => {
      const isEquipo = c.tipo === 'equipo';
      const cur = c.moneda || 'MXN';
      const orig = (c.montoOriginal !== undefined && c.montoOriginal !== null) ? Number(c.montoOriginal) : (Number(c.monto) || 0);
      const tc = cur === 'MXN' ? 1 : (Number(c.tipoCambio) || obtenerTiposCambioCotizacion()[cur] || 1);
      const mxnVal = (c.monto !== undefined && c.monto !== null && (cur === 'MXN' || c.montoOriginal !== undefined))
        ? Number(c.monto)
        : calcularMontoMxnCotizacion(orig, cur, tc).montoMxn;
      const hasPdf = Boolean(c.pdf || c.pdfUrl || c.tienePdf);
      const eq = isEquipo ? (c.equipoData || {}) : null;
      const adits = (eq && Array.isArray(eq.aditamentos)) ? eq.aditamentos : [];

      const badgeTipo = isEquipo
        ? `<span style="font-size:0.66rem; font-weight:700; padding:1px 6px; border-radius:4px; background:rgba(14,165,233,0.12); color:#0284c7; border:1px solid rgba(14,165,233,0.3);">🚜 Equipo</span>`
        : `<span style="font-size:0.66rem; font-weight:700; padding:1px 6px; border-radius:4px; background:rgba(232,130,12,0.12); color:var(--accent); border:1px solid rgba(232,130,12,0.3);">🔧 Mano de Obra</span>`;

      const badgeMoneda = `<span style="font-size:0.64rem; font-weight:700; padding:1px 5px; border-radius:4px; background:var(--bg-hover); color:var(--text-secondary); border:1px solid var(--border);">${_escCotHtml(cur)}</span>`;

      let eqSummaryHtml = '';
      if (isEquipo && eq) {
        const specs = [
          eq.marca ? `<strong>${_escCotHtml(eq.marca)}</strong>` : '',
          eq.modelo ? _escCotHtml(eq.modelo) : '',
          eq.anio ? `(${_escCotHtml(eq.anio)})` : '',
          eq.condicion ? `· ${_escCotHtml(eq.condicion)}` : '',
          eq.linea ? `· ${_escCotHtml(eq.linea)}` : '',
          eq.cantidad ? `· Cant: <strong>${eq.cantidad}</strong>` : ''
        ].filter(Boolean).join(' ');

        const conds = [
          eq.tiempoEntrega ? `Entrega: ${_escCotHtml(eq.tiempoEntrega)}` : '',
          eq.vigencia ? `Vigencia: ${_escCotHtml(eq.vigencia)}` : '',
          eq.formaPago ? `Pago: ${_escCotHtml(eq.formaPago)}` : '',
          eq.garantia ? `Garantía: ${_escCotHtml(eq.garantia)}` : '',
          eq.lugarEntrega ? `Lugar: ${_escCotHtml(eq.lugarEntrega)}` : ''
        ].filter(Boolean);

        eqSummaryHtml = `
          <div style="margin-top:4px; padding-top:4px; border-top:1px dashed var(--border); display:flex; flex-direction:column; gap:3px;">
            ${specs ? `<div style="font-size:0.74rem; color:var(--text-primary);">${specs}</div>` : ''}
            ${adits.length > 0 ? `
              <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:1px;">
                ${adits.map(a => `<span style="font-size:0.68rem; background:rgba(14,165,233,0.08); color:#0369a1; border:1px solid rgba(14,165,233,0.22); padding:1px 6px; border-radius:4px;">+ ${a.cantidad || 1}x ${_escCotHtml(a.descripcion)}${Number(a.monto) > 0 ? ' (' + formatearMonedaCotizacion((Number(a.cantidad) || 1) * Number(a.monto), cur) + ')' : ''}</span>`).join('')}
              </div>
            ` : ''}
            ${conds.length > 0 ? `<div style="font-size:0.69rem; color:var(--text-muted);">${conds.join(' &bull; ')}</div>` : ''}
            ${eq.notas ? `<div style="font-size:0.69rem; color:var(--text-secondary); font-style:italic;">"${_escCotHtml(eq.notas)}"</div>` : ''}
          </div>
        `;
      }

      html += `
        <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:0.6rem; background:var(--bg-card); border:1px solid ${isEquipo ? 'rgba(14,165,233,0.35)' : 'var(--border)'}; border-left:3px solid ${isEquipo ? '#0ea5e9' : 'var(--accent)'}; border-radius:6px; padding:0.55rem 0.75rem; width:100%;">
          <div style="display:flex; flex-direction:column; gap:3px; flex:1; min-width:0;">
            <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
              ${badgeTipo}
              <span style="font-size:0.8rem; font-weight:700; color:var(--text-primary); font-family:monospace;">SAP: ${_escCotHtml(c.sap || 'Sin SAP')}</span>
              ${badgeMoneda}
              ${hasPdf ? `<span style="font-size:0.68rem; color:#10b981; font-weight:600; display:inline-flex; align-items:center; gap:2px;"><i data-lucide="check" style="width:11px; height:11px;"></i> PDF</span>` : ''}
            </div>
            <div style="font-size:0.75rem; color:var(--text-secondary); display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
              <span>Monto: <strong style="color:var(--text-primary);">${formatearMonedaCotizacion(orig, cur)}</strong></span>
              ${cur !== 'MXN' ? `<span style="font-size:0.7rem; color:#0284c7; background:rgba(14,165,233,0.08); padding:1px 6px; border-radius:4px;">TC $${tc} &rarr; <strong>${formatearMonedaCotizacion(mxnVal, 'MXN')}</strong></span>` : ''}
            </div>
            ${eqSummaryHtml}
          </div>
          <div style="display:flex; gap:0.25rem; flex-shrink:0;">
            ${hasPdf ? `<button type="button" onclick="window.viewLinkedCotizacionPdf(${isModal}, '${ticketId || ''}', ${idx})" class="btn-icon" style="background:rgba(16,185,129,0.1); color:#10b981; border:1px solid rgba(16,185,129,0.2); border-radius:4px; padding:0.3rem; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;" title="Ver PDF"><i data-lucide="eye" style="width:14px; height:14px;"></i></button>` : ''}
            <button type="button" onclick="window.editarLinkedCotizacion(${isModal}, '${ticketId || ''}', ${idx})" class="btn-icon" style="background:rgba(37,99,235,0.1); color:#2563eb; border:1px solid rgba(37,99,235,0.2); border-radius:4px; padding:0.3rem; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;" title="Editar Cotización"><i data-lucide="edit-3" style="width:14px; height:14px;"></i></button>
            <button type="button" onclick="window.deleteLinkedCotizacion(${isModal}, '${ticketId || ''}', ${idx})" class="btn-icon" style="background:rgba(239,68,68,0.1); color:#ef4444; border:1px solid rgba(239,68,68,0.2); border-radius:4px; padding:0.3rem; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;" title="Eliminar Cotización"><i data-lucide="trash-2" style="width:14px; height:14px;"></i></button>
          </div>
        </div>
      `;
    });
    html += '</div>';
    container.innerHTML = html;

    if (typeof lucide !== 'undefined') lucide.createIcons();
    togglePasarCotizacionBtn(isModal, ticketId, true);
  }

  function togglePasarCotizacionBtn(isModal, ticketId, enable) {
    if (typeof document === 'undefined') return;
    const btnId = isModal ? null : `btn-pasar-cotizacion-${ticketId}`;
    if (!isModal && btnId) {
      const btn = document.getElementById(btnId);
      if (btn) {
        const g = _getGlobalRef();
        const bypass = g.isTemporaryNoQuotePeriodActive && g.isTemporaryNoQuotePeriodActive();
        const finalEnable = enable || bypass;
        btn.disabled = !finalEnable;
        btn.style.opacity = finalEnable ? '1' : '0.5';
        btn.style.cursor = finalEnable ? 'pointer' : 'not-allowed';
      }
    }
  }

  async function deleteLinkedCotizacion(isModal, ticketId, index) {
    const g = _getGlobalRef();
    let confirmed = false;
    if (typeof g.confirmarAccion === 'function') {
      confirmed = await g.confirmarAccion({
        titulo: 'Desvincular Cotización',
        mensaje: '¿Está seguro de desvincular esta cotización?',
        textoCancelar: 'Cancelar',
        textoAceptar: 'Desvincular',
        esPeligroso: true
      });
    } else if (typeof confirm === 'function') {
      confirmed = confirm('¿Está seguro de desvincular esta cotización?');
    } else {
      confirmed = true;
    }
    
    if (!confirmed) return;
    
    const list = isModal ? (g.editandoCotizaciones || []) : (g.quickEditandoCotizaciones ? g.quickEditandoCotizaciones[ticketId] : []);
    if (list && list[index]) {
      list.splice(index, 1);
      const state = _getCotFormState(isModal, ticketId);
      if (state.editingIndex === index) state.editingIndex = -1;
      renderLinkedCotizaciones(isModal, ticketId);
      _notify('Cotización desvinculada.', 'info');
    }
  }

  function _openPdfSource(pdfData, downloadName = null) {
    const g = _getGlobalRef();
    if (!pdfData) return;
    if (downloadName) {
      if (typeof document !== 'undefined') {
        const link = document.createElement('a');
        link.href = pdfData;
        link.download = downloadName;
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      return;
    }
    if (String(pdfData).startsWith('data:application/pdf;base64,')) {
      const base64Content = pdfData.split(',')[1];
      const binary = atob(base64Content);
      const len = binary.length;
      const buffer = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        buffer[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([buffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      if (g.open) g.open(url, '_blank');
    } else {
      if (g.open) g.open(pdfData, '_blank');
    }
  }

  function viewLinkedCotizacionPdf(isModal, ticketId, index) {
    const g = _getGlobalRef();
    let list = isModal ? (g.editandoCotizaciones || []) : (g.quickEditandoCotizaciones ? g.quickEditandoCotizaciones[ticketId] : null);
    if (!list && ticketId) {
      const tkts = _getTickets();
      const t = tkts.find(x => x && x.id === ticketId);
      if (t && Array.isArray(t.cotizacionesAdicionales)) list = t.cotizacionesAdicionales;
    }
    const item = (Array.isArray(list) && list[index]) ? list[index] : null;
    if (!item) return;
    if (item.pdfUrl) {
      _openPdfSource(item.pdfUrl);
      return;
    }
    if (item.pdf && item.pdf !== '__HAS_PDF__') {
      _openPdfSource(item.pdf);
      return;
    }
    if (index === 0 && ticketId && typeof g.visualizarPdfOnDemand === 'function') {
      g.visualizarPdfOnDemand(ticketId, 'cotizacion');
      return;
    }
    _notify('El PDF de esta cotización no está disponible localmente.', 'warning');
  }

  function downloadLinkedCotizacionPdf(isModal, ticketId, index) {
    const g = _getGlobalRef();
    let list = isModal ? (g.editandoCotizaciones || []) : (g.quickEditandoCotizaciones ? g.quickEditandoCotizaciones[ticketId] : null);
    if (!list && ticketId) {
      const tkts = _getTickets();
      const t = tkts.find(x => x && x.id === ticketId);
      if (t && Array.isArray(t.cotizacionesAdicionales)) list = t.cotizacionesAdicionales;
    }
    const item = (Array.isArray(list) && list[index]) ? list[index] : null;
    if (!item) return;
    const fname = item.pdfNombre || `Cotizacion_${item.sap || index + 1}.pdf`;
    if (item.pdfUrl) {
      _openPdfSource(item.pdfUrl, fname);
      return;
    }
    if (item.pdf && item.pdf !== '__HAS_PDF__') {
      _openPdfSource(item.pdf, fname);
      return;
    }
    if (index === 0 && ticketId && typeof g.descargarPdfOnDemand === 'function') {
      g.descargarPdfOnDemand(ticketId, 'cotizacion');
      return;
    }
    _notify('El PDF de esta cotización no está disponible para descarga.', 'warning');
  }

  async function vincularNuevaCotizacion(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const g = _getGlobalRef();
    const state = _getCotFormState(isModal, ticketId);
    const tipo = state.tipo === 'equipo' ? 'equipo' : 'mano_obra';
    const { pfx, sfx } = _getCotFormKeys(isModal, ticketId);

    const sapInputId = isModal ? 't-cotizacion-sap' : `quick-cot-sap-${ticketId}`;
    const montoInputId = isModal ? 't-cotizacion-monto' : `quick-cot-monto-${ticketId}`;
    const pdfInputId = isModal ? 't-cotizacion-pdf' : `quick-cot-pdf-${ticketId}`;

    const sapVal = document.getElementById(sapInputId)?.value.trim() || '';
    const montoOrigVal = parseFloat(document.getElementById(montoInputId)?.value) || 0;
    const monedaVal = tipo === 'mano_obra' ? 'MXN' : (document.getElementById(`${pfx}-moneda${sfx}`)?.value || 'MXN').toUpperCase();
    const tcInputVal = tipo === 'mano_obra' ? 1 : (parseFloat(document.getElementById(`${pfx}-tc${sfx}`)?.value) || 1);

    if (!sapVal || montoOrigVal <= 0) {
      _notify('Debe seleccionar una cotización de SAP válida y especificar un monto mayor a cero.', 'warning');
      return;
    }
    if ((monedaVal === 'USD' || monedaVal === 'EUR') && !(tcInputVal > 0)) {
      _notify(`Debe especificar un tipo de cambio válido para ${monedaVal}.`, 'warning');
      return;
    }

    let equipoData = null;
    if (tipo === 'equipo') {
      const marcaEl = document.getElementById(`${pfx}-eq-marca${sfx}`);
      const modeloEl = document.getElementById(`${pfx}-eq-modelo${sfx}`);
      const marca = (marcaEl?.value || '').trim();
      const modelo = (modeloEl?.value || '').trim();
      if (marcaEl || modeloEl) {
        equipoData = {
          marca,
          modelo,
          linea: document.getElementById(`${pfx}-eq-linea${sfx}`)?.value || 'CON',
          condicion: document.getElementById(`${pfx}-eq-condicion${sfx}`)?.value || 'Nuevo',
          anio: (document.getElementById(`${pfx}-eq-anio${sfx}`)?.value || '').trim(),
          cantidad: Math.max(1, parseInt(document.getElementById(`${pfx}-eq-cantidad${sfx}`)?.value, 10) || 1),
          precioUnitario: Math.max(0, parseFloat(document.getElementById(`${pfx}-eq-precio${sfx}`)?.value) || 0),
          aditamentos: Array.isArray(state.aditamentos) ? JSON.parse(JSON.stringify(state.aditamentos)) : [],
          tiempoEntrega: (document.getElementById(`${pfx}-eq-entrega${sfx}`)?.value || '').trim(),
          vigencia: (document.getElementById(`${pfx}-eq-vigencia${sfx}`)?.value || '').trim(),
          formaPago: (document.getElementById(`${pfx}-eq-pago${sfx}`)?.value || '').trim(),
          garantia: (document.getElementById(`${pfx}-eq-garantia${sfx}`)?.value || '').trim(),
          lugarEntrega: (document.getElementById(`${pfx}-eq-lugar${sfx}`)?.value || '').trim(),
          notas: (document.getElementById(`${pfx}-eq-notas${sfx}`)?.value || '').trim()
        };
      }
    }

    const list = isModal ? (g.editandoCotizaciones || []) : (g.quickEditandoCotizaciones ? g.quickEditandoCotizaciones[ticketId] : []);
    const editingIdx = (state.editingIndex >= 0 && Array.isArray(list) && list[state.editingIndex]) ? state.editingIndex : -1;
    const prevItem = editingIdx >= 0 ? list[editingIdx] : null;

    if (list && list.some((c, i) => i !== editingIdx && c.sap === sapVal)) {
      _notify('Esta cotización SAP ya ha sido vinculada.', 'warning');
      return;
    }

    const statusDivId = isModal ? 't-sap-validation-status' : `quick-sap-validation-status-${ticketId}`;
    const statusDiv = document.getElementById(statusDivId);
    const isBlocked = tipo === 'mano_obra' && statusDiv && statusDiv.innerHTML.includes('🚫 Acceso Bloqueado');
    if (isBlocked) {
      _notify('No se puede vincular: la validación con el PDF está bloqueada.', 'error');
      return;
    }

    let pdfBase64 = prevItem ? (prevItem.pdf || null) : null;
    let pdfUrl = prevItem ? (prevItem.pdfUrl || null) : null;
    let pdfNombre = prevItem ? (prevItem.pdfNombre || null) : null;

    const fileInput = document.getElementById(pdfInputId);
    if (fileInput && fileInput.files.length > 0) {
      const f = fileInput.files[0];
      pdfNombre = f.name || `Cotizacion_${sapVal}.pdf`;
      pdfBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = (e) => reject(e);
        reader.readAsDataURL(f);
      });
      pdfUrl = null; // Nuevo archivo reemplazará el anterior
    } else if (!pdfBase64 && !pdfUrl) {
      if (g._lastPdfExtracted && String(g._lastPdfExtracted.doc).trim() === String(sapVal).trim() && g._lastPdfExtracted.base64) {
        pdfBase64 = g._lastPdfExtracted.base64;
      }
    }

    if (!pdfBase64 && !pdfUrl) {
      const tId = isModal ? (typeof editandoTicketId !== 'undefined' ? editandoTicketId : null) : ticketId;
      const tkts = _getTickets();
      const t = tId ? tkts.find(x => x.id === tId) : null;
      if (t && t.cotizacionSAP === sapVal && t.pdfCotizacion) {
        pdfBase64 = t.pdfCotizacion;
      }
    }

    if (!pdfBase64 && !pdfUrl) {
      _notify('Debes subir el archivo PDF de la cotización.', 'warning');
      return;
    }

    // Subir PDF individual a Supabase Storage si estamos online para que sea visible desde cualquier dispositivo
    if (pdfBase64 && String(pdfBase64).startsWith('data:') && !pdfUrl && typeof g.uploadBase64ToStorage === 'function' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      try {
        const safeTid = String(ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : 'nuevo') || 'nuevo').replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeSap = String(sapVal).replace(/[^a-zA-Z0-9_-]/g, '_');
        const uploaded = await g.uploadBase64ToStorage(pdfBase64, 'evidencias', `cotizaciones/${safeTid}/cot_${safeSap}_${Date.now()}.pdf`);
        if (uploaded) pdfUrl = uploaded;
      } catch (eUp) {
        console.warn('[Cotizaciones] No se pudo subir PDF individual a Storage (queda copia local):', eUp?.message || eUp);
      }
    }

    if (monedaVal === 'USD' || monedaVal === 'EUR') {
      guardarTipoCambioCotizacion(monedaVal, tcInputVal);
    }
    const calc = calcularMontoMxnCotizacion(montoOrigVal, monedaVal, tcInputVal);

    const newCot = {
      id: (prevItem && prevItem.id) ? prevItem.id : `cot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      tipo,
      sap: sapVal,
      moneda: calc.moneda,
      tipoCambio: calc.tipoCambio,
      montoOriginal: calc.montoOriginal,
      monto: calc.montoMxn,
      pdf: pdfBase64,
      pdfUrl: pdfUrl || null,
      pdfNombre: pdfNombre || `Cotizacion_${sapVal}.pdf`,
      tienePdf: Boolean(pdfBase64 || pdfUrl),
      estatus: (prevItem && prevItem.estatus) ? prevItem.estatus : 'Pendiente',
      pedidoSap: (prevItem && prevItem.pedidoSap) ? prevItem.pedidoSap : '',
      motivoRechazo: (prevItem && prevItem.motivoRechazo) ? prevItem.motivoRechazo : '',
      fechaVinculacion: (prevItem && prevItem.fechaVinculacion) ? prevItem.fechaVinculacion : new Date().toISOString(),
      ...(tipo === 'equipo' && equipoData ? { equipoData } : {})
    };
    
    if (isModal) {
      if (!g.editandoCotizaciones) g.editandoCotizaciones = [];
      if (editingIdx >= 0) g.editandoCotizaciones[editingIdx] = newCot;
      else g.editandoCotizaciones.push(newCot);
    } else {
      if (!g.quickEditandoCotizaciones) g.quickEditandoCotizaciones = {};
      if (!g.quickEditandoCotizaciones[ticketId]) g.quickEditandoCotizaciones[ticketId] = [];
      if (editingIdx >= 0) g.quickEditandoCotizaciones[ticketId][editingIdx] = newCot;
      else g.quickEditandoCotizaciones[ticketId].push(newCot);
    }

    const sapEl = document.getElementById(sapInputId);
    if (sapEl) sapEl.value = '';
    const montoEl = document.getElementById(montoInputId);
    if (montoEl) montoEl.value = '';
    if (fileInput) fileInput.value = '';
    
    const labelTextSpan = document.getElementById(pdfInputId)?.parentElement?.querySelector('.file-label-text');
    if (labelTextSpan) {
      labelTextSpan.textContent = 'Arrastra aquí o selecciona tu cotización (PDF)';
    }
    const labelParent = document.getElementById(pdfInputId)?.parentElement;
    if (labelParent) {
      labelParent.style.borderColor = 'var(--border)';
      labelParent.style.color = 'var(--text-muted)';
      labelParent.style.background = 'rgba(255,255,255,0.02)';
    }

    const clearBtnId = isModal ? 'btn-clear-pdf-modal' : `btn-clear-pdf-quick-${ticketId}`;
    const clearBtn = document.getElementById(clearBtnId);
    if (clearBtn) clearBtn.style.display = 'none';

    const extTableId = isModal ? 'pdf-extraction-table-container' : `quick-pdf-extraction-table-container-${ticketId}`;
    const extTable = document.getElementById(extTableId);
    if (extTable) {
      extTable.style.display = 'none';
      extTable.innerHTML = '';
    }

    if (statusDiv) {
      statusDiv.style.display = 'none';
      statusDiv.innerHTML = '';
    }
    const customSapLabel = document.getElementById(`${sapInputId}-custom-label`);
    if (customSapLabel) {
      customSapLabel.textContent = '— Seleccione una cotización —';
    }
    g._lastPdfExtracted = null;

    _resetCotizacionEquipoFormFields(isModal, ticketId);
    renderLinkedCotizaciones(isModal, ticketId);
    _notify(editingIdx >= 0 ? 'Cotización actualizada correctamente.' : (tipo === 'equipo' ? 'Cotización de Equipo vinculada correctamente.' : 'Cotización de Mano de Obra / Viáticos vinculada correctamente.'), 'success');
  }

  // Selector buscable reutilizable
  function initSearchableSelect(selectId, placeholder = 'Escribe para buscar...', allowCustom = false) {
    if (typeof document === 'undefined') return;
    const originalSelect = document.getElementById(selectId);
    if (!originalSelect) return;

    let wrapper = originalSelect.parentElement.querySelector(`.custom-select-search-container[data-select-id="${selectId}"]`);
    if (wrapper) {
      wrapper.remove();
    }

    originalSelect.style.display = 'none';

    wrapper = document.createElement('div');
    wrapper.className = 'custom-select-search-container';
    wrapper.setAttribute('data-select-id', selectId);

    const trigger = document.createElement('div');
    trigger.className = 'custom-select-search-trigger';
    
    const triggerLabel = document.createElement('span');
    triggerLabel.id = `${selectId}-custom-label`;
    
    const selectedOption = originalSelect.options[originalSelect.selectedIndex];
    triggerLabel.textContent = selectedOption ? selectedOption.textContent : '— Seleccione una opción —';
    
    const icon = document.createElement('i');
    icon.setAttribute('data-lucide', 'chevron-down');
    icon.style.width = '14px';
    icon.style.height = '14px';
    
    trigger.appendChild(triggerLabel);
    trigger.appendChild(icon);
    wrapper.appendChild(trigger);

    const dropdown = document.createElement('div');
    dropdown.className = 'custom-select-search-dropdown';
    dropdown.style.display = 'none';

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.className = 'search-input';
    searchInput.placeholder = placeholder;
    dropdown.appendChild(searchInput);

    const optionsContainer = document.createElement('div');
    optionsContainer.className = 'custom-select-search-options';
    dropdown.appendChild(optionsContainer);

    wrapper.appendChild(dropdown);

    originalSelect.parentNode.insertBefore(wrapper, originalSelect.nextSibling);
    try { if (typeof lucide !== 'undefined') lucide.createIcons(); } catch(e){}

    const populateOptions = (filterText = '') => {
      optionsContainer.innerHTML = '';
      const query = filterText.toLowerCase().trim();
      let count = 0;
      let lastGroupLabel = null;

      Array.from(originalSelect.options).forEach(opt => {
        const text = opt.textContent;
        const val = opt.value;
        
        if (!val) return;
        
        if (query && !text.toLowerCase().includes(query) && !val.toLowerCase().includes(query)) {
          return;
        }

        const parentOptGroup = opt.parentElement && opt.parentElement.tagName === 'OPTGROUP' ? opt.parentElement.label : null;
        if (parentOptGroup && parentOptGroup !== lastGroupLabel) {
          lastGroupLabel = parentOptGroup;
          const groupHeader = document.createElement('div');
          groupHeader.className = 'custom-select-group-header';
          groupHeader.textContent = parentOptGroup;
          groupHeader.style.cssText = 'padding: 6px 12px; font-size: 0.72rem; font-weight: 700; color: var(--text-muted); background: var(--bg-hover, rgba(0,0,0,0.04)); text-transform: uppercase; letter-spacing: 0.5px; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); margin: 4px 0 2px 0; pointer-events: none;';
          optionsContainer.appendChild(groupHeader);
        }

        count++;
        const optionEl = document.createElement('div');
        optionEl.className = 'custom-select-search-option';
        if (opt.selected) optionEl.classList.add('selected');
        optionEl.textContent = text;
        optionEl.title = text;
        optionEl.onclick = (e) => {
          e.stopPropagation();
          originalSelect.value = val;
          triggerLabel.textContent = text;
          
          const event = new Event('change', { bubbles: true });
          originalSelect.dispatchEvent(event);
          
          dropdown.style.display = 'none';
          wrapper.classList.remove('open');
        };
        optionsContainer.appendChild(optionEl);
      });

      if (allowCustom) {
        if (query) {
          const addOptionEl = document.createElement('div');
          addOptionEl.className = 'custom-select-search-option';
          addOptionEl.style.fontWeight = 'bold';
          addOptionEl.style.color = 'var(--primary)';
          addOptionEl.innerHTML = `+ Usar "${query}"`;
          addOptionEl.onclick = (e) => {
            e.stopPropagation();
            
            const newOpt = document.createElement('option');
            newOpt.value = query;
            newOpt.textContent = query;
            originalSelect.appendChild(newOpt);
            
            originalSelect.value = query;
            triggerLabel.textContent = query;
            
            const event = new Event('change', { bubbles: true });
            originalSelect.dispatchEvent(event);
            
            dropdown.style.display = 'none';
            wrapper.classList.remove('open');
          };
          optionsContainer.appendChild(addOptionEl);
          count++;
        } else {
          const hintEl = document.createElement('div');
          hintEl.className = 'custom-select-search-option';
          hintEl.style.fontStyle = 'italic';
          hintEl.style.color = 'var(--text-muted)';
          hintEl.style.cursor = 'default';
          hintEl.style.background = 'transparent';
          const pLower = (placeholder || '').toLowerCase();
          const entityName = pLower.includes('sitio') ? 'un sitio nuevo' : (pLower.includes('pedido') ? 'un número de pedido' : (pLower.includes('cotizaci') ? 'un número de cotización' : 'un valor personalizado'));
          hintEl.textContent = `Escriba arriba para ingresar ${entityName}...`;
          optionsContainer.appendChild(hintEl);
          count++;
        }
      }

      if (count === 0) {
        const noResults = document.createElement('div');
        noResults.className = 'custom-select-search-option no-results';
        noResults.textContent = 'No se encontraron resultados';
        optionsContainer.appendChild(noResults);
      }
    };

    trigger.onclick = (e) => {
      e.stopPropagation();
      
      document.querySelectorAll('.custom-select-search-container').forEach(c => {
        if (c !== wrapper) {
          c.classList.remove('open');
          const d = c.querySelector('.custom-select-search-dropdown');
          if (d) d.style.display = 'none';
        }
      });

      const isOpen = wrapper.classList.toggle('open');
      if (isOpen) {
        dropdown.style.display = 'flex';
        searchInput.value = '';
        populateOptions();
        setTimeout(() => searchInput.focus(), 50);
      } else {
        dropdown.style.display = 'none';
      }
    };

    searchInput.oninput = (e) => {
      populateOptions(e.target.value);
    };
    searchInput.onclick = (e) => {
      e.stopPropagation();
    };

    document.addEventListener('click', (e) => {
      if (!wrapper.contains(e.target)) {
        dropdown.style.display = 'none';
        wrapper.classList.remove('open');
      }
    });
  }

  // Poblar desplegables de cotizaciones y pedidos
  async function poblarCotizacionesDropdown(isModal = true, ticketId = null, selectedValue = '') {
    if (typeof document === 'undefined') return;
    const sb = _getSb();

    const selectId = isModal ? 't-cotizacion-sap' : `quick-cot-sap-${ticketId}`;
    const selectEl = document.getElementById(selectId);
    if (!selectEl) return;

    try {
      let cache = (typeof global !== 'undefined' && global._cacheCotizacionesSap) ? global._cacheCotizacionesSap : _cacheCotizacionesSap;
      if (!cache || cache.length === 0) {
        let data = [];
        let error = null;
        try {
          if (typeof global !== 'undefined' && typeof global.fetchTablePaginated === 'function') {
            data = await global.fetchTablePaginated('cotizaciones_sap', '*', 'numero_cotizacion', false);
          } else if (sb) {
            const res = await sb.from('cotizaciones_sap').select('*').order('numero_cotizacion', { ascending: false }).limit(2000);
            data = res.data || [];
            error = res.error;
          }
        } catch (err) {
          error = err;
        }
        if (!error && data) {
          cache = data;
          _cacheCotizacionesSap = data;
          if (typeof global !== 'undefined') {
            global._cacheCotizacionesSap = data;
            if (typeof global.saveCatalogOffline === 'function') {
              await global.saveCatalogOffline('eurorep_cotizaciones_sap', data);
            }
          }
        }
      }

      const quotes = cache || [];
      
      const tId = ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : (typeof global !== 'undefined' ? global.editandoTicketId : null));
      const tkts = _getTickets();
      const ticketObj = tkts.find(x => x.id === tId);
      const clienteFiltro = (ticketObj && ticketObj.cliente) || (isModal && typeof document !== 'undefined' ? document.getElementById('t-cliente')?.value : '') || '';
      
      const clientQuotes = [];
      const otherQuotes = [];

      if (clienteFiltro) {
        const tClientClean = String(clienteFiltro).toLowerCase().replace(/[^a-z0-9]/g, '').trim();
        if (tClientClean) {
          quotes.forEach(q => {
            if (!q.cliente) {
              otherQuotes.push(q);
              return;
            }
            const sClientClean = String(q.cliente).toLowerCase().replace(/[^a-z0-9]/g, '').trim();
            if (tClientClean.includes(sClientClean) || sClientClean.includes(tClientClean)) {
              clientQuotes.push(q);
            } else {
              otherQuotes.push(q);
            }
          });
        } else {
          quotes.forEach(q => otherQuotes.push(q));
        }
      } else {
        quotes.forEach(q => otherQuotes.push(q));
      }

      selectEl.innerHTML = '<option value="">— Seleccione una cotización —</option>';
      
      if (selectedValue && !quotes.some(q => q.numero_cotizacion === selectedValue)) {
        const tempOpt = document.createElement('option');
        tempOpt.value = selectedValue;
        tempOpt.textContent = `${selectedValue} (Ingresado manualmente)`;
        selectEl.appendChild(tempOpt);
      }

      const appendQuoteOption = (q, parent, isClientMatch = false) => {
        const option = document.createElement('option');
        option.value = q.numero_cotizacion;
        const montoFormateado = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(q.monto || 0);
        const fechaFormateada = q.fecha ? new Date(q.fecha).toLocaleDateString('es-MX') : '—';
        const prefix = isClientMatch ? '★ ' : '';
        option.textContent = `${prefix}${q.numero_cotizacion} - ${q.cliente || 'Sin cliente'} (${montoFormateado} | ${fechaFormateada})`;
        parent.appendChild(option);
      };

      if (clientQuotes.length > 0) {
        const clientGroup = document.createElement('optgroup');
        clientGroup.label = `── Cotizaciones de este Cliente (${clientQuotes.length}) ──`;
        clientQuotes.forEach(q => appendQuoteOption(q, clientGroup, true));
        selectEl.appendChild(clientGroup);

        const otherGroup = document.createElement('optgroup');
        otherGroup.label = `── Todas las demás Cotizaciones SAP (${otherQuotes.length}) ──`;
        otherQuotes.forEach(q => appendQuoteOption(q, otherGroup, false));
        selectEl.appendChild(otherGroup);
      } else {
        otherQuotes.forEach(q => appendQuoteOption(q, selectEl, false));
      }

      if (selectedValue) {
        selectEl.value = selectedValue;
      }
      initSearchableSelect(selectId, 'Buscar cotización SAP...', true);
    } catch (err) {
      console.error('[SAP Autocomplete] Error populating select dropdown:', err);
    }
  }

  async function poblarPedidosDropdown(isModal = true, ticketId = null, selectedValue = '') {
    if (typeof document === 'undefined') return;
    const sb = _getSb();

    const selectId = isModal ? 't-pedido-sap' : `quick-ped-sap-${ticketId}`;
    const selectEl = document.getElementById(selectId);
    if (!selectEl) return;

    try {
      let cache = (typeof global !== 'undefined' && global._cachePedidosSap) ? global._cachePedidosSap : _cachePedidosSap;
      if (!cache || cache.length === 0) {
        let data = [];
        let error = null;
        try {
          if (typeof global !== 'undefined' && typeof global.fetchTablePaginated === 'function') {
            data = await global.fetchTablePaginated('pedidos_sap', '*', 'numero_pedido', false);
          } else if (sb) {
            const res = await sb.from('pedidos_sap').select('*').order('numero_pedido', { ascending: false }).limit(2000);
            data = res.data || [];
            error = res.error;
          }
        } catch (err) {
          error = err;
        }
        if (!error && data) {
          cache = data;
          _cachePedidosSap = data;
          if (typeof global !== 'undefined') {
            global._cachePedidosSap = data;
            if (typeof global.saveCatalogOffline === 'function') {
              await global.saveCatalogOffline('eurorep_pedidos_sap', data);
            }
          }
        }
      }

      const orders = cache || [];
      
      const tId = ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : (typeof global !== 'undefined' ? global.editandoTicketId : null));
      const tkts = _getTickets();
      const ticketObj = tkts.find(x => x.id === tId);
      const clienteFiltro = (ticketObj && ticketObj.cliente) || (isModal && typeof document !== 'undefined' ? document.getElementById('t-cliente')?.value : '') || '';
      
      const clientOrders = [];
      const otherOrders = [];

      if (clienteFiltro) {
        const tClientClean = String(clienteFiltro).toLowerCase().replace(/[^a-z0-9]/g, '').trim();
        if (tClientClean) {
          orders.forEach(o => {
            if (!o.cliente_nombre) {
              otherOrders.push(o);
              return;
            }
            const sClientClean = String(o.cliente_nombre).toLowerCase().replace(/[^a-z0-9]/g, '').trim();
            if (tClientClean.includes(sClientClean) || sClientClean.includes(tClientClean)) {
              clientOrders.push(o);
            } else {
              otherOrders.push(o);
            }
          });
        } else {
          orders.forEach(o => otherOrders.push(o));
        }
      } else {
        orders.forEach(o => otherOrders.push(o));
      }

      selectEl.innerHTML = '<option value="">— Seleccione un pedido —</option>';
      
      if (selectedValue && !orders.some(o => o.numero_pedido === selectedValue)) {
        const tempOpt = document.createElement('option');
        tempOpt.value = selectedValue;
        tempOpt.textContent = `${selectedValue} (Ingresado manualmente)`;
        selectEl.appendChild(tempOpt);
      }

      const appendOrderOption = (o, parent, isClientMatch = false) => {
        const option = document.createElement('option');
        option.value = o.numero_pedido;
        const montoFormateado = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(o.monto || 0);
        const fechaFormateada = o.fecha ? new Date(o.fecha).toLocaleDateString('es-MX') : '—';
        const prefix = isClientMatch ? '★ ' : '';
        option.textContent = `${prefix}${o.numero_pedido} - ${o.cliente_nombre || 'Sin cliente'} (${montoFormateado} | ${fechaFormateada})`;
        parent.appendChild(option);
      };

      if (clientOrders.length > 0) {
        const clientGroup = document.createElement('optgroup');
        clientGroup.label = `── Pedidos de este Cliente (${clientOrders.length}) ──`;
        clientOrders.forEach(o => appendOrderOption(o, clientGroup, true));
        selectEl.appendChild(clientGroup);

        const otherGroup = document.createElement('optgroup');
        otherGroup.label = `── Todos los demás Pedidos SAP (${otherOrders.length}) ──`;
        otherOrders.forEach(o => appendOrderOption(o, otherGroup, false));
        selectEl.appendChild(otherGroup);
      } else {
        otherOrders.forEach(o => appendOrderOption(o, selectEl, false));
      }

      if (selectedValue) {
        selectEl.value = selectedValue;
      }
      initSearchableSelect(selectId, 'Buscar pedido SAP...', true);
    } catch (err) {
      console.error('[SAP Autocomplete Pedidos] Error populating select dropdown:', err);
    }
  }

  function onModalPedidoSelected() {
    if (typeof document === 'undefined') return;
    const sapVal = document.getElementById('t-pedido-sap')?.value.trim();
    if (!sapVal) return;
    
    const cache = (typeof global !== 'undefined' && global._cachePedidosSap) ? global._cachePedidosSap : _cachePedidosSap;
    const order = (cache || []).find(o => o.numero_pedido === sapVal);
    if (order) {
      const montoInput = document.getElementById('t-pedido-monto');
      if (montoInput) {
        montoInput.value = order.monto || '';
      }
    }
    
    validarPedidoConSAP(true);
  }

  function onQuickPedidoSelected(ticketId) {
    if (typeof document === 'undefined') return;
    const sapVal = document.getElementById(`quick-ped-sap-${ticketId}`)?.value.trim();
    if (!sapVal) return;
    
    const cache = (typeof global !== 'undefined' && global._cachePedidosSap) ? global._cachePedidosSap : _cachePedidosSap;
    const order = (cache || []).find(o => o.numero_pedido === sapVal);
    if (order) {
      const montoInput = document.getElementById(`quick-ped-monto-${ticketId}`);
      if (montoInput) {
        montoInput.value = order.monto || '';
      }
    }
    
    validarPedidoConSAP(false, ticketId);
  }

  function onModalCotizacionSelected() {
    if (typeof document === 'undefined') return;
    const sapVal = document.getElementById('t-cotizacion-sap')?.value.trim();
    if (!sapVal) return;
    
    const cache = (typeof global !== 'undefined' && global._cacheCotizacionesSap) ? global._cacheCotizacionesSap : _cacheCotizacionesSap;
    const quote = (cache || []).find(q => q.numero_cotizacion === sapVal);
    if (quote) {
      const montoInput = document.getElementById('t-cotizacion-monto');
      if (montoInput) {
        montoInput.value = quote.monto || '';
      }
    }
    
    validarCotizacionConSAP(true);
  }

  function onQuickCotizacionSelected(ticketId) {
    if (typeof document === 'undefined') return;
    const sapVal = document.getElementById(`quick-cot-sap-${ticketId}`)?.value.trim();
    if (!sapVal) return;
    
    const cache = (typeof global !== 'undefined' && global._cacheCotizacionesSap) ? global._cacheCotizacionesSap : _cacheCotizacionesSap;
    const quote = (cache || []).find(q => q.numero_cotizacion === sapVal);
    if (quote) {
      const montoInput = document.getElementById(`quick-cot-monto-${ticketId}`);
      if (montoInput) {
        montoInput.value = quote.monto || '';
      }
    }
    
    validarCotizacionConSAP(false, ticketId);
  }

  // ==========================================
  // 4. PARSING IA / OCR Y VALIDACIÓN DE PDFS
  // ==========================================

  async function autoExtraerDesdePdfPedido(file, isModal = true, ticketId = null) {
    if (!file || typeof document === 'undefined') return;
    
    _notify('Analizando PDF de pedido...', 'info');
    
    const tableContainerId = isModal ? 'pdf-pedido-extraction-table-container' : `quick-pdf-pedido-extraction-table-container-${ticketId}`;
    const tableContainer = document.getElementById(tableContainerId);
    if (tableContainer) {
      tableContainer.style.display = 'block';
      tableContainer.innerHTML = `
        <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:3rem; text-align:center; background:var(--bg-card); border:1px solid var(--border); border-radius:8px; margin-top:1rem;">
          <img src="logo_transparent.png" onerror="this.src='https://cdn-icons-png.flaticon.com/512/2885/2885417.png'" style="width:70px; height:70px; object-fit:contain; animation: pulse-opacity-pdf 1.5s ease-in-out infinite;" alt="Loading..." />
          <div style="margin-top:1.5rem; color:var(--text-primary); font-weight:600; font-size:0.95rem;">
            Analizando Documento...
          </div>
          <div style="margin-top:0.5rem; color:var(--text-muted); font-size:0.8rem;">
            La Inteligencia Artificial está leyendo las partidas del pedido
          </div>
          <style>
            @keyframes pulse-opacity-pdf {
              0% { opacity: 0.3; transform: scale(0.9); }
              50% { opacity: 1; transform: scale(1.1); }
              100% { opacity: 0.3; transform: scale(0.9); }
            }
          </style>
        </div>
      `;
    }
    
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
      });
      
      let extractedDoc = null;
      let extractedMonto = null;
      let detectedClientName = null;
      let isSapMatch = false;
      let cleanText = '';
      let isFileNameMatch = false;
      let extractedArticulos = [];
      let detallesViaje = null;
      let mainArticulos = [];
      let extrasArticulos = [];

      const orders = (typeof global !== 'undefined' && global._cachePedidosSap) ? global._cachePedidosSap : _cachePedidosSap;
      const tId = ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : null);
      const tkts = _getTickets();
      const ticket = tId ? tkts.find(t => t.id === tId) : null;
      const targetSapVal = isModal
        ? (document.getElementById('t-pedido-sap')?.value || (ticket ? ticket.pedidoSAP : '') || '').trim()
        : (document.getElementById(`quick-ped-sap-${tId}`)?.value || (ticket ? ticket.pedidoSAP : '') || '').trim();
      const targetClientName = isModal
        ? (document.getElementById('t-cliente')?.value || (ticket ? ticket.cliente : '') || '').trim()
        : (ticket ? ticket.cliente : '').trim();

      if (file.name) {
        if (targetSapVal && file.name.includes(targetSapVal)) {
          const found = (orders || []).find(o => String(o.numero_pedido).trim() === targetSapVal);
          if (found) {
            isFileNameMatch = true;
            isSapMatch = true;
            extractedDoc = found.numero_pedido;
            extractedMonto = found.monto;
            detectedClientName = found.cliente_nombre;
            console.log('[PDF Auto-Extract Pedido] Matched target pedido from filename via SAP cache:', found);
          } else {
            extractedDoc = targetSapVal;
          }
        } else {
          const fnMatch = file.name.match(/\b([123]10[0-9]{4})\b/) || file.name.match(/\b([0-9]{5,8})\b/);
          if (fnMatch) {
            const docNum = fnMatch[1];
            const found = (orders || []).find(o => o.numero_pedido === docNum);
            if (found) {
              isFileNameMatch = true;
              isSapMatch = true;
              extractedDoc = found.numero_pedido;
              extractedMonto = found.monto;
              detectedClientName = found.cliente_nombre;
              console.log('[PDF Auto-Extract Pedido] Matched pedido from filename via SAP cache:', found);
            } else {
              extractedDoc = docNum;
            }
          }
        }
      }

      let isAiExtracted = false;
      try {
        const response = await fetch('/api/extract-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64Data: base64 })
        });
        if (response.ok) {
          const result = await response.json();
          if (result.ai && result.data) {
            isAiExtracted = true;
            const aiPedido = result.data.numero_pedido ? String(result.data.numero_pedido).trim() : null;
            const aiCot = result.data.numero_cotizacion ? String(result.data.numero_cotizacion).trim() : null;
            const aiOc = result.data.orden_compra ? String(result.data.orden_compra).trim() : null;

            if (targetSapVal && (aiPedido === targetSapVal || aiCot === targetSapVal)) {
              extractedDoc = targetSapVal;
            } else {
              extractedDoc = extractedDoc || aiPedido || aiCot || aiOc || null;
            }

            extractedMonto = extractedMonto || result.data.monto || null;
            detectedClientName = detectedClientName || result.data.cliente || null;
            detallesViaje = result.data.detalles_viaje || null;
            extractedArticulos = result.data.articulos || [];
            console.log('[PDF Auto-Extract Pedido] AI Extracted Data:', result.data);
          } else if (result.text) {
            cleanText = result.text.replace(/\s+/g, ' ').trim();
          }
        }
      } catch (apiErr) {
        console.warn('[PDF Auto-Extract Pedido] Local backend extraction failed:', apiErr);
      }

      if (!cleanText && !isAiExtracted && typeof global !== 'undefined' && typeof global.extraerTextoPdf === 'function') {
        try {
          const text = await global.extraerTextoPdf(base64);
          cleanText = text.replace(/\s+/g, ' ').trim();
        } catch (pdfjsErr) {
          console.error('[PDF Auto-Extract Pedido] Browser PDF.js failed:', pdfjsErr);
        }
      }

      let detectedOrder = null;
      if (cleanText && orders) {
        // 1. Prioridad: ¿El texto contiene el número de pedido objetivo del formulario/ticket?
        if (targetSapVal) {
          const targetRgx = new RegExp(`\\b${targetSapVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
          if (targetRgx.test(cleanText)) {
            const matchTarget = orders.find(o => String(o.numero_pedido).trim() === targetSapVal);
            if (matchTarget) {
              detectedOrder = matchTarget;
              console.log('[PDF Auto-Extract Pedido] Matched target order from form in PDF text:', detectedOrder);
            } else {
              extractedDoc = targetSapVal;
            }
          }
        }

        // 2. Si no se detectó por objetivo, buscar en orders pero con delimitadores de palabra y filtrado de cliente
        if (!detectedOrder) {
          const candidates = [];
          for (const o of orders) {
            if (o.numero_pedido && String(o.numero_pedido).length >= 5) {
              const numStr = String(o.numero_pedido).trim();
              const rgx = new RegExp(`\\b${numStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
              if (rgx.test(cleanText)) {
                candidates.push(o);
              }
            }
          }

          if (candidates.length > 0) {
            // Si el cliente del ticket es conocido, dar máxima prioridad a la orden que coincida con el cliente
            if (targetClientName) {
              const targetClean = targetClientName.toLowerCase().replace(/[^a-z0-9]/g, '');
              const clientMatch = candidates.find(c => {
                if (!c.cliente_nombre) return false;
                const cClean = c.cliente_nombre.toLowerCase().replace(/[^a-z0-9]/g, '');
                return cClean.includes(targetClean) || targetClean.includes(cClean);
              });
              if (clientMatch) {
                detectedOrder = clientMatch;
              }
            }

            // Si aún no se decide, buscar coincidencia de monto en el texto
            if (!detectedOrder) {
              const montoMatch = candidates.find(c => {
                if (!c.monto) return false;
                const formattedMonto = Number(c.monto).toFixed(2);
                return cleanText.includes(formattedMonto) || cleanText.includes(Number(c.monto).toLocaleString('en-US', { minimumFractionDigits: 2 }));
              });
              detectedOrder = montoMatch || candidates[0];
            }
          }
        }
      }

      if (detectedOrder) {
        isSapMatch = true;
        extractedDoc = detectedOrder.numero_pedido;
        extractedMonto = detectedOrder.monto;
        detectedClientName = detectedOrder.cliente_nombre;
      } else if (cleanText) {
        if (targetSapVal && new RegExp(`\\b${targetSapVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(cleanText)) {
          extractedDoc = targetSapVal;
        } else {
          const docMatch = cleanText.match(/\b([123]10[0-9]{4})\b/) || cleanText.match(/\b([0-9]{5,8})\b/);
          extractedDoc = docMatch ? docMatch[1] : (extractedDoc || null);
        }
        
        const totalRegex = /(?:importe\s+total|total|importe|monto|neto)[:\s\$\-]*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2}))/gi;
        let match;
        let maxMonto = 0;
        while ((match = totalRegex.exec(cleanText)) !== null) {
          const val = parseFloat(match[1].replace(/,/g, ''));
          if (val > maxMonto) {
            maxMonto = val;
          }
        }
        if (maxMonto > 0) {
          extractedMonto = extractedMonto || maxMonto;
        }
      }

      // Extracción de artículos de las tablas del PDF (SIEMPRE que cleanText exista y no hayan venido de la AI)
      if (cleanText && (!extractedArticulos || extractedArticulos.length === 0)) {
        // Intento 1: Formato SAP PEDIDO CLIENTE / PED_TRI
        // Ej: 1 4,113.11 16.00 4,113.11 001 1 MET SENSOR DE TEMPERATURA...
        const itemRegexSap = /(?:(\d+(?:\.\d+)?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+)?(\d{3})\s+(\d+(?:\.\d+)?)\s+([A-Za-z0-9]{1,5})\s+(.*?)(?=\s+(?:ZFAC\d+|Item Code:|\d+(?:\.\d+)?\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+\d{3}|\d{3}\s+\d+|\bSubtotal:|\bImporte total:|$))/gi;
        let sapMatch;
        while ((sapMatch = itemRegexSap.exec(cleanText)) !== null) {
          const desc = (sapMatch[8] || '').trim();
          if (desc && desc.length > 2) {
            extractedArticulos.push({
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
        if (extractedArticulos.length === 0) {
          const itemRegex = /\b(\d{3})\s+(.*?)\s+(\d+(?:\.\d+)?)\s+([A-Za-z0-9]{1,5})\s+(\d+(?:\.\d+)?)\s+([A-Za-z0-9]{1,5})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\b/g;
          let itemMatch;
          while ((itemMatch = itemRegex.exec(cleanText)) !== null) {
            extractedArticulos.push({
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

        // Intento 3: Salvaguarda directa para Reembolso KM si existe en texto pero no fue capturado por tablas
        const cleanLower = cleanText.toLowerCase();
        const hasKmInText = (cleanLower.includes('reembolso') && (cleanLower.includes('km') || cleanLower.includes('casetas') || cleanLower.includes('kilometraje'))) || cleanLower.includes('reembolso km');
        const alreadyHasKm = extractedArticulos.some(a => {
          const d = (a.descripcion || '').toLowerCase();
          return (d.includes('reembolso') && (d.includes('km') || d.includes('casetas') || d.includes('kilometraje'))) || d.includes('reembolso km');
        });
        if (hasKmInText && !alreadyHasKm) {
          const kmSnippetMatch = cleanText.match(/(?:reembolso\s+(?:de\s+)?(?:km|kilometraje|casetas)[^\n\r]*|.*?(?:reembolso\s+km[^\n\r]*))/i);
          const kmSnippet = kmSnippetMatch ? kmSnippetMatch[0].trim() : 'Reembolso KM / Casetas';
          extractedArticulos.push({
            partida: 'KM',
            descripcion: kmSnippet,
            cantidad: 1,
            unidad_medida: 'MET',
            precio: 0,
            impuesto_porcentaje: 16,
            total: 0
          });
        }

        if (extractedArticulos.length > 0) {
          console.log('[PDF Auto-Extract Pedido] Extraídos articulos con Regex fallback:', extractedArticulos);
        }
      }

      // Extracción fallback de logística si no vino de la AI
      let cleanRuta = '';
      if (cleanText) {
        const expMatch = cleanText.match(/(?:Clase de expedición\s*:\s*|Dirección de entrega\s*:\s*|Envío a ocurre\s*:\s*)([^█\n\r]+)/i) ||
                         cleanText.match(/(?:Envío\s+(?:inmediato|a\s+ocurre)[^█\n\r]*)/i) ||
                         cleanText.match(/([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+)\s*-\s*([A-Za-zÁÉÍÓÚáéíóúñÑ\s,]+)\s*-\s*(\d+)\s*-\s*KM/i);
        if (expMatch) {
          let rawLog = expMatch[1] ? expMatch[1].trim() : expMatch[0].trim();
          cleanRuta = rawLog.split(/(?:Basado en|Permitir|Impreso por|Fecha de|Total|Subtotal)/i)[0].trim().replace(/[\.\s]+$/, '');
        }
      }

      if (!detallesViaje && cleanText) {
        let nHospedaje = 0;
        let nAlimento = 0;
        let nTraslado = 0;
        const hospMatches = cleanText.matchAll(/(?:hospedaje|noches?)[^\d]*(\d+)/gi);
        for (const hm of hospMatches) {
          const val = parseInt(hm[1], 10);
          if (val > 0 && val < 50) nHospedaje = Math.max(nHospedaje, val);
        }
        const alimMatches = cleanText.matchAll(/(?:alimentos?|comidas?)[^\d]*(\d+)/gi);
        for (const am of alimMatches) {
          const val = parseInt(am[1], 10);
          if (val > 0 && val < 50) nAlimento = Math.max(nAlimento, val);
        }
        const rutaMatch = cleanText.match(/([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+)\s*-\s*([A-Za-zÁÉÍÓÚáéíóúñÑ\s,]+)\s*-\s*(\d+)\s*-\s*KM/i);
        let origen = '';
        let destino = '';
        if (rutaMatch) {
          origen = rutaMatch[1].trim();
          destino = rutaMatch[2].trim();
          nTraslado = parseInt(rutaMatch[3], 10) || 0;
        }
        if (nHospedaje > 0 || nAlimento > 0 || nTraslado > 0 || origen || destino) {
          detallesViaje = {
            origen: origen || 'CDMX',
            destino: destino || '',
            num_hospedaje: nHospedaje,
            num_alimento: nAlimento,
            num_traslado: nTraslado
          };
        }
      }

      if (extractedDoc && !isSapMatch && orders) {
        const matchInCache = orders.find(o => o.numero_pedido === extractedDoc);
        if (matchInCache) {
          isSapMatch = true;
          extractedMonto = matchInCache.monto;
          detectedClientName = detectedClientName || matchInCache.cliente_nombre;
        }
      }

      const extraKeywords = ['consumibles', 'asistencia', 'casetas', 'viaticos', 'viáticos', 'reembolso', 'km', 'kilometraje', 'hospedaje', 'alimentos', 'traslado', 'logistica', 'logística', 'entrega', 'envio', 'envío', 'ocurre', 'flete'];
      if (extractedArticulos && extractedArticulos.length > 0) {
        extractedArticulos.forEach(art => {
          const desc = (art.descripcion || '').toLowerCase();
          if (extraKeywords.some(kw => desc.includes(kw))) {
            extrasArticulos.push(art);
          } else {
            mainArticulos.push(art);
          }
        });
      }

      const lastPdfData = {
        doc: extractedDoc,
        monto: extractedMonto,
        cliente: detectedClientName,
        detallesViaje: detallesViaje,
        isFileNameMatch: isFileNameMatch,
        isSapMatch: isSapMatch,
        cleanText: cleanText,
        articulos: extractedArticulos,
        mainArticulos: mainArticulos,
        ticketId: tId
      };
      if (typeof global !== 'undefined') {
        global._lastPdfPedidoExtracted = lastPdfData;
        global._lastPdfPedidoExtractedByTicket = global._lastPdfPedidoExtractedByTicket || {};
        const contextKey = isModal ? 'modal' : String(tId || 'default');
        global._lastPdfPedidoExtractedByTicket[contextKey] = lastPdfData;
      }

      if (isFileNameMatch) {
        _notify(`✅ Datos de pedido ${extractedDoc} extraídos del nombre del archivo.`, 'success');
      } else if (extractedDoc || extractedMonto) {
        let clientMsg = detectedClientName ? ` | Cliente: "${detectedClientName}"` : '';
        _notify(`⚠️ Datos extraídos del PDF (Pedido: ${extractedDoc || '?'}, Monto: $${extractedMonto || '?'}${clientMsg}).`, 'warning');
      } else {
        _notify('No se pudo extraer el folio o monto del PDF del pedido.', 'info');
      }

      if (tableContainer) {
        const generateTable = (title, icon, items) => {
          return `
            <div style="margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem;">
              <div style="font-weight:600; color:var(--text-secondary); margin-bottom: 0.5rem;">${icon} ${title} (${items.length})</div>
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
                    ${items.length > 0 ? items.map(art => `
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
                    `).join('') : `
                      <tr>
                        <td colspan="8" style="padding:12px 4px; text-align:center; color:var(--text-muted); font-style:italic;">No se pudieron extraer datos de la tabla.</td>
                      </tr>
                    `}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        };

        const articulosHtml = generateTable('Refacciones Necesarias', '📦', mainArticulos) + 
                              generateTable('Extras Extraídos', '📋', extrasArticulos);

        tableContainer.style.display = 'block';
        tableContainer.innerHTML = `
          <div class="pdf-data-table" style="background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:0.75rem; font-size:0.8rem; margin-top:0.5rem; display:flex; flex-direction:column; gap:0.5rem;">
            <div style="font-weight:600; color:var(--text-secondary); display:flex; justify-content:space-between; align-items:center;">
              <span>📋 Datos Extraídos del Archivo</span>
              <span style="font-size:0.7rem; padding:2px 6px; border-radius:4px; ${isFileNameMatch ? 'background:rgba(16,185,129,0.1); color:#10b981;' : (isSapMatch ? 'background:rgba(16,185,129,0.1); color:#10b981;' : 'background:rgba(245,158,11,0.1); color:#f59e0b;')} font-weight:600;">
                ${isFileNameMatch ? 'Nombre de Archivo + SAP' : (isSapMatch ? 'Coincidencia SAP' : 'Lectura AI/Texto')}
              </span>
            </div>
            <table style="width:100%; border-collapse:collapse; text-align:left;">
              <thead>
                <tr style="border-bottom:1px solid var(--border); color:var(--text-muted);">
                  <th style="padding:4px 8px; font-weight:500;">Dato</th>
                  <th style="padding:4px 8px; font-weight:500;">Valor Extraído</th>
                  <th style="padding:4px 8px; font-weight:500;">Origen</th>
                </tr>
              </thead>
              <tbody>
                <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                  <td style="padding:6px 8px; font-weight:600;">Folio / Doc SAP</td>
                  <td style="padding:6px 8px; font-family:monospace; color:var(--text-primary);">${extractedDoc || '—'}</td>
                  <td style="padding:6px 8px;"><span style="font-size:0.7rem;">${isFileNameMatch ? 'Nombre del archivo' : 'PDF AI'}</span></td>
                </tr>
                <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                  <td style="padding:6px 8px; font-weight:600;">Monto Total</td>
                  <td style="padding:6px 8px; color:var(--text-primary); font-weight:600;">${extractedMonto ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(extractedMonto) : '—'}</td>
                  <td style="padding:6px 8px;"><span style="font-size:0.7rem;">${isSapMatch ? 'Catálogo SAP' : 'PDF AI'}</span></td>
                </tr>
              </tbody>
            </table>
            ${articulosHtml}
            ${detallesViaje ? `
            <div style="margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem;">
              <div style="font-weight:600; color:var(--text-secondary); margin-bottom: 0.5rem;">✈️ Logística Extraída (Viáticos y Ruta)</div>
              <div style="overflow-x:auto;">
                <table style="width:100%; border-collapse:collapse; text-align:left; font-size:0.75rem;">
                  <thead>
                    <tr style="border-bottom:1px solid var(--border); color:var(--text-muted); white-space:nowrap;">
                      <th style="padding:4px 8px; font-weight:500;">Origen</th>
                      <th style="padding:4px 8px; font-weight:500;">Destino</th>
                      <th style="padding:4px 8px; font-weight:500;">Hospedajes</th>
                      <th style="padding:4px 8px; font-weight:500;">Alimentos</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                      <td style="padding:6px 8px;">${detallesViaje.origen || '—'}</td>
                      <td style="padding:6px 8px;">${detallesViaje.destino || '—'}</td>
                      <td style="padding:6px 8px;">${detallesViaje.num_hospedaje || 0}</td>
                      <td style="padding:6px 8px;">${detallesViaje.num_alimento || 0}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            ` : ''}
            ${cleanRuta && !detallesViaje ? `
            <div style="margin-top: 1rem; border-top: 1px solid var(--border); padding-top: 0.75rem;">
              <div style="font-weight:600; color:var(--text-secondary); margin-bottom: 0.5rem; display:flex; align-items:center; gap:6px;">
                <span>✈️ Logística y Envío</span>
              </div>
              <div style="padding:0.5rem 0.75rem; border-radius:6px; background:rgba(255,255,255,0.03); border:1px solid var(--border); font-size:0.75rem; color:var(--text-primary); display:flex; align-items:center; gap:8px;">
                <i data-lucide="truck" style="width:16px; height:16px; color:var(--accent); flex-shrink:0;"></i>
                <span>${cleanRuta}</span>
              </div>
            </div>
            ` : ''}
          </div>
        `;
      }

      const clearBtnId = isModal ? 'btn-clear-pdf-pedido-modal' : `btn-clear-pdf-pedido-quick-${ticketId}`;
      const clearBtn = document.getElementById(clearBtnId);
      if (clearBtn) clearBtn.style.display = 'flex';

      const sb = _getSb();
      if (sb) {
        setTimeout(async () => {
          try {
            const origenDatos = isFileNameMatch ? 'Nombre de Archivo + SAP' : (isSapMatch ? 'Catálogo SAP' : 'PDF AI');
            const finalTicketId = ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : null);
            
            let extrasParaGuardar = [...extrasArticulos];
            if (detallesViaje) {
               extrasParaGuardar.push({ isViajeData: true, ...detallesViaje });
            }
            
            let rutaGuardar = cleanRuta;
            if (!rutaGuardar && detallesViaje) {
              rutaGuardar = `${detallesViaje.origen || ''} - ${detallesViaje.destino || ''}`;
            }
            if (!rutaGuardar) {
              rutaGuardar = cleanText;
            }

            const insertData = {
              ticket_id: finalTicketId || null,
              folio_sap: extractedDoc,
              monto_total: extractedMonto,
              cliente: detectedClientName,
              ruta_servicio: rutaGuardar,
              conceptos: mainArticulos,
              extras: extrasParaGuardar,
              origen_datos: origenDatos
            };
            
            const { error } = await sb
              .from('pdf_extracciones_ai')
              .insert([insertData]);
              
            if (error) {
              console.error('[PDF Auto-Extract] Error guardando en Supabase (pdf_extracciones_ai):', error);
            } else {
              console.log('[PDF Auto-Extract] Datos guardados exitosamente en Supabase (pdf_extracciones_ai).');
            }
          } catch (dbErr) {
            console.error('[PDF Auto-Extract] Excepción guardando en Supabase:', dbErr);
          }
        }, 500);
      }

      validarPedidoConSAP(isModal, ticketId);
    } catch (err) {
      console.error('[PDF Auto-Extract Pedido] Error:', err);
      _notify('Error al leer el archivo PDF: ' + err.message, 'error');
    }
  }

  function clearPdfPedidoInput(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const fileInputId = isModal ? 't-pedido-pdf' : `quick-ped-pdf-${ticketId}`;
    const fileInput = document.getElementById(fileInputId);
    if (fileInput) {
      fileInput.value = '';
      if (typeof updateFileLabel === 'function') updateFileLabel(fileInput);
      else if (typeof global !== 'undefined' && typeof global.updateFileLabel === 'function') global.updateFileLabel(fileInput);
      else if (typeof window !== 'undefined' && typeof window.updateFileLabel === 'function') window.updateFileLabel(fileInput);
      else {
        const textSpan = fileInput.parentElement.querySelector('.file-label-text');
        if (textSpan) textSpan.textContent = 'Arrastra aquí o selecciona tu pedido (PDF)';
        const subSpan = fileInput.parentElement.querySelector('.file-sublabel-text');
        if (subSpan) subSpan.textContent = 'Haz clic o suelta el archivo PDF aquí';
        fileInput.parentElement.style.borderColor = 'var(--border)';
        fileInput.parentElement.style.color = 'var(--text-muted)';
        fileInput.parentElement.style.background = 'rgba(255,255,255,0.02)';
      }
    }

    const tableContainerId = isModal ? 'pdf-pedido-extraction-table-container' : `quick-pdf-pedido-extraction-table-container-${ticketId}`;
    const tableContainer = document.getElementById(tableContainerId);
    if (tableContainer) {
      tableContainer.innerHTML = '';
      tableContainer.style.display = 'none';
    }

    const clearBtnId = isModal ? 'btn-clear-pdf-pedido-modal' : `btn-clear-pdf-pedido-quick-${ticketId}`;
    const clearBtn = document.getElementById(clearBtnId);
    if (clearBtn) clearBtn.style.display = 'none';

    if (typeof global !== 'undefined') {
      const contextKey = isModal ? 'modal' : String(ticketId || 'default');
      if (global._lastPdfPedidoExtractedByTicket) {
        delete global._lastPdfPedidoExtractedByTicket[contextKey];
      }
      if (global._lastPdfPedidoExtracted && (global._lastPdfPedidoExtracted.ticketId === ticketId || !ticketId)) {
        global._lastPdfPedidoExtracted = null;
      }
    }

    validarPedidoConSAP(isModal, ticketId);
    _notify('Archivo PDF de pedido removido.', 'info');
  }

  async function validarPedidoConSAP(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const sb = _getSb();
    if (!sb) return;

    const sapInputId = isModal ? 't-pedido-sap' : `quick-ped-sap-${ticketId}`;
    const sapVal = document.getElementById(sapInputId)?.value.trim();

    const montoInputId = isModal ? 't-pedido-monto' : `quick-ped-monto-${ticketId}`;
    const montoInput = document.getElementById(montoInputId);
    const montoVal = montoInput ? parseFloat(montoInput.value) || 0 : 0;

    const statusDivId = isModal ? 't-pedido-sap-validation-status' : `quick-pedido-sap-validation-status-${ticketId}`;
    const statusDiv = document.getElementById(statusDivId);
    if (!statusDiv) return;

    const tId = ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : null);
    const tkts = _getTickets();
    const ticket = tId ? tkts.find(t => t.id === tId) : null;

    if (typeof global !== 'undefined') {
      global._pedidoSapBlockedState = global._pedidoSapBlockedState || {};
    }

    if (!sapVal) {
      statusDiv.style.display = 'none';
      statusDiv.innerHTML = '';
      if (typeof global !== 'undefined') {
        global._isPedidoSapBlocked = false;
        if (tId) global._pedidoSapBlockedState[tId] = false;
      }
      return;
    }

    statusDiv.style.display = 'block';
    statusDiv.innerHTML = '<div style="font-size:0.75rem; color:var(--text-muted); display:flex; align-items:center; gap:4px;"><i data-lucide="loader" class="rotating" style="width:12px; height:12px;"></i> Validando pedido con SAP...</div>';
    if (typeof lucide !== 'undefined') lucide.createIcons();

    try {
      const { data, error } = await sb.from('pedidos_sap').select('*').eq('numero_pedido', sapVal).maybeSingle();
      if (error) throw error;

      let orderData = data;
      if (!orderData && API_CONFIG.BASE_URL) {
        try {
          const liveRes = await fetch(`${API_CONFIG.BASE_URL}/sap/pedidos/${encodeURIComponent(sapVal)}/sync`);
          if (liveRes.ok) {
            const liveJson = await liveRes.json();
            if (liveJson && liveJson.ok && liveJson.pedido) {
              orderData = liveJson.pedido;
            }
          }
        } catch (_) {}
      }

      if (!orderData) {
        statusDiv.innerHTML = `
          <div style="padding:0.5rem 0.75rem; border-radius:6px; background:rgba(239,68,68,0.06); border:1px solid rgba(239,68,68,0.15); font-size:0.78rem; color:#ef4444; display:flex; flex-direction:column; gap:0.25rem;">
            <div style="font-weight:600; display:flex; align-items:center; gap:4px;"><i data-lucide="x-circle" style="width:14px; height:14px;"></i> Pedido no encontrado en SAP</div>
            <div style="font-size:0.72rem; color:var(--text-muted);">Verifique el número ingresado o presione "Sincronizar con SAP".</div>
          </div>
        `;
        if (typeof global !== 'undefined') {
          global._isPedidoSapBlocked = true;
          if (tId) global._pedidoSapBlockedState[tId] = true;
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
        return;
      }

      const sapMonto = Number(orderData.monto) || 0;
      const sapCliente = orderData.cliente_nombre || '';
      const sapFecha = orderData.fecha ? new Date(orderData.fecha).toLocaleDateString('es-MX') : '—';
      
      let isMontoMatch = Math.abs(montoVal - sapMonto) < 0.05;
      
      const tClientName = isModal
        ? (document.getElementById('t-cliente')?.value || (ticket ? ticket.cliente : ''))
        : (ticket ? ticket.cliente : '');

      let isClientMatch = true;
      if (tClientName) {
        const tClientClean = String(tClientName).toLowerCase().replace(/[^a-z0-9]/g, '');
        const sClientClean = String(sapCliente).toLowerCase().replace(/[^a-z0-9]/g, '');
        isClientMatch = tClientClean.includes(sClientClean) || sClientClean.includes(tClientClean);
      }

      const contextKey = isModal ? 'modal' : String(tId || 'default');
      const fileInputId = isModal ? 't-pedido-pdf' : `quick-ped-pdf-${ticketId}`;
      const fileInput = document.getElementById(fileInputId);
      const hasFileInInput = !!(fileInput && fileInput.files && fileInput.files.length > 0);

      const pdfData = typeof global !== 'undefined'
        ? ((global._lastPdfPedidoExtractedByTicket && global._lastPdfPedidoExtractedByTicket[contextKey]) ||
           (global._lastPdfPedidoExtracted && (global._lastPdfPedidoExtracted.ticketId === tId || (!global._lastPdfPedidoExtracted.ticketId && hasFileInInput)) ? global._lastPdfPedidoExtracted : null))
        : null;
      const hasPdf = !!pdfData && (hasFileInInput || (pdfData.ticketId && pdfData.ticketId === tId));
      
      let isPdfDocMatch = true;
      let isPdfMontoMatch = true;
      let isPdfClientMatch = true;

      if (hasPdf) {
        const sapValClean = String(sapVal).trim();
        const docClean = String(pdfData.doc || '').trim();
        const textHasDoc = pdfData.cleanText && new RegExp(`\\b${sapValClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(pdfData.cleanText);
        isPdfDocMatch = (docClean === sapValClean) || !!textHasDoc;

        const montoNum = pdfData.monto ? Number(pdfData.monto) : null;
        let textHasMonto = false;
        if (pdfData.cleanText && sapMonto > 0) {
          const montoStr1 = sapMonto.toFixed(2);
          const montoStr2 = sapMonto.toLocaleString('en-US', { minimumFractionDigits: 2 });
          const montoStr3 = sapMonto.toLocaleString('es-MX', { minimumFractionDigits: 2 });
          textHasMonto = pdfData.cleanText.includes(montoStr1) || pdfData.cleanText.includes(montoStr2) || pdfData.cleanText.includes(montoStr3);
        }
        isPdfMontoMatch = (montoNum ? Math.abs(montoNum - sapMonto) < 0.05 : false) || textHasMonto;

        if (pdfData.cliente) {
          const pClientClean = String(pdfData.cliente).toLowerCase().replace(/[^a-z0-9]/g, '');
          const sClientClean = String(sapCliente).toLowerCase().replace(/[^a-z0-9]/g, '');
          isPdfClientMatch = pClientClean.includes(sClientClean) || sClientClean.includes(pClientClean);
        }
        if (!isPdfClientMatch && pdfData.cleanText && sapCliente) {
          const clientWords = String(sapCliente).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !['para','como','este','sa','cv','sadecv'].includes(w));
          const matchedWords = clientWords.filter(w => pdfData.cleanText.toLowerCase().includes(w));
          if (matchedWords.length >= Math.min(2, Math.max(1, clientWords.length))) {
            isPdfClientMatch = true;
          }
        }
      }

      let matchCount = 0;
      if (isPdfDocMatch) matchCount++;
      if (isPdfMontoMatch) matchCount++;
      if (isPdfClientMatch) matchCount++;

      const isFormSapMatch = isMontoMatch && isClientMatch;
      // Si Formulario y SAP coinciden plenamente, no se bloquea al usuario por temas de OCR
      const isBlocked = !isFormSapMatch || (hasPdf && !isPdfDocMatch && matchCount === 0 && !isFormSapMatch);
      if (typeof global !== 'undefined') {
        global._isPedidoSapBlocked = isBlocked;
        if (tId) global._pedidoSapBlockedState[tId] = isBlocked;
      }

      let comparisonTableHtml = '';
      if (hasPdf) {
        comparisonTableHtml = `
          <table style="width:100%; border-collapse:collapse; margin-top:0.4rem; font-size:0.7rem; text-align:left; border:1px solid ${isBlocked ? 'rgba(239,68,68,0.2)' : 'var(--border)'}; background:rgba(0,0,0,0.15); border-radius:6px; overflow:hidden;">
            <thead>
              <tr style="background:rgba(255,255,255,0.02); color:var(--text-muted); border-bottom:1px solid ${isBlocked ? 'rgba(239,68,68,0.2)' : 'var(--border)'};">
                <th style="padding:4px 6px; font-weight:500;">Dato</th>
                <th style="padding:4px 6px; font-weight:500;">En Formulario</th>
                <th style="padding:4px 6px; font-weight:500;">Extraído de PDF</th>
                <th style="padding:4px 6px; font-weight:500;">Registrado en SAP</th>
                <th style="padding:4px 6px; font-weight:500; text-align:center;">Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                <td style="padding:5px 6px; font-weight:600; color:var(--text-secondary);">Folio / Doc</td>
                <td style="padding:5px 6px; font-family:monospace;">${sapVal}</td>
                <td style="padding:5px 6px; font-family:monospace; color:${isPdfDocMatch ? '#10b981' : '#ef4444'};">${pdfData.doc || '—'}</td>
                <td style="padding:5px 6px; font-family:monospace;">${sapVal}</td>
                <td style="padding:5px 6px; text-align:center; color:${isPdfDocMatch ? '#10b981' : '#ef4444'};"><i data-lucide="${isPdfDocMatch ? 'check-circle' : 'alert-triangle'}" style="width:14px; height:14px; display:inline-block;"></i></td>
              </tr>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                <td style="padding:5px 6px; font-weight:600; color:var(--text-secondary);">Monto Total</td>
                <td style="padding:5px 6px;">${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(montoVal)}</td>
                <td style="padding:5px 6px; color:${isPdfMontoMatch ? 'var(--text-primary)' : '#ef4444'};">${pdfData.monto ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(pdfData.monto) : '—'}</td>
                <td style="padding:5px 6px;">${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(sapMonto)}</td>
                <td style="padding:5px 6px; text-align:center; color:${isMontoMatch && isPdfMontoMatch ? '#10b981' : '#ef4444'};"><i data-lucide="${isMontoMatch && isPdfMontoMatch ? 'check-circle' : 'alert-triangle'}" style="width:14px; height:14px; display:inline-block;"></i></td>
              </tr>
              <tr>
                <td style="padding:5px 6px; font-weight:600; color:var(--text-secondary);">Cliente</td>
                <td style="padding:5px 6px; white-space:nowrap; max-width:80px; overflow:hidden; text-overflow:ellipsis;" title="${tClientName || ''}">${tClientName || '—'}</td>
                <td style="padding:5px 6px; white-space:nowrap; max-width:80px; overflow:hidden; text-overflow:ellipsis; color:${isPdfClientMatch ? 'var(--text-primary)' : '#f59e0b'};" title="${pdfData.cliente || ''}">${pdfData.cliente || '—'}</td>
                <td style="padding:5px 6px; white-space:nowrap; max-width:80px; overflow:hidden; text-overflow:ellipsis;" title="${sapCliente}">${sapCliente}</td>
                <td style="padding:5px 6px; text-align:center; color:${isClientMatch && isPdfClientMatch ? '#10b981' : '#f59e0b'};"><i data-lucide="${isClientMatch && isPdfClientMatch ? 'check-circle' : 'alert-triangle'}" style="width:14px; height:14px; display:inline-block;"></i></td>
              </tr>
            </tbody>
          </table>
        `;
      }

      if (isBlocked) {
        statusDiv.innerHTML = `
          <div style="padding:0.6rem 0.8rem; border-radius:8px; background:rgba(239,68,68,0.05); border:1px solid rgba(239,68,68,0.15); font-size:0.78rem; color:#ef4444; display:flex; flex-direction:column; gap:0.3rem;">
            <div style="font-weight:600; display:flex; align-items:center; gap:4px;"><i data-lucide="alert-octagon" style="width:14px; height:14px;"></i> Discrepancia Crítica Detectada</div>
            <div style="font-size:0.74rem; color:var(--text-muted);">Los datos ingresados no coinciden con la información oficial de SAP. Verifique el número de pedido o monto.</div>
            ${comparisonTableHtml}
            <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">Fecha SAP: ${sapFecha}</div>
          </div>
        `;
      } else if (hasPdf && matchCount < 2) {
        statusDiv.innerHTML = `
          <div style="padding:0.6rem 0.8rem; border-radius:8px; background:rgba(245,158,11,0.05); border:1px solid rgba(245,158,11,0.18); font-size:0.78rem; color:#f59e0b; display:flex; flex-direction:column; gap:0.3rem;">
            <div style="font-weight:600; display:flex; align-items:center; gap:4px;"><i data-lucide="check-circle" style="width:14px; height:14px; color:#10b981;"></i> Pedido SAP Verificado Oficialmente</div>
            <div style="font-size:0.74rem; color:var(--text-secondary);">El número de pedido y monto coinciden plenamente con el catálogo oficial de SAP. La lectura automática del PDF arrojó datos referenciales, pero la información de SAP es válida.</div>
            ${comparisonTableHtml}
            <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">Fecha SAP: ${sapFecha}</div>
          </div>
        `;
      } else {
        statusDiv.innerHTML = `
          <div style="padding:0.6rem 0.8rem; border-radius:8px; background:rgba(16,185,129,0.05); border:1px solid rgba(16,185,129,0.15); font-size:0.78rem; color:#10b981; display:flex; flex-direction:column; gap:0.3rem;">
            <div style="font-weight:600; display:flex; align-items:center; gap:4px;"><i data-lucide="check-circle" style="width:14px; height:14px;"></i> Pedido Validado con SAP</div>
            <div style="font-size:0.74rem; color:var(--text-muted);">${hasPdf ? 'El formulario, el archivo PDF y SAP coinciden plenamente.' : 'Información verificada con el catálogo oficial de SAP.'}</div>
            ${comparisonTableHtml}
            <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">Fecha SAP: ${sapFecha}</div>
          </div>
        `;
      }

      if (typeof lucide !== 'undefined') lucide.createIcons();
    } catch (errVal) {
      console.error('[SAP Validation Pedido] Error querying Supabase:', errVal);
      statusDiv.style.display = 'none';
      if (typeof global !== 'undefined') {
        global._isPedidoSapBlocked = true;
        if (tId) global._pedidoSapBlockedState[tId] = true;
      }
    }
  }

  async function syncSapPedidoManual(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const btnId = isModal ? 'btn-sync-sap-ped-modal' : `btn-sync-sap-ped-quick-${ticketId}`;
    const btn = document.getElementById(btnId);
    try {
      await sincronizarConGitHub('pedidos', btn);
    } catch (err) {
      console.error('[SAP Sync Manual Pedidos] Error:', err);
      _notify('Error al sincronizar pedidos con SAP: ' + err.message, 'error');
    }
  }

  async function autoExtraerDesdePdfCotizacion(file, isModal = true, ticketId = null) {
    if (!file || typeof document === 'undefined') return;
    
    _notify('Analizando PDF de cotización...', 'info');
    
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
      });
      
      let extractedDoc = null;
      let extractedMonto = null;
      let detectedClientName = null;
      let isSapMatch = false;
      let cleanText = '';
      let isFileNameMatch = false;

      const quotes = (typeof global !== 'undefined' && global._cacheCotizacionesSap) ? global._cacheCotizacionesSap : _cacheCotizacionesSap;
      const tId = ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : null);
      const tkts = _getTickets();
      const ticket = tId ? tkts.find(t => t.id === tId) : null;
      const targetCotVal = isModal
        ? (document.getElementById('t-cotizacion-sap')?.value || (ticket ? ticket.cotizacionSAP : '') || '').trim()
        : (document.getElementById(`quick-cot-sap-${tId}`)?.value || (ticket ? ticket.cotizacionSAP : '') || '').trim();
      const targetClientName = isModal
        ? (document.getElementById('t-cliente')?.value || (ticket ? ticket.cliente : '') || '').trim()
        : (ticket ? ticket.cliente : '').trim();

      if (file.name) {
        if (targetCotVal && file.name.includes(targetCotVal)) {
          const found = (quotes || []).find(q => String(q.numero_cotizacion).trim() === targetCotVal);
          if (found) {
            isFileNameMatch = true;
            isSapMatch = true;
            extractedDoc = found.numero_cotizacion;
            extractedMonto = found.monto;
            detectedClientName = found.cliente;
            console.log('[PDF Auto-Extract] Matched target quotation from filename via SAP cache:', found);
          } else {
            extractedDoc = targetCotVal;
          }
        } else {
          const fnMatch = file.name.match(/\b([123]10[0-9]{4})\b/) || file.name.match(/\b([0-9]{7})\b/);
          if (fnMatch) {
            const docNum = fnMatch[1];
            const found = (quotes || []).find(q => q.numero_cotizacion === docNum);
            if (found) {
              isFileNameMatch = true;
              isSapMatch = true;
              extractedDoc = found.numero_cotizacion;
              extractedMonto = found.monto;
              detectedClientName = found.cliente;
              console.log('[PDF Auto-Extract] Matched quotation from filename via SAP cache:', found);
            } else {
              extractedDoc = docNum;
            }
          }
        }
      }

      if (!isFileNameMatch) {
        try {
          const response = await fetch('/api/extract-pdf', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ base64Data: base64 })
          });
          
          if (response.ok) {
            const result = await response.json();
            if (result.ai && result.data) {
              const aiCot = result.data.numero_cotizacion ? String(result.data.numero_cotizacion).trim() : null;
              const aiPed = result.data.numero_pedido ? String(result.data.numero_pedido).trim() : null;
              if (targetCotVal && (aiCot === targetCotVal || aiPed === targetCotVal)) {
                extractedDoc = targetCotVal;
              } else {
                extractedDoc = aiCot || aiPed || null;
              }
              extractedMonto = result.data.monto || null;
              detectedClientName = result.data.cliente || null;
            } else if (result.text) {
              cleanText = result.text.replace(/\s+/g, ' ').trim();
            }
          }
        } catch (apiErr) {
          console.warn('[PDF Auto-Extract] Local backend extraction failed:', apiErr);
        }

        if (!cleanText && !extractedDoc && typeof global !== 'undefined' && typeof global.extraerTextoPdf === 'function') {
          try {
            const text = await global.extraerTextoPdf(base64);
            cleanText = text.replace(/\s+/g, ' ').trim();
          } catch (pdfjsErr) {
            console.error('[PDF Auto-Extract] Browser PDF.js failed:', pdfjsErr);
          }
        }

        console.log('[PDF Auto-Extract] Processing text parsing via Regex rules...');
        
        let detectedQuote = null;
        if (cleanText && quotes) {
          // 1. Prioridad: ¿El texto contiene la cotización objetivo?
          if (targetCotVal) {
            const targetRgx = new RegExp(`\\b${targetCotVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
            if (targetRgx.test(cleanText)) {
              const matchTarget = quotes.find(q => String(q.numero_cotizacion).trim() === targetCotVal);
              if (matchTarget) {
                detectedQuote = matchTarget;
                console.log('[PDF Auto-Extract] Matched target quotation from form in PDF text:', detectedQuote);
              } else {
                extractedDoc = targetCotVal;
              }
            }
          }

          // 2. Si no se detectó por objetivo, buscar con word boundaries y scoring de cliente
          if (!detectedQuote) {
            const candidates = [];
            for (const q of quotes) {
              if (q.numero_cotizacion && String(q.numero_cotizacion).length >= 5) {
                const numStr = String(q.numero_cotizacion).trim();
                const rgx = new RegExp(`\\b${numStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
                if (rgx.test(cleanText)) {
                  candidates.push(q);
                }
              }
            }

            if (candidates.length > 0) {
              if (targetClientName) {
                const targetClean = targetClientName.toLowerCase().replace(/[^a-z0-9]/g, '');
                const clientMatch = candidates.find(c => {
                  if (!c.cliente) return false;
                  const cClean = c.cliente.toLowerCase().replace(/[^a-z0-9]/g, '');
                  return cClean.includes(targetClean) || targetClean.includes(cClean);
                });
                if (clientMatch) detectedQuote = clientMatch;
              }
              if (!detectedQuote) {
                const montoMatch = candidates.find(c => {
                  if (!c.monto) return false;
                  const formattedMonto = Number(c.monto).toFixed(2);
                  return cleanText.includes(formattedMonto) || cleanText.includes(Number(c.monto).toLocaleString('en-US', { minimumFractionDigits: 2 }));
                });
                detectedQuote = montoMatch || candidates[0];
              }
            }
          }
        }

        if (detectedQuote) {
          isSapMatch = true;
          extractedDoc = detectedQuote.numero_cotizacion;
          extractedMonto = detectedQuote.monto;
          detectedClientName = detectedQuote.cliente;
        } else if (cleanText) {
          if (targetCotVal && new RegExp(`\\b${targetCotVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(cleanText)) {
            extractedDoc = targetCotVal;
          } else {
            const docMatch = cleanText.match(/\b([123]10[0-9]{4})\b/) || cleanText.match(/\b([0-9]{7})\b/);
            extractedDoc = docMatch ? docMatch[1] : (extractedDoc || null);
          }
          
          const totalRegex = /(?:importe\s+total|total|importe|monto|neto)[:\s\$\-]*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2}))/gi;
          let match;
          let maxMonto = 0;
          while ((match = totalRegex.exec(cleanText)) !== null) {
            const val = parseFloat(match[1].replace(/,/g, ''));
            if (val > maxMonto) {
              maxMonto = val;
            }
          }
          if (maxMonto > 0) {
            extractedMonto = maxMonto;
          }
          
          try {
            const clients = _getClientesDb();
            const ccMatch = cleanText.match(/\b(CL[0-9]{2,6})\b/i);
            if (ccMatch) {
              const found = clients.find(c => String(c.id).toLowerCase() === ccMatch[1].toLowerCase());
              if (found) {
                detectedClientName = found.nombre;
              }
            }
            if (!detectedClientName) {
              for (const c of clients) {
                if (c.nombre && cleanText.toLowerCase().includes(c.nombre.toLowerCase())) {
                  detectedClientName = c.nombre;
                  break;
                }
              }
            }
          } catch(e) {}
        }
      }

      if (extractedDoc && !isSapMatch && quotes) {
        const matchInCache = quotes.find(q => q.numero_cotizacion === extractedDoc);
        if (matchInCache) {
          isSapMatch = true;
          extractedMonto = matchInCache.monto;
          detectedClientName = matchInCache.cliente;
        }
      }

      const lastPdfData = {
        doc: extractedDoc,
        monto: extractedMonto,
        cliente: detectedClientName,
        isFileNameMatch: isFileNameMatch,
        isSapMatch: isSapMatch,
        cleanText: cleanText,
        ticketId: tId
      };
      if (typeof global !== 'undefined') {
        global._lastPdfExtracted = lastPdfData;
        global._lastPdfExtractedByTicket = global._lastPdfExtractedByTicket || {};
        const contextKey = isModal ? 'modal' : String(tId || 'default');
        global._lastPdfExtractedByTicket[contextKey] = lastPdfData;
      }

      if (isFileNameMatch) {
        _notify(`✅ Datos de cotización ${extractedDoc} extraídos del nombre del archivo.`, 'success');
      } else if (extractedDoc || extractedMonto) {
        let clientMsg = detectedClientName ? ` | Cliente: "${detectedClientName}"` : '';
        _notify(`⚠️ Datos extraídos del PDF (Doc: ${extractedDoc || '?'}, Monto: $${extractedMonto || '?'}${clientMsg}).`, 'warning');
      } else {
        _notify('No se pudo extraer el folio o monto del PDF.', 'info');
      }

      const tableContainerId = isModal ? 'pdf-extraction-table-container' : `quick-pdf-extraction-table-container-${ticketId}`;
      const tableContainer = document.getElementById(tableContainerId);
      if (tableContainer) {
        tableContainer.style.display = 'block';
        tableContainer.innerHTML = `
          <div class="pdf-data-table" style="background:var(--bg-card); border:1px solid var(--border); border-radius:8px; padding:0.75rem; font-size:0.8rem; margin-top:0.5rem; display:flex; flex-direction:column; gap:0.5rem;">
            <div style="font-weight:600; color:var(--text-secondary); display:flex; justify-content:space-between; align-items:center;">
              <span>📋 Datos Extraídos del Archivo</span>
              <span style="font-size:0.7rem; padding:2px 6px; border-radius:4px; ${isFileNameMatch ? 'background:rgba(16,185,129,0.1); color:#10b981;' : (isSapMatch ? 'background:rgba(16,185,129,0.1); color:#10b981;' : 'background:rgba(245,158,11,0.1); color:#f59e0b;')} font-weight:600;">
                ${isFileNameMatch ? 'Nombre de Archivo + SAP' : (isSapMatch ? 'Coincidencia SAP' : 'Lectura de Texto')}
              </span>
            </div>
            <table style="width:100%; border-collapse:collapse; text-align:left;">
              <thead>
                <tr style="border-bottom:1px solid var(--border); color:var(--text-muted);">
                  <th style="padding:4px 8px; font-weight:500;">Dato</th>
                  <th style="padding:4px 8px; font-weight:500;">Valor Extraído</th>
                  <th style="padding:4px 8px; font-weight:500;">Origen</th>
                </tr>
              </thead>
              <tbody>
                <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                  <td style="padding:6px 8px; font-weight:600;">Folio / Doc SAP</td>
                  <td style="padding:6px 8px; font-family:monospace; color:var(--text-primary);">${extractedDoc || '—'}</td>
                  <td style="padding:6px 8px;"><span style="font-size:0.7rem;">${isFileNameMatch ? 'Nombre del archivo' : 'Texto del PDF'}</span></td>
                </tr>
                <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                  <td style="padding:6px 8px; font-weight:600;">Monto Total</td>
                  <td style="padding:6px 8px; color:var(--text-primary); font-weight:600;">${extractedMonto ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(extractedMonto) : '—'}</td>
                  <td style="padding:6px 8px;"><span style="font-size:0.7rem;">${isSapMatch ? 'Catálogo SAP' : 'Texto del PDF'}</span></td>
                </tr>
                <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                  <td style="padding:6px 8px; font-weight:600;">Cliente</td>
                  <td style="padding:6px 8px; color:var(--text-primary);">${detectedClientName || '—'}</td>
                  <td style="padding:6px 8px;"><span style="font-size:0.7rem;">${isSapMatch ? 'Catálogo SAP' : 'Texto del PDF'}</span></td>
                </tr>
              </tbody>
            </table>
            <details style="margin-top:0.25rem; color:var(--text-muted); font-size:0.72rem;">
              <summary style="cursor:pointer; user-select:none; font-weight:500;">🔍 Ver texto extraído (Diagnóstico)</summary>
              <pre style="margin-top:0.25rem; white-space:pre-wrap; background:rgba(0,0,0,0.15); padding:0.5rem; border-radius:4px; max-height:150px; overflow-y:auto; font-family:monospace; color:var(--text-secondary); border:1px solid var(--border);">${cleanText || (isFileNameMatch ? '(Sincronizado directamente desde catálogo SAP usando el nombre del archivo)' : '(Vacío)')}</pre>
            </details>
          </div>
        `;
      }

      validarCotizacionConSAP(isModal, ticketId);
    } catch (err) {
      console.error('[PDF Auto-Extract] Error reading/parsing PDF:', err);
      _notify('Error al leer el archivo PDF.', 'error');
    }
  }

  function clearPdfInput(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const inputId = isModal ? 't-cotizacion-pdf' : `quick-cot-pdf-${ticketId}`;
    const input = document.getElementById(inputId);
    if (input) {
      input.value = '';
      if (typeof updateFileLabel === 'function') updateFileLabel(input);
      else if (typeof global !== 'undefined' && typeof global.updateFileLabel === 'function') global.updateFileLabel(input);
    }
    
    const tableId = isModal ? 'pdf-extraction-table-container' : `quick-pdf-extraction-table-container-${ticketId}`;
    const tableContainer = document.getElementById(tableId);
    if (tableContainer) {
      tableContainer.style.display = 'none';
      tableContainer.innerHTML = '';
    }
    
    if (typeof global !== 'undefined') {
      const contextKey = isModal ? 'modal' : String(ticketId || 'default');
      if (global._lastPdfExtractedByTicket) {
        delete global._lastPdfExtractedByTicket[contextKey];
      }
      if (global._lastPdfExtracted && (global._lastPdfExtracted.ticketId === ticketId || !ticketId)) {
        global._lastPdfExtracted = null;
      }
    }

    validarCotizacionConSAP(isModal, ticketId);
    _notify('Archivo PDF removido.', 'info');
  }

  function checkPdfSapMatchCount(sapVal, montoVal, tClientName) {
    const pdfData = typeof global !== 'undefined' ? global._lastPdfExtracted : null;
    if (!pdfData) return 3;
    
    const quotes = (typeof global !== 'undefined' && global._cacheCotizacionesSap) ? global._cacheCotizacionesSap : _cacheCotizacionesSap;
    const found = (quotes || []).find(q => q.numero_cotizacion === sapVal);
    if (!found) return 0;
    
    const sapMonto = Number(found.monto) || 0;
    const sapCliente = found.cliente || '';
    
    let isPdfDocMatch = String(pdfData.doc || '').trim() === String(sapVal).trim();
    let isPdfMontoMatch = pdfData.monto ? Math.abs(Number(pdfData.monto) - sapMonto) < 0.05 : true;
    
    let isPdfClientMatch = true;
    if (pdfData.cliente) {
      const pClientClean = String(pdfData.cliente).toLowerCase().replace(/[^a-z0-9]/g, '');
      const sClientClean = String(sapCliente).toLowerCase().replace(/[^a-z0-9]/g, '');
      isPdfClientMatch = pClientClean.includes(sClientClean) || sClientClean.includes(pClientClean);
    }
    
    let matchCount = 0;
    if (isPdfDocMatch) matchCount++;
    if (isPdfMontoMatch) matchCount++;
    if (isPdfClientMatch) matchCount++;
    
    return matchCount;
  }

  async function validarCotizacionConSAP(isModal = true, ticketId = null) {
    if (typeof document === 'undefined') return;
    const sb = _getSb();
    if (!sb) return;

    const sapInputId = isModal ? 't-cotizacion-sap' : `quick-cot-sap-${ticketId}`;
    const montoInputId = isModal ? 't-cotizacion-monto' : `quick-cot-monto-${ticketId}`;
    const statusDivId = isModal ? 't-sap-validation-status' : `quick-sap-validation-status-${ticketId}`;

    const sapVal = document.getElementById(sapInputId)?.value.trim();
    const montoVal = parseFloat(document.getElementById(montoInputId)?.value) || 0;
    const statusDiv = document.getElementById(statusDivId);

    if (!statusDiv) return;

    const tId = ticketId || (typeof editandoTicketId !== 'undefined' ? editandoTicketId : null);
    const btnId = `btn-pasar-cotizacion-${tId}`;
    const btn = document.getElementById(btnId);

    const pdfInputId = isModal ? 't-cotizacion-pdf' : `quick-cot-pdf-${tId}`;
    const fileInput = document.getElementById(pdfInputId);
    
    const tkts = _getTickets();
    const ticket = tId ? tkts.find(t => t.id === tId) : null;
    const hasUploadedFile = (fileInput && fileInput.files.length > 0) || (ticket && ticket.pdfCotizacion);

    if (!sapVal) {
      statusDiv.style.display = 'none';
      statusDiv.innerHTML = '';
      if (btn) {
        const bypass = typeof global !== 'undefined' && global.isTemporaryNoQuotePeriodActive && global.isTemporaryNoQuotePeriodActive();
        btn.disabled = !bypass;
        btn.style.opacity = bypass ? '1' : '0.5';
        btn.style.cursor = bypass ? 'pointer' : 'not-allowed';
      }
      return;
    }

    statusDiv.style.display = 'block';
    statusDiv.innerHTML = '<div style="font-size:0.75rem; color:var(--text-muted); display:flex; align-items:center; gap:4px;"><i data-lucide="loader" class="rotating" style="width:12px; height:12px;"></i> Validando con SAP...</div>';
    if (typeof lucide !== 'undefined') lucide.createIcons();

    try {
      const { data, error } = await sb.from('cotizaciones_sap').select('*').eq('numero_cotizacion', sapVal).maybeSingle();
      
      if (error) throw error;

      let quoteData = data;
      if (!quoteData && API_CONFIG.BASE_URL) {
        try {
          const liveRes = await fetch(`${API_CONFIG.BASE_URL}/sap/cotizaciones/${encodeURIComponent(sapVal)}/sync`);
          if (liveRes.ok) {
            const liveJson = await liveRes.json();
            if (liveJson && liveJson.ok && liveJson.cotizacion) {
              quoteData = liveJson.cotizacion;
            }
          }
        } catch (_) {}
      }

      if (!quoteData) {
        statusDiv.innerHTML = `
          <div style="padding:0.5rem 0.75rem; border-radius:6px; background:rgba(239,68,68,0.06); border:1px solid rgba(239,68,68,0.15); font-size:0.78rem; color:#ef4444; display:flex; flex-direction:column; gap:0.25rem;">
            <div style="font-weight:600; display:flex; align-items:center; gap:4px;"><i data-lucide="x-circle" style="width:14px; height:14px;"></i> Cotización no encontrada en SAP</div>
            <div style="font-size:0.72rem; color:var(--text-muted);">Verifique el número ingresado o presione "Sincronizar con SAP".</div>
          </div>
        `;
        if (btn) {
          const bypass = typeof global !== 'undefined' && global.isTemporaryNoQuotePeriodActive && global.isTemporaryNoQuotePeriodActive();
          btn.disabled = !bypass;
          btn.style.opacity = bypass ? '1' : '0.5';
          btn.style.cursor = bypass ? 'pointer' : 'not-allowed';
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
        return;
      }

      const sapMonto = Number(quoteData.monto) || 0;
      const sapCliente = quoteData.cliente || '';
      const sapFecha = quoteData.fecha ? new Date(quoteData.fecha).toLocaleDateString('es-MX') : '—';
      
      // Auto-completar monto si estaba vacío o en 0 pero en Supabase ya tiene un valor válido
      if ((!montoVal || montoVal === 0) && sapMonto > 0 && montoInput) {
        montoInput.value = sapMonto.toFixed(2);
        montoVal = sapMonto;
      }

      // Actualizar cache local si la cotización tenía monto desactualizado
      if (typeof global !== 'undefined' && global._cacheCotizacionesSap) {
        const cached = global._cacheCotizacionesSap.find(q => String(q.numero_cotizacion) === String(sapVal));
        if (cached && Number(cached.monto) !== sapMonto) {
          cached.monto = sapMonto;
          if (typeof global.saveCatalogOffline === 'function') {
            global.saveCatalogOffline('eurorep_cotizaciones_sap', global._cacheCotizacionesSap);
          }
        }
      }
      
      let isMontoMatch = Math.abs(montoVal - sapMonto) < 0.05;
      
      const tClientName = isModal
        ? (document.getElementById('t-cliente')?.value || (ticket ? ticket.cliente : ''))
        : (ticket ? ticket.cliente : '');

      let isClientMatch = true;
      if (tClientName) {
        const tClientClean = String(tClientName).toLowerCase().replace(/[^a-z0-9]/g, '');
        const sClientClean = String(sapCliente).toLowerCase().replace(/[^a-z0-9]/g, '');
        isClientMatch = tClientClean.includes(sClientClean) || sClientClean.includes(tClientClean);
      }

      const contextKey = isModal ? 'modal' : String(tId || 'default');
      const hasFileInInput = !!(fileInput && fileInput.files && fileInput.files.length > 0);

      const pdfData = typeof global !== 'undefined'
        ? ((global._lastPdfExtractedByTicket && global._lastPdfExtractedByTicket[contextKey]) ||
           (global._lastPdfExtracted && (global._lastPdfExtracted.ticketId === tId || (!global._lastPdfExtracted.ticketId && hasFileInInput)) ? global._lastPdfExtracted : null))
        : null;
      const hasPdf = !!pdfData && (hasFileInInput || (pdfData.ticketId && pdfData.ticketId === tId));
      
      let isPdfDocMatch = true;
      let isPdfMontoMatch = true;
      let isPdfClientMatch = true;

      if (hasPdf) {
        const sapValClean = String(sapVal).trim();
        const docClean = String(pdfData.doc || '').trim();
        const textHasDoc = pdfData.cleanText && new RegExp(`\\b${sapValClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(pdfData.cleanText);
        isPdfDocMatch = (docClean === sapValClean) || !!textHasDoc;

        const montoNum = pdfData.monto ? Number(pdfData.monto) : null;
        let textHasMonto = false;
        if (pdfData.cleanText && sapMonto > 0) {
          const montoStr1 = sapMonto.toFixed(2);
          const montoStr2 = sapMonto.toLocaleString('en-US', { minimumFractionDigits: 2 });
          const montoStr3 = sapMonto.toLocaleString('es-MX', { minimumFractionDigits: 2 });
          textHasMonto = pdfData.cleanText.includes(montoStr1) || pdfData.cleanText.includes(montoStr2) || pdfData.cleanText.includes(montoStr3);
        }
        isPdfMontoMatch = (montoNum ? Math.abs(montoNum - sapMonto) < 0.05 : false) || textHasMonto;

        if (pdfData.cliente) {
          const pClientClean = String(pdfData.cliente).toLowerCase().replace(/[^a-z0-9]/g, '');
          const sClientClean = String(sapCliente).toLowerCase().replace(/[^a-z0-9]/g, '');
          isPdfClientMatch = pClientClean.includes(sClientClean) || sClientClean.includes(pClientClean);
        }
        if (!isPdfClientMatch && pdfData.cleanText && sapCliente) {
          const clientWords = String(sapCliente).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !['para','como','este','sa','cv','sadecv'].includes(w));
          const matchedWords = clientWords.filter(w => pdfData.cleanText.toLowerCase().includes(w));
          if (matchedWords.length >= Math.min(2, Math.max(1, clientWords.length))) {
            isPdfClientMatch = true;
          }
        }
      }

      let matchCount = 0;
      if (isPdfDocMatch) matchCount++;
      if (isPdfMontoMatch) matchCount++;
      if (isPdfClientMatch) matchCount++;

      const isFormSapMatch = isMontoMatch && isClientMatch;
      const isBlocked = !isFormSapMatch || (hasPdf && !isPdfDocMatch && matchCount === 0 && !isFormSapMatch);

      let comparisonTableHtml = '';
      if (hasPdf) {
        comparisonTableHtml = `
          <table style="width:100%; border-collapse:collapse; margin-top:0.4rem; font-size:0.7rem; text-align:left; border:1px solid ${isBlocked ? 'rgba(239,68,68,0.2)' : 'var(--border)'}; background:rgba(0,0,0,0.15); border-radius:6px; overflow:hidden;">
            <thead>
              <tr style="background:rgba(255,255,255,0.02); color:var(--text-muted); border-bottom:1px solid ${isBlocked ? 'rgba(239,68,68,0.2)' : 'var(--border)'};">
                <th style="padding:4px 6px; font-weight:500;">Dato</th>
                <th style="padding:4px 6px; font-weight:500;">En Formulario</th>
                <th style="padding:4px 6px; font-weight:500;">Extraído de PDF</th>
                <th style="padding:4px 6px; font-weight:500;">Registrado en SAP</th>
                <th style="padding:4px 6px; font-weight:500; text-align:center;">Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                <td style="padding:5px 6px; font-weight:600; color:var(--text-secondary);">Folio / Doc</td>
                <td style="padding:5px 6px; font-family:monospace; color:var(--text-primary);">${sapVal || '—'}</td>
                <td style="padding:5px 6px; font-family:monospace; color:var(--text-primary);">${pdfData.doc || '—'}</td>
                <td style="padding:5px 6px; font-family:monospace; color:var(--text-primary);">${sapVal || '—'}</td>
                <td style="padding:5px 6px; text-align:center; font-weight:600; color:${isPdfDocMatch ? '#10b981' : '#ef4444'};">
                  ${isPdfDocMatch ? '✔️ Coincide' : '❌ Difiere'}
                </td>
              </tr>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                <td style="padding:5px 6px; font-weight:600; color:var(--text-secondary);">Monto</td>
                <td style="padding:5px 6px; font-family:monospace; color:var(--text-primary);">${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(montoVal)}</td>
                <td style="padding:5px 6px; font-family:monospace; color:var(--text-primary);">${pdfData.monto ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(pdfData.monto) : '—'}</td>
                <td style="padding:5px 6px; font-family:monospace; color:var(--text-primary);">${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(sapMonto)}</td>
                <td style="padding:5px 6px; text-align:center; font-weight:600; color:${(isMontoMatch && isPdfMontoMatch) ? '#10b981' : '#ef4444'};">
                  ${(isMontoMatch && isPdfMontoMatch) ? '✔️ Coincide' : '❌ Difiere'}
                </td>
              </tr>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                <td style="padding:5px 6px; font-weight:600; color:var(--text-secondary);">Cliente</td>
                <td style="padding:5px 6px; color:var(--text-primary);">${tClientName || '—'}</td>
                <td style="padding:5px 6px; color:var(--text-primary);">${pdfData.cliente || '—'}</td>
                <td style="padding:5px 6px; color:var(--text-primary);">${sapCliente || '—'}</td>
                <td style="padding:5px 6px; text-align:center; font-weight:600; color:${(isClientMatch && isPdfClientMatch) ? '#10b981' : '#ef4444'};">
                  ${(isClientMatch && isPdfClientMatch) ? '✔️ Coincide' : '❌ Difiere'}
                </td>
              </tr>
            </tbody>
          </table>
        `;
      } else {
        comparisonTableHtml = `
          <table style="width:100%; border-collapse:collapse; margin-top:0.4rem; font-size:0.72rem; text-align:left; border:1px solid var(--border); background:rgba(0,0,0,0.15); border-radius:6px; overflow:hidden;">
            <thead>
              <tr style="background:rgba(255,255,255,0.02); color:var(--text-muted); border-bottom:1px solid var(--border);">
                <th style="padding:4px 6px; font-weight:500;">Concepto</th>
                <th style="padding:4px 6px; font-weight:500;">En Formulario / Ticket</th>
                <th style="padding:4px 6px; font-weight:500;">Registrado en SAP</th>
                <th style="padding:4px 6px; font-weight:500; text-align:center;">Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                <td style="padding:4px 6px; font-weight:600; color:var(--text-secondary);">Monto</td>
                <td style="padding:4px 6px; font-family:monospace; color:var(--text-primary);">${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(montoVal)}</td>
                <td style="padding:4px 6px; font-family:monospace; color:var(--text-primary);">${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(sapMonto)}</td>
                <td style="padding:4px 6px; text-align:center; font-weight:600; color:${isMontoMatch ? '#10b981' : '#ef4444'};">
                  ${isMontoMatch ? '✔️ Coincide' : '❌ Difiere'}
                </td>
              </tr>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                <td style="padding:4px 6px; font-weight:600; color:var(--text-secondary);">Cliente</td>
                <td style="padding:4px 6px; color:var(--text-primary);">${tClientName || '—'}</td>
                <td style="padding:4px 6px; color:var(--text-primary);">${sapCliente || '—'}</td>
                <td style="padding:4px 6px; text-align:center; font-weight:600; color:${isClientMatch ? '#10b981' : '#ef4444'};">
                  ${isClientMatch ? '✔️ Coincide' : '❌ Difiere'}
                </td>
              </tr>
            </tbody>
          </table>
        `;
      }

      let alertHtml = '';
      if (!isMontoMatch && montoVal > 0) {
        alertHtml += `<div>⚠️ El monto ingresado no coincide con el registrado en SAP.</div>`;
      }
      if (!isClientMatch) {
        alertHtml += `<div>⚠️ El cliente del ticket no coincide con el cliente de la cotización en SAP.</div>`;
      }
      if (hasPdf) {
        if (!isPdfDocMatch) {
          alertHtml += `<div>⚠️ El número de cotización del PDF (${pdfData.doc || '?'}) difiere de la seleccionada (${sapVal}).</div>`;
        }
        if (!isPdfMontoMatch && pdfData.monto > 0) {
          alertHtml += `<div>⚠️ El monto extraído del PDF (${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(pdfData.monto)}) difiere de SAP.</div>`;
        }
        if (!isPdfClientMatch) {
          alertHtml += `<div>⚠️ El cliente extraído del PDF (${pdfData.cliente || '?'}) difiere de SAP.</div>`;
        }
      }

      if (alertHtml || isBlocked) {
        const bg = isBlocked ? 'rgba(239,68,68,0.06)' : 'rgba(245,158,11,0.05)';
        const border = isBlocked ? 'rgba(239,68,68,0.15)' : 'rgba(245,158,11,0.15)';
        const color = isBlocked ? '#ef4444' : '#f59e0b';
        const icon = isBlocked ? 'x-circle' : 'alert-triangle';
        const title = isBlocked ? 'Validación Bloqueada' : 'Coincidencia Parcial con SAP';
        
        let blockedMessage = '';
        if (isBlocked) {
          blockedMessage = `<div style="font-weight:700; margin-top:0.35rem; border-top:1px dashed rgba(239,68,68,0.15); padding-top:0.35rem; color:#ef4444;">🚫 Acceso Bloqueado: Deben coincidir al menos 2 parámetros del PDF para avanzar a Cotización.</div>`;
        }

        statusDiv.innerHTML = `
          <div style="padding:0.6rem 0.8rem; border-radius:8px; background:${bg}; border:1px solid ${border}; font-size:0.78rem; color:${color}; display:flex; flex-direction:column; gap:0.3rem;">
            <div style="font-weight:600; display:flex; align-items:center; gap:4px;"><i data-lucide="${icon}" style="width:14px; height:14px;"></i> ${title}</div>
            <div style="font-size:0.74rem; color:${isBlocked ? '#ef4444' : '#d97706'}; display:flex; flex-direction:column; gap:1px;">
              ${alertHtml}
              ${blockedMessage}
            </div>
            ${comparisonTableHtml}
            <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">Fecha SAP: ${sapFecha}</div>
          </div>
        `;
      } else {
        statusDiv.innerHTML = `
          <div style="padding:0.6rem 0.8rem; border-radius:8px; background:rgba(16,185,129,0.05); border:1px solid rgba(16,185,129,0.15); font-size:0.78rem; color:#10b981; display:flex; flex-direction:column; gap:0.3rem;">
            <div style="font-weight:600; display:flex; align-items:center; gap:4px;"><i data-lucide="check-circle" style="width:14px; height:14px;"></i> Cotización Validada con SAP</div>
            <div style="font-size:0.74rem; color:var(--text-muted);">El formulario, el archivo PDF y SAP coinciden plenamente.</div>
            ${comparisonTableHtml}
            <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">Fecha SAP: ${sapFecha}</div>
          </div>
        `;
      }

      if (btn) {
        const bypass = typeof global !== 'undefined' && global.isTemporaryNoQuotePeriodActive && global.isTemporaryNoQuotePeriodActive();
        if (isBlocked || !hasUploadedFile) {
          btn.disabled = !bypass;
          btn.style.opacity = bypass ? '1' : '0.5';
          btn.style.cursor = bypass ? 'pointer' : 'not-allowed';
        } else {
          btn.disabled = false;
          btn.style.opacity = '1';
          btn.style.cursor = 'pointer';
        }
      }

      if (typeof lucide !== 'undefined') lucide.createIcons();
    } catch (errVal) {
      console.error('[SAP Validation] Error querying Supabase:', errVal);
      statusDiv.style.display = 'none';
      if (btn) {
        const bypass = typeof global !== 'undefined' && global.isTemporaryNoQuotePeriodActive && global.isTemporaryNoQuotePeriodActive();
        btn.disabled = !bypass;
        btn.style.opacity = bypass ? '1' : '0.5';
        btn.style.cursor = bypass ? 'pointer' : 'not-allowed';
      }
    }
  }

  function syncSapCotizacionManual(ticketId = null) {
    if (typeof document === 'undefined') return;
    const isModal = !ticketId;
    const btnId = isModal ? 'btn-sync-sap-cot' : `btn-sync-sap-cot-${ticketId}`;
    const btn = document.getElementById(btnId);
    sincronizarConGitHub('cotizaciones', btn);
  }

  // ==========================================
  // EXPOSICIÓN GLOBAL HACIA WINDOW
  // ==========================================

  global.API_CONFIG = API_CONFIG;
  global.fetchSapApi = fetchSapApi;
  global.fetchClientesSAP = fetchClientesSAP;
  global.fetchRefaccionesSAP = fetchRefaccionesSAP;
  global.fetchTecnicosSAP = fetchTecnicosSAP;
  global.fetchSitiosSAP = fetchSitiosSAP;
  global.fetchMaquinariaSAP = fetchMaquinariaSAP;
  global.forzarSincronizacionSAP = forzarSincronizacionSAP;
  global.sincronizarModuloSAP = sincronizarModuloSAP;
  global.sincronizarUnCliente = sincronizarUnCliente;
  global.sincronizarConGitHub = sincronizarConGitHub;
  global.recargarCatalogoRefacciones = recargarCatalogoRefacciones;
  global.sincronizarRefaccionEnVivo = sincronizarRefaccionEnVivo;
  if (typeof window !== 'undefined') {
    window.recargarCatalogoRefacciones = recargarCatalogoRefacciones;
    window.sincronizarRefaccionEnVivo = sincronizarRefaccionEnVivo;
  }
  global.COT_TIPOS_CAMBIO_DEFAULT = COT_TIPOS_CAMBIO_DEFAULT;
  global.obtenerTiposCambioCotizacion = obtenerTiposCambioCotizacion;
  global.guardarTipoCambioCotizacion = guardarTipoCambioCotizacion;
  global.calcularMontoMxnCotizacion = calcularMontoMxnCotizacion;
  global.formatearMonedaCotizacion = formatearMonedaCotizacion;
  global.calcularResumenCotizacionesTicket = calcularResumenCotizacionesTicket;
  global.seleccionarTipoCotizacionForm = seleccionarTipoCotizacionForm;
  global.actualizarMonedaCotizacionForm = actualizarMonedaCotizacionForm;
  global.actualizarPreviewMxnCotizacionForm = actualizarPreviewMxnCotizacionForm;
  global.recalcularMontoEquipoCotizacionForm = recalcularMontoEquipoCotizacionForm;
  global.renderAditamentosCotizacionForm = renderAditamentosCotizacionForm;
  global.agregarAditamentoCotizacionForm = agregarAditamentoCotizacionForm;
  global.eliminarAditamentoCotizacionForm = eliminarAditamentoCotizacionForm;
  global.editarLinkedCotizacion = editarLinkedCotizacion;
  global.renderLinkedCotizaciones = renderLinkedCotizaciones;
  global.togglePasarCotizacionBtn = togglePasarCotizacionBtn;
  global.deleteLinkedCotizacion = deleteLinkedCotizacion;
  global.viewLinkedCotizacionPdf = viewLinkedCotizacionPdf;
  global.downloadLinkedCotizacionPdf = downloadLinkedCotizacionPdf;
  global.vincularNuevaCotizacion = vincularNuevaCotizacion;
  global.initSearchableSelect = initSearchableSelect;
  global.poblarCotizacionesDropdown = poblarCotizacionesDropdown;
  global.poblarPedidosDropdown = poblarPedidosDropdown;
  global.onModalPedidoSelected = onModalPedidoSelected;
  global.onQuickPedidoSelected = onQuickPedidoSelected;
  global.autoExtraerDesdePdfPedido = autoExtraerDesdePdfPedido;
  global.clearPdfPedidoInput = clearPdfPedidoInput;
  global.validarPedidoConSAP = validarPedidoConSAP;
  global.syncSapPedidoManual = syncSapPedidoManual;
  global.onModalCotizacionSelected = onModalCotizacionSelected;
  global.onQuickCotizacionSelected = onQuickCotizacionSelected;
  global.autoExtraerDesdePdfCotizacion = autoExtraerDesdePdfCotizacion;
  global.clearPdfInput = clearPdfInput;
  global.checkPdfSapMatchCount = checkPdfSapMatchCount;
  global.validarCotizacionConSAP = validarCotizacionConSAP;
  global.syncSapCotizacionManual = syncSapCotizacionManual;
  global.ejecutarDeltaSyncSAP = ejecutarDeltaSyncSAP;
  global.iniciarDeltaSyncAutomatico = iniciarDeltaSyncAutomatico;
  global.detenerDeltaSyncAutomatico = detenerDeltaSyncAutomatico;
  global.obtenerEstadoDeltaSync = obtenerEstadoDeltaSync;
  global.toggleDeltaSyncAuto = toggleDeltaSyncAuto;
  global.actualizarIndicadoresDeltaSyncUI = actualizarIndicadoresDeltaSyncUI;
  if (typeof window !== 'undefined') {
    window.ejecutarDeltaSyncSAP = ejecutarDeltaSyncSAP;
    window.iniciarDeltaSyncAutomatico = iniciarDeltaSyncAutomatico;
    window.detenerDeltaSyncAutomatico = detenerDeltaSyncAutomatico;
    window.obtenerEstadoDeltaSync = obtenerEstadoDeltaSync;
    window.toggleDeltaSyncAuto = toggleDeltaSyncAuto;
    window.actualizarIndicadoresDeltaSyncUI = actualizarIndicadoresDeltaSyncUI;
  }
  const allModuleExports = {
    sincronizarConGitHub,
    recargarCatalogoRefacciones,
    sincronizarRefaccionEnVivo,
    ejecutarDeltaSyncSAP,
    iniciarDeltaSyncAutomatico,
    detenerDeltaSyncAutomatico,
    obtenerEstadoDeltaSync,
    toggleDeltaSyncAuto,
    actualizarIndicadoresDeltaSyncUI,
    obtenerTiposCambioCotizacion,
    guardarTipoCambioCotizacion,
    calcularMontoMxnCotizacion,
    formatearMonedaCotizacion,
    calcularResumenCotizacionesTicket,
    seleccionarTipoCotizacionForm,
    actualizarMonedaCotizacionForm,
    actualizarPreviewMxnCotizacionForm,
    recalcularMontoEquipoCotizacionForm,
    renderAditamentosCotizacionForm,
    agregarAditamentoCotizacionForm,
    eliminarAditamentoCotizacionForm,
    editarLinkedCotizacion,
    renderLinkedCotizaciones,
    togglePasarCotizacionBtn,
    deleteLinkedCotizacion,
    viewLinkedCotizacionPdf,
    downloadLinkedCotizacionPdf,
    vincularNuevaCotizacion,
    initSearchableSelect,
    poblarCotizacionesDropdown,
    poblarPedidosDropdown,
    onModalPedidoSelected,
    onQuickPedidoSelected,
    autoExtraerDesdePdfPedido,
    clearPdfPedidoInput,
    validarPedidoConSAP,
    syncSapPedidoManual,
    onModalCotizacionSelected,
    onQuickCotizacionSelected,
    autoExtraerDesdePdfCotizacion,
    clearPdfInput,
    checkPdfSapMatchCount,
    validarCotizacionConSAP,
    syncSapCotizacionManual
  };
  global.SapSync = allModuleExports;
  if (typeof window !== 'undefined') window.SapSync = allModuleExports;

  // Auto-activación de Delta Sync en segundo plano si está configurado
  if (typeof localStorage !== 'undefined' && localStorage.getItem('sapi_auto_delta_sync_enabled') === 'true') {
    const mins = Number(localStorage.getItem('sapi_auto_delta_sync_interval')) || 5;
    iniciarDeltaSyncAutomatico(mins);
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
