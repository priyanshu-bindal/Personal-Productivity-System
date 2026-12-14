-- Record a budget milestone only when its provider call is reserved.
CREATE TABLE public.expense_budget_milestones (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month DATE NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  category TEXT NOT NULL,
  threshold_percent SMALLINT NOT NULL CHECK (threshold_percent IN (80, 100)),
  PRIMARY KEY (user_id, month, category, threshold_percent)
);

ALTER TABLE public.expense_budget_milestones ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.expense_budget_milestones TO authenticated;
GRANT SELECT, INSERT ON public.expense_budget_milestones TO service_role;

CREATE POLICY "Users view own expense budget milestones"
  ON public.expense_budget_milestones FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

CREATE FUNCTION public.reserve_expense_budget_ai(
  owner UUID, feature_name TEXT, model_name TEXT, daily_limit INTEGER, request_key TEXT,
  budget_month DATE, budget_category TEXT, threshold_percents SMALLINT[], allow_regular BOOLEAN
) RETURNS UUID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  remaining_thresholds SMALLINT[];
  reservation UUID;
BEGIN
  -- Use the existing per-user lock for both quota and milestone claims.
  PERFORM pg_advisory_xact_lock(hashtextextended(owner::TEXT, 0));

  SELECT ARRAY(
    SELECT DISTINCT requested.percent FROM unnest(threshold_percents) AS requested(percent)
    WHERE requested.percent IN (80, 100) AND NOT EXISTS (
      SELECT 1 FROM public.expense_budget_milestones AS milestone
      WHERE milestone.user_id = owner AND milestone.month = budget_month
        AND milestone.category = budget_category AND milestone.threshold_percent = requested.percent
    )
  ) INTO remaining_thresholds;

  IF cardinality(remaining_thresholds) = 0 AND NOT allow_regular THEN
    RETURN NULL;
  END IF;

  reservation := public.reserve_expense_ai(owner, feature_name, model_name, daily_limit, request_key);
  IF reservation IS NOT NULL THEN
    INSERT INTO public.expense_budget_milestones (user_id, month, category, threshold_percent)
      SELECT owner, budget_month, budget_category, requested.percent
      FROM unnest(remaining_thresholds) AS requested(percent);
  END IF;
  RETURN reservation;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_expense_budget_ai(UUID, TEXT, TEXT, INTEGER, TEXT, DATE, TEXT, SMALLINT[], BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_expense_budget_ai(UUID, TEXT, TEXT, INTEGER, TEXT, DATE, TEXT, SMALLINT[], BOOLEAN)
  TO service_role;

