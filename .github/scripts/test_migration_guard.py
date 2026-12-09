"""Tester för migration_guard.py. Körs i CI med: python -m unittest discover -s .github/scripts"""

import os
import subprocess
import tempfile
import unittest

from migration_guard import (
    GODKANDA_FIL,
    SKYDDADE_FILER,
    andrade_filer,
    granska_diff,
    granska_sqlfil,
    otillatna_satser,
    radandringar,
    strangar,
)

B = "Samhallsinformation/backend/"
M = B + "Migrations/"
BOOT = B + "Infrastructure/DatabaseBootstrapper.cs"


def alla(text: str) -> set[int]:
    return set(range(1, text.count("\n") + 2))


def vad(fynd):
    return [f.vad for f in fynd]


def texter(kod):
    return [s.text for s in strangar(kod)]


# Ett startblock enligt projektets mönster.
BLOCK = '''                if (pendingMigrations.Contains("20261205120000_AddViktigtNu"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""T"" ADD COLUMN IF NOT EXISTS ""A"" boolean NOT NULL DEFAULT false;
                        CREATE TABLE IF NOT EXISTS ""U"" (
                            ""Id"" uuid NOT NULL,
                            CONSTRAINT ""FK"" FOREIGN KEY (""Id"") REFERENCES ""T"" (""Id"") ON DELETE CASCADE
                        );
                        CREATE INDEX IF NOT EXISTS ""IX"" ON ""U"" (""Id"");
                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261205120000_AddViktigtNu', '10.0.14')
                        ON CONFLICT DO NOTHING;
                    ");
                }
'''


class Strangar(unittest.TestCase):
    def test_vanlig_och_ordagrann(self):
        self.assertEqual(texter('var a = "x"; var b = @"rad 1\nrad ""2""";'), ["x", 'rad 1\nrad "2"'])

    def test_escape_i_vanlig_strang(self):
        # Texten som strängen faktiskt innehåller, med escape avkodade.
        apostrof = "\\u00" + "27"  # C#-escape för '
        self.assertEqual(texter('f("a\\"b\\n' + apostrof + '");'), ["a\"b\n'"])

    def test_teckenlitteral_lurar_inte(self):
        self.assertEqual(texter("var c = '\"'; var d = '{'; var e = \"DROP TABLE x\";"), ["DROP TABLE x"])

    def test_kommentarer_lurar_inte(self):
        self.assertEqual(texter('// "inte en sträng"\n/* "inte heller" */ var a = "ja";'), ["ja"])

    def test_rastrang(self):
        self.assertIn("DELETE FROM t", texter('var a = """\n    DELETE FROM t\n    """;')[0])

    def test_ordagrann_som_borjar_med_escapat_citat(self):
        # Granskningsfynd: @""" lästes som en råsträng.
        kod = 'var a = @"""Id"" = 1"; var b = "DROP TABLE x";'
        self.assertEqual(texter(kod), ['"Id" = 1', "DROP TABLE x"])

    def test_interpolering_med_hal(self):
        s = strangar('var a = $"DELETE FROM {t}"; var b = $"ok {{x}}"; var c = $@"x {y}";')
        self.assertEqual([x.har_hal for x in s], [True, False, True])

    def test_hal_bredvid_escapad_klammer(self):
        # Granskningsfynd: {{{x}}} är en escapad klammer plus ett hål.
        s = strangar('var a = $"DELETE FROM {{{t}}}"; var b = $"{{{{x}}}}";')
        self.assertEqual([x.har_hal for x in s], [True, False])

    def test_rastrang_med_tva_dollar(self):
        # Granskningsfynd: i $$""" är {{x}} ett hål och {x} vanlig text.
        s = strangar('var a = $$"""SELECT 1{{suffix}}"""; var b = $$"""{"json": 1}""";')
        self.assertEqual([x.har_hal for x in s], [True, False])


