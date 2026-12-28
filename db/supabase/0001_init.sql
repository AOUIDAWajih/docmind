-- Schema DocMind AI pour Supabase.
-- Le backend se connecte avec le role postgres (contourne la RLS) et verifie lui-meme
-- l'appartenance. La RLS est activee SANS politique : l'API publique (anon / authenticated)
-- ne peut lire aucune de ces tables, meme avec une cle valide.
create extension if not exists vector with schema extensions;

create table public.workspaces (
    id         uuid primary key default gen_random_uuid(),
    owner_id   uuid not null references auth.users(id) on delete cascade,
    name       text not null,
    mode       text not null default 'personal'
               check (mode in ('personal','legal','research','enterprise')),
    created_at timestamptz not null default now()
);

create table public.documents (
    id           uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    filename     text not null,
    mime_type    text,
    storage_path text,
    status       text not null default 'pending'
                 check (status in ('pending','processing','ready','failed')),
    created_at   timestamptz not null default now()
);

create table public.chunks (
    id           uuid primary key default gen_random_uuid(),
    document_id  uuid not null references public.documents(id) on delete cascade,
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    page         int,
    position     int not null,
    content      text not null,
    embedding    extensions.vector(384),
    tsv          tsvector generated always as (to_tsvector('simple', content)) stored
);

create index chunks_workspace_idx on public.chunks (workspace_id);
create index chunks_document_idx on public.chunks (document_id);
create index chunks_tsv_idx on public.chunks using gin (tsv);
create index chunks_embedding_idx on public.chunks using hnsw (embedding extensions.vector_cosine_ops);
create index workspaces_owner_idx on public.workspaces (owner_id);

create table public.conversations (
    id           uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    created_at   timestamptz not null default now()
);

create table public.messages (
    id              uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations(id) on delete cascade,
    role            text not null check (role in ('user','assistant')),
    content         text not null,
    citations       jsonb,
    created_at      timestamptz not null default now()
);

create index documents_workspace_idx on public.documents (workspace_id);
create index conversations_workspace_idx on public.conversations (workspace_id);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

alter table public.workspaces    enable row level security;
alter table public.documents     enable row level security;
alter table public.chunks        enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
