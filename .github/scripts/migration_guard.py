"""Migrationsspärren, del 2.

Del 1 är backend.Tests/MigrationDataSafetyTests.cs. Den låter EF bygga varje
migration och stoppar allt som kan radera, döpa om eller skriva över befintlig
data. Det här skriptet bevakar det som testet inte kan se, och stoppar PR:en
tills en människa har satt etiketten `migration-ok`:

1. En befintlig migration ändras eller tas bort. Den kan redan ha körts i
   drift, och då körs ändringen aldrig där.
2. Spärren själv ändras: listan över godkända undantag, det här skriptet,
   dess tester eller CI-filerna som kör spärren.
3. Kod i backend som kör rå SQL. I sådana filer får nya rader bara följa
   projektets kända mönster för startblock:

       if (pendingMigrations.Contains("<migrations-id>"))
       {
           await db.Database.ExecuteSqlRawAsync(@"
               <SQL>
           ");
       }

   plus tomrader, kommentarer och klammrar. Och SQL:en får bara innehålla
   satser som lägger till: CREATE TABLE/INDEX IF NOT EXISTS, ALTER TABLE ...
   ADD COLUMN IF NOT EXISTS / ADD CONSTRAINT, INSERT (utan DO UPDATE),
   enkla SELECT och COMMENT ON. Borttagna rader stoppas alltid, eftersom en
   borttagen WHERE eller if kan göra kvarvarande SQL farlig. Nya rader måste
   också vara hela block, så att befintlig SQL inte hamnar under ett annat
   villkor. Undantag: nya seedblock som bara lägger till en rad med fasta
   värden om den inte redan finns (se SEEDBLOCK), till exempel en ny källa.

I CI körs spärren i den version som ligger på main (migrationssparr.yml).

Gränsen: spärren skyddar mot misstag, inte mot någon som medvetet försöker
lura den. Den som vill kan alltid skriva om CI. Därför kräver ändringar i
spärren själv också etiketten.

Varför: koden driftsätts automatiskt och databasen på Railway har riktig data.
Det som bara lägger till går att leva med även om koden backas. Det som
raderar går inte att ångra.

Användning:
    python migration_guard.py <bas-ref>     # jämför HEAD mot bas-ref
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import Callable, Optional

BACKEND = "Samhallsinformation/backend/"
GODKANDA_FIL = "Samhallsinformation/backend.Tests/MigrationDataSafetyTests.cs"

# Ändringar i de här filerna kräver alltid granskning: annars kan en PR stänga
# av spärren och samtidigt göra något farligt.
SKYDDADE_FILER = (
    GODKANDA_FIL,
    ".github/scripts/migration_guard.py",
    ".github/scripts/test_migration_guard.py",
    ".github/workflows/migrationssparr.yml",
    ".github/workflows/ci-backend.yml",
    # Avgör om MigrationDataSafetyTests byggs och körs alls.
    "Samhallsinformation/Samhallsinformation.slnx",
    "Samhallsinformation/backend.Tests/Samhallsinformation.Tests.csproj",
)

# En fil räknas som SQL-fil om den kör rå SQL mot databasen.
SQL_API = re.compile(
    r"\b(ExecuteSql\w*|SqlQuery\w*|FromSql\w*|CommandText|NpgsqlCommand|SqliteCommand"
    r"|ExecuteNonQuery\w*|ExecuteScalar\w*|EnsureDeleted\w*)\b"
)

# Kod som körs vid varje start och kan ändra eller radera befintlig data med
# EF (ExecuteDelete/ExecuteUpdate) i stället för rå SQL. Granskas som SQL-filer.
# Radering som en del av appens vanliga funktioner (gallring, kontoradering)
# täcks av sina egna tester, inte av spärren.
STARTFILER = (
    BACKEND + "Application/Events/EventDeduplicator.cs",
    BACKEND + "Application/Events/EventsUniqueIndex.cs",
    # Seeders och datarättningar som DatabaseBootstrapper kör vid varje start.
    BACKEND + "Application/Auth/AdminSeeder.cs",
    BACKEND + "Application/Auth/EmailNormalizationDataFix.cs",
    BACKEND + "Application/Auth/EmailNormalizer.cs",
    BACKEND + "Application/Faq/FaqSeeder.cs",
    BACKEND + "Application/Sources/IngestorSourceSeeder.cs",
    BACKEND + "Application/Sources/SyskonBackfill.cs",
)

# Kodrader som är tillåtna i nya rader i en SQL-fil. Stränginnehåll är redan
# borttaget, så "…" och @"…" står som tomma "" och @"" (eller bara början/slutet
# av en sträng som fortsätter på andra rader).
TILLATEN_KOD = [
    re.compile(r"^\s*$"),
    re.compile(r"^\s*//.*$"),
    re.compile(r"^\s*[{}]\s*$"),
    re.compile(r'^\s*if\s*\(\s*pendingMigrations\.Contains\(\s*""\s*\)\s*\)\s*\{?\s*$'),
    # Början på en flerradig sträng, eller hela anropet på en rad.
    re.compile(r'^\s*await\s+db\.Database\.ExecuteSqlRawAsync\(\s*(@?"|@?""\s*\)\s*;)\s*(//.*)?$'),
    re.compile(r'^\s*"\s*\)\s*;\s*(//.*)?$'),
]

# Seedblock: lägger till en ny rad i en tabell om den inte redan finns, som när
# en ny källa seedas:
#
#     if (!db.Sources.Any(s => s.Url == SeededSources.X))
#     {
#         db.Sources.Add(new Source
#         {
#             Name = "…",
#             IsPublished = false,
#         });
#         await db.SaveChangesAsync();
#     }
#
# Blocket lägger bara till. Värdena måste vara fasta (text utan {hål}, tal,
# true/false, null eller Namn.Namn), så att inget anrop i blocket kan göra något
# annat. Samma tabell i Any och Add. Strängarna i blocket blir kolumnvärden och
# aldrig SQL, så de granskas inte som SQL.
VARDE = r'(?:@?""|true|false|null|-?\d+(?:\.\d+)?[mMdDfFlLuU]?|[A-Z]\w*(?:\.[A-Z]\w*)+)'
SEEDBLOCK = re.compile(
    r"(?m)^[ \t]*"
    rf"if\s*\(\s*!\s*db\.(?P<tabell>\w+)\.Any\(\s*(?P<v>\w+)\s*=>\s*(?P=v)\.\w+\s*==\s*{VARDE}\s*\)\s*\)\s*\{{"
    r"\s*db\.(?P=tabell)\.Add\(\s*new\s+\w+(?:\s*\(\s*\))?\s*\{"
    rf"(?:\s*\w+\s*=\s*{VARDE}\s*,)*(?:\s*\w+\s*=\s*{VARDE})?"
    r"\s*\}\s*\)\s*;"
    r"\s*await\s+db\.SaveChangesAsync\(\s*\)\s*;"
    r"\s*\}[ \t]*$"
)

MIGRATIONS_ID = re.compile(r"^\d{14}_\w+$")

# SQL-reglerna körs på en normaliserad form av varje sats (se normalisera):
# nyckelord med versaler, "namn" som "x", 'text' som '' och tal som 0, med ett
# mellanslag mellan varje del. Ord i text, namn och kommentarer kan alltså
# aldrig påverka reglerna, och reglerna kan inte heller luras av dem.

# Satser som är tillåtna. Allt annat stoppas.
TILLATNA = [
    re.compile(r"^CREATE (UNIQUE )?INDEX (CONCURRENTLY )?IF NOT EXISTS\b"),
    re.compile(r"^CREATE TABLE IF NOT EXISTS\b"),
    re.compile(r"^ALTER TABLE (IF EXISTS )?(ONLY )?\S+( \. \S+)? ADD (COLUMN IF NOT EXISTS|CONSTRAINT)\b"),
    re.compile(r"^INSERT INTO\b"),
    re.compile(r"^SELECT\b"),
    re.compile(r"^COMMENT ON\b"),
]

# Fraser som innehåller annars förbjudna ord men inte ändrar befintlig data.
OFARLIGA_FRASER = re.compile(
    r"\bON (DELETE|UPDATE) (RESTRICT|NO ACTION)\b"
    r"|\bON CONFLICT( \( [^)]* \))?( ON CONSTRAINT \S+)? DO NOTHING\b"
    r"|\bUSING (BTREE|HASH|GIN|GIST|SPGIST|BRIN)\b"
)
# CASCADE och SET NULL raderar eller ändrar rader när föräldern raderas. På en
# ny tabell gäller det bara ny data, på en befintlig även gammal.
OFARLIGA_I_NY_TABELL = re.compile(
    r"\bON (DELETE|UPDATE) (CASCADE|SET NULL|SET DEFAULT)\b"
)

# Får inte förekomma i en tillåten sats. ALTER räknas bara efter satsens
# början, och SELECT bara i CREATE/ALTER/COMMENT (CREATE TABLE … AS SELECT).
FORBJUDNA_ORD = {
    "DROP", "RENAME", "TRUNCATE", "DELETE", "UPDATE", "MERGE", "TYPE", "USING", "DO",
    "SET", "GRANT", "REVOKE", "OWNER", "DISABLE", "ENABLE", "ATTACH", "DETACH",
}

# Funktioner som får anropas. En okänd funktion kan göra vad som helst
# (dblink_exec, setval, egna funktioner …).
TILLATNA_FUNKTIONER = {
    "COUNT", "MAX", "MIN", "SUM", "AVG", "COALESCE", "NULLIF", "LOWER", "UPPER", "TRIM",
    "LENGTH", "NOW", "GEN_RANDOM_UUID", "TO_REGCLASS", "ROW_NUMBER", "CAST",
}
# Ord som står före en parentes utan att vara ett funktionsanrop.
SQL_NYCKELORD = {
    "VALUES", "IN", "EXISTS", "AS", "OVER", "FILTER", "AND", "OR", "NOT", "ANY", "ALL",
    "WHERE", "SELECT", "FROM", "JOIN", "KEY", "CONFLICT", "UNIQUE", "CHECK", "PRIMARY",
    "BY", "WHEN", "THEN", "ELSE", "CASE", "IS", "UNION", "RETURNING", "INCLUDE",
    "VARCHAR", "CHAR", "CHARACTER", "VARYING", "NUMERIC", "DECIMAL", "TIMESTAMP", "TIME",
    "INTERVAL", "BIT", "FLOAT",
}
# Ord före ett namn som följs av en kolumnlista: tabell ( kolumner ).
# ON räknas bara i CREATE INDEX (… ON tabell (kolumner)), inte i JOIN … ON f(x).
# USING står före indexmetoden: … USING gin (kolumner).
FORE_TABELLNAMN = {"EXISTS", "REFERENCES", "INTO", "TABLE", "ON", "USING"}


@dataclass(frozen=True)
class Fynd:
    fil: str
    rad: int
    vad: str
    varfor: str

    def __str__(self) -> str:
        return f"{self.fil}:{self.rad}: {self.vad} – {self.varfor}"


@dataclass(frozen=True)
class Strang:
    """En C#-stränglitteral. start/slut är positioner för innehållet (utan citattecken)."""

    text: str
    start: int
    slut: int
    har_hal: bool