class Satser(unittest.TestCase):
    def test_tillatna(self):
        for sql in [
            'CREATE TABLE IF NOT EXISTS "T" ("Id" uuid, FOREIGN KEY ("Id") REFERENCES "U" ("Id") ON DELETE CASCADE)',
            'CREATE UNIQUE INDEX IF NOT EXISTS "IX" ON "T" ("A")',
            'ALTER TABLE "T" ADD COLUMN IF NOT EXISTS "A" boolean NOT NULL DEFAULT false',
            'ALTER TABLE "T" ADD CONSTRAINT "FK" FOREIGN KEY ("A") REFERENCES "U" ("Id") ON DELETE NO ACTION',
            "INSERT INTO \"__EFMigrationsHistory\" VALUES ('x', '10') ON CONFLICT DO NOTHING",
            'INSERT INTO "B" ("Id", "Namn") SELECT "Id", coalesce("Namn", \'\') FROM "A"',
            "SELECT count(*) FROM information_schema.columns",
            "-- kommentar\nCOMMENT ON TABLE t IS 'x'",
            'CREATE TABLE IF NOT EXISTS "Do" ("Update" text)',  # ord i identifierare räknas inte
        ]:
            with self.subTest(sql=sql):
                self.assertEqual(otillatna_satser(sql), [])

    def test_otillatna(self):
        for sql in [
            "DROP TABLE t",
            'UPDATE "Users" u SET "Role" = 0',
            "update t set a = 1",  # granskningsfynd: små bokstäver
            "ALTER TABLE t DROP a",
            "ALTER TABLE t ALTER a TYPE int",
            "ALTER TABLE t RENAME a TO b",
            "ALTER TABLE t ADD COLUMN IF NOT EXISTS a int, DROP COLUMN b",
            "DELETE FROM t",
            "TRUNCATE t",
            "DROP MATERIALIZED VIEW v",
            "INSERT INTO t VALUES (1) ON CONFLICT (id) DO UPDATE SET a = 1",
            "SELECT setval('s', 1)",
            "SELECT dblink_exec('db', 'DELETE FROM t')",  # granskningsfynd: funktion i SELECT
            "SELECT purge_old_events()",
            "SELECT * INTO kopia FROM t",
            "DO $$ BEGIN DELETE FROM t; END $$",
            "CREATE TABLE t (a int)",
        ]:
            with self.subTest(sql=sql):
                self.assertNotEqual(otillatna_satser(sql), [])

    def test_flera_satser_dar_den_andra_ar_farlig(self):
        self.assertEqual(len(otillatna_satser('INSERT INTO "S" VALUES (1); DELETE FROM "E";')), 1)

    def test_tillatna_varianter(self):
        for sql in [
            'CREATE INDEX IF NOT EXISTS "IX" ON "T" USING gin ("A")',
            "INSERT INTO t VALUES (1) ON CONFLICT ON CONSTRAINT pk DO NOTHING",
            'CREATE TABLE IF NOT EXISTS public."T" ("Id" uuid, "N" varchar(10), PRIMARY KEY ("Id"))',
            "-- don't panic\nCREATE INDEX IF NOT EXISTS ix ON t (a)",
            'INSERT INTO "B" SELECT * FROM "A" a JOIN "C" c ON a."Id" = c."Id"',
        ]:
            with self.subTest(sql=sql):
                self.assertEqual(otillatna_satser(sql), [])

    def test_granskningsrunda_4(self):
        for sql in [
            "-- don't forget\nDELETE FROM t;\n-- that's it",  # apostrof i kommentar
            "ALTER TABLE t ADD COLUMN IF NOT EXISTS x int, ALTER a TYPE smallint",
            'SELECT "purge_old_events"()',                          # citerad funktion
            "SELECT \"dblink_exec\"('db', 'DELETE FROM t')",
            "CREATE TABLE IF NOT EXISTS k AS SELECT setval('s', 1)",
            "INSERT INTO b SELECT * FROM a JOIN c ON purge(a.x)",   # funktion efter ON
            "CREATE TABLE IF NOT EXISTS t (a int); DROP TABLE u",
        ]:
            with self.subTest(sql=sql):
                self.assertNotEqual(otillatna_satser(sql), [])

    def test_granskningsrunda_5(self):
        for sql in [
            # E'\'' slutar inte vid andra apostrofen i Postgres.
            "INSERT INTO t VALUES (E'\\''); DELETE FROM u; --')",
            "INSERT INTO t VALUES (e'It\\'s')",
            # Kaskad på en befintlig tabell raderar gammal data när föräldern raderas.
            'ALTER TABLE "S" ADD CONSTRAINT fk FOREIGN KEY ("E") REFERENCES "E" ("Id") ON DELETE CASCADE',
            'ALTER TABLE "S" ADD COLUMN IF NOT EXISTS "E" uuid REFERENCES "E" ("Id") ON DELETE SET NULL',
        ]:
            with self.subTest(sql=sql):
                self.assertNotEqual(otillatna_satser(sql), [])
        # I en ny tabell gäller kaskaden bara ny data.
        self.assertEqual(otillatna_satser(
            'CREATE TABLE IF NOT EXISTS "N" ("E" uuid REFERENCES "E" ("Id") ON DELETE CASCADE)'), [])
        self.assertEqual(otillatna_satser(
            'ALTER TABLE "S" ADD CONSTRAINT fk FOREIGN KEY ("E") REFERENCES "E" ("Id") ON DELETE RESTRICT'), [])

    def test_kommentar_eller_semikolon_i_text_gommer_inget(self):
        # Granskningsfynd: '--' i en textlitteral tog bort resten av raden.
        self.assertNotEqual(otillatna_satser("INSERT INTO t VALUES ('--'); DELETE FROM t"), [])
        self.assertNotEqual(otillatna_satser("INSERT INTO t VALUES (';'); DELETE FROM t"), [])


