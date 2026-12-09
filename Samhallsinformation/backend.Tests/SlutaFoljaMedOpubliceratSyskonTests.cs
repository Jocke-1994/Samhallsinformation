namespace Samhallsinformation.Tests;

using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Xunit;

// Polisen Nyheter seedades opublicerad (PR #788). Att sluta följa Polisen gav då
// 400, eftersom bortvalet gällde även det opublicerade syskonet, som saknade rad.
public class SlutaFoljaMedOpubliceratSyskonTests
{
    private static async Task<(UserSourcesController controller, Source h, Source n)> Polisen(AppDbContext db, bool nyheterPublicerad)
    {
        var user = new User { Name = "Anna", Email = $"{Guid.NewGuid()}@example.com", PasswordHash = "x" };
        db.Users.Add(user);
        var h = new Source { Name = "Polisen", ShortName = "Polisen", BaseUrl = "https://polisen.se", IsActive = true, IsPublished = true };
        var n = new Source { Name = "Polisen Nyheter", ShortName = "Polisen", BaseUrl = "https://polisen.se", IsActive = true, IsPublished = nyheterPublicerad };
        db.Sources.AddRange(h, n);
        await db.SaveChangesAsync();
        var controller = new UserSourcesController(db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(
                        new[] { new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()) }, "TestAuth")),
                },
            },
        };
        Assert.IsType<OkResult>(await controller.SaveSources(new() { new(h.Id, true, 0) }));
        Assert.True((await db.UserSourcePreferences.AsNoTracking().SingleAsync(p => p.SourceId == h.Id)).IsActive);
        return (controller, h, n);
    }

    [Fact]
    public async Task SaveSources_SlutaFoljaGruppMedOpubliceratSyskon_Lyckas()
    {
        using var db = TestDb.Create();
        var (controller, h, n) = await Polisen(db, nyheterPublicerad: false);

        var result = await controller.SaveSources(new() { new(h.Id, false, 0) });

        Assert.IsType<OkResult>(result);
        Assert.False((await db.UserSourcePreferences.AsNoTracking().SingleAsync(p => p.SourceId == h.Id)).IsActive);
        // Det opublicerade syskonet hade ingen rad och får ingen.
        Assert.False(await db.UserSourcePreferences.AnyAsync(p => p.SourceId == n.Id));
    }

    [Fact]
    public async Task SaveSources_KlientenSkickarOpubliceradKallaUtanRadSomBortval_Lyckas()
    {
        // Sidan laddades medan Polisen Nyheter var publicerad och skickar båda id:na.
        using var db = TestDb.Create();
        var (controller, h, n) = await Polisen(db, nyheterPublicerad: false);

        var result = await controller.SaveSources(new() { new(h.Id, false, 0), new(n.Id, false, 1) });

        Assert.IsType<OkResult>(result);
        Assert.False(await db.UserSourcePreferences.AnyAsync(p => p.SourceId == n.Id));
    }

    [Fact]
    public async Task SaveSources_OpubliceratSyskonMedRad_StangsAvNarGruppenValjsBort()
    {
        // Nyheter var publicerad när Anna började följa och avpublicerades sedan.
        using var db = TestDb.Create();
        var (controller, h, n) = await Polisen(db, nyheterPublicerad: true);
        Assert.True((await db.UserSourcePreferences.AsNoTracking().SingleAsync(p => p.SourceId == n.Id)).IsActive);
        n.IsPublished = false;
        await db.SaveChangesAsync();

        var result = await controller.SaveSources(new() { new(h.Id, false, 0) });

        Assert.IsType<OkResult>(result);
        Assert.False((await db.UserSourcePreferences.AsNoTracking().SingleAsync(p => p.SourceId == n.Id)).IsActive);
    }
}
