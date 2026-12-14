ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS kind TEXT CHECK (kind IN ('need', 'want', 'mixed')),
  ADD COLUMN IF NOT EXISTS kind_source TEXT,
  ADD COLUMN IF NOT EXISTS ai_feedback JSONB,
  ADD COLUMN IF NOT EXISTS ai_input_hash TEXT;

-- Also accepts installations that ran the starter migration.
ALTER TABLE public.expenses DROP CONSTRAINT IF EXISTS expenses_kind_source_check;
ALTER TABLE public.expenses ADD CONSTRAINT expenses_kind_source_check
  CHECK (kind_source IN ('ai', 'user', 'rule'));

CREATE TABLE public.item_classifications (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  normalized_description TEXT NOT NULL,
  kind TEXT CHECK (kind IN ('need', 'want', 'mixed')),
  source TEXT NOT NULL CHECK (source IN ('user', 'ai', 'rule')),
  confidence REAL NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  muted BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, normalized_description)
);

CREATE TRIGGER set_item_classifications_updated_at BEFORE UPDATE ON public.item_classifications
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TABLE public.ai_insights (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_type TEXT NOT NULL CHECK (period_type IN ('week', 'month')),
  period_key DATE NOT NULL,
  payload JSONB NOT NULL,
  expense_count INTEGER NOT NULL CHECK (expense_count >= 0),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, period_type, period_key)
);

CREATE TABLE public.ai_usage_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  latency_ms INTEGER,
  claim_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX ai_usage_log_claim_idx ON public.ai_usage_log (user_id, claim_key)
  WHERE claim_key IS NOT NULL;
CREATE INDEX ai_usage_log_day_idx ON public.ai_usage_log (user_id, created_at);
CREATE INDEX expenses_active_period_idx ON public.expenses (user_id, expense_date, id)
  WHERE deleted_at IS NULL;

ALTER TABLE public.item_classifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_log ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.item_classifications, public.ai_insights TO authenticated;
GRANT SELECT ON public.ai_usage_log TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_usage_log TO service_role;

CREATE POLICY "Users manage own item classifications" ON public.item_classifications
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users access own insights" ON public.ai_insights
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users view own AI usage" ON public.ai_usage_log
  FOR SELECT USING (auth.uid() = user_id);

-- Run after the existing timestamp trigger. Feedback writes do not invalidate summaries.
CREATE FUNCTION public.reset_expense_ai() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.description, NEW.amount, NEW.category) IS DISTINCT FROM
     ROW(OLD.description, OLD.amount, OLD.category) THEN
    NEW.ai_input_hash := NULL;
    NEW.ai_feedback := NULL;
    IF OLD.kind_source IS DISTINCT FROM 'user' OR NEW.description IS DISTINCT FROM OLD.description THEN
      NEW.kind := NULL;
      NEW.kind_source := NULL;
    END IF;
  END IF;
  IF ROW(NEW.description, NEW.amount, NEW.category, NEW.expense_date, NEW.note, NEW.payment_method, NEW.deleted_at)
     IS NOT DISTINCT FROM ROW(OLD.description, OLD.amount, OLD.category, OLD.expense_date, OLD.note, OLD.payment_method, OLD.deleted_at) THEN
    NEW.updated_at := OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER zz_reset_expense_ai BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.reset_expense_ai();

