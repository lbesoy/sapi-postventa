-- =============================================================================
-- Migración 0052: Catálogo y Tarifas Preestablecidas del Cotizador Interno
-- Descripción:
--   1. Asegura la existencia de la tabla public.config con RLS y Realtime.
--   2. Inserta el registro oficial 'cotizador' con todas las tarifas maestras:
--      - Parámetros operativos (alimentos, noche fuera, factor km, rendimiento y combustible Clara).
--      - Tarifas de cuadrilla (1 a 6 técnicos: tarifas Lista/Externo, Costo Eurorep y Socio).
--      - Tarifas sugeridas de hospedaje (1 a 6 personas).
--      - Políticas de descuento por cliente (Externo, Externo AAA, Socio, Interno).
--   3. Crea tablas relacionales dedicadas para auditoría o edición directa en Supabase Studio:
--      - public.cotizador_tarifas_cuadrilla
--      - public.cotizador_tarifas_hospedaje
--      - public.cotizador_descuentos
--      - public.cotizador_parametros
--   4. Configura políticas RLS para lectura y escritura de la plataforma.
-- =============================================================================

-- 1. Asegurar tabla public.config y permisos
CREATE TABLE IF NOT EXISTS public.config (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.config ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'config' AND policyname = 'Permitir todo a autenticados'
    ) THEN
        CREATE POLICY "Permitir todo a autenticados" ON public.config 
        FOR ALL TO authenticated USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'config' AND policyname = 'Permitir lectura publica en config'
    ) THEN
        CREATE POLICY "Permitir lectura publica en config" ON public.config 
        FOR SELECT USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'config' AND policyname = 'Permitir escritura publica en config'
    ) THEN
        CREATE POLICY "Permitir escritura publica en config" ON public.config 
        FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 2. Insertar o actualizar registro maestro 'cotizador' en public.config
INSERT INTO public.config (id, data, updated_at)
VALUES (
    'cotizador',
    '{
      "parametros": {
        "cuotaAlimentos": 550,
        "cuotaNocheFuera": 300,
        "factorKm": 11,
        "rendimientoKml": 9,
        "precioCombustible": 30
      },
      "tarifasCuadrilla": {
        "1": { "titulo": "1 Ingeniero", "externo": 3690.20, "euro": 2398.63, "socio": 2767.65 },
        "2": { "titulo": "Ingeniero + Auxiliar", "externo": 6642.35, "euro": 4317.53, "socio": 4981.76 },
        "3": { "titulo": "Ingeniero + 2 Auxiliares", "externo": 9594.52, "euro": 6236.44, "socio": 7195.89 },
        "4": { "titulo": "Ingeniero + 3 Auxiliares", "externo": 12546.68, "euro": 8155.34, "socio": 9410.01 },
        "5": { "titulo": "Ingeniero + 4 Auxiliares", "externo": 15498.84, "euro": 10074.25, "socio": 11624.13 },
        "6": { "titulo": "Ingeniero + 5 Auxiliares", "externo": 18451.00, "euro": 11993.15, "socio": 13838.25 }
      },
      "tarifasHospedaje": {
        "1": 1000,
        "2": 1500,
        "3": 2500,
        "4": 3000,
        "5": 4000,
        "6": 4500
      },
      "descuentos": {
        "Externo": { "mo": 0, "viaticos": 0, "label": "Externo" },
        "Externo AAA": { "mo": 10, "viaticos": 5, "label": "Externo AAA" },
        "Socio": { "mo": 25, "viaticos": 10, "label": "Socio" },
        "Interno": { "mo": 35, "viaticos": 15, "label": "Interno" }
      }
    }'::jsonb,
    NOW()
)
ON CONFLICT (id) DO UPDATE 
SET data = EXCLUDED.data, updated_at = NOW();

-- 3. Tablas relacionales dedicadas para visualización / edición en Supabase Studio