# ---------------------------------------------------------------- C#-läsning

PREFIX = re.compile(r'(\$*)(@?)(\$*)("+)')


def strangar(kallkod: str) -> list[Strang]:
    """Alla stränglitteraler i en C#-fil.

    Hanterar "…", @"…", $"…", $@"…", @$"…", råsträngar \"\"\"…\"\"\" (med en
    eller flera $), teckenlitteraler och kommentarer, så att citattecken i dem
    inte lurar läsningen.
    """
    ut: list[Strang] = []
    i, n = 0, len(kallkod)
    while i < n:
        if kallkod.startswith("//", i):
            m_slut = re.compile(r"[\n\r\u2028\u2029\u0085]").search(kallkod, i)
            i = n if m_slut is None else m_slut.start()
            continue
        if kallkod.startswith("/*", i):
            slut = kallkod.find("*/", i + 2)
            i = n if slut == -1 else slut + 2
            continue
        if kallkod[i] == "'":
            j = i + 1
            while j < n and kallkod[j] not in "'\n":
                j += 2 if kallkod[j] == "\\" else 1
            i = j + 1
            continue
        m = PREFIX.match(kallkod, i)
        foregaende = kallkod[i - 1] if i > 0 else " "
        if not m or ((m.group(1) or m.group(2) or m.group(3)) and (foregaende.isalnum() or foregaende == "_")):
            i += 1
            continue
        dollar = len(m.group(1)) + len(m.group(3))
        ordagrann = m.group(2) == "@"
        citat = m.group(4)

        if not ordagrann and len(citat) >= 3:
            # Råsträng: slutar med lika många citattecken som den började med.
            start = m.end()
            slut = kallkod.find(citat, start)
            slut = n if slut == -1 else slut
            efter = slut + len(citat)
        else:
            # Vanlig eller ordagrann sträng. Börjar med ett citattecken; ett
            # ordagrant "" direkt efter är ett escapat citattecken, inte slutet.
            start = m.start(4) + 1
            j = start
            while j < n:
                if ordagrann and kallkod.startswith('""', j):
                    j += 2
                    continue
                if not ordagrann and kallkod[j] == "\\":
                    j += 2
                    continue
                if kallkod[j] == '"' or (not ordagrann and kallkod[j] == "\n"):
                    break
                j += 1
            slut = min(j, n)
            efter = slut + 1
        innehall = kallkod[start:slut]
        ra = not ordagrann and len(citat) >= 3
        har_hal = dollar > 0 and har_halrum(innehall, dollar, ra=ra)
        if ordagrann:
            innehall = innehall.replace('""', '"')
        elif not ra:
            innehall = avkoda_escape(innehall)
        ut.append(Strang(innehall, start, slut, har_hal))
        i = efter
    return ut