-- Reserve each provider attempt atomically across requests and server instances.
CREATE FUNCTION public.reserve_expense_ai(
  owner UUID, feature_name TEXT, model_name TEXT, daily_limit INTEGER, request_key TEXT
) RETURNS UUID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE reservation UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(owner::TEXT, 0));
  IF (SELECT COUNT(*) FROM public.ai_usage_log WHERE user_id = owner AND
      created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') >= daily_limit THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.ai_usage_log (user_id, feature, model, claim_key)
    VALUES (owner, feature_name, model_name, request_key)
    ON CONFLICT DO NOTHING RETURNING id INTO reservation;
  RETURN reservation;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_expense_ai(UUID, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_expense_ai(UUID, TEXT, TEXT, INTEGER, TEXT) TO service_role;

-- Merge instant and explanation feedback and reject stale work after a user edit.
CREATE FUNCTION public.save_expense_ai_feedback(
  expense_id UUID, expected_description TEXT, expected_amount NUMERIC, expected_category TEXT,
  item_key TEXT, input_hash TEXT, feedback_mode TEXT, feedback_message TEXT,
  resolved_kind TEXT, resolved_source TEXT
) RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.expenses SET
    ai_input_hash = input_hash,
    ai_feedback = COALESCE(ai_feedback, '{}'::JSONB) || jsonb_build_object(feedback_mode, feedback_message),
    kind = resolved_kind,
    kind_source = resolved_source
  WHERE id = expense_id AND user_id = auth.uid() AND deleted_at IS NULL
    AND kind_source IS DISTINCT FROM 'user'
    AND ROW(description, amount, category) = ROW(expected_description, expected_amount, expected_category)
    AND feedback_mode IN ('instant', 'explain', 'local')
    AND NOT EXISTS (
      SELECT 1 FROM public.item_classifications
      WHERE user_id = auth.uid() AND normalized_description = item_key AND (muted OR source = 'user')
    );
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.save_expense_ai_feedback(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_expense_ai_feedback(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE FUNCTION public.set_expense_item_preference(
  expense_id UUID, expected_description TEXT, item_key TEXT, chosen_kind TEXT, pause_comments BOOLEAN
) RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.expenses WHERE id = expense_id AND user_id = auth.uid() AND deleted_at IS NULL
    AND description = expected_description FOR UPDATE;
  IF NOT FOUND THEN RETURN FALSE; END IF;

  INSERT INTO public.item_classifications (user_id, normalized_description, kind, source, confidence, muted)
  VALUES (auth.uid(), item_key, chosen_kind, CASE WHEN chosen_kind IS NULL THEN 'rule' ELSE 'user' END,
    CASE WHEN chosen_kind IS NULL THEN 0 ELSE 1 END, pause_comments)
  ON CONFLICT (user_id, normalized_description) DO UPDATE SET
    kind = COALESCE(EXCLUDED.kind, item_classifications.kind),
    source = CASE WHEN EXCLUDED.kind IS NULL THEN item_classifications.source ELSE 'user' END,
    confidence = CASE WHEN EXCLUDED.kind IS NULL THEN item_classifications.confidence ELSE 1 END,
    muted = item_classifications.muted OR EXCLUDED.muted;

  IF chosen_kind IS NOT NULL THEN
    UPDATE public.expenses SET kind = chosen_kind, kind_source = 'user', ai_feedback = NULL
    WHERE id = expense_id AND user_id = auth.uid() AND deleted_at IS NULL;
  END IF;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.set_expense_item_preference(UUID, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_expense_item_preference(UUID, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;

-- An older request may finish after a newer snapshot. Keep the newer result.
CREATE FUNCTION public.cache_expense_ai_summary(
  summary_type TEXT, summary_key DATE, summary_count INTEGER,
  summary_payload JSONB, started_at TIMESTAMPTZ
) RETURNS VOID LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.ai_insights (user_id, period_type, period_key, expense_count, payload, generated_at)
  VALUES (auth.uid(), summary_type, summary_key, summary_count, summary_payload, started_at)
  ON CONFLICT (user_id, period_type, period_key) DO UPDATE SET
    expense_count = EXCLUDED.expense_count,
    payload = EXCLUDED.payload,
    generated_at = EXCLUDED.generated_at
  WHERE ai_insights.generated_at <= EXCLUDED.generated_at;
$$;

REVOKE ALL ON FUNCTION public.cache_expense_ai_summary(TEXT, DATE, INTEGER, JSONB, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cache_expense_ai_summary(TEXT, DATE, INTEGER, JSONB, TIMESTAMPTZ) TO authenticated;