-- 3.1 Cuadrillas de Mano de Obra (ZFAC02)
CREATE TABLE IF NOT EXISTS public.cotizador_tarifas_cuadrilla (
    num_tecnicos INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL,
    tarifa_externo NUMERIC(10, 2) NOT NULL,
    costo_eurorep NUMERIC(10, 2) NOT NULL,
    tarifa_socio NUMERIC(10, 2) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3.2 Tarifas de Hospedaje (ZFAC05)
CREATE TABLE IF NOT EXISTS public.cotizador_tarifas_hospedaje (
    num_personas INTEGER PRIMARY KEY,
    distribucion_sugerida TEXT NOT NULL,
    tarifa_noche NUMERIC(10, 2) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3.3 Políticas de Descuento
CREATE TABLE IF NOT EXISTS public.cotizador_descuentos (
    tipo_cliente TEXT PRIMARY KEY,
    descuento_mo NUMERIC(5, 2) NOT NULL DEFAULT 0,
    descuento_viaticos NUMERIC(5, 2) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3.4 Parámetros Operativos y Viáticos (ZFAC05, ZFAC10, Clara)
CREATE TABLE IF NOT EXISTS public.cotizador_parametros (
    clave TEXT PRIMARY KEY,
    valor NUMERIC(10, 2) NOT NULL,
    unidad TEXT NOT NULL,
    partida_sap TEXT,
    descripcion TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Habilitar RLS en tablas relacionales
ALTER TABLE public.cotizador_tarifas_cuadrilla ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotizador_tarifas_hospedaje ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotizador_descuentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotizador_parametros ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Permitir todo cuadrillas" ON public.cotizador_tarifas_cuadrilla;
    CREATE POLICY "Permitir todo cuadrillas" ON public.cotizador_tarifas_cuadrilla FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Permitir todo hospedaje" ON public.cotizador_tarifas_hospedaje;
    CREATE POLICY "Permitir todo hospedaje" ON public.cotizador_tarifas_hospedaje FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Permitir todo descuentos" ON public.cotizador_descuentos;
    CREATE POLICY "Permitir todo descuentos" ON public.cotizador_descuentos FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Permitir todo parametros" ON public.cotizador_parametros;
    CREATE POLICY "Permitir todo parametros" ON public.cotizador_parametros FOR ALL USING (true) WITH CHECK (true);
END $$;

-- 5. Poblar tablas relacionales con valores iniciales
INSERT INTO public.cotizador_tarifas_cuadrilla (num_tecnicos, titulo, tarifa_externo, costo_eurorep, tarifa_socio)
VALUES
    (1, '1 Ingeniero', 3690.20, 2398.63, 2767.65),
    (2, 'Ingeniero + Auxiliar', 6642.35, 4317.53, 4981.76),
    (3, 'Ingeniero + 2 Auxiliares', 9594.52, 6236.44, 7195.89),
    (4, 'Ingeniero + 3 Auxiliares', 12546.68, 8155.34, 9410.01),
    (5, 'Ingeniero + 4 Auxiliares', 15498.84, 10074.25, 11624.13),
    (6, 'Ingeniero + 5 Auxiliares', 18451.00, 11993.15, 13838.25)
ON CONFLICT (num_tecnicos) DO UPDATE
SET titulo = EXCLUDED.titulo,
    tarifa_externo = EXCLUDED.tarifa_externo,
    costo_eurorep = EXCLUDED.costo_eurorep,
    tarifa_socio = EXCLUDED.tarifa_socio,
    updated_at = NOW();

INSERT INTO public.cotizador_tarifas_hospedaje (num_personas, distribucion_sugerida, tarifa_noche)
VALUES
    (1, '1 Habitación Sencilla (1 cama individual/matrimonial)', 1000.00),
    (2, '1 Habitación Doble (2 camas individuales)', 1500.00),
    (3, '1 Doble + 1 Sencilla (2 habitaciones)', 2500.00),
    (4, '2 Habitaciones Dobles (2 habitaciones)', 3000.00),
    (5, '2 Dobles + 1 Sencilla (3 habitaciones)', 4000.00),
    (6, '3 Habitaciones Dobles (3 habitaciones)', 4500.00)
ON CONFLICT (num_personas) DO UPDATE
SET distribucion_sugerida = EXCLUDED.distribucion_sugerida,
    tarifa_noche = EXCLUDED.tarifa_noche,
    updated_at = NOW();

INSERT INTO public.cotizador_descuentos (tipo_cliente, descuento_mo, descuento_viaticos)
VALUES
    ('Externo', 0.00, 0.00),
    ('Externo AAA', 10.00, 5.00),
    ('Socio', 25.00, 10.00),
    ('Interno', 35.00, 15.00)
ON CONFLICT (tipo_cliente) DO UPDATE
SET descuento_mo = EXCLUDED.descuento_mo,
    descuento_viaticos = EXCLUDED.descuento_viaticos,
    updated_at = NOW();

INSERT INTO public.cotizador_parametros (clave, valor, unidad, partida_sap, descripcion)
VALUES
    ('cuotaAlimentos', 550.00, '$ MXN / día / téc.', 'ZFAC05', 'Cuota de alimentación diaria por técnico'),
    ('cuotaNocheFuera', 300.00, '$ MXN / noche / téc.', 'ZFAC05', 'Compensación de pernocta fuera de base'),
    ('factorKm', 11.00, '$ MXN / KM', 'ZFAC10', 'Tarifa por kilómetro recorrido'),
    ('rendimientoKml', 9.00, 'KM / Litro', 'Clara', 'Rendimiento vehicular promedio para cálculo Clara'),
    ('precioCombustible', 30.00, '$ MXN / Litro', 'Clara', 'Precio de referencia por litro de gasolina Clara')
ON CONFLICT (clave) DO UPDATE
SET valor = EXCLUDED.valor,
    unidad = EXCLUDED.unidad,
    partida_sap = EXCLUDED.partida_sap,
    descripcion = EXCLUDED.descripcion,
    updated_at = NOW();

-- 6. Habilitar Realtime para public.config y tablas de cotizador
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'config'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.config;
    END IF;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;