ESCAPE = re.compile(r"\\(u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|x[0-9A-Fa-f]{1,4}|.)", re.S)
ENKLA_ESCAPE = {"n": "\n", "r": "\r", "t": "\t", "0": "\0", "a": "\a", "b": "\b",
                "f": "\f", "v": "\v", "e": "\x1b"}


def avkoda_escape(text: str) -> str:
    """Texten som en vanlig C#-sträng faktiskt innehåller: \\n blir en
    radbrytning, \\u0027 en apostrof och så vidare. Annars skulle SQL-reglerna
    läsa en annan text än den databasen får."""

    def ersatt(m: re.Match) -> str:
        e = m.group(1)
        if e[0] in "uUx" and len(e) > 1:
            return chr(int(e[1:], 16))
        return ENKLA_ESCAPE.get(e, e)

    return ESCAPE.sub(ersatt, text)


def har_halrum(innehall: str, dollar: int, ra: bool) -> bool:
    """Om en interpolerad sträng har {hål}.

    I $"…" är {{ en escapad klammer, så en udda rad klamrar innehåller ett hål
    ({x}, {{{x}}}). I råsträngar ($\"\"\"…\"\"\", $$\"\"\"…\"\"\") öppnar lika många
    { som $ ett hål, och färre är vanlig text.
    """
    for rad in re.finditer(r"\{+", innehall):
        antal = len(rad.group())
        if (antal >= dollar) if (ra or dollar > 1) else (antal % 2 == 1):
            return True
    return False


