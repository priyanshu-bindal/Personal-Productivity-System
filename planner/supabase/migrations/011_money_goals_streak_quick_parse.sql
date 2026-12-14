CREATE TABLE public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  target_amount NUMERIC(12,2) NOT NULL CHECK (target_amount > 0),
  saved_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (saved_amount >= 0),
  target_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX savings_goals_active_user_idx ON public.savings_goals (user_id, created_at DESC, id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER set_savings_goals_updated_at BEFORE UPDATE ON public.savings_goals
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TABLE public.money_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  daily_wants_limit NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (daily_wants_limit >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.savings_goal_reminders (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id UUID NOT NULL REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  reminder_day DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::DATE),
  PRIMARY KEY (user_id, goal_id, reminder_day)
);

ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.money_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goal_reminders ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.savings_goals, public.money_settings TO authenticated;
GRANT SELECT, INSERT ON public.savings_goal_reminders TO authenticated;

CREATE POLICY "Users manage own savings goals" ON public.savings_goals FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users manage own money settings" ON public.money_settings FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users see own goal reminders" ON public.savings_goal_reminders FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users claim own active goal reminders" ON public.savings_goal_reminders FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id AND reminder_day = ((now() AT TIME ZONE 'Asia/Kolkata')::DATE)
    AND EXISTS (SELECT 1 FROM public.savings_goals AS goal
      WHERE goal.id = goal_id AND goal.user_id = auth.uid()
        AND goal.deleted_at IS NULL AND goal.saved_amount < goal.target_amount)
  );

CREATE FUNCTION public.add_savings_goal_amount(goal_id UUID, contribution NUMERIC)
RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.savings_goals SET saved_amount = saved_amount + contribution
    WHERE id = goal_id AND user_id = auth.uid() AND deleted_at IS NULL AND contribution > 0;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.add_savings_goal_amount(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_savings_goal_amount(UUID, NUMERIC) TO authenticated;

-- The existing usage log already enforces user-level read isolation and the daily provider cap.
ALTER TABLE public.ai_usage_log ADD COLUMN quick_parse_result JSONB;

