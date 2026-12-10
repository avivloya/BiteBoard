import re, sys, glob, os
repo = sys.argv[1] if len(sys.argv) > 1 else "."  # usage: python3 tools/combine-migrations.py > supabase/setup_all.sql
files = sorted(glob.glob(os.path.join(repo, 'supabase/migrations/*.sql')))
out = ["""-- ============================================================================
-- CHOMPO: full database setup, all in one.
-- Paste this whole file into Supabase > SQL Editor > New query, then tap Run.
-- It runs every migration (0001 onward) in order. Safe to run again: running it a
-- second time changes nothing and gives no errors.
-- Made from supabase/migrations by tools/combine-migrations.py (don't edit by hand).
-- ============================================================================
"""]
for f in files:
    sql = open(f).read()
    # tables
    sql = re.sub(r'create table public\.', 'create table if not exists public.', sql)
    # functions
    sql = re.sub(r'(?m)^create function', 'create or replace function', sql)
    # columns
    sql = re.sub(r'add column (?!if not exists)', 'add column if not exists ', sql)
    # policies: drop first (skip if file already does)
    def pol(m):
        name, table = m.group(2), m.group(3)
        drop = f'drop policy if exists "{name}" on {table};'
        return f'{m.group(1)}{drop}\ncreate policy "{name}" on {table}'
    sql = re.sub(r'(?m)^(\s*)(?:drop policy if exists "[^"]+" on [\w.]+;\n)?create policy "([^"]+)" on ([\w.]+)', pol, sql)
    # triggers
    def trg(m):
        name, rest = m.group(1), m.group(2)
        table = re.search(r'\bon ([\w.]+)', rest).group(1)
        return f'drop trigger if exists {name} on {table};\ncreate trigger {name}{rest}'
    sql = re.sub(r'(?m)^(?:drop trigger if exists \w+ on [\w.]+;\n)?create trigger (\w+)([^;]*)', trg, sql)
    # realtime publication
    def pub(m):
        t = m.group(1)
        s, n = t.split('.')
        return (f"do $$ begin\n  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' "
                f"and schemaname = '{s}' and tablename = '{n}') then\n    alter publication supabase_realtime add table {t};\n  end if;\nend $$;")
    sql = re.sub(r'(?m)^alter publication supabase_realtime add table ([\w.]+);', pub, sql)  # skip ones already inside a check
    # starter challenges: only add once
    sql = sql.replace("""  ('10k steps a day', 'Walk 10,000 steps a day for a month.', 30, null)
on conflict do nothing;""", """  ('10k steps a day', 'Walk 10,000 steps a day for a month.', 30, null)
) as v(title, about, days, created_by)
where not exists (select 1 from public.challenges c where c.title = v.title and c.created_by is null);""")
    sql = sql.replace("insert into public.challenges (title, about, days, created_by) values\n",
                      "insert into public.challenges (title, about, days, created_by)\nselect v.title, v.about, v.days, null::uuid from (values\n")
    out.append(f"\n-- ---------------------------------------------------------------------------\n-- {os.path.basename(f)}\n-- ---------------------------------------------------------------------------\n{sql.rstrip()}\n")
out.append("\nselect 'Chompo database is ready' as result;\n")
sys.stdout.write(''.join(out))