def sqlfil(kod, tillagda=None, borttagna=()):
    return granska_sqlfil(BOOT, kod, alla(kod) if tillagda is None else tillagda, list(borttagna))


class GranskaSqlfil(unittest.TestCase):
    def test_startblock_enligt_monstret_ar_ok(self):
        self.assertEqual(sqlfil(BLOCK), [])

    def test_sql_anrop_pa_en_rad_ar_ok(self):
        kod = "\n".join([
            'if (pendingMigrations.Contains("20261205120000_X"))',
            "{",
            '    await db.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS ix ON t (a)");',
            "}",
        ])
        self.assertEqual(sqlfil(kod), [])

    def test_sql_utanfor_startblock_stoppas(self):
        # Granskningsfynd: SQL utan pendingMigrations-villkor körs vid varje start.
        kod = 'await db.Database.ExecuteSqlRawAsync("INSERT INTO t VALUES (1)");\n'
        self.assertIn("SQL utanför startblock", vad(sqlfil(kod)))

    def test_nytt_block_mellan_if_och_klammer_stoppas(self):
        # Granskningsfynd: ett helt nytt block mellan ett befintligt if (…) och dess {
        # gör att det gamla blocket körs utan villkor.
        nytt = ['if (pendingMigrations.Contains("20261205120000_B"))', "{", "}"]
        kod = "\n".join(['if (pendingMigrations.Contains("20250101000000_A"))'] + nytt
                        + ["{", '    Kor("ALTER TABLE t DROP a");', "}"])
        self.assertIn("nya rader ändrar blockstrukturen", vad(sqlfil(kod, tillagda={2, 3, 4})))
        kod = "\n".join(["if (a)", "{", "}", "else"] + nytt + ["{", "}"])
        self.assertIn("nya rader ändrar blockstrukturen", vad(sqlfil(kod, tillagda={5, 6, 7})))

    def test_farlig_sql_i_startblock_stoppas(self):
        kod = BLOCK.replace('CREATE INDEX IF NOT EXISTS ""IX"" ON ""U"" (""Id"");', 'DELETE FROM ""U"";')
        self.assertEqual(vad(sqlfil(kod)), ["SQL som inte bara lägger till"])

    def test_sql_med_sma_bokstaver_stoppas(self):
        kod = 'await db.Database.ExecuteSqlRawAsync("delete from \\"Events\\"");'
        self.assertNotEqual(sqlfil(kod), [])

    def test_annan_kod_stoppas(self):
        # Granskningsfynd: ny kod som bara ändrar flödet granskades inte.
        for rad in [
            'schemaDecision = new(SchemaAction.ResetLegacySchema, "");',
            "var n = (int)Math.Truncate(x);",
            'logger.LogInformation("Rensade cache");',
            "await RensaAsync(db);",
        ]:
            with self.subTest(rad=rad):
                self.assertIn("ny kod i fil som kör SQL", vad(sqlfil(rad + "\n")))

    def test_flyttad_blockgrans_stoppas(self):
        # Granskningsfynd: } if (…) { mitt i ett befintligt block flyttar koden under ett annat villkor.
        gammal = BLOCK.split("\n")
        ny = gammal[:2] + ["                }",
                           '                if (pendingMigrations.Contains("20261205130000_X"))',
                           "                {"] + gammal[2:]
        kod = "\n".join(ny)
        self.assertIn("nya rader ändrar blockstrukturen", vad(sqlfil(kod, tillagda={3, 4, 5})))

    def test_nytt_block_efter_befintligt_ar_ok_aven_forskjutet(self):
        # git kan visa ett nytt block som börjar med föregående blocks "}".
        kod = BLOCK + BLOCK
        rader = kod.count("\n")
        blockrader = BLOCK.count("\n")
        forskjutet = set(range(blockrader, rader))  # "}" i första blocket … näst sista raden
        self.assertEqual(sqlfil(kod, tillagda=forskjutet), [])

    def test_nytt_block_fore_else_stoppas(self):
        # Granskningsfynd: ett nytt if-block direkt före ett befintligt else tar över det.
        ny_if = ['if (pendingMigrations.Contains("20261205120000_X"))', "{", "}"]
        kod = "\n".join(["if (a)", "{", "}"] + ny_if + ["else", "{", '    Kor("DELETE");', "}"])
        self.assertIn("nya rader ändrar blockstrukturen", vad(sqlfil(kod, tillagda={4, 5, 6})))

    def test_escape_i_vanlig_strang_avkodas(self):
        # Granskningsfynd: escape-sekvenser (radbrytning, apostrof som u-kod) i en
        # vanlig C#-sträng lurade SQL-läsningen.
        for kod in [
            'await db.Database.ExecuteSqlRawAsync("-- rensa\\nDELETE FROM \\"Events\\"");',
            "await db.Database.ExecuteSqlRawAsync(\"INSERT INTO t VALUES ('x\\u0027); DELETE FROM t; --')\");",
        ]:
            with self.subTest(kod=kod):
                self.assertIn("SQL som inte bara lägger till", vad(sqlfil(kod + "\n")))

    def test_orord_kod_ignoreras(self):
        kod = 'schemaDecision = new(SchemaAction.ResetLegacySchema, "");\nvar b = 1;\n'
        self.assertEqual(sqlfil(kod, tillagda=set()), [])

    def test_ny_rad_inuti_befintlig_strang_granskar_hela_strangen(self):
        kod = 'var sql = @"\n    UPDATE ""Users""\n    SET ""Role"" = 0\n";'
        self.assertNotEqual(sqlfil(kod, tillagda={3}), [])

    def test_borttagen_rad_stoppas(self):
        kod = 'var sql = @"UPDATE ""T"" SET ""A"" = 1";'
        self.assertEqual(vad(sqlfil(kod, tillagda=set(), borttagna=[1])), ["borttagen rad i fil som kör SQL"])

    def test_interpolerad_sql_stoppas(self):
        kod = 'await db.Database.ExecuteSqlRawAsync($"DELETE FROM {tabell}");'
        self.assertIn("SQL med {hål}", vad(sqlfil(kod)))


