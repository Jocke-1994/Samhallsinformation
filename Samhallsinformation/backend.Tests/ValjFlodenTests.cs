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
/// urbockat flöde slås aldrig på igen av SyskonBackfill. Nya flöden i en följd
/// grupp slås på, även direkt när admin publicerar dem.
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

    private static async Task<User> NewUser(AppDbContext db)
    {
        var user = new User { Name = "Anna", Email = $"{Guid.NewGuid()}@example.com", PasswordHash = "x" };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    private static async Task<Source> NewSource(AppDbContext db, string name, bool published = true)
    {
        var source = new Source { Name = name, ShortName = "Polisen", BaseUrl = "https://polisen.se", IsActive = true, IsPublished = published };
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
        await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 3) });
        return (anna, h, e, n);
    }

    private static async Task<Dictionary<int, UserSourcePreference>> Prefs(AppDbContext db, Guid userId) =>
        await db.UserSourcePreferences.AsNoTracking().Where(p => p.UserId == userId).ToDictionaryAsync(p => p.SourceId);

    [Fact]
    public async Task SattFlode_Avbockning_StangerBaraDetFlodet_OchMarkerasSomBortvalt()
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
    public async Task SattFlode_PaIgen_NollstallerMarkeringen()
    {
        using var db = TestDb.Create();
        var (anna, _, _, n) = await AnnaFoljerPolisen(db);
        var controller = NewController(db, anna.Id);
        await controller.SattFlode(n.Id, new FlodeRequest(false));

        await controller.SattFlode(n.Id, new FlodeRequest(true));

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

        await NewController(db, anna.Id).SattFlode(n.Id, new FlodeRequest(true));

        var pref = (await Prefs(db, anna.Id))[n.Id];
        Assert.True(pref.IsActive);
        Assert.Equal(3, pref.SortOrder);
    }

    [Fact]
    public async Task SattFlode_OpubliceratFlode_KanInteSlasPa()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var n = await NewSource(db, "Polisen Nyheter", published: false);

        var result = await NewController(db, anna.Id).SattFlode(n.Id, new FlodeRequest(true));

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(await db.UserSourcePreferences.ToListAsync());
    }

    [Fact]
    public async Task SattFlode_OkandKalla_Ger404()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);

        Assert.IsType<NotFoundResult>(await NewController(db, anna.Id).SattFlode(99999, new FlodeRequest(false)));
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

        await controller.SaveSources(new() { new(h.Id, true, 3) });

        var prefs = await Prefs(db, anna.Id);
        Assert.All(new[] { h, e, n }, s =>
        {
            Assert.True(prefs[s.Id].IsActive);
            Assert.False(prefs[s.Id].BortvaltFlode);
        });
    }

    [Fact]
    public async Task Backfill_SlarInteTillbakaPaEttUrbocktFlode()
    {
        using var db = TestDb.Create();
        var (anna, _, _, n) = await AnnaFoljerPolisen(db);
        await NewController(db, anna.Id).SattFlode(n.Id, new FlodeRequest(false));

        await SyskonBackfill.KorAsync(db);

        Assert.False((await Prefs(db, anna.Id))[n.Id].IsActive);
    }

    [Fact]
    public async Task Backfill_SlarPaInaktivtFlodeSomAnvandarenInteValtBort()
    {
        // Admin avpublicerar Nyheter medan Anna följer Polisen. Hon slutar följa
        // (raden blir inaktiv) och följer igen (opublicerat syskon slås inte på).
        // När Nyheter publiceras igen ska hon få det (2a), eftersom hon aldrig
        // själv bockat ur det.
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        var n = await NewSource(db, "Polisen Nyheter");
        var controller = NewController(db, anna.Id);
        await controller.SaveSources(new() { new(h.Id, true, 0) });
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
    public async Task Backfill_RorInteDenSomInteFoljerGruppen()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        await NewSource(db, "Polisen");
        await NewSource(db, "Polisen Nyheter");

        await SyskonBackfill.KorAsync(db);

        Assert.Empty(await db.UserSourcePreferences.ToListAsync());
    }

    [Fact]
    public async Task Publicering_SlarPaFlodetDirektForDemSomFoljerGruppen()
    {
        using var db = TestDb.Create();
        var anna = await NewUser(db);
        var h = await NewSource(db, "Polisen");
        var n = await NewSource(db, "Polisen Nyheter", published: false);
        await NewController(db, anna.Id).SaveSources(new() { new(h.Id, true, 0) });

        await NewAdminController(db).UpdateSource(n.Id, new UpdateSourceRequest(null, null, null, null, null, true));

        Assert.True((await Prefs(db, anna.Id))[n.Id].IsActive);
    }
}
