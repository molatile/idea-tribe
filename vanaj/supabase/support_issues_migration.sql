-- ==============================================================================
-- VANAJ SUPPORT CALL ISSUES MIGRATION
-- Run this script in your Supabase Project:
-- Dashboard -> SQL Editor -> New Query -> Paste & Click Run
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.support_issues (
  id TEXT PRIMARY KEY DEFAULT ('VNJ-SUP-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8))),
  customer_name TEXT NOT NULL DEFAULT 'Caller',
  customer_phone TEXT NOT NULL,
  normalized_phone TEXT NOT NULL DEFAULT '',
  order_id TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN ('billing_address', 'order_details', 'delivery', 'payment_refund', 'product_issue', 'general')),
  summary TEXT NOT NULL,
  requested_changes JSONB NOT NULL DEFAULT '{}'::JSONB,
  transcript TEXT DEFAULT '',
  source TEXT NOT NULL DEFAULT 'edesy_call',
  external_call_id TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  whatsapp_halted BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_halted_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  admin_notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now())
);

CREATE INDEX IF NOT EXISTS idx_support_issues_created_at
  ON public.support_issues (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_issues_status
  ON public.support_issues (status);

CREATE INDEX IF NOT EXISTS idx_support_issues_normalized_phone
  ON public.support_issues (normalized_phone);

CREATE INDEX IF NOT EXISTS idx_support_issues_whatsapp_halted
  ON public.support_issues (normalized_phone, whatsapp_halted)
  WHERE whatsapp_halted = TRUE;

CREATE OR REPLACE FUNCTION public.set_support_issues_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc'::TEXT, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_issues_updated_at ON public.support_issues;
CREATE TRIGGER trg_support_issues_updated_at
  BEFORE UPDATE ON public.support_issues
  FOR EACH ROW
  EXECUTE FUNCTION public.set_support_issues_updated_at();

ALTER TABLE public.support_issues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admins can view support issues" ON public.support_issues;
CREATE POLICY "Only admins can view support issues"
  ON public.support_issues
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only admins can insert support issues" ON public.support_issues;
CREATE POLICY "Only admins can insert support issues"
  ON public.support_issues
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can update support issues" ON public.support_issues;
CREATE POLICY "Only admins can update support issues"
  ON public.support_issues
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can delete support issues" ON public.support_issues;
CREATE POLICY "Only admins can delete support issues"
  ON public.support_issues
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

ALTER TABLE public.support_issues REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_issues'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.support_issues;
  END IF;
END $$;
