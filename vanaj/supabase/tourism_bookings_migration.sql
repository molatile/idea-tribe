-- ==============================================================================
-- VANAJ TOURISM BOOKINGS MIGRATION
-- Run this script in your Supabase Project:
-- Dashboard -> SQL Editor -> New Query -> Paste & Click Run
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.tourism_bookings (
  id TEXT PRIMARY KEY DEFAULT ('VNJ-TRM-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8))),
  booking_type TEXT NOT NULL DEFAULT 'destination' CHECK (booking_type IN ('destination', 'workshop', 'custom_tour')),
  destination_id TEXT DEFAULT '',
  destination_name TEXT NOT NULL,
  preferred_date TEXT NOT NULL,
  guests INTEGER NOT NULL DEFAULT 2 CHECK (guests > 0 AND guests <= 100),
  duration TEXT DEFAULT 'Full Day',
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT DEFAULT '',
  pickup_location TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'confirmed', 'completed', 'cancelled')),
  admin_notes TEXT DEFAULT '',
  email_status TEXT NOT NULL DEFAULT 'not_configured',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now())
);

CREATE INDEX IF NOT EXISTS idx_tourism_bookings_created_at
  ON public.tourism_bookings (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tourism_bookings_status
  ON public.tourism_bookings (status);

CREATE OR REPLACE FUNCTION public.set_tourism_bookings_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc'::TEXT, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tourism_bookings_updated_at ON public.tourism_bookings;
CREATE TRIGGER trg_tourism_bookings_updated_at
  BEFORE UPDATE ON public.tourism_bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_tourism_bookings_updated_at();

ALTER TABLE public.tourism_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can create tourism bookings" ON public.tourism_bookings;
CREATE POLICY "Anyone can create tourism bookings"
  ON public.tourism_bookings
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (status = 'pending');

DROP POLICY IF EXISTS "Only admins can view tourism bookings" ON public.tourism_bookings;
CREATE POLICY "Only admins can view tourism bookings"
  ON public.tourism_bookings
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only admins can update tourism bookings" ON public.tourism_bookings;
CREATE POLICY "Only admins can update tourism bookings"
  ON public.tourism_bookings
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can delete tourism bookings" ON public.tourism_bookings;
CREATE POLICY "Only admins can delete tourism bookings"
  ON public.tourism_bookings
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

ALTER TABLE public.tourism_bookings REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tourism_bookings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tourism_bookings;
  END IF;
END $$;
