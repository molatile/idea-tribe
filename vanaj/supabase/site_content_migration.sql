-- ==============================================================================
-- VANAJ SITE CONTENT & CATALOG MANAGEMENT MIGRATION
-- Run this script in your Supabase Project:
-- Dashboard -> SQL Editor -> New Query -> Paste & Click Run
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.site_content (
  id TEXT NOT NULL,
  section TEXT NOT NULL CHECK (section IN (
    'marketplace',
    'tourism_places',
    'workshops',
    'dance',
    'food',
    'flashcards',
    'festivals',
    'sacred_symbols'
  )),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  PRIMARY KEY (section, id)
);

CREATE INDEX IF NOT EXISTS idx_site_content_section_deleted
  ON public.site_content (section, is_deleted);

CREATE INDEX IF NOT EXISTS idx_site_content_updated_at
  ON public.site_content (updated_at DESC);

CREATE OR REPLACE FUNCTION public.set_site_content_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc'::TEXT, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_site_content_updated_at ON public.site_content;
CREATE TRIGGER trg_site_content_updated_at
  BEFORE UPDATE ON public.site_content
  FOR EACH ROW
  EXECUTE FUNCTION public.set_site_content_updated_at();

ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view site content" ON public.site_content;
CREATE POLICY "Anyone can view site content"
  ON public.site_content
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can insert site content" ON public.site_content;
CREATE POLICY "Admins can insert site content"
  ON public.site_content
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can update site content" ON public.site_content;
CREATE POLICY "Admins can update site content"
  ON public.site_content
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete site content" ON public.site_content;
CREATE POLICY "Admins can delete site content"
  ON public.site_content
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

ALTER TABLE public.site_content REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'site_content'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.site_content;
  END IF;
END $$;