def utan_strangar(kallkod: str, lista: list[Strang]) -> str:
    """Källkoden med allt stränginnehåll borttaget (radbrytningar behålls)."""
    delar = []
    forra = 0
    for s in lista:
        delar.append(kallkod[forra:s.start])
        delar.append(re.sub(r"[^\n]", "", kallkod[s.start:s.slut]))
        forra = s.slut
    delar.append(kallkod[forra:])
    return "".join(delar)


def radnummer(kallkod: str, position: int) -> int:
    return kallkod.count("\n", 0, position) + 1


# --------------------------------------------------------------- SQL-regler


@dataclass(frozen=True)
class Token:
    typ: str  # ord, namn, text, tal, dollar, tecken
    varde: str


def tokens(sql: str) -> list[Token]:
    """SQL i delar, i en enda genomgång från vänster till höger, så att
    kommentarer, 'text', "namn" och $$-block aldrig blandas ihop."""
    ut: list[Token] = []
    i, n = 0, len(sql)
    while i < n:
        c = sql[i]
        if c.isspace():
            i += 1
        elif sql.startswith("--", i):
            m_slut = re.compile(r"[\n\r]").search(sql, i)
            i = n if m_slut is None else m_slut.start()
        elif sql.startswith("/*", i):
            slut = sql.find("*/", i + 2)
            i = n if slut == -1 else slut + 2
        elif c in "'\"":
            # E'…' är en Postgres-sträng där \' också är ett citattecken. Den
            # läses med \-escape och markeras, eftersom den stoppas helt.
            e_strang = c == "'" and i > 0 and sql[i - 1] in "Ee" and bool(ut) and ut[-1].varde in ("E", "e")
            if e_strang:
                ut.pop()
            j = i + 1
            while j < n:
                if e_strang and sql[j] == "\\":
                    j += 2
                    continue
                if sql[j] == c:
                    if sql.startswith(c * 2, j):
                        j += 2
                        continue
                    break
                j += 1
            typ = "etext" if e_strang else "text" if c == "'" else "namn"
            ut.append(Token(typ, sql[i + 1:j]))
            i = j + 1
        elif m := re.match(r"\$([^\W\d]\w*)?\$", sql[i:]):
            tagg = m.group()
            slut = sql.find(tagg, i + len(tagg))
            ut.append(Token("dollar", tagg))
            i = n if slut == -1 else slut + len(tagg)
        elif m := re.match(r"[A-Za-z_][\w$]*", sql[i:]):
            ut.append(Token("ord", m.group()))
            i += m.end()
        elif m := re.match(r"\d+(\.\d+)?", sql[i:]):
            ut.append(Token("tal", m.group()))
            i += m.end()
        else:
            ut.append(Token("tecken", c))
            i += 1
    return ut