# En ny källa som seedas, som i PR:en för Polisens nyheter.
SEED = '''            // Seed Polisen Nyheter. Samma ShortName som övriga Polisen-flöden.
            // IsPublished=false tills admin publicerat.
            if (!db.Sources.Any(s => s.Url == SeededSources.PolisenNyheterUrl))
            {
                db.Sources.Add(new Source
                {
                    Name = "Polisen Nyheter",
                    ShortName = "Polisen",
                    BaseUrl = "https://polisen.se",
                    Url = SeededSources.PolisenNyheterUrl,
                    Category = "Nationell",
                    Type = SourceType.RSS,
                    IsActive = true,
                    IsPublished = false,
                    Prioritet = 2,
                });
                await db.SaveChangesAsync();
            }
'''


class Seedblock(unittest.TestCase):
    def test_ny_kalla_ar_ok(self):
        self.assertEqual(sqlfil(SEED), [])

    def test_klammer_pa_samma_rad_och_utan_komma_ar_ok(self):
        kod = "\n".join([
            'if (!db.Faqs.Any(f => f.Fraga == "Vad?")) {',
            '    db.Faqs.Add(new Faq() { Fraga = "Vad?", Svar = "Det." });',
            "    await db.SaveChangesAsync();",
            "}",
        ])
        self.assertEqual(sqlfil(kod), [])

    def test_ny_kalla_mellan_befintliga_rader_ar_ok(self):
        kod = "await db.SaveChangesAsync();\n\n" + SEED + "\nvar x = 1;\n"
        forsta = 3
        self.assertEqual(sqlfil(kod, tillagda=set(range(forsta, forsta + SEED.count("\n")))), [])

    def test_anrop_som_varde_stoppas(self):
        for varde in ("Hamta()", '$"{Hamta()}"', "db.Sources.First().Url", "x"):
            with self.subTest(varde=varde):
                kod = SEED.replace('Category = "Nationell"', f"Category = {varde}")
                self.assertIn("ny kod i fil som kör SQL", vad(sqlfil(kod)))

    def test_anrop_i_villkoret_stoppas(self):
        kod = SEED.replace("s.Url == SeededSources.PolisenNyheterUrl", "Radera()")
        self.assertIn("ny kod i fil som kör SQL", vad(sqlfil(kod)))

    def test_annan_tabell_i_add_stoppas(self):
        kod = SEED.replace("db.Sources.Add(", "db.Users.Add(")
        self.assertIn("ny kod i fil som kör SQL", vad(sqlfil(kod)))

    def test_extra_sats_i_blocket_stoppas(self):
        for extra in ("db.Sources.RemoveRange(db.Sources);", "await db.Sources.ExecuteDeleteAsync();",
                      'await db.Database.ExecuteSqlRawAsync("DELETE FROM t");'):
            with self.subTest(extra=extra):
                kod = SEED.replace("                await db.SaveChangesAsync();",
                                   f"                {extra}\n                await db.SaveChangesAsync();")
                self.assertNotEqual(sqlfil(kod), [])

    def test_utan_villkor_stoppas(self):
        # Utan "finns den redan?" läggs raden till vid varje start.
        rader = SEED.split("\n")
        kod = "\n".join(rader[:2] + rader[4:-2])
        self.assertIn("ny kod i fil som kör SQL", vad(sqlfil(kod)))

    def test_delvis_nytt_block_stoppas(self):
        # Bara blockets inre är nytt: villkoret och klamrarna fanns redan.
        rader = SEED.count("\n")
        self.assertIn("ny kod i fil som kör SQL", vad(sqlfil(SEED, tillagda=set(range(5, rader - 1)))))

    def test_mellan_befintligt_if_och_klammer_stoppas(self):
        kod = 'if (pendingMigrations.Contains("20250101000000_A"))\n' + SEED + '{\n    Kor("ALTER TABLE t DROP a");\n}\n'
        tillagda = set(range(2, 2 + SEED.count("\n")))
        self.assertIn("nya rader ändrar blockstrukturen", vad(sqlfil(kod, tillagda=tillagda)))

    def test_sql_strang_utanfor_blocket_granskas_fortfarande(self):
        kod = SEED + 'await db.Database.ExecuteSqlRawAsync("DELETE FROM t");\n'
        self.assertIn("SQL som inte bara lägger till", vad(sqlfil(kod)))


