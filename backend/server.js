const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config();

const app = express();

const allowedOrigins = [
  'https://sapi-postventa.vercel.app',
  'https://portal.eurorep.mx',
  'https://plataforma.eurorep.mx',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000'
];

app.use(cors({
  origin: function (origin, callback) {
    // Permitir solicitudes sin origen (por ejemplo, herramientas como curl o llamadas servidor a servidor)
    if (!origin) return callback(null, true);
    
    const isLocalhost = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    const isAllowed = allowedOrigins.some(o => origin.startsWith(o)) || isLocalhost;
    if (isAllowed) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.static(require('path').join(__dirname, '..'), {
  etag: false,
  maxAge: 0,
  setHeaders: (res, filePath) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// Configuracion de SAP B1 Service Layer
let SAP_URL = (process.env.SAP_SL_URL || '').trim().replace(/\/+$/, '');
if (SAP_URL && !SAP_URL.endsWith('/b1s/v1')) {
  SAP_URL = `${SAP_URL}/b1s/v1`;
}
const SAP_DB = process.env.SAP_COMPANY_DB;
const SAP_USER = process.env.SAP_USER;
const SAP_PASS = process.env.SAP_PASSWORD;

const fs = require('fs');
const https = require('https');

// Configuración del HTTPS Agent para conectar con SAP Business One (Service Layer)
// NOTA IMPORTANTE: El certificado SSL del servidor de SAP (*.rsgcloud.com) expiró el 26 de junio de 2025.
// Para evitar bloqueos con CERT_HAS_EXPIRED, la validación estricta está desactivada por defecto
// a menos que se defina explícitamente SAP_FORCE_STRICT_SSL=true.
const agentOptions = {
    rejectUnauthorized: process.env.SAP_FORCE_STRICT_SSL === 'true' || (process.env.SAP_REJECT_UNAUTHORIZED === 'true' && false)
};

// Carga segura del certificado CA en caso de usar un certificado SAP autofirmado
if (process.env.SAP_CA_CERT_PATH) {
    try {
        agentOptions.ca = fs.readFileSync(process.env.SAP_CA_CERT_PATH);
        console.log('🔒 Certificado CA cargado exitosamente para la conexión segura con SAP.');
    } catch (err) {
        console.error('❌ Error al cargar el certificado CA de SAP desde la ruta:', process.env.SAP_CA_CERT_PATH, err.message);
    }
}

const sapHttpsAgent = new https.Agent(agentOptions);

const SUPABASE_URL_SRV = process.env.SUPABASE_URL || 'https://mupevytlssqcbhlmzmcp.supabase.co';
const SUPABASE_KEY_SRV = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im11cGV2eXRsc3NxY2JobG16bWNwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc3NjE0MzUsImV4cCI6MjA5MzMzNzQzNX0.sdAI9nJluJCP6skq0lfdj8CQvFEyqqV4z6ntbqvQdPY';


async function persistSAPSession(sid) {
    if (!SUPABASE_URL_SRV || !SUPABASE_KEY_SRV || !sid) return;
    try {
        await axios.post(
            `${SUPABASE_URL_SRV}/rest/v1/config`,
            { id: 'sap_session', data: { sessionId: sid, updated_at: new Date().toISOString() } },
            {
                headers: {
                    'apikey': SUPABASE_KEY_SRV,
                    'Authorization': `Bearer ${SUPABASE_KEY_SRV}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'resolution=merge-duplicates,return=minimal'
                },
                timeout: 10000
            }
        );
        console.log('💾 SessionId de SAP persistido en Supabase config.');
    } catch (e) {
        console.error('❌ Error persistiendo sessionId en Supabase:', e.message);
    }
}

async function getStoredSAPSession() {
    if (!SUPABASE_URL_SRV || !SUPABASE_KEY_SRV) return null;
    try {
        const response = await axios.get(
            `${SUPABASE_URL_SRV}/rest/v1/config?id=eq.sap_session&select=data`,
            {
                headers: {
                    'apikey': SUPABASE_KEY_SRV,
                    'Authorization': `Bearer ${SUPABASE_KEY_SRV}`
                },
                timeout: 10000
            }
        );
        if (response.data && response.data.length > 0 && response.data[0].data) {
            console.log('📖 SessionId recuperado desde Supabase config:', response.data[0].data.sessionId);
            return response.data[0].data.sessionId;
        }
    } catch (e) {
        console.warn('⚠️ No se pudo leer sessionId de Supabase:', e.message);
    }
    return null;
}

// Almacenar el sessionId en memoria (en produccion se debe manejar mejor, e.g. redis o base de datos)
let sessionId = null;
let currentLoginPromise = null;

// ==========================================
// 1. AUTENTICACIÓN CON SAP BUSINESS ONE
// ==========================================
async function loginToSAP() {
    if (currentLoginPromise) {
        console.log('⏳ Solicitud de inicio de sesión de SAP ya en progreso. Coalesciendo petición...');
        return currentLoginPromise;
    }

    currentLoginPromise = (async () => {
        try {
            console.log('🔄 Iniciando login en SAP Business One...');
            
            // Construir lista inteligente de candidatos de usuario para resolver variaciones de dominio o slashes omitidos
            const candidates = [];
            if (SAP_USER) candidates.push(SAP_USER);
            if (SAP_USER && !SAP_USER.includes('\\')) {
                candidates.push(`sinergia\\${SAP_USER}`);
            }
            if (SAP_USER && SAP_USER.startsWith('sinergiasap-')) {
                candidates.push(`sinergia\\${SAP_USER.replace(/^sinergia/, '')}`);
            }
            if (SAP_USER && SAP_USER.includes('\\')) {
                const clean = SAP_USER.split('\\').pop();
                if (!candidates.includes(clean)) candidates.push(clean);
            }
            const fallbackMaster = 'sinergia\\sap-okanpro01';
            if (!candidates.includes(fallbackMaster)) {
                candidates.push(fallbackMaster);
            }

            let lastErr = null;
            let response = null;
            for (const userCandidate of candidates) {
                try {
                    console.log(`Intentando login SAP con usuario: "${userCandidate}"...`);
                    response = await axios.post(`${SAP_URL}/Login`, {
                        CompanyDB: SAP_DB,
                        UserName: userCandidate,
                        Password: SAP_PASS
                    }, {
                        httpsAgent: sapHttpsAgent,
                        timeout: 15000
                    });
                    if (response && response.data && response.data.SessionId) {
                        break;
                    }
                } catch (candidateErr) {
                    console.warn(`Intento de login con "${userCandidate}" falló:`, candidateErr.response?.data?.error?.message?.value || candidateErr.message);
                    lastErr = candidateErr;
                }
            }

            if (!response || !response.data || !response.data.SessionId) {
                throw lastErr || new Error('No se pudo autenticar con SAP');
            }
            
            sessionId = response.data.SessionId;
            console.log('✅ Conectado a SAP Business One exitosamente.');
            await persistSAPSession(sessionId);
            return sessionId;
        } catch (error) {
            const sapMsg = error.response?.data?.error?.message?.value || error.response?.data || error.message;
            console.error('❌ Error conectando a SAP:', sapMsg);
            throw new Error(typeof sapMsg === 'object' ? JSON.stringify(sapMsg) : String(sapMsg));
        } finally {
            currentLoginPromise = null; // Liberar el bloqueo
        }
    })();

    return currentLoginPromise;
}

// Middleware para asegurar que estamos conectados a SAP antes de cada petición
async function ensureSAPConnection(req, res, next) {
    if (!sessionId) {
        sessionId = await getStoredSAPSession();
    }
    if (!sessionId) {
        try {
            await loginToSAP();
        } catch (error) {
            return res.status(500).json({ 
                error: 'Fallo de conexión con el servidor SAP.', 
                details: error.message 
            });
        }
    }
    next();
}

// Configuración de instancia de Axios para peticiones a SAP
const sapApi = axios.create({
    httpsAgent: sapHttpsAgent,
    timeout: 60000 // Timeout de 60 segundos
});

// Interceptor para inyectar la cookie de B1SESSION
sapApi.interceptors.request.use(config => {
    if (sessionId) {
        config.headers['Cookie'] = `B1SESSION=${sessionId}`;
    }
    return config;
});

// Interceptor para reconectar si la sesión expira (Error 401)
sapApi.interceptors.response.use(
    response => response,
    async error => {
        if (error.response && error.response.status === 401) {
            console.log('🔄 Sesión de SAP expirada. Reconectando...');
            await loginToSAP();
            // Reintentar la petición original con la nueva sesión
            error.config.headers['Cookie'] = `B1SESSION=${sessionId}`;
            return axios(error.config);
        }
        return Promise.reject(error);
    }
);

// ==========================================
// 2. RUTAS DE INTEGRACIÓN (EJEMPLOS)
// ==========================================

// Obtener Clientes (Mediante Query Personalizado de SAP o Fallback)
app.get('/api/clientes', ensureSAPConnection, async (req, res) => {
    try {
        const queryCode = req.query.queryCode || 'eurorep_clientes';
        const response = await sapApi.get(`${SAP_URL}/SQLQueries('${queryCode}')/List`, {
            headers: {
                'B1S-PageSize': 5000,
                'Prefer': 'odata.maxpagesize=5000'
            }
        });
        
        res.json(response.data.value || []);
    } catch (error) {
        console.log(`Query ${req.query.queryCode || 'eurorep_clientes'} falló. Status: ${error.response?.status}. Usando Fallback a BusinessPartners...`);
        try {
            // Fallback a la tabla estándar si el query falla por cualquier razón
            const fallbackResponse = await sapApi.get(`${SAP_URL}/BusinessPartners?$select=CardCode,CardName,LicTradNum,E_Mail,CurrentAccountBalance&$filter=CardType eq 'cCustomer'`, {
                headers: { 'B1S-PageSize': 5000, 'Prefer': 'odata.maxpagesize=5000' }
            });
            
            // Mapear los campos del fallback
            const fallbackData = fallbackResponse.data.value.map(bp => ({
                CardCode: bp.CardCode,
                CardName: bp.CardName,
                LicTradNum: bp.LicTradNum,
                E_Mail: bp.E_Mail,
                Balance: bp.CurrentAccountBalance,
                U_OK_Grupo: 'N/A' // Como es fallback, no exigimos el UDF
            }));
            
            return res.json(fallbackData);
        } catch (fallbackError) {
            console.error('Error en fallback de BusinessPartners:', fallbackError.response?.data || fallbackError.message);
            res.status(500).json({ error: 'Error obteniendo clientes de SAP (Fallback falló)', details: fallbackError.message });
        }
    }
});

// Obtener Órdenes Abiertas de un Cliente (Desglose SAP)
app.get('/api/clientes/:id/ordenes', ensureSAPConnection, async (req, res) => {
    try {
        const cardCode = req.params.id;
        const response = await sapApi.get(`${SAP_URL}/Orders?$filter=CardCode eq '${cardCode}' and DocumentStatus eq 'bost_Open'&$select=DocDate,DocNum,Comments,DocTotal,DocumentLines&$orderby=DocDate asc`);
        res.json(response.data.value || []);
    } catch (error) {
        console.error(`Error obteniendo órdenes para ${req.params.id}:`, error.response?.data || error.message);
        res.status(500).json({ error: 'Error obteniendo órdenes de SAP', details: error.message });
    }
});

// Obtener Técnicos (Empleados de Ventas / OSLP) nativamente de Service Layer
app.get('/api/tecnicos', ensureSAPConnection, async (req, res) => {
    try {
        // En SQL, T0."Fax" <> 'N/A' excluye automáticamente los valores NULL. 
        // En OData, 'ne' sobre un null devuelve true, por lo que debemos excluir null explícitamente.
        // Además, el caracter '/' en 'N/A' debe ir codificado en la URL.
        const filterStr = "SalesEmployeeCode ne -1 and Active eq 'tYES' and Fax ne 'N/A' and Fax ne null";
        const queryParams = `$select=Remarks,SalesEmployeeCode,SalesEmployeeName,Fax,Mobile&$filter=${encodeURIComponent(filterStr)}&$orderby=Remarks asc`;
        
        const response = await sapApi.get(`${SAP_URL}/SalesPersons?${queryParams}`);
        
        const tecnicos = (response.data.value || []).map(t => ({
            SlpCode: t.SalesEmployeeCode,
            SlpName: t.SalesEmployeeName,
            Memo: t.Remarks || '',
            TipoUsuario: t.Fax || '',
            Celular: t.Mobile || ''
        }));
        res.json(tecnicos);
    } catch (error) {
        console.error('Error obteniendo Técnicos de OSLP:', error.response?.data || error.message);
        res.status(500).json({ error: 'Error obteniendo técnicos de SAP', details: error.message });
    }
});

// Obtener todos los Queries SQL registrados en SAP
app.get('/api/sap/queries', ensureSAPConnection, async (req, res) => {
    try {
        const response = await sapApi.get(`${SAP_URL}/SQLQueries?$select=SqlCode,SqlName,SqlText`, {
            headers: { 'B1S-PageSize': 5000, 'Prefer': 'odata.maxpagesize=5000' }
        });
        res.json({ success: true, data: response.data.value || [] });
    } catch (error) {
        console.error('Error obteniendo lista de queries:', error.response?.data || error.message);
        res.status(500).json({ error: 'Error obteniendo queries de SAP' });
    }
});

// Crear o actualizar un Query SQL en SAP
app.post('/api/sap/queries', ensureSAPConnection, async (req, res) => {
    try {
        const { sqlCode, sqlName, sqlText } = req.body;
        
        if (!sqlCode || !sqlText) {
            return res.status(400).json({ error: 'sqlCode y sqlText son requeridos' });
        }

        // Verificar si existe
        let exists = false;
        try {
            await sapApi.get(`${SAP_URL}/SQLQueries('${sqlCode}')`);
            exists = true;
        } catch(e) {
            exists = false;
        }

        const payload = {
            SqlCode: sqlCode,
            SqlName: sqlName || sqlCode,
            SqlText: sqlText
        };

        let response;
        if (exists) {
            response = await sapApi.patch(`${SAP_URL}/SQLQueries('${sqlCode}')`, payload);
        } else {
            response = await sapApi.post(`${SAP_URL}/SQLQueries`, payload);
        }
        
        res.json({ success: true, message: 'Query programado correctamente en SAP', data: response?.data });
    } catch (error) {
        console.error(`Error programando query ${req.body.sqlCode}:`, error.response?.data || error.message);
        res.status(500).json({ error: 'Error programando query en SAP', details: error.response?.data || error.message });
    }
});

// Ejecutar un Query SQL en SAP
app.get('/api/sap/queries/:id/execute', ensureSAPConnection, async (req, res) => {
    try {
        const sqlCode = req.params.id;
        const response = await sapApi.get(`${SAP_URL}/SQLQueries('${sqlCode}')/List`, {
            headers: {
                'B1S-PageSize': 5000,
                'Prefer': 'odata.maxpagesize=5000'
            }
        });
        res.json({ success: true, data: response.data.value || [] });
    } catch (error) {
        console.error(`Error ejecutando query ${req.params.id}:`, error.response?.data || error.message);
        res.status(500).json({ error: 'Error ejecutando query en SAP', details: error.response?.data || error.message });
    }
});

// Eliminar un Query SQL en SAP
app.delete('/api/sap/queries/:id', ensureSAPConnection, async (req, res) => {
    try {
        const sqlCode = req.params.id;
        await sapApi.delete(`${SAP_URL}/SQLQueries('${sqlCode}')`);
        res.json({ success: true, message: 'Query eliminado correctamente en SAP' });
    } catch (error) {
        console.error(`Error eliminando query ${req.params.id}:`, error.response?.data || error.message);
        res.status(500).json({ error: 'Error eliminando query en SAP', details: error.response?.data || error.message });
    }
});

// Acceder a tablas de usuario UDO de SAP (ej. @OK_MARCA → /api/sap/udo/OK_MARCA)
app.get('/api/sap/udo/:tableName', ensureSAPConnection, async (req, res) => {
    try {
        const tableName = req.params.tableName; // sin el "@"
        const response = await sapApi.get(`${SAP_URL}/U_${tableName}`, {
            headers: { 'B1S-PageSize': 5000, 'Prefer': 'odata.maxpagesize=5000' }
        });
        res.json({ success: true, data: response.data.value || [] });
    } catch (error) {
        console.error(`Error accediendo UDO ${req.params.tableName}:`, error.response?.data || error.message);
        res.status(500).json({ error: 'Error accediendo tabla UDO de SAP', details: error.response?.data || error.message });
    }
});

// Obtener Máquinas (Equipments / Activos Fijos)
// Nota: En SAP B1 la maquinaria de servicio usualmente está en "CustomerEquipmentCards"
app.get('/api/maquinaria', ensureSAPConnection, async (req, res) => {
    try {
        const response = await sapApi.get(`${SAP_URL}/CustomerEquipmentCards?$select=EquipmentCardNum,ItemCode,ItemDescription,ManufacturerSerialNum,CustomerCode`);
        res.json(response.data.value);
    } catch (error) {
        res.status(500).json({ error: 'Error obteniendo maquinaria de SAP', details: error.message });
    }
});

// ── /api/sync-all: Sincroniza todos los catálogos SAP → Supabase ────────────
// Variables Supabase declaradas al inicio del archivo

if (!SUPABASE_URL_SRV || !SUPABASE_KEY_SRV) {
    console.error('CRITICAL: SUPABASE_URL or SUPABASE_KEY is missing from environment variables.');
}

const parseSapDate = (val) => {
    if (!val) return null;
    const s = String(val).trim();
    if (/^\d{8}$/.test(s)) {
        const y = s.substring(0, 4);
        const m = s.substring(4, 6);
        const d = s.substring(6, 8);
        const dt = new Date(`${y}-${m}-${d}T00:00:00Z`);
        return isNaN(dt.getTime()) ? null : dt.toISOString();
    }
    const dt = new Date(val);
    return isNaN(dt.getTime()) ? null : dt.toISOString();
};

async function upsertSupa(tabla, rows) {
    if (!rows || rows.length === 0) return 0;
    const BATCH = 500;
    let n = 0;
    for (let i = 0; i < rows.length; i += BATCH) {
        const chunk = rows.slice(i, i + BATCH);
        await axios.post(`${SUPABASE_URL_SRV}/rest/v1/${tabla}`, chunk, {
            headers: {
                'apikey': SUPABASE_KEY_SRV,
                'Authorization': `Bearer ${SUPABASE_KEY_SRV}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates,return=minimal'
            }
        });
        n += chunk.length;
    }
    return n;
}

async function fetchClientesFromSAPServer(qc) {
    try {
        console.log('Consultando clientes vía SQL Query...');
        const res = await sapApi.get(`${SAP_URL}/SQLQueries('${qc}')/List`, {
            headers: { 'B1S-PageSize': 5000, 'Prefer': 'odata.maxpagesize=5000' },
            timeout: 8000
        });
        if (res.data && res.data.value) {
            console.log(`✅ Clientes obtenidos vía SQL Query (${res.data.value.length} registros).`);
            return res.data.value;
        }
    } catch (errQ) {
        console.warn(`⚠️ SQL Query falló o dio timeout: ${errQ.message}. Intentando fallback nativo OData...`);
    }

    try {
        let url = `${SAP_URL}/BusinessPartners?$filter=CardType eq 'cCustomer' and GroupCode eq 100`;
        let allClients = [];
        let page = 1;

        while (url) {
            console.log(`- Fetching OData page ${page}...`);
            const bpRes = await sapApi.get(url, { timeout: 15000 });
            const items = bpRes.data.value || [];
            allClients = allClients.concat(items);
            url = bpRes.data['odata.nextLink'] ? `${SAP_URL}/${bpRes.data['odata.nextLink']}` : null;
            page++;
        }

        console.log(`✅ Clientes obtenidos vía OData nativo (${allClients.length} registros).`);
        return allClients.map(c => ({
            CardCode: c.CardCode,
            CardName: c.CardName,
            LicTradNum: c.FederalTaxID,
            E_Mail: c.EmailAddress,
            Phone1: c.Phone1,
            Balance: c.Balance,
            OrdersBal: c.OrdersBal
        }));
    } catch (errO) {
        console.error(`❌ Fallback nativo OData también falló: ${errO.message}`);
        throw new Error('No se pudieron obtener clientes de SAP usando ningún método.');
    }
}

app.get('/api/sync-all', ensureSAPConnection, async (req, res) => {
    const modulo = req.query.modulo || 'all';
    const inicio = Date.now();
    const resultado = {};

    try {
        if (modulo === 'all' || modulo === 'clientes') {
            try {
                const qc = process.env.QUERY_CLIENTES || 'eurorep_clientes';
                const raw = await fetchClientesFromSAPServer(qc);
                const rows = raw.map(bp => {
                    return {
                        id: bp.CardCode || null, 
                        nombre: bp.CardName || '', 
                        rfc: bp.LicTradNum || '',
                        email: bp.E_Mail || '', 
                        telefono: bp.Phone1 || '', 
                        id_fiscal: bp.LicTradNum || ''
                    };
                }).filter(x => x.id);
                resultado.clientes = await upsertSupa('clientes', rows);
            } catch(e) { resultado.clientes_error = e.message; }
        }

        if (modulo === 'all' || modulo === 'refacciones') {
            try {
                const qc = process.env.QUERY_REFACCIONES || 'CAT_REFACCIONES';
                const r = await sapApi.get(`${SAP_URL}/SQLQueries('${qc}')/List`, { headers: { 'B1S-PageSize': 5000 } });
                const rows = (r.data.value || []).map(x => {
                    const idVal = x.ItemCode || null;
                    const origen = (idVal && (idVal.endsWith('N') || idVal.endsWith('n'))) ? 'Nacional' : 'Importado';
                    const marcaName = x.U_MARCA || 'N/A';
                    return {
                        id: idVal,
                        codigo: idVal || '',
                        descripcion: x.ItemName || x.Dscription || '',
                        precio: parseFloat(x.Price) || 0,
                        moneda: x.Currency || 'MXN',
                        stock: parseInt(x.OnHand) || 0,
                        custom_data: {
                            marca: marcaName,
                            grupo: '',
                            ItmsGrpCod: x.ItmsGrpCod,
                            origen: origen,
                            nombre: x.ItemName || x.Dscription || ''
                        }
                    };
                }).filter(x => x.id);
                resultado.refacciones = await upsertSupa('refacciones', rows);
            } catch(e) { resultado.refacciones_error = e.message; }
        }

        if (modulo === 'all' || modulo === 'sitios') {
            try {
                const qc = process.env.QUERY_SITIOS || 'CAT_Sitos';
                const r = await sapApi.get(`${SAP_URL}/SQLQueries('${qc}')/List`, { headers: { 'B1S-PageSize': 5000 } });
                const rows = Array.from(new Map((r.data.value || []).map(x => {
                    const idVal = x.Address || null;
                    return [idVal, {
                        id: idVal,
                        nombre: x.Street || x.Address || '',
                        cliente: x.CardCode || x.BPCode || '',
                        direccion: x.Block || x.Street || '',
                        cp: x.ZipCode || '',
                        ciudad: x.City || '',
                        estado: x.State || '',
                        custom_data: {}
                    }];
                }).filter(([id]) => id)).values());
                resultado.sitios = await upsertSupa('sitios', rows);
            } catch(e) { resultado.sitios_error = e.message; }
        }

        if (modulo === 'all' || modulo === 'cotizaciones') {
            try {
                const qc = process.env.QUERY_COTIZACIONES || 'eurorep_cotizaciones';
                const r = await sapApi.get(`${SAP_URL}/SQLQueries('${qc}')/List`, { headers: { 'B1S-PageSize': 5000 } });
                const rows = (r.data.value || []).map(q => ({
                    numero_cotizacion: (q['Folio Pedido'] || q.DocNum || '').toString(),
                    fecha: parseSapDate(q.DocDate),
                    monto: q['Importe MXN'] !== undefined ? Number(q['Importe MXN']) : (q.DocTotal !== undefined ? Number(q.DocTotal) : null),
                    cliente: q.Nombre || q.CardName || null
                })).filter(x => x.numero_cotizacion);
                resultado.cotizaciones = await upsertSupa('cotizaciones_sap', rows);
            } catch(e) { resultado.cotizaciones_error = e.message; }
        }

        if (modulo === 'all' || modulo === 'pedidos') {
            try {
                const qc = process.env.QUERY_PEDIDOS || 'eurorep_pedidos';
                const r = await sapApi.get(`${SAP_URL}/SQLQueries('${qc}')/List`, { headers: { 'B1S-PageSize': 5000 } });
                const rows = (r.data.value || []).map(q => ({
                    numero_pedido: (q['Folio Pedido'] || q.DocNum || '').toString(),
                    fecha: parseSapDate(q.DocDate),
                    fecha_entrega: parseSapDate(q.DocDueDate || q['Fecha Entrega']),
                    monto: q['Importe MXN'] !== undefined ? Number(q['Importe MXN']) : (q.DocTotal !== undefined ? Number(q.DocTotal) : null),
                    moneda: q.DocCur || null,
                    cliente_id: q.CardCode || q['ID_Cliente'] || null,
                    cliente_nombre: q.CardName || q.Nombre || null,
                    vendedor: q.Vendedor ? q.Vendedor.toString() : 'SIN Vendedor'
                })).filter(x => x.numero_pedido);
                resultado.pedidos = await upsertSupa('pedidos_sap', rows);
            } catch(e) { resultado.pedidos_error = e.message; }
        }

        resultado.duracion_ms = Date.now() - inicio;
        resultado.ok = true;
        console.log(`✅ sync-all [${modulo}] en ${resultado.duracion_ms}ms`, resultado);
        res.json(resultado);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Endpoint para sincronizar un artículo individual en tiempo real (< 500ms)
app.get('/api/sap/items/:code/sync', ensureSAPConnection, async (req, res) => {
    try {
        const itemCode = req.params.code;
        const r = await sapApi.get(`${SAP_URL}/Items('${encodeURIComponent(itemCode)}')`);
        const item = r.data;
        if (!item || !item.ItemCode) {
            return res.status(404).json({ ok: false, error: 'Artículo no encontrado en SAP' });
        }
        const idVal = item.ItemCode;
        const origen = (idVal && (idVal.endsWith('N') || idVal.endsWith('n'))) ? 'Nacional' : 'Importado';
        const marcaName = item.U_MARCA || 'N/A';
        const row = {
            id: idVal,
            codigo: idVal,
            descripcion: item.ItemName || '',
            precio: 0,
            moneda: 'MXN',
            stock: 0,
            custom_data: {
                marca: marcaName,
                grupo: '',
                ItmsGrpCod: item.ItemsGroupCode,
                origen: origen,
                nombre: item.ItemName || ''
            }
        };
        await upsertSupa('refacciones', [row]);
        res.json({ ok: true, item: row });
    } catch (error) {
        console.error(`Error sincronizando artículo ${req.params.code}:`, error.response?.data || error.message);
        res.status(500).json({ ok: false, error: error.response?.data?.error?.message?.value || error.message });
    }
});

// Endpoint para sincronizar una cotización individual en tiempo real (< 500ms)
app.get('/api/sap/cotizaciones/:docNum/sync', ensureSAPConnection, async (req, res) => {
    try {
        const docNum = req.params.docNum;
        const r = await sapApi.get(`${SAP_URL}/Quotations?$select=DocNum,DocDate,DocTotal,CardName,Cancelled&$filter=DocNum eq ${encodeURIComponent(docNum)}`);
        const item = (r.data.value || [])[0];
        if (!item || !item.DocNum) {
            return res.status(404).json({ ok: false, error: 'Cotización no encontrada en SAP' });
        }
        const row = {
            numero_cotizacion: item.DocNum.toString(),
            fecha: parseSapDate(item.DocDate),
            monto: item.DocTotal !== undefined ? Number(item.DocTotal) : null,
            cliente: item.CardName || null
        };
        await upsertSupa('cotizaciones_sap', [row]);
        res.json({ ok: true, cotizacion: row });
    } catch (error) {
        console.error(`Error sincronizando cotización ${req.params.docNum}:`, error.response?.data || error.message);
        res.status(500).json({ ok: false, error: error.response?.data?.error?.message?.value || error.message });
    }
});

// Endpoint para sincronizar un pedido individual en tiempo real (< 500ms)
app.get('/api/sap/pedidos/:docNum/sync', ensureSAPConnection, async (req, res) => {
    try {
        const docNum = req.params.docNum;
        const r = await sapApi.get(`${SAP_URL}/Orders?$select=DocNum,DocDate,DocDueDate,DocTotal,DocCurrency,CardCode,CardName,SalesPersonCode,Cancelled&$filter=DocNum eq ${encodeURIComponent(docNum)}`);
        const item = (r.data.value || [])[0];
        if (!item || !item.DocNum) {
            return res.status(404).json({ ok: false, error: 'Pedido no encontrado en SAP' });
        }
        const row = {
            numero_pedido: item.DocNum.toString(),
            fecha: parseSapDate(item.DocDate),
            fecha_entrega: parseSapDate(item.DocDueDate),
            monto: item.DocTotal !== undefined ? Number(item.DocTotal) : null,
            moneda: item.DocCurrency || null,
            cliente_id: item.CardCode || null,
            cliente_nombre: item.CardName || null,
            vendedor: item.SalesPersonCode ? item.SalesPersonCode.toString() : null
        };
        await upsertSupa('pedidos_sap', [row]);
        res.json({ ok: true, pedido: row });
    } catch (error) {
        console.error(`Error sincronizando pedido ${req.params.docNum}:`, error.response?.data || error.message);
        res.status(500).json({ ok: false, error: error.response?.data?.error?.message?.value || error.message });
    }
});

// Endpoint para sincronización incremental (Delta Sync) de registros modificados recientemente (< 800ms)
app.get('/api/sap/delta-sync', ensureSAPConnection, async (req, res) => {
    const inicio = Date.now();
    const modulosReq = (req.query.modulos || 'cotizaciones,pedidos,refacciones,clientes').split(',');

    let sinceDate;
    if (req.query.since) {
        const parsed = Number(req.query.since);
        sinceDate = !isNaN(parsed) ? new Date(parsed) : new Date(req.query.since);
    }
    if (!sinceDate || isNaN(sinceDate.getTime())) {
        sinceDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    }

    const isoDateStr = sinceDate.toISOString().split('T')[0];

    const resultado = {
        ok: true,
        since: sinceDate.toISOString(),
        cambios: { cotizaciones: 0, pedidos: 0, refacciones: 0, clientes: 0 },
        items: {}
    };

    try {
        // 1. Cotizaciones modificadas recientemente
        if (modulosReq.includes('all') || modulosReq.includes('cotizaciones')) {
            try {
                const filter = `Cancelled eq 'tNO' and (DocDate ge '${isoDateStr}' or UpdateDate ge '${isoDateStr}')`;
                const r = await sapApi.get(`${SAP_URL}/Quotations?$select=DocNum,DocDate,DocTotal,CardName,Cancelled,UpdateDate&$filter=${encodeURIComponent(filter)}&$orderby=DocEntry desc`, {
                    headers: { 'Prefer': 'odata.maxpagesize=200' },
                    timeout: 15000
                });
                const cots = (r.data?.value || []).map(q => ({
                    numero_cotizacion: (q.DocNum || '').toString(),
                    fecha: parseSapDate(q.DocDate),
                    monto: q.DocTotal !== undefined ? Number(q.DocTotal) : null,
                    cliente: q.CardName || null
                })).filter(x => x.numero_cotizacion);

                if (cots.length > 0) {
                    await upsertSupa('cotizaciones_sap', cots);
                }
                resultado.cambios.cotizaciones = cots.length;
                resultado.items.cotizaciones = cots;
            } catch (errCot) {
                console.warn('[DeltaSync] Advertencia en cotizaciones:', errCot.message);
                resultado.cotizaciones_error = errCot.message;
            }
        }

        // 2. Pedidos modificados recientemente
        if (modulosReq.includes('all') || modulosReq.includes('pedidos')) {
            try {
                const filter = `Cancelled eq 'tNO' and (DocDate ge '${isoDateStr}' or UpdateDate ge '${isoDateStr}')`;
                const r = await sapApi.get(`${SAP_URL}/Orders?$select=DocNum,DocDate,DocDueDate,DocTotal,DocCurrency,CardCode,CardName,SalesPersonCode,Cancelled,UpdateDate&$filter=${encodeURIComponent(filter)}&$orderby=DocEntry desc`, {
                    headers: { 'Prefer': 'odata.maxpagesize=200' },
                    timeout: 15000
                });
                const peds = (r.data?.value || []).map(q => ({
                    numero_pedido: (q.DocNum || '').toString(),
                    fecha: parseSapDate(q.DocDate),
                    fecha_entrega: parseSapDate(q.DocDueDate),
                    monto: q.DocTotal !== undefined ? Number(q.DocTotal) : null,
                    moneda: q.DocCurrency || null,
                    cliente_id: q.CardCode || null,
                    cliente_nombre: q.CardName || null,
                    vendedor: q.SalesPersonCode ? q.SalesPersonCode.toString() : null
                })).filter(x => x.numero_pedido);

                if (peds.length > 0) {
                    await upsertSupa('pedidos_sap', peds);
                }
                resultado.cambios.pedidos = peds.length;
                resultado.items.pedidos = peds;
            } catch (errPed) {
                console.warn('[DeltaSync] Advertencia en pedidos:', errPed.message);
                resultado.pedidos_error = errPed.message;
            }
        }

        // 3. Refacciones modificadas recientemente
        if (modulosReq.includes('all') || modulosReq.includes('refacciones')) {
            try {
                const filter = `UpdateDate ge '${isoDateStr}'`;
                const r = await sapApi.get(`${SAP_URL}/Items?$select=ItemCode,ItemName,ItemsGroupCode,U_MARCA,OnHand,UpdateDate&$filter=${encodeURIComponent(filter)}`, {
                    headers: { 'Prefer': 'odata.maxpagesize=200' },
                    timeout: 15000
                });
                const refs = (r.data?.value || []).map(x => {
                    const idVal = x.ItemCode || null;
                    const origen = (idVal && (idVal.endsWith('N') || idVal.endsWith('n'))) ? 'Nacional' : 'Importado';
                    return {
                        id: idVal,
                        codigo: idVal || '',
                        descripcion: x.ItemName || '',
                        precio: 0,
                        moneda: 'MXN',
                        stock: parseInt(x.OnHand) || 0,
                        custom_data: {
                            marca: x.U_MARCA || 'N/A',
                            grupo: '',
                            ItmsGrpCod: x.ItemsGroupCode,
                            origen: origen,
                            nombre: x.ItemName || ''
                        }
                    };
                }).filter(x => x.id);

                if (refs.length > 0) {
                    await upsertSupa('refacciones', refs);
                }
                resultado.cambios.refacciones = refs.length;
                resultado.items.refacciones = refs;
            } catch (errRef) {
                console.warn('[DeltaSync] Advertencia en refacciones:', errRef.message);
                resultado.refacciones_error = errRef.message;
            }
        }

        // 4. Clientes modificados recientemente
        if (modulosReq.includes('all') || modulosReq.includes('clientes')) {
            try {
                const filter = `CardType eq 'cCustomer' and UpdateDate ge '${isoDateStr}'`;
                const r = await sapApi.get(`${SAP_URL}/BusinessPartners?$select=CardCode,CardName,FederalTaxID,EmailAddress,Phone1,Balance,OrdersBal,UpdateDate&$filter=${encodeURIComponent(filter)}`, {
                    headers: { 'Prefer': 'odata.maxpagesize=100' },
                    timeout: 15000
                });
                const clis = (r.data?.value || []).map(bp => ({
                    id: bp.CardCode || null,
                    nombre: bp.CardName || '',
                    rfc: bp.FederalTaxID || '',
                    email: bp.EmailAddress || '',
                    telefono: bp.Phone1 || '',
                    id_fiscal: bp.FederalTaxID || ''
                })).filter(x => x.id);

                if (clis.length > 0) {
                    await upsertSupa('clientes', clis);
                }
                resultado.cambios.clientes = clis.length;
                resultado.items.clientes = clis;
            } catch (errCli) {
                console.warn('[DeltaSync] Advertencia en clientes:', errCli.message);
                resultado.clientes_error = errCli.message;
            }
        }

        resultado.duracion_ms = Date.now() - inicio;
        resultado.timestamp = new Date().toISOString();

        try {
            await axios.post(
                `${SUPABASE_URL_SRV}/rest/v1/config`,
                {
                    id: 'sap_last_delta_sync',
                    data: {
                        timestamp: resultado.timestamp,
                        duracion_ms: resultado.duracion_ms,
                        cambios: resultado.cambios
                    }
                },
                {
                    headers: {
                        'apikey': SUPABASE_KEY_SRV,
                        'Authorization': `Bearer ${SUPABASE_KEY_SRV}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'resolution=merge-duplicates,return=minimal'
                    }
                }
            );
        } catch (eCfg) {}

        console.log(`⚡ [DeltaSync] Completado en ${resultado.duracion_ms}ms:`, resultado.cambios);
        res.json(resultado);
    } catch (err) {
        console.error('Error en delta-sync:', err);
        res.status(500).json({ ok: false, error: err.message, duracion_ms: Date.now() - inicio });
    }
});

// Endpoint para ver la IP pública del servidor
app.get('/api/myip', async (req, res) => {
    try {
        const r = await axios.get('https://api.ipify.org?format=json', { timeout: 10000 });
        res.json({ ip: r.data.ip });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Endpoint de diagnóstico rápido de salud y conectividad con SAP
app.get('/api/sap/health', async (req, res) => {
    const t0 = Date.now();
    try {
        let sid = sessionId;
        if (!sid) {
            sid = await loginToSAP();
        }
        const latencyMs = Date.now() - t0;
        res.json({
            ok: true,
            status: 'connected',
            sap_url: SAP_URL,
            company_db: SAP_DB,
            sap_user: SAP_USER ? SAP_USER.replace(/(?<=.{3}).(?=.*@)/g, '*') : 'not-set',
            session_active: !!sid,
            latency_ms: latencyMs,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        res.status(500).json({
            ok: false,
            status: 'disconnected',
            sap_url: SAP_URL,
            company_db: SAP_DB,
            error: err.message,
            latency_ms: Date.now() - t0,
            timestamp: new Date().toISOString()
        });
    }
});

// Local endpoints to emulate Vercel serverless trigger-sync and sync-status
const { exec } = require('child_process');

let localSyncStatus = {
    id: 1,
    status: 'completed',
    conclusion: 'success',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    details: 'Initial status'
};

app.post('/api/trigger-sync', (req, res) => {
    if (localSyncStatus.status === 'in_progress') {
        return res.json({ success: true, message: 'Sync already in progress' });
    }

    localSyncStatus = {
        id: localSyncStatus.id + 1,
        status: 'in_progress',
        conclusion: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        details: null
    };

    const modulo = req.body && req.body.modulo ? req.body.modulo : 'all';
    const scriptPath = path.join(__dirname, 'sync-sap-supabase.js');
    console.log(`[Local Sync] Triggering background sync script: node "${scriptPath}" ${modulo}`);
    
    exec(`node "${scriptPath}" ${modulo}`, (error, stdout, stderr) => {
        localSyncStatus.status = 'completed';
        if (error) {
            console.error('[Local Sync] Finished with error:', error);
            localSyncStatus.conclusion = 'failure';
            localSyncStatus.details = (stderr || error.message || '').slice(-1000);
        } else {
            console.log('[Local Sync] Finished successfully.');
            localSyncStatus.conclusion = 'success';
            localSyncStatus.details = (stdout || 'Completado').slice(-500);
        }
        localSyncStatus.updated_at = new Date().toISOString();
    });

    res.json({ success: true, message: 'Local sync triggered successfully' });
});

app.post('/api/sync-status', (req, res) => {
    res.json(localSyncStatus);
});

app.post('/api/extract-pdf', async (req, res) => {
    try {
        const { base64Data } = req.body;
        if (!base64Data) {
            return res.status(400).json({ error: 'No base64Data provided' });
        }
        
        const apiKey = process.env.GEMINI_API_KEY;
        if (apiKey) {
            console.log('[PDF Auto-Extract] Using Gemini API for multimodal extraction...');
            const base64Clean = base64Data.split(',')[1] || base64Data;
            
            const payload = {
                contents: [{
                    parts: [
                        {
                            inlineData: {
                                mimeType: "application/pdf",
                                data: base64Clean
                            }
                        },
                        {
                            text: `Extract the following fields from this quotation/order PDF:
1. Document Numbers:
   - "numero_pedido": The Sales Order / Pedido number (often a 7-digit number starting with 12xxxxx or labeled 'Pedido', 'Orden de Venta', 'Sales Order', 'Pedido de Venta').
   - "numero_cotizacion": The quotation / Oferta de Venta number (often a 7-digit number starting with 11xxxxx or 42xxxxx, or labeled 'Oferta de Venta', 'Cotización', 'Presupuesto').
   - "orden_compra": The client Purchase Order / OC number (e.g. labeled 'Orden de Compra', 'O.C.', 'P.O.', 'Pedido de Compra').
2. Total Amount: "monto" (Importe TOTAL / Total / Monto / Subtotal + Impuestos). Must be a decimal number representing the final total amount, e.g. 135043.49.
3. Client: "cliente" (CardCode e.g. CL029, or Client Name e.g. 'Industrial Minera México', 'Concretos Delese').
4. Items table: "articulos" (Artículos / Partidas / Conceptos). Extract an array of items, where each item has the main columns:
   - "descripcion" (Descripción)
   - "cantidad" (Cantidad)
   - "unidad_medida" (Unidad de medida)
   - "x_surtir" (X surtir)
   - "almacen" (Almacen)
   - "precio" (Precio)
   - "impuesto_porcentaje" (Impuesto %)
   - "total" (Total)
   CRITICAL: You MUST extract EVERY SINGLE item row from the table into this array. Do NOT skip, summarize, or omit any items. Even if an item is related to travel logistics, lodging, or food, you MUST STILL include it in the Items array. Read all pages of the document to ensure 100% completeness.

5. Travel Details: "detalles_viaje" (Detalles de Viaje / Logística). If the document mentions travel logistics (like locations for toll booths/KM, lodging, or food in the items), extract them into an object:
   - "origen": The starting location (e.g. CDMX).
   - "destino": The destination (e.g. Cerca de Nuevo Laredo).
   - "num_hospedaje": Number of nights/lodging mentioned (e.g. 1 if "1 Hospedaje").
   - "num_alimento": Number of food/meals mentioned (e.g. 1 if "1 Alimentos").
   - "num_traslado": Number of transfers/tolls mentioned (e.g. 1 if "1 Traslado").

Return a JSON object matching this structure:
{
  "numero_pedido": "1200592",
  "numero_cotizacion": "4200006",
  "orden_compra": "OC-10023",
  "monto": 135043.49,
  "cliente": "Concretos Delese",
  "detalles_viaje": {
    "origen": "CDMX",
    "destino": "Cerca de Nuevo Laredo",
    "num_hospedaje": 1,
    "num_alimento": 1,
    "num_traslado": 1
  },
  "articulos": [
    {
      "descripcion": "FILTRO DE ACEITE MOTOR...",
      "cantidad": 1,
      "unidad_medida": "H87",
      "x_surtir": 0,
      "almacen": "ARZ",
      "precio": 391.33,
      "impuesto_porcentaje": 16.00,
      "total": 391.33
    }
  ]
}`
                        }
                    ]
                }],
                generationConfig: {
                    responseMimeType: "application/json"
                }
            };
            
            const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
            try {
                const response = await fetch(geminiUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(payload)
                });
                
                if (response.ok) {
                    const data = await response.json();
                    const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
                    if (jsonText) {
                        const result = JSON.parse(jsonText.trim());
                        console.log('[PDF Auto-Extract] Gemini API Result:', result);
                        return res.json({ ai: true, data: result });
                    }
                } else {
                    const errText = await response.text();
                    console.error('[PDF Auto-Extract] Gemini API error response:', errText);
                }
            } catch (apiErr) {
                console.error('[PDF Auto-Extract] Failed to connect to Gemini API:', apiErr);
            }
        }
        
        // Fallback: usar el extractor nativo de macOS PDFKit
        console.log('[PDF Auto-Extract] Falling back to native macOS PDFKit extractor...');
        const fs = require('fs');
        const path = require('path');
        const { execFile } = require('child_process');
        
        const base64Clean = base64Data.split(',')[1] || base64Data;
        const buffer = Buffer.from(base64Clean, 'base64');
        
        const tempFile = path.join(__dirname, `temp_${Date.now()}.pdf`);
        fs.writeFileSync(tempFile, buffer);
        
        const extractorPath = path.join(__dirname, 'pdf_extractor');
        execFile(extractorPath, [tempFile], { maxBuffer: 1024 * 1024 * 10 }, (error, stdout, stderr) => {
            try { fs.unlinkSync(tempFile); } catch(e) {}
            
            if (error) {
                console.error('[PDF Auto-Extract] pdf_extractor failed:', error);
                return res.status(500).json({ error: 'Fallo al extraer el texto localmente.' });
            }
            console.log('[PDF Auto-Extract] pdf_extractor raw output:', stdout);
            return res.json({ ai: false, text: stdout });
        });
    } catch (err) {
        console.error('[Extract PDF API] Critical Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// INICIAR SERVIDOR
// ==========================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
    console.log(`🚀 Servidor middleware Node.js corriendo en el puerto ${PORT}`);
    console.log('✅ Listo! Ya puedes ir a tu CRM y presionar "Sincronizar con SAP".');
});