def satser(sql: str) -> list[list[Token]]:
    """SQL delad i satser (vid ;), tomma satser borttagna."""
    ut: list[list[Token]] = [[]]
    for t in tokens(sql):
        if t == Token("tecken", ";"):
            ut.append([])
        else:
            ut[-1].append(t)
    return [s for s in ut if s]


def normalisera(sats: list[Token]) -> str:
    form = {"ord": lambda v: v.upper(), "namn": lambda v: '"x"', "text": lambda v: "''",
            "etext": lambda v: "E''", "tal": lambda v: "0", "dollar": lambda v: "$$",
            "tecken": lambda v: v}
    return " ".join(form[t.typ](t.varde) for t in sats)


def okanda_funktioner(sats: list[Token]) -> list[str]:
    """Namn som anropas som funktioner, ord(…) eller "namn"(…), och inte är kända."""
    ut = []
    for i in range(len(sats) - 1):
        t, nasta = sats[i], sats[i + 1]
        if nasta != Token("tecken", "(") or t.typ not in ("ord", "namn"):
            continue
        # tabell ( kolumner ), även med schema: public."T" ( … )
        j = i
        while j >= 2 and sats[j - 1] == Token("tecken", ".") and sats[j - 2].typ in ("ord", "namn"):
            j -= 2
        fore = sats[j - 1].varde.upper() if j > 0 and sats[j - 1].typ == "ord" else ""
        index = sats[0].varde.upper() == "CREATE" and any(x.varde.upper() == "INDEX" for x in sats[1:3])
        if fore in FORE_TABELLNAMN and (fore != "ON" or index):
            continue
        if t.typ == "ord" and t.varde.upper() in TILLATNA_FUNKTIONER | SQL_NYCKELORD:
            continue
        ut.append(t.varde)
    return ut


def otillaten(sats: list[Token]) -> Optional[str]:
    """Varför en sats inte är tillåten, eller None om den bara lägger till."""
    form = normalisera(sats)
    if not any(t.match(form) for t in TILLATNA):
        return "inte en sats som bara lägger till"
    if any(t.typ == "dollar" or t == Token("tecken", "$") for t in sats):
        return "$$-block kan innehålla vad som helst"
    if any(t.typ == "etext" for t in sats):
        return "E'…'-strängar granskas inte automatiskt"
    rensad = OFARLIGA_FRASER.sub(" ", form)
    if form.startswith("CREATE TABLE "):
        rensad = OFARLIGA_I_NY_TABELL.sub(" ", rensad)
    ord_ = rensad.split()
    forbjudna = sorted({o for o in ord_ if o in FORBJUDNA_ORD})
    if forbjudna:
        return "innehåller " + ", ".join(forbjudna)
    if "ALTER" in ord_[1:]:
        return "innehåller ALTER"
    if ord_[0] in ("CREATE", "ALTER", "COMMENT") and "SELECT" in ord_:
        return "innehåller SELECT"
    if ord_.count("INTO") > (1 if ord_[0] == "INSERT" else 0):
        return "SELECT … INTO skapar eller fyller en tabell"
    funktioner = okanda_funktioner(sats)
    if funktioner:
        return "anropar " + ", ".join(sorted(set(funktioner)))
    return None


def otillatna_satser(sql: str) -> list[str]:
    fel = []
    for sats in satser(sql):
        varfor = otillaten(sats)
        if varfor:
            fel.append(f"{normalisera(sats)[:60]} ({varfor})")
    return fel


def inom_nytt_startblock(kodrader: list[str], tillagda: set[int], rad: int) -> bool:
    """Om raden ligger inom klamrarna för ett nytt if (pendingMigrations.Contains(…)).
    Går uppåt genom nya rader och räknar klamrar, så att ett nytt block som
    redan stängts eller en kommentar inte räknas."""
    djup = 0
    r = rad - 1
    while r >= 1 and r in tillagda:
        kod = kod_utan_kommentar(kodrader[r - 1])
        for c in reversed(kod):
            if c == "}":
                djup += 1
            elif c == "{":
                if djup == 0:
                    return ar_nytt_villkor(kodrader, tillagda, r)
                djup -= 1
        r -= 1
    return False


