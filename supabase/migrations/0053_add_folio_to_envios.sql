-- Migration 0053: Agregar columna folio a la tabla public.envios para control interno serializado
-- Formato estándar: ENV-YYXXX (ej. ENV-26001, ENV-26002...)

ALTER TABLE public.envios 
ADD COLUMN IF NOT EXISTS folio TEXT,
ADD COLUMN IF NOT EXISTS es_prueba BOOLEAN DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_envios_folio ON public.envios(folio);
CREATE INDEX IF NOT EXISTS idx_envios_es_prueba ON public.envios(es_prueba);
