namespace Samhallsinformation.Tests;

using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Controllers;
using Samhallsinformation.Models;
using Xunit;

// Polisen Nyheter seedades opublicerad (PR #788). Att sluta följa Polisen gav då
// 400, eftersom avaktiveringen expanderades till det opublicerade syskonet.
public class SlutaFoljaMedOpubliceratSyskonTests
{
    [Fact]
    public async Task SaveSources_SlutaFoljaGruppMedOpubliceratSyskon_Lyckas()
    {
        using var db = TestDb.Create();
        var user = new User { Name = "Anna", Email = $"{Guid.NewGuid()}@example.com", PasswordHash = "x" };
        db.Users.Add(user);
        var h = new Source { Name = "Polisen", ShortName = "Polisen", BaseUrl = "https://polisen.se", IsActive = true, IsPublished = true };
        var n = new Source { Name = "Polisen Nyheter", ShortName = "Polisen", BaseUrl = "https://polisen.se", IsActive = true, IsPublished = false };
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
        await controller.SaveSources(new() { new(h.Id, true, 0) });

        var result = await controller.SaveSources(new() { new(h.Id, false, 0) });

        Assert.IsType<OkResult>(result);
        Assert.False((await db.UserSourcePreferences.AsNoTracking().SingleAsync(p => p.SourceId == h.Id)).IsActive);
        // Det opublicerade syskonet hade ingen rad och får ingen.
        Assert.False(await db.UserSourcePreferences.AnyAsync(p => p.SourceId == n.Id));
    }
}