def ar_nytt_villkor(kodrader: list[str], tillagda: set[int], klammerrad: int) -> bool:
    """Om klammern på klammerrad öppnar ett nytt if (pendingMigrations.Contains(…)):
    villkoret står på samma rad före klammern, annars på närmaste kodrad ovanför."""
    q = klammerrad
    villkor = kod_utan_kommentar(kodrader[q - 1]).split("{", 1)[0].strip()
    while not villkor:
        q -= 1
        if q < 1:
            return False
        villkor = kod_utan_kommentar(kodrader[q - 1]).strip()
    monster = re.compile(r'if\s*\(\s*pendingMigrations\.Contains\(\s*""\s*\)\s*\)')
    return q in tillagda and monster.fullmatch(villkor) is not None


def seedrader(kodrader: list[str], tillagda: set[int]) -> set[int]:
    """Raderna i nya, hela seedblock (se SEEDBLOCK). Varje block måste bestå
    av bara nya rader; kommentarer och tomrader inuti är tillåtna."""
    ut: set[int] = set()
    rader = sorted(r for r in tillagda if r <= len(kodrader))
    grupper: list[list[int]] = []
    for r in rader:
        if grupper and grupper[-1][-1] == r - 1:
            grupper[-1].append(r)
        else:
            grupper.append([r])
    for g in grupper:
        text = "\n".join(kod_utan_kommentar(kodrader[r - 1]) for r in g)
        for m in SEEDBLOCK.finditer(text):
            forsta = text.count("\n", 0, m.start())
            sista = text.count("\n", 0, m.end())
            ut.update(g[forsta:sista + 1])
    return ut


def kod_utan_kommentar(rad: str) -> str:
    rad = re.sub(r"'(\\.|[^'\\])'", "''", rad)  # teckenlitteraler som '{'
    return rad.split("//", 1)[0]


def obalanserade_block(kodrader: list[str], kallrader: list[str], tillagda: set[int]) -> list[int]:
    """Första raden i varje sammanhängande grupp nya rader som inte är egna,
    hela block. En grupp som börjar med } eller slutar med en öppen { flyttar
    befintlig kod in under ett annat villkor.

    git kan visa samma ändring förskjuten (en tillagd "}" före i stället för
    efter en likadan rad), så varje läge gruppen kan glida till prövas."""

    def balanserad(forsta: int, sista: int) -> bool:
        kod = [kod_utan_kommentar(kodrader[r - 1]).strip() for r in range(forsta, sista + 1)]
        kod = [k for k in kod if k]
        if not kod:
            return True
        # Hela satser: börjar inte med en { som hör till raden före, och slutar
        # inte med ett if vars { finns i befintlig kod.
        if kod[0].startswith("{") or not kod[-1].endswith(("}", ";")):
            return False
        djup = 0
        for rad in kod:
            for c in rad:
                djup += {"{": 1, "}": -1}.get(c, 0)
                if djup < 0:
                    return False
        return djup == 0

    def samma(a: int, b: int) -> bool:
        # Originalraderna: utan strängar ser två olika if-rader likadana ut.
        n = len(kallrader)
        return 1 <= a <= n and 1 <= b <= n and kallrader[a - 1] == kallrader[b - 1]

    ut = []
    rader = sorted(r for r in tillagda if r <= len(kodrader))
    grupper: list[list[int]] = []
    for r in rader:
        if grupper and grupper[-1][-1] == r - 1:
            grupper[-1].append(r)
        else:
            grupper.append([r])
    def foljs_av_else(sista: int) -> bool:
        # Ett nytt if-block direkt före ett befintligt else tar över det.
        for r in range(sista + 1, len(kodrader) + 1):
            kod = kod_utan_kommentar(kodrader[r - 1]).strip()
            if kod:
                return re.match(r"else\b", kod) is not None
        return False

    def efter_oavslutad_rad(forsta: int) -> bool:
        # Raden före gruppen måste avsluta en sats (; { }). Ett if (…) eller
        # else utan sin { betyder att gruppen tar över dess villkor.
        for r in range(forsta - 1, 0, -1):
            kod = kod_utan_kommentar(kodrader[r - 1]).strip()
            if kod:
                return not kod.endswith((";", "{", "}")) or re.fullmatch(r"(\}\s*)?else", kod) is not None
        return False

    for g in grupper:
        forsta, sista = g[0], g[-1]
        lagen = [(forsta, sista)]
        a, b = forsta, sista
        while samma(a, b + 1) and b + 1 not in tillagda:
            a, b = a + 1, b + 1
            lagen.append((a, b))
        a, b = forsta, sista
        while samma(a - 1, b) and a - 1 not in tillagda:
            a, b = a - 1, b - 1
            lagen.append((a, b))
        if not any(balanserad(x, y) and not foljs_av_else(y) and not efter_oavslutad_rad(x) for x, y in lagen):
            ut.append(forsta)
    return ut


