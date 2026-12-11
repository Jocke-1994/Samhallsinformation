namespace Samhallsinformation.Tests;

using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Application.Sources;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Ingestors;
using Samhallsinformation.Models;
using Xunit;

/// <summary>
/// Bocka ur ett flöde i en grupp (beslut 2026-12-09, Scenarier.md avsnitt 2–3):
/// ett flöde kan stängas av utan att resten av gruppen följer med, och ett
/// urbockat flöde slås aldrig på igen, varken av SyskonBackfill eller när man
/// sorterar om. Nya flöden i en följd grupp slås på, även direkt vid publicering.
/// </summary>
public class ValjFlodenTests
{
    private static UserSourcesController NewController(AppDbContext db, Guid userId) => new(db)
    {
        ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(
                    new[] { new Claim(ClaimTypes.NameIdentifier, userId.ToString()) }, "TestAuth")),
            },
        },
    };

    private static SourcesController NewAdminController(AppDbContext db) =>
        new(db, Array.Empty<IIngestor>(), Substitute.For<IHttpClientFactory>(),
            new AktivitetsloggService(db, Substitute.For<IHttpContextAccessor>()));

    private static async Task<User> NewUser(AppDbContext db, string name = "Anna")
    {
        var user = new User { Name = name, Email = $"{Guid.NewGuid()}@example.com", PasswordHash = "x" };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    private static async Task<Source> NewSource(AppDbContext db, string name, bool published = true, string shortName = "Polisen")
    {
        var source = new Source { Name = name, ShortName = shortName, BaseUrl = "https://example.se", IsActive = true, IsPublished = published };
        db.Sources.Add(source);
        await db.SaveChangesAsync();
        return source;
    }

    private static async Task<(User anna, Source handelser, Source efterlysningar, Source nyheter)> AnnaFoljerPolisen(AppDbContext db)
    {
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        var e = await NewSource(db, "Polisen Efterlysningar");
        var n = await NewSource(db, "Polisen Nyheter");
        Assert.IsType<OkResult>(await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 3) }));
        return (anna, h, e, n);
    }

    private static async Task<Dictionary<int, UserSourcePreference>> Prefs(AppDbContext db, Guid userId) =>
        await db.UserSourcePreferences.AsNoTracking().Where(p => p.UserId == userId).ToDictionaryAsync(p => p.SourceId);

    // ---------------------------------------------------------------- SattFlode

    [Fact]
    public async Task SattFlode_Avbockning_StangerBaraDetFlodetOchMarkerarDet()
    {
        using var db = TestDb.Create();
        var (anna, h, e, n) = await AnnaFoljerPolisen(db);

        var result = await NewController(db, anna.Id).SattFlode(n.Id, new FlodeRequest(false));

        Assert.IsType<OkResult>(result);
        var prefs = await Prefs(db, anna.Id);
        Assert.True(prefs[h.Id].IsActive);
        Assert.True(prefs[e.Id].IsActive);
        Assert.False(prefs[n.Id].IsActive);
        Assert.True(prefs[n.Id].BortvaltFlode);
        Assert.Single(await db.UserSettingAuditLogs.Where(l => l.Setting == $"source.{n.Id}.isActive").ToListAsync());
    }

    [Fact]
    public async Task SattFlode_PaslagningIgen_NollstallerMarkeringen()
    {
        using var db = TestDb.Create();
        var (anna, _, _, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SattFlode(n.Id, new FlodeRequest(false));

        Assert.IsType<OkResult>(await controller.SattFlode(n.Id, new FlodeRequest(true)));

        var pref = (await Prefs(db, anna.Id))[n.Id];
        Assert.True(pref.IsActive);
        Assert.False(pref.BortvaltFlode);
    }

    [Fact]
    public async Task SattFlode_NyttFlodeUtanRad_HamnarPaGruppensPlats()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 3) });
        var n = await NewSource(db, "Polisen Nyheter");

        Assert.IsType<OkResult>(await NewController(db, anna.Id).SattFlode(n.Id, new FlodeRequest(true)));

        var pref = (await Prefs(db, anna.Id))[n.Id];
        Assert.True(pref.IsActive);
        Assert.Equal(3, pref.SortOrder);
    }

    [Fact]
    public async Task SattFlode_PaslagningIGruppManInteFoljer_Ger400()
    {
        // Granskningsfynd: annars skulle backfillen senare slå på hela gruppen.
        using var db = TestDb.Create();
        var (anna, h, _, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SaveSources(new() { new(h.Id, false, 3) });

        Assert.IsType<BadRequestObjectResult>(await controller.SattFlode(n.Id, new FlodeRequest(true)));
        Assert.False((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task SattFlode_PaslagningAvOpubliceratFlode_Ger400()
    {
        using var db = TestDb.Create();
        var (anna, _, _, _) = await AnnaFoljerPolisen(db);
        var sandlada = await NewSource(db, "Polisen Test", published: false);

        Assert.IsType<BadRequestObjectResult>(await NewController(db, anna.Id).SattFlode(sandlada.Id, new FlodeRequest(true)));
        Assert.False((await Prefs(db, anna.Id)).ContainsKey(sandlada.Id));
    }

    [Fact]
    public async Task SattFlode_AvstangningAvOpubliceratFlodeUtanRad_SkaparIngenRad()
    {
        using var db = TestDb.Create();
        var (anna, _, _, _) = await AnnaFoljerPolisen(db);
        var sandlada = await NewSource(db, "Polisen Test", published: false);

        Assert.IsType<OkResult>(await NewController(db, anna.Id).SattFlode(sandlada.Id, new FlodeRequest(false)));
        Assert.False((await Prefs(db, anna.Id)).ContainsKey(sandlada.Id));
    }

    [Fact]
    public async Task SattFlode_KallaUtanSyskon_KanSlasPa()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var kris = await NewSource(db, "Krisinformation", shortName: "Krisinformation");

        Assert.IsType<OkResult>(await NewController(db, anna.Id).SattFlode(kris.Id, new FlodeRequest(true)));
        Assert.True((await Prefs(db, anna.Id))[kris.Id].IsActive);
    }

    [Fact]
    public async Task SetUserSourceActive_AdminSlarPaFlodeIGruppAnvandarenInteFoljer_DrarInteInHelaGruppen()
    {
        // Granskningsfynd runda 4.
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        var e = await NewSource(db, "Polisen Efterlysningar");
        var n = await NewSource(db, "Polisen Nyheter");

        await new AdminUserDetailsController(db).SetUserSourceActive(anna.Id, n.Id, new SetSourceActiveRequest(true));
        await SyskonBackfill.KorAsync(db);

        var prefs = await Prefs(db, anna.Id);
        Assert.True(prefs[n.Id].IsActive);
        Assert.False(prefs[h.Id].IsActive);
        Assert.False(prefs[e.Id].IsActive);
    }

    [Fact]
    public async Task SetUserSourceActive_AdminStangerAvFlodeUtanRad_MarkerasSomBortvalt()
    {
        // Granskningsfynd runda 5.
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 0) });
        var n = await NewSource(db, "Polisen Nyheter");

        await new AdminUserDetailsController(db).SetUserSourceActive(anna.Id, n.Id, new SetSourceActiveRequest(false));
        await SyskonBackfill.KorAsync(db);

        Assert.False((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task AddBortvaltFlode_Up_MarkerarBaraInaktivaRaderIGrupperManInteFoljer()
    {
        // Granskningsfynd runda 5: en inaktiv rad för ett opublicerat flöde i en
        // grupp man följer är inget bortval, och ska komma med när det publiceras.
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        var n = await NewSource(db, "Polisen Nyheter", published: false);
        var smhi = await NewSource(db, "SMHI", shortName: "SMHI");
        db.UserSourcePreferences.AddRange(
            new UserSourcePreference { UserId = anna.Id, SourceId = h.Id, IsActive = true },
            new UserSourcePreference { UserId = anna.Id, SourceId = n.Id, IsActive = false },
            new UserSourcePreference { UserId = anna.Id, SourceId = smhi.Id, IsActive = false });
        await db.SaveChangesAsync();

        var migration = new Samhallsinformation.Migrations.AddBortvaltFlode();
        var builder = new Microsoft.EntityFrameworkCore.Migrations.MigrationBuilder("Microsoft.EntityFrameworkCore.Sqlite");
        typeof(Microsoft.EntityFrameworkCore.Migrations.Migration)
            .GetMethod("Up", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)!
            .Invoke(migration, new object[] { builder });
        var sql = builder.Operations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.SqlOperation>().Single().Sql;
        await db.Database.ExecuteSqlRawAsync(sql);

        var prefs = await Prefs(db, anna.Id);
        Assert.False(prefs[n.Id].BortvaltFlode);
        Assert.True(prefs[smhi.Id].BortvaltFlode);
        Assert.False(prefs[h.Id].BortvaltFlode);
    }

    [Fact]
    public async Task SattFlode_OkandKalla_Ger404()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);

        Assert.IsType<NotFoundResult>(await NewController(db, anna.Id).SattFlode(99999, new FlodeRequest(false)));
    }

    // -------------------------------------------------------------- SaveSources

    [Fact]
    public async Task SaveSources_OmsorteringIFoljdGrupp_BehallerUrbocktFlode()
    {
        // Granskningsfynd: att dra om Polisen i menyn skickar bara Polisen
        // {isActive: true}, och expansionen slog då på Nyheter igen.
        using var db = TestDb.Create();
        var (anna, h, e, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SattFlode(n.Id, new FlodeRequest(false));

        Assert.IsType<OkResult>(await controller.SaveSources(new() { new(h.Id, true, 7) }));

        var prefs = await Prefs(db, anna.Id);
        Assert.False(prefs[n.Id].IsActive);
        Assert.True(prefs[n.Id].BortvaltFlode);
        Assert.True(prefs[e.Id].IsActive);
        Assert.Equal(7, prefs[h.Id].SortOrder);
    }

    [Fact]
    public async Task SaveSources_OmsorteringMedFlodeUtanRad_StangerInteAvGruppenEllerMarkerar()
    {
        // Granskningsfynd runda 4: omsorteringen skickar {Nyheter, isActive: false}
        // för ett flöde utan rad. Det spred sig till syskonen och stängde av gruppen.
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        var e = await NewSource(db, "Polisen Efterlysningar");
        await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 3) });
        var n = await NewSource(db, "Polisen Nyheter");

        Assert.IsType<OkResult>(await NewController(db, anna.Id).SaveSources(new() { new(n.Id, false, 8) }));

        var prefs = await Prefs(db, anna.Id);
        Assert.True(prefs[h.Id].IsActive);
        Assert.True(prefs[e.Id].IsActive);
        Assert.False(prefs[n.Id].BortvaltFlode);
        await SyskonBackfill.KorAsync(db);
        Assert.True((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task SaveSources_UttryckligtPaslagAvUrbocktFlode_SlarPaDet()
    {
        // Granskningsfynd runda 4: bara syskon som expansionen lade till skyddas.
        using var db = TestDb.Create();
        var (anna, h, _, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SattFlode(n.Id, new FlodeRequest(false));

        Assert.IsType<OkResult>(await controller.SaveSources(new() { new(h.Id, true, 3), new(n.Id, true, 3) }));

        var pref = (await Prefs(db, anna.Id))[n.Id];
        Assert.True(pref.IsActive);
        Assert.False(pref.BortvaltFlode);
    }

    [Fact]
    public async Task SaveSources_FoljaGruppenIgen_GerAllaFlodenOchNollstallerMarkeringen()
    {
        // Scenario 3b: Anna bockar ur alla tre (slutar följa) och trycker sedan Följ.
        using var db = TestDb.Create();
        var (anna, h, e, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SattFlode(n.Id, new FlodeRequest(false));
        await controller.SattFlode(e.Id, new FlodeRequest(false));
        await controller.SattFlode(h.Id, new FlodeRequest(false));

        Assert.IsType<OkResult>(await controller.SaveSources(new() { new(h.Id, true, 3) }));

        var prefs = await Prefs(db, anna.Id);
        Assert.All(new[] { h, e, n }, s =>
        {
            Assert.True(prefs[s.Id].IsActive);
            Assert.False(prefs[s.Id].BortvaltFlode);
        });
    }

    [Fact]
    public async Task SaveSources_FoljaIgenMedOpubliceratFlode_NollstallerDessMarkering()
    {
        // Granskningsfynd: Nyheter var avpublicerad när Anna följde igen och fick
        // behålla sin markering, så den kom aldrig med när den publicerades.
        using var db = TestDb.Create();
        var (anna, h, e, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SattFlode(n.Id, new FlodeRequest(false));
        await controller.SattFlode(e.Id, new FlodeRequest(false));
        await controller.SattFlode(h.Id, new FlodeRequest(false));
        n.IsPublished = false;
        await db.SaveChangesAsync();

        await controller.SaveSources(new() { new(h.Id, true, 3) });
        Assert.False((await Prefs(db, anna.Id))[n.Id].BortvaltFlode);

        await NewAdminController(db).UpdateSource(n.Id, new UpdateSourceRequest(null, null, null, null, null, true));
        Assert.True((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task SaveSources_EndaAktivaRadenArOpublicerad_FoljaIgenGerAllaFloden()
    {
        // Granskningsfynd runda 2: en aktiv rad på ett avpublicerat flöde fick
        // gruppen att räknas som följd, så Följ gav inga flöden alls.
        using var db = TestDb.Create();
        var (anna, h, e, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        n.IsPublished = false;
        await db.SaveChangesAsync();
        await controller.SattFlode(h.Id, new FlodeRequest(false));
        await controller.SattFlode(e.Id, new FlodeRequest(false));

        Assert.IsType<OkResult>(await controller.SaveSources(new() { new(h.Id, true, 3) }));

        var prefs = await Prefs(db, anna.Id);
        Assert.True(prefs[h.Id].IsActive);
        Assert.True(prefs[e.Id].IsActive);
        Assert.False(prefs[h.Id].BortvaltFlode);
    }

    // ----------------------------------------------------------------- KorAsync

    [Fact]
    public async Task KorAsync_UrbocktFlode_SlasInteTillbakaPa()
    {
        using var db = TestDb.Create();
        var (anna, _, _, n) = await AnnaFoljerPolisen(db);
        await NewController(db, anna.Id).SattFlode(n.Id, new FlodeRequest(false));

        await SyskonBackfill.KorAsync(db);

        Assert.False((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task KorAsync_InaktivtFlodeSomInteValtsBort_SlasPa()
    {
        // Admin avpublicerar Nyheter medan Anna följer Polisen. Hon slutar följa
        // (raden blir inaktiv) och följer igen (opublicerat syskon slås inte på).
        // När Nyheter publiceras igen ska hon få det (2a).
        using var db = TestDb.Create();
        var (anna, h, _, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        n.IsPublished = false;
        await db.SaveChangesAsync();
        await controller.SaveSources(new() { new(h.Id, false, 0) });
        await controller.SaveSources(new() { new(h.Id, true, 0) });
        Assert.False((await Prefs(db, anna.Id))[n.Id].IsActive);

        n.IsPublished = true;
        await db.SaveChangesAsync();
        await SyskonBackfill.KorAsync(db);

        Assert.True((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task KorAsync_AnvandareSomInteFoljerGruppen_RorsInte()
    {
        using var db = TestDb.Create();
        await NewUser(db);
        await NewSource(db, "Polisen");
        await NewSource(db, "Polisen Nyheter");

        await SyskonBackfill.KorAsync(db);

        Assert.Empty(await db.UserSourcePreferences.ToListAsync());
    }

    [Fact]
    public async Task KorAsync_NyRad_HamnarPaGruppensPlats()
    {
        // Granskningsfynd: SortOrder 0 flyttade gruppen överst i menyn.
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 7) });
        var n = await NewSource(db, "Polisen Nyheter");

        await SyskonBackfill.KorAsync(db);

        Assert.Equal(7, (await Prefs(db, anna.Id))[n.Id].SortOrder);
    }

    // ------------------------------------------------------------- UpdateSource

    [Fact]
    public async Task UpdateSource_Publicering_SlarPaFlodetDirektForFoljare()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        var n = await NewSource(db, "Polisen Nyheter", published: false);
        await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 0) });

        await NewAdminController(db).UpdateSource(n.Id, new UpdateSourceRequest(null, null, null, null, null, true));

        Assert.True((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task UpdateSource_Publicering_RorBaraDenGruppen()
    {
        // Granskningsfynd: att publicera en källa ska inte ändra val i andra grupper.
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var smhi = await NewSource(db, "SMHI", shortName: "SMHI");
        var smhiNyheter = await NewSource(db, "SMHI Nyheter", shortName: "SMHI");
        db.UserSourcePreferences.AddRange(
            new UserSourcePreference { UserId = anna.Id, SourceId = smhi.Id, IsActive = true },
            new UserSourcePreference { UserId = anna.Id, SourceId = smhiNyheter.Id, IsActive = false });
        await db.SaveChangesAsync();
        var kris = await NewSource(db, "Krisinformation", published: false, shortName: "Krisinformation");

        await NewAdminController(db).UpdateSource(kris.Id, new UpdateSourceRequest(null, null, null, null, null, true));

        Assert.False((await Prefs(db, anna.Id))[smhiNyheter.Id].IsActive);
    }

    [Fact]
    public async Task UpdateSource_KallaFlyttasTillAnnanGrupp_FoljareAvKallanFarInteHelaGruppen()
    {
        // Granskningsfynd: Bob följer SMHI Nyheter men inte Polisen. När admin
        // flyttar källan till Polisen ska han inte börja följa hela Polisen.
        using var db = TestDb.Create();
        var (anna, h, e, n) = await AnnaFoljerPolisen(db);
        var bob = await NewUser(db, "Bob");
        var flyttad = await NewSource(db, "SMHI Nyheter", shortName: "SMHI");
        await NewController(db, bob.Id).SaveSources(new() { new(flyttad.Id, true, 2) });

        await NewAdminController(db).UpdateSource(flyttad.Id, new UpdateSourceRequest(null, "Polisen", null, null, null, null));
        await SyskonBackfill.KorAsync(db); // nästa uppstart

        var bobs = await Prefs(db, bob.Id);
        Assert.True(bobs[flyttad.Id].IsActive);
        Assert.All(new[] { h, e, n }, s => Assert.False(bobs.TryGetValue(s.Id, out var p) && p.IsActive));
        // Anna, som följer Polisen, får den flyttade källan.
        Assert.True((await Prefs(db, anna.Id))[flyttad.Id].IsActive);
    }

    [Fact]
    public async Task UpdateSource_BorttagenKallaFlyttasTillFoljdGrupp_ForblirAvstangd()
    {
        // Granskningsfynd runda 3: Anna tog bort SMHI under Mina källor (PUT).
        // När admin flyttar SMHI till Polisen, som hon följer, ska den inte slås på.
        using var db = TestDb.Create();
        var (anna, _, _, _) = await AnnaFoljerPolisen(db);
        var smhi = await NewSource(db, "SMHI", shortName: "SMHI");
        var controller = NewController(db, anna.Id);
        await controller.SaveSources(new() { new(smhi.Id, true, 5) });
        await controller.SaveSources(new() { new(smhi.Id, false, 5) });

        await NewAdminController(db).UpdateSource(smhi.Id, new UpdateSourceRequest(null, "Polisen", null, null, null, null));
        await SyskonBackfill.KorAsync(db);

        Assert.False((await Prefs(db, anna.Id))[smhi.Id].IsActive);
    }

    [Fact]
    public async Task UpdateSource_KallaFlyttasTillGruppUtanPubliceradeFloden_FoljareFarDemNarDePubliceras()
    {
        // Granskningsfynd runda 3: följarna av den flyttade källan markerades som
        // bortvalda för gruppens opublicerade flöden och fick dem aldrig.
        using var db = TestDb.Create();
        var bob = await NewUser(db, "Bob");
        var x = await NewSource(db, "Krisinfo", shortName: "Krisinfo-gammal");
        var y = await NewSource(db, "Krisinfo Nyheter", published: false, shortName: "Krisinfo");
        await NewController(db, bob.Id).SaveSources(new() { new(x.Id, true, 1) });
        var admin = NewAdminController(db);

        await admin.UpdateSource(x.Id, new UpdateSourceRequest(null, "Krisinfo", null, null, null, null));
        await admin.UpdateSource(y.Id, new UpdateSourceRequest(null, null, null, null, null, true));

        Assert.True((await Prefs(db, bob.Id))[y.Id].IsActive);
    }

    [Fact]
    public async Task SaveSources_FoljaIgenMedExplicitAvstangtFlode_BehallerMarkeringen()
    {
        // Granskningsfynd runda 3: ett flöde som samma anrop stänger av fick sin
        // markering borttagen och slogs sedan på av backfillen.
        using var db = TestDb.Create();
        var (anna, h, e, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SaveSources(new() { new(h.Id, false, 3) });

        await controller.SaveSources(new() { new(h.Id, true, 3), new(e.Id, true, 3), new(n.Id, false, 3) });
        await SyskonBackfill.KorAsync(db);

        Assert.False((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task SetUserSourceActive_AdminStangerAvFlode_SlasInteTillbakaPaAvBackfill()
    {
        using var db = TestDb.Create();
        var (anna, _, _, n) = await AnnaFoljerPolisen(db);
        var admin = new AdminUserDetailsController(db);

        await admin.SetUserSourceActive(anna.Id, n.Id, new SetSourceActiveRequest(false));
        await SyskonBackfill.KorAsync(db);
        Assert.False((await Prefs(db, anna.Id))[n.Id].IsActive);

        await admin.SetUserSourceActive(anna.Id, n.Id, new SetSourceActiveRequest(true));
        Assert.False((await Prefs(db, anna.Id))[n.Id].BortvaltFlode);
    }

    [Fact]
    public async Task UpdateSource_UrbocktFlodeFlyttasTillFoljdGrupp_ForblirAvstangt()
    {
        // Granskningsfynd runda 2: en flytt nollställde markeringen, så backfillen
        // slog på ett flöde användaren själv bockat ur.
        using var db = TestDb.Create();
        var (anna, _, _, _) = await AnnaFoljerPolisen(db);
        var smhi = await NewSource(db, "SMHI", shortName: "SMHI");
        var smhiNyheter = await NewSource(db, "SMHI Nyheter", shortName: "SMHI");
        var controller = NewController(db, anna.Id);
        await controller.SaveSources(new() { new(smhi.Id, true, 5) });
        await controller.SattFlode(smhiNyheter.Id, new FlodeRequest(false));

        await NewAdminController(db).UpdateSource(smhiNyheter.Id, new UpdateSourceRequest(null, "Polisen", null, null, null, null));
        await SyskonBackfill.KorAsync(db);

        Assert.False((await Prefs(db, anna.Id))[smhiNyheter.Id].IsActive);
    }
}