def diff(filer, ny=lambda _: "", gammal=lambda _: "", andringar=lambda _: (set(), [])):
    return granska_diff(filer, ny, gammal, andringar)


class GranskaDiff(unittest.TestCase):
    def test_andrad_eller_borttagen_migration_stoppas(self):
        for status in ["M", "D"]:
            with self.subTest(status=status):
                self.assertEqual(vad(diff([(status, M + "20250101000000_Gammal.cs")])), ["ändrad befintlig migration"])

    def test_andrad_designer_stoppas(self):
        self.assertEqual(vad(diff([("M", M + "20250101000000_Gammal.Designer.cs")])), ["ändrad befintlig migration"])

    def test_migration_i_annan_mapp_raknas(self):
        # Granskningsfynd: en migration utanför backend/Migrations/ sågs inte.
        self.assertEqual(vad(diff([("M", B + "Data/Migrations/20250101000000_X.cs")])), ["ändrad befintlig migration"])

    def test_ny_migration_lamnas_till_dotnet_testet(self):
        self.assertEqual(diff([("A", M + "20261205000000_Ny.cs"), ("A", M + "20261205000000_Ny.Designer.cs")]), [])

    def test_snapshot_ar_ok(self):
        self.assertEqual(diff([("M", M + "AppDbContextModelSnapshot.cs")]), [])

    def test_annan_fil_i_migrationsmappen_granskas_som_kod(self):
        # Granskningsfynd: en hjälpfil i Migrations/ granskades varken här eller i .NET-testet.
        kod = 'db.Database.ExecuteSqlRaw("DELETE FROM t");\n'
        fynd = diff([("A", B + "Data/Migrations/StartupFix.cs")], ny=lambda _: kod, andringar=lambda _: ({1}, []))
        self.assertNotEqual(fynd, [])

    def test_andrad_sparr_stoppas(self):
        # Granskningsfynd: en PR kunde stänga av spärren genom att ändra den.
        for fil in SKYDDADE_FILER:
            with self.subTest(fil=fil):
                self.assertEqual(vad(diff([("M", fil)])), ["ändrad spärr"])
        self.assertIn(GODKANDA_FIL, SKYDDADE_FILER)

    def test_ny_sparrfil_ar_ok(self):
        self.assertEqual(diff([("A", ".github/scripts/migration_guard.py")]), [])

    def test_fil_utan_sql_ignoreras(self):
        fil = B + "Controllers/X.cs"
        self.assertEqual(diff([("M", fil)], ny=lambda _: 'var a = "DROP TABLE x";',
                              andringar=lambda _: ({1}, [5])), [])

    def test_alla_satt_att_kora_sql_raknas(self):
        for api in ["ExecuteSqlRaw(x)", "new NpgsqlCommand(sql, c)", "cmd.ExecuteNonQuery()", "db.Database.EnsureDeleted()"]:
            with self.subTest(api=api):
                kod = api + ";\n"
                fynd = diff([("M", B + "Infrastructure/X.cs")], ny=lambda _: kod, andringar=lambda _: ({1}, []))
                self.assertNotEqual(fynd, [])

    def test_startfil_utan_ra_sql_granskas(self):
        # Granskningsfynd: EventDeduplicator raderar vid start med ExecuteDeleteAsync.
        fil = B + "Application/Events/EventDeduplicator.cs"
        kod = "await q.ExecuteDeleteAsync();\n"
        fynd = diff([("M", fil)], ny=lambda _: kod, gammal=lambda _: kod, andringar=lambda _: ({1}, []))
        self.assertEqual(vad(fynd), ["ny kod i fil som kör SQL"])

    def test_ny_fil_som_kor_sql_granskas(self):
        kod = 'db.Database.ExecuteSqlRaw("DELETE FROM \\"Events\\"");'
        fynd = diff([("A", B + "Infrastructure/DataFix.cs")], ny=lambda _: kod, andringar=lambda _: ({1}, []))
        self.assertNotEqual(fynd, [])

    def test_borttagen_sqlfil_stoppas(self):
        self.assertEqual(vad(diff([("D", BOOT)], gammal=lambda _: "ExecuteSqlRaw(x)")), ["borttagen fil som kör SQL"])