def granska_sqlfil(fil: str, ny_kallkod: str, tillagda: set[int], borttagna: list[int]) -> list[Fynd]:
    fynd: list[Fynd] = []
    for rad in borttagna:
        fynd.append(Fynd(fil, rad, "borttagen rad i fil som kör SQL",
                         "en borttagen WHERE, if eller sats kan göra kvarvarande SQL farlig"))

    lista = strangar(ny_kallkod)
    kodrader = utan_strangar(ny_kallkod, lista).split("\n")
    kallrader = ny_kallkod.split("\n")
    for rad in sorted(tillagda):
        # C# bryter också rader vid \r, U+2028, U+2029 och U+0085. Spärren delar
        # bara vid \n, så sådana tecken skulle kunna gömma kod i en kommentar.
        if rad - 1 < len(kallrader) and re.search(r"\r(?!$)|[  \u0085]", kallrader[rad - 1]):
            fynd.append(Fynd(fil, rad, "ovanligt radslut", "kan gömma kod för spärren"))
    seed = seedrader(kodrader, tillagda)
    for rad in sorted(tillagda):
        if rad in seed:
            continue
        if rad - 1 < len(kodrader) and not any(p.match(kodrader[rad - 1]) for p in TILLATEN_KOD):
            fynd.append(Fynd(fil, rad, "ny kod i fil som kör SQL",
                             "följer inte mönstret för startblock: " + kodrader[rad - 1].strip()[:60]))
        elif rad - 1 < len(kodrader) and "ExecuteSqlRawAsync" in kodrader[rad - 1] and not inom_nytt_startblock(kodrader, tillagda, rad):
            fynd.append(Fynd(fil, rad, "SQL utanför startblock",
                             "ny SQL ska ligga i ett nytt if (pendingMigrations.Contains(…)), annars körs den vid varje start"))

    for rad in obalanserade_block(kodrader, ny_kallkod.split("\n"), tillagda):
        fynd.append(Fynd(fil, rad, "nya rader ändrar blockstrukturen",
                         "nya rader ska vara hela block, annars kan befintlig SQL hamna under ett annat villkor"))

    for s in lista:
        forsta, sista = radnummer(ny_kallkod, s.start), radnummer(ny_kallkod, s.slut)
        if not any(forsta <= r <= sista for r in tillagda) or MIGRATIONS_ID.match(s.text):
            continue
        if all(r in seed for r in range(forsta, sista + 1)):
            continue  # kolumnvärde i ett seedblock, inte SQL
        if s.har_hal:
            fynd.append(Fynd(fil, forsta, "SQL med {hål}",
                             "SQL som byggs med interpolering kan inte granskas automatiskt"))
            continue
        for sats in otillatna_satser(s.text):
            fynd.append(Fynd(fil, forsta, "SQL som inte bara lägger till", sats))
    return fynd


# ---------------------------------------------------------------------- git


def git(*argument: str) -> str:
    return subprocess.run(
        ["git", "-c", "core.quotePath=false", *argument],
        check=True, capture_output=True, text=True, encoding="utf-8",
    ).stdout


def andrade_filer(bas: str) -> list[tuple[str, str]]:
    """(status, sökväg) för filer som skiljer HEAD från bas. Status A, M, D …"""
    delar = git("diff", "--text", "--name-status", "--no-renames", "-z", f"{bas}...HEAD").split("\0")
    return [(delar[i][0], delar[i + 1]) for i in range(0, len(delar) - 1, 2) if delar[i]]


