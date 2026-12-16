-- ==============================================================================
-- MIGRATION 0055: OPTIMIZACIÓN DE DISK IO, ÍNDICES PARCIALES Y CLAVES FORÁNEAS
-- ==============================================================================
-- Propósito:
-- 1. Eliminar los 2 escaneos secuenciales completos en `tickets` al consultar
--    qué tickets tienen `pdf_cotizacion` o `pdf_pedido` (índices parciales).
-- 2. Acelerar descargas y joins en `orden_bitacora`, `orden_refacciones`,
--    `orden_firmas`, `calendario_eventos`, `gastos`, `clara_transactions`,
--    `cotizaciones_sap`, `pedidos_sap` y `sapi_telemetry`.
-- 3. 100% idempotente y seguro (verifica existencia de tablas/columnas).
-- ==============================================================================

-- 1. Índices parciales para detección ultrarrápida de PDFs en tickets (sin Seq Scan)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'pdf_cotizacion'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_tickets_has_pdf_cotizacion
      ON public.tickets (id)
      WHERE pdf_cotizacion IS NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'pdf_pedido'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_tickets_has_pdf_pedido
      ON public.tickets (id)
      WHERE pdf_pedido IS NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'updated_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_tickets_updated_at_desc
      ON public.tickets (updated_at DESC);
  END IF;
END $$;

-- 2. Índices FK / ordenamiento en tablas hijas de órdenes de servicio
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'orden_bitacora') THEN
    CREATE INDEX IF NOT EXISTS idx_orden_bitacora_orden_id ON public.orden_bitacora (orden_id);
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orden_bitacora' AND column_name = 'realizado') THEN
      CREATE INDEX IF NOT EXISTS idx_orden_bitacora_orden_realizado ON public.orden_bitacora (orden_id, realizado);
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'orden_refacciones') THEN
    CREATE INDEX IF NOT EXISTS idx_orden_refacciones_orden_id ON public.orden_refacciones (orden_id);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'orden_firmas') THEN
    CREATE INDEX IF NOT EXISTS idx_orden_firmas_orden_id ON public.orden_firmas (orden_id);
  END IF;
END $$;

-- 3. Índices de ordenamiento/lookup en catálogos SAP, calendario, gastos, clara y telemetría
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cotizaciones_sap' AND column_name = 'numero_cotizacion') THEN
    CREATE INDEX IF NOT EXISTS idx_cotizaciones_sap_num_desc ON public.cotizaciones_sap (numero_cotizacion DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pedidos_sap' AND column_name = 'numero_pedido') THEN
    CREATE INDEX IF NOT EXISTS idx_pedidos_sap_num_desc ON public.pedidos_sap (numero_pedido DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'calendario_eventos' AND column_name = 'orden_id') THEN
    CREATE INDEX IF NOT EXISTS idx_calendario_eventos_orden_id ON public.calendario_eventos (orden_id);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'gastos' AND column_name = 'fecha') THEN
    CREATE INDEX IF NOT EXISTS idx_gastos_fecha_desc ON public.gastos (fecha DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'clara_transactions' AND column_name = 'fecha') THEN
    CREATE INDEX IF NOT EXISTS idx_clara_transactions_fecha_desc ON public.clara_transactions (fecha DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'sapi_telemetry' AND column_name = 'timestamp') THEN
    CREATE INDEX IF NOT EXISTS idx_sapi_telemetry_timestamp_desc ON public.sapi_telemetry (timestamp DESC);
  END IF;
END $$;

-- 4. Actualizar estadísticas del planificador de PostgreSQL
ANALYZE public.tickets;
ANALYZE public.ordenes;
ANALYZE public.orden_bitacora;
ANALYZE public.orden_refacciones;
ANALYZE public.orden_firmas;