class Runda8(unittest.TestCase):
    """Granskningsrunda 8."""

    def test_sql_efter_stangt_nytt_block_stoppas(self):
        kod = "\n".join([
            'if (pendingMigrations.Contains("20261205120000_X"))',
            "{",
            "}",
            'await db.Database.ExecuteSqlRawAsync("INSERT INTO t VALUES (1)");',
        ])
        self.assertIn("SQL utanför startblock", vad(sqlfil(kod)))

    def test_kommentar_som_liknar_villkor_raknas_inte(self):
        kod = "\n".join([
            "// pendingMigrations.Contains",
            'await db.Database.ExecuteSqlRawAsync("INSERT INTO t VALUES (1)");',
        ])
        self.assertIn("SQL utanför startblock", vad(sqlfil(kod)))

    def test_sql_kommentar_slutar_vid_cr(self):
        self.assertNotEqual(otillatna_satser("INSERT INTO t VALUES (1); -- x\rDELETE FROM t"), [])

    def test_ovanligt_radslut_i_csharp_stoppas(self):
        for tecken in ["\u2028", "\u2029", "\u0085", "\r"]:
            with self.subTest(tecken=repr(tecken)):
                kod = "// x" + tecken + 'await db.Database.ExecuteSqlRawAsync("DELETE FROM t");\n'
                self.assertIn("ovanligt radslut", vad(sqlfil(kod)))

    def test_dollar_tagg_med_a_ring_stoppas(self):
        self.assertNotEqual(otillatna_satser("INSERT INTO t VALUES ($\u00e4$'$\u00e4$); DELETE FROM t; --')"), [])
        self.assertNotEqual(otillatna_satser("INSERT INTO t VALUES ($1)"), [])

    def test_gitattributes_stoppas(self):
        self.assertEqual(vad(diff([("A", ".gitattributes")])), ["ändrad .gitattributes"])
        self.assertEqual(vad(diff([("M", "Samhallsinformation/.gitattributes")])), ["ändrad .gitattributes"])

    def test_seeder_granskas(self):
        fil = B + "Application/Auth/EmailNormalizer.cs"
        kod = "return email.Trim().ToLowerInvariant();\n"
        fynd = diff([("M", fil)], ny=lambda _: kod, gammal=lambda _: kod, andringar=lambda _: ({1}, []))
        self.assertEqual(vad(fynd), ["ny kod i fil som kör SQL"])