def radandringar(bas: str, sokvag: str) -> tuple[set[int], list[int]]:
    """Tillagda rader (radnummer i nya filen) och var rader tagits bort
    (raden i nya filen där borttagningen sitter)."""
    ut = git("diff", "--text", "-U0", "--no-renames", f"{bas}...HEAD", "--", sokvag)
    tillagda: set[int] = set()
    borttagna: list[int] = []
    ny_rad = 0
    i_hunk = False
    for rad in ut.splitlines():
        hunk = re.match(r"@@ -\S+ \+(\d+)", rad)
        if hunk:
            ny_rad = int(hunk.group(1))
            i_hunk = True
            continue
        if not i_hunk:
            continue  # filhuvudet (diff, index, ---, +++)
        if rad.startswith("+"):
            tillagda.add(ny_rad)
            ny_rad += 1
        elif rad.startswith("-"):
            plats = max(ny_rad, 1)
            if not borttagna or borttagna[-1] != plats:
                borttagna.append(plats)
    return tillagda, borttagna


def las_ref(ref: str, sokvag: str) -> str:
    try:
        return git("show", f"{ref}:{sokvag}")
    except subprocess.CalledProcessError:
        return ""


# ------------------------------------------------------------------ granskning


def ar_migrationsfil(sokvag: str) -> bool:
    p = PurePosixPath(sokvag)
    # Bara filer med EF:s namn (tidsstämpel_Namn.cs / .Designer.cs). Andra filer
    # i mappen är inga migrationer och granskas som vanlig kod.
    return (sokvag.startswith(BACKEND) and "Migrations" in p.parts
            and re.fullmatch(r"\d{14}_\w+(\.Designer)?\.cs", p.name) is not None)


def granska_diff(
    filer: list[tuple[str, str]],
    ny: Callable[[str], str],
    gammal: Callable[[str], str],
    andringar: Callable[[str], tuple[set[int], list[int]]],
) -> list[Fynd]:
    fynd: list[Fynd] = []
    for status, sokvag in filer:
        sokvag = sokvag.replace("\\", "/")

        if PurePosixPath(sokvag).name == ".gitattributes":
            # Kan få git att visa filer som binära, så att diffen blir tom.
            fynd.append(Fynd(sokvag, 1, "ändrad .gitattributes", "kan dölja ändringar för spärren"))
            continue

        if sokvag in SKYDDADE_FILER:
            if status != "A":
                fynd.append(Fynd(sokvag, 1, "ändrad spärr",
                                 "ändringar i migrationsspärren eller dess undantag kräver granskning"))
            continue

        if ar_migrationsfil(sokvag):
            if status != "A":
                fynd.append(Fynd(sokvag, 1, "ändrad befintlig migration",
                                 "skapa en ny migration i stället för att ändra en som kan ha körts"))
            continue  # nya migrationer granskas av MigrationDataSafetyTests

        if not sokvag.startswith(BACKEND) or not sokvag.endswith(".cs"):
            continue
        ny_text = ny(sokvag) if status != "D" else ""
        gammal_text = gammal(sokvag) if status != "A" else ""
        if sokvag not in STARTFILER and not (SQL_API.search(ny_text) or SQL_API.search(gammal_text)):
            continue
        if status == "D":
            fynd.append(Fynd(sokvag, 1, "borttagen fil som kör SQL", "kräver granskning"))
            continue
        tillagda, borttagna = andringar(sokvag)
        fynd.extend(granska_sqlfil(sokvag, ny_text, tillagda, borttagna))
    return fynd


def main(argv: list[str]) -> int:
    # Windows-konsoler använder annars cp1252 och förvanskar å, ä och ö.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if len(argv) != 2:
        print(__doc__)
        return 2
    # Sökvägar i git diff är relativa till repots rot, och koden läses från
    # HEAD, så att radnumren stämmer även med okommitterade ändringar lokalt.
    os.chdir(git("rev-parse", "--show-toplevel").strip())
    bas = git("merge-base", argv[1], "HEAD").strip()
    fynd = granska_diff(
        andrade_filer(bas),
        lambda s: las_ref("HEAD", s),
        lambda s: las_ref(bas, s),
        lambda s: radandringar(bas, s),
    )
    if not fynd:
        print("Migrationsspärr: inga ändringar som kräver granskning.")
        return 0
    print("Migrationsspärr: PR:en ändrar något som kan påverka befintlig data.\n")
    for f in fynd:
        print(f"  {f}")
        print(f"::error file={f.fil},line={f.rad}::{f.vad}: {f.varfor}")
    print("\nGör om ändringen så att den bara lägger till, eller låt en människa")
    print("läsa den och sätta etiketten `migration-ok` på PR:en.")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
