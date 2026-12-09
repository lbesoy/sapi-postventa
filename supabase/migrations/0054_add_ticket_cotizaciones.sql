-- Migration 0054: Mapeo y persistencia relacional de Cotizaciones Duales en Tickets (Mano de Obra / Viáticos y Equipos / Maquinaria)
-- Descripción:
--   1. Agrega columnas resumen en public.tickets (tiene_cot_mano_obra, tiene_cot_equipos,
--      total_cot_mano_obra_mxn, total_cot_equipos_mxn) para filtros rápidos, reportes y dashboards SQL.
--   2. Crea la tabla relacional public.ticket_cotizaciones con 1 fila por cada cotización vinculada
--      (tipo: 'mano_obra' | 'equipo', folio SAP, moneda MXN/USD/EUR, tipo de cambio, monto original,
--       monto convertido a MXN, estatus individual, pedido SAP, PDF en Storage y metadata JSONB).
--   3. Implementa triggers automáticos en public.tickets:
--      a) BEFORE INSERT OR UPDATE: recalcula columnas resumen desde cotizaciones_adicionales (o legacy cotizacion_sap).
--      b) AFTER INSERT OR UPDATE: sincroniza filas en public.ticket_cotizaciones.
--   4. Ejecuta backfill histórico seguro para tickets existentes con cotizaciones previas.

-- 1. Agregar columnas resumen a public.tickets
ALTER TABLE public.tickets
ADD COLUMN IF NOT EXISTS tiene_cot_mano_obra BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS tiene_cot_equipos BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS total_cot_mano_obra_mxn NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS total_cot_equipos_mxn NUMERIC DEFAULT 0;

-- Índices para filtros y reportes
CREATE INDEX IF NOT EXISTS idx_tickets_tiene_cot_equipos ON public.tickets(tiene_cot_equipos) WHERE tiene_cot_equipos = TRUE;
CREATE INDEX IF NOT EXISTS idx_tickets_tiene_cot_mano_obra ON public.tickets(tiene_cot_mano_obra) WHERE tiene_cot_mano_obra = TRUE;

-- 2. Crear tabla relacional public.ticket_cotizaciones
CREATE TABLE IF NOT EXISTS public.ticket_cotizaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id TEXT NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
    cotizacion_local_id TEXT,
    tipo TEXT NOT NULL DEFAULT 'mano_obra' CHECK (tipo IN ('mano_obra', 'equipo')),
    cotizacion_sap TEXT,
    moneda TEXT NOT NULL DEFAULT 'MXN' CHECK (moneda IN ('MXN', 'USD', 'EUR')),
    tipo_cambio NUMERIC NOT NULL DEFAULT 1,
    monto_original NUMERIC NOT NULL DEFAULT 0,
    monto_mxn NUMERIC NOT NULL DEFAULT 0,
    estatus TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estatus IN ('Pendiente', 'Aceptada', 'Rechazada')),
    pedido_sap TEXT,
    motivo_rechazo TEXT,
    pdf_url TEXT,
    pdf_nombre TEXT,
    tiene_pdf BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    fecha_vinculacion TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Índices en ticket_cotizaciones