class MotGit(unittest.TestCase):
    """Kör mot ett riktigt git-repo, så att tolkningen av git:s utdata testas."""

    def setUp(self):
        self.gammal_cwd = os.getcwd()
        self.mapp = tempfile.TemporaryDirectory()
        os.chdir(self.mapp.name)
        for k in (["init", "-q", "-b", "main"], ["config", "user.email", "t@t"], ["config", "user.name", "t"],
                  ["config", "core.autocrlf", "false"]):
            subprocess.run(["git", *k], check=True)
        self.skriv(BOOT, "rad 1\nrad 2\nrad 3\n")
        self.committa("bas")
        subprocess.run(["git", "checkout", "-q", "-b", "pr"], check=True)

    def tearDown(self):
        os.chdir(self.gammal_cwd)
        self.mapp.cleanup()

    def skriv(self, sokvag, text):
        os.makedirs(os.path.dirname(sokvag), exist_ok=True)
        with open(sokvag, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)

    def committa(self, meddelande="pr"):
        subprocess.run(["git", "add", "-A"], check=True)
        subprocess.run(["git", "commit", "-q", "-m", meddelande], check=True)

    def test_filnamn_med_a_ring_a_och_o(self):
        namn = M + "20250101000000_TaBortÄldre.cs"
        self.skriv(namn, "x")
        self.committa()
        subprocess.run(["git", "checkout", "-q", "main"], check=True)
        subprocess.run(["git", "merge", "-q", "pr"], check=True)
        subprocess.run(["git", "checkout", "-q", "-b", "pr2"], check=True)
        self.skriv(namn, "y")
        self.committa()
        self.assertEqual(andrade_filer("main"), [("M", namn)])

    def test_radandringar_med_plusplus_och_borttagning(self):
        self.skriv(BOOT, "rad 1\n++antal;\nDROP\nrad 3\n")
        self.committa()
        tillagda, borttagna = radandringar("main", BOOT)
        self.assertEqual(tillagda, {2, 3})
        self.assertEqual(borttagna, [2])


if __name__ == "__main__":
    unittest.main()
