CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.workspace_members (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member')),
  email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  source_id text NOT NULL CHECK (source_id ~ '^(node|way|relation)/[0-9]+$'),
  source_url text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 300),
  city text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  website text NOT NULL DEFAULT '',
  website_status text NOT NULL DEFAULT 'nao_informado' CHECK (website_status IN ('informado','nao_informado','revisado')),
  phone text NOT NULL DEFAULT '',
  whatsapp text NOT NULL DEFAULT '',
  hours text NOT NULL DEFAULT '',
  stage text NOT NULL DEFAULT 'Novo' CHECK (stage IN ('Novo','Em contato','Interessado','Proposta','Fechado','Sem interesse')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 5000),
  assigned_to uuid,
  reminder_at timestamptz,
  ai_analysis jsonb,
  fetched_at timestamptz,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, source_id)
);
CREATE TABLE public.lead_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  detail text NOT NULL CHECK (char_length(detail) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.usage_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL CHECK (kind IN ('search','ai')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.search_cache (
  key text PRIMARY KEY,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

GRANT SELECT ON public.workspaces TO authenticated;
GRANT SELECT ON public.workspace_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leads TO authenticated;
GRANT SELECT, INSERT ON public.lead_events TO authenticated;
GRANT SELECT, INSERT ON public.usage_log TO authenticated;
GRANT ALL ON public.workspaces, public.workspace_members, public.leads, public.lead_events, public.usage_log, public.search_cache TO service_role;

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_cache ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_workspace_member(_ws uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = _ws AND user_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.is_workspace_member(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated, service_role;

CREATE POLICY "members read workspace" ON public.workspaces FOR SELECT TO authenticated USING (public.is_workspace_member(id));
CREATE POLICY "members read members" ON public.workspace_members FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));

CREATE POLICY "members read leads" ON public.leads FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY "members insert leads" ON public.leads FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id) AND created_by = auth.uid());
CREATE POLICY "members update leads" ON public.leads FOR UPDATE TO authenticated USING (public.is_workspace_member(workspace_id)) WITH CHECK (public.is_workspace_member(workspace_id));
CREATE POLICY "members delete leads" ON public.leads FOR DELETE TO authenticated USING (public.is_workspace_member(workspace_id));

CREATE POLICY "members read events" ON public.lead_events FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY "members insert events" ON public.lead_events FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id) AND user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.workspace_id = lead_events.workspace_id));

CREATE POLICY "members read usage" ON public.usage_log FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY "members insert usage" ON public.usage_log FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id) AND user_id = auth.uid());

-- lead integrity: assignee must be a member; workspace and creator immutable
CREATE OR REPLACE FUNCTION public.leads_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.workspace_id <> OLD.workspace_id OR NEW.source_id <> OLD.source_id OR NEW.created_by <> OLD.created_by THEN
      RAISE EXCEPTION 'campos imutáveis';
    END IF;
  END IF;
  IF NEW.assigned_to IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = NEW.workspace_id AND user_id = NEW.assigned_to) THEN
    RAISE EXCEPTION 'responsável não é membro do workspace';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER leads_guard BEFORE INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.leads_guard();
CREATE INDEX leads_ws_idx ON public.leads(workspace_id, updated_at DESC);
CREATE INDEX usage_ws_idx ON public.usage_log(workspace_id, kind, created_at DESC);
CREATE INDEX events_lead_idx ON public.lead_events(lead_id, created_at DESC);