CREATE INDEX IF NOT EXISTS idx_ticket_cotizaciones_ticket_id ON public.ticket_cotizaciones(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_cotizaciones_tipo ON public.ticket_cotizaciones(tipo);
CREATE INDEX IF NOT EXISTS idx_ticket_cotizaciones_sap ON public.ticket_cotizaciones(cotizacion_sap);
CREATE INDEX IF NOT EXISTS idx_ticket_cotizaciones_moneda ON public.ticket_cotizaciones(moneda);
CREATE INDEX IF NOT EXISTS idx_ticket_cotizaciones_estatus ON public.ticket_cotizaciones(estatus);

-- Habilitar RLS (mismo esquema que ticket_cotizacion_items en 0051)
ALTER TABLE public.ticket_cotizaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir todo a autenticados en ticket_cotizaciones" ON public.ticket_cotizaciones;
CREATE POLICY "Permitir todo a autenticados en ticket_cotizaciones" ON public.ticket_cotizaciones
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir lectura anon en ticket_cotizaciones" ON public.ticket_cotizaciones;
CREATE POLICY "Permitir lectura anon en ticket_cotizaciones" ON public.ticket_cotizaciones
    FOR SELECT TO anon USING (true);

-- Helper seguro para parsear números desde JSONB sin abortar transacciones
CREATE OR REPLACE FUNCTION public.safe_jsonb_numeric(val TEXT, fallback NUMERIC DEFAULT 0)
RETURNS NUMERIC AS $$
BEGIN
  IF val IS NULL OR btrim(val) = '' THEN
    RETURN fallback;
  END IF;
  RETURN val::NUMERIC;
EXCEPTION WHEN OTHERS THEN
  RETURN fallback;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 3a. Trigger BEFORE: calcular columnas resumen en public.tickets
CREATE OR REPLACE FUNCTION public.before_sync_ticket_cotizaciones_summary()
RETURNS TRIGGER AS $$
DECLARE
  elem JSONB;
  v_tipo TEXT;
  v_moneda TEXT;
  v_tc NUMERIC;
  v_orig NUMERIC;
  v_mxn NUMERIC;
  v_has_mo BOOLEAN := FALSE;
  v_has_eq BOOLEAN := FALSE;
  v_sum_mo NUMERIC := 0;
  v_sum_eq NUMERIC := 0;
BEGIN
  IF NEW.cotizaciones_adicionales IS NOT NULL
     AND jsonb_typeof(NEW.cotizaciones_adicionales) = 'array'
     AND jsonb_array_length(NEW.cotizaciones_adicionales) > 0 THEN

    FOR elem IN SELECT value FROM jsonb_array_elements(NEW.cotizaciones_adicionales) LOOP
      IF jsonb_typeof(elem) <> 'object' THEN
        CONTINUE;
      END IF;

      v_tipo := CASE WHEN elem->>'tipo' = 'equipo' THEN 'equipo' ELSE 'mano_obra' END;
      v_moneda := CASE
        WHEN v_tipo = 'mano_obra' THEN 'MXN'
        WHEN upper(COALESCE(elem->>'moneda', 'MXN')) IN ('MXN', 'USD', 'EUR') THEN upper(COALESCE(elem->>'moneda', 'MXN'))
        ELSE 'MXN'
      END;
      v_tc := CASE
        WHEN v_moneda = 'MXN' THEN 1
        ELSE GREATEST(0.0001, public.safe_jsonb_numeric(elem->>'tipoCambio', 1))
      END;
      v_orig := GREATEST(0, public.safe_jsonb_numeric(COALESCE(elem->>'montoOriginal', elem->>'monto'), 0));
      v_mxn := CASE
        WHEN elem ? 'monto' AND elem->>'monto' IS NOT NULL AND btrim(elem->>'monto') <> ''
          THEN GREATEST(0, public.safe_jsonb_numeric(elem->>'monto', ROUND(v_orig * v_tc, 2)))
        ELSE ROUND(v_orig * v_tc, 2)
      END;

      IF v_tipo = 'equipo' THEN
        v_has_eq := TRUE;
        v_sum_eq := v_sum_eq + v_mxn;
      ELSE
        v_has_mo := TRUE;
        v_sum_mo := v_sum_mo + v_mxn;
      END IF;
    END LOOP;

  ELSIF NEW.cotizacion_sap IS NOT NULL AND btrim(NEW.cotizacion_sap) <> '' THEN
    -- Compatibilidad con tickets históricos con una sola cotización SAP
    v_has_mo := TRUE;
    v_sum_mo := GREATEST(0, COALESCE(NEW.monto_cotizacion, 0));
  END IF;

  NEW.tiene_cot_mano_obra := v_has_mo;
  NEW.tiene_cot_equipos := v_has_eq;
  NEW.total_cot_mano_obra_mxn := ROUND(v_sum_mo, 2);
  NEW.total_cot_equipos_mxn := ROUND(v_sum_eq, 2);

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_before_sync_ticket_cotizaciones_summary ON public.tickets;
CREATE TRIGGER trg_before_sync_ticket_cotizaciones_summary
BEFORE INSERT OR UPDATE ON public.tickets
FOR EACH ROW
EXECUTE FUNCTION public.before_sync_ticket_cotizaciones_summary();

-- 3b. Trigger AFTER: sincronizar filas relacionales en public.ticket_cotizaciones
CREATE OR REPLACE FUNCTION public.after_sync_ticket_cotizaciones()
RETURNS TRIGGER AS $$
DECLARE
  elem JSONB;
  v_tipo TEXT;
  v_moneda TEXT;
  v_tc NUMERIC;
  v_orig NUMERIC;
  v_mxn NUMERIC;
  v_estatus TEXT;
  v_fecha TIMESTAMP WITH TIME ZONE;
  v_meta JSONB;
BEGIN
  DELETE FROM public.ticket_cotizaciones WHERE ticket_id = NEW.id;

  IF NEW.cotizaciones_adicionales IS NOT NULL
     AND jsonb_typeof(NEW.cotizaciones_adicionales) = 'array'
     AND jsonb_array_length(NEW.cotizaciones_adicionales) > 0 THEN

    FOR elem IN SELECT value FROM jsonb_array_elements(NEW.cotizaciones_adicionales) LOOP
      IF jsonb_typeof(elem) <> 'object' THEN
        CONTINUE;
      END IF;

      v_tipo := CASE WHEN elem->>'tipo' = 'equipo' THEN 'equipo' ELSE 'mano_obra' END;
      v_moneda := CASE
        WHEN v_tipo = 'mano_obra' THEN 'MXN'
        WHEN upper(COALESCE(elem->>'moneda', 'MXN')) IN ('MXN', 'USD', 'EUR') THEN upper(COALESCE(elem->>'moneda', 'MXN'))
        ELSE 'MXN'
      END;
      v_tc := CASE
        WHEN v_moneda = 'MXN' THEN 1
        ELSE GREATEST(0.0001, public.safe_jsonb_numeric(elem->>'tipoCambio', 1))
      END;
      v_orig := GREATEST(0, public.safe_jsonb_numeric(COALESCE(elem->>'montoOriginal', elem->>'monto'), 0));
      v_mxn := CASE
        WHEN elem ? 'monto' AND elem->>'monto' IS NOT NULL AND btrim(elem->>'monto') <> ''
          THEN GREATEST(0, public.safe_jsonb_numeric(elem->>'monto', ROUND(v_orig * v_tc, 2)))
        ELSE ROUND(v_orig * v_tc, 2)
      END;
      v_estatus := CASE
        WHEN elem->>'estatus' IN ('Pendiente', 'Aceptada', 'Rechazada') THEN elem->>'estatus'
        ELSE 'Pendiente'
      END;
      BEGIN
        v_fecha := NULLIF(btrim(COALESCE(elem->>'fechaVinculacion', '')), '')::TIMESTAMP WITH TIME ZONE;
      EXCEPTION WHEN OTHERS THEN
        v_fecha := NULL;
      END;
      v_meta := CASE
        WHEN elem ? 'equipoData' AND jsonb_typeof(elem->'equipoData') = 'object' THEN elem->'equipoData'
        ELSE '{}'::jsonb
      END;

      INSERT INTO public.ticket_cotizaciones (
        ticket_id,
        cotizacion_local_id,
        tipo,
        cotizacion_sap,
        moneda,
        tipo_cambio,
        monto_original,
        monto_mxn,
        estatus,
        pedido_sap,
        motivo_rechazo,
        pdf_url,
        pdf_nombre,
        tiene_pdf,
        metadata,
        fecha_vinculacion,
        updated_at
      ) VALUES (
        NEW.id,
        NULLIF(btrim(COALESCE(elem->>'id', '')), ''),
        v_tipo,
        NULLIF(btrim(COALESCE(elem->>'sap', '')), ''),
        v_moneda,
        v_tc,
        ROUND(v_orig, 2),
        ROUND(v_mxn, 2),
        v_estatus,
        NULLIF(btrim(COALESCE(elem->>'pedidoSap', '')), ''),
        NULLIF(btrim(COALESCE(elem->>'motivoRechazo', '')), ''),
        NULLIF(btrim(COALESCE(elem->>'pdfUrl', '')), ''),
        NULLIF(btrim(COALESCE(elem->>'pdfNombre', '')), ''),
        COALESCE((elem->>'tienePdf')::BOOLEAN, FALSE) OR (NULLIF(btrim(COALESCE(elem->>'pdfUrl', '')), '') IS NOT NULL),
        v_meta,
        COALESCE(v_fecha, NEW.updated_at, NOW()),
        NOW()
      );
    END LOOP;

  ELSIF NEW.cotizacion_sap IS NOT NULL AND btrim(NEW.cotizacion_sap) <> '' THEN
    -- Compatibilidad con tickets históricos con una sola cotización SAP
    INSERT INTO public.ticket_cotizaciones (
      ticket_id,
      tipo,
      cotizacion_sap,
      moneda,
      tipo_cambio,
      monto_original,
      monto_mxn,
      estatus,
      pedido_sap,
      motivo_rechazo,
      tiene_pdf,
      fecha_vinculacion,
      updated_at
    ) VALUES (
      NEW.id,
      'mano_obra',
      btrim(NEW.cotizacion_sap),
      'MXN',
      1,
      ROUND(GREATEST(0, COALESCE(NEW.monto_cotizacion, 0)), 2),
      ROUND(GREATEST(0, COALESCE(NEW.monto_cotizacion, 0)), 2),
      CASE
        WHEN NEW.cot_aceptada IN ('si', 'aprobada') THEN 'Aceptada'
        WHEN NEW.cot_aceptada IN ('no', 'rechazada') THEN 'Rechazada'
        ELSE 'Pendiente'
      END,
      NULLIF(btrim(COALESCE(NEW.pedido_sap, '')), ''),
      NULLIF(btrim(COALESCE(NEW.motivo_rechazo, '')), ''),
      (NEW.pdf_cotizacion IS NOT NULL AND length(NEW.pdf_cotizacion) > 20),
      COALESCE(NEW.updated_at, NEW.created_at, NOW()),
      NOW()
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_after_sync_ticket_cotizaciones ON public.tickets;
CREATE TRIGGER trg_after_sync_ticket_cotizaciones
AFTER INSERT OR UPDATE OF cotizaciones_adicionales, cotizacion_sap, monto_cotizacion, cot_aceptada, pedido_sap, motivo_rechazo ON public.tickets
FOR EACH ROW
EXECUTE FUNCTION public.after_sync_ticket_cotizaciones();

-- 4. Backfill histórico: disparar sincronización en tickets que ya tienen cotizaciones
UPDATE public.tickets
SET cotizaciones_adicionales = cotizaciones_adicionales
WHERE (cotizaciones_adicionales IS NOT NULL AND jsonb_typeof(cotizaciones_adicionales) = 'array' AND jsonb_array_length(cotizaciones_adicionales) > 0)
   OR (cotizacion_sap IS NOT NULL AND btrim(cotizacion_sap) <> '');
