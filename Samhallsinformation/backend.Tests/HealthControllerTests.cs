namespace Samhallsinformation.Tests;

using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Xunit;

public class HealthControllerTests
{
    private static HealthController NewController(AppDbContext db, string? version)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [HealthController.VersionVariabel] = version })
            .Build();
        return new HealthController(db, config)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };
    }

    private static AppDbContext InMemoryDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .Options);

    // En SQLite-fil i en mapp som inte finns, öppnad skrivskyddat: anslutningen misslyckas.
    private static AppDbContext TrasigDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseSqlite($"Data Source={Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString(), "saknas.db")};Mode=ReadOnly")
        .Options);

    [Fact]
    public async Task GetHealth_DatabasenSvarar_Ger200MedVersion()
    {
        using var db = InMemoryDb();
        var controller = NewController(db, "abc123");

        var resultat = Assert.IsType<OkObjectResult>(await controller.GetHealth(CancellationToken.None));

        var svar = Assert.IsType<HealthResponse>(resultat.Value);
        Assert.Equal("ok", svar.Status);
        Assert.Equal("abc123", svar.Version);
        Assert.Equal("no-store", controller.Response.Headers.CacheControl.ToString());
    }

    [Fact]
    public async Task GetHealth_VersionSaknas_GerOkand()
    {
        using var db = InMemoryDb();

        var resultat = Assert.IsType<OkObjectResult>(await NewController(db, null).GetHealth(CancellationToken.None));

        Assert.Equal("okand", Assert.IsType<HealthResponse>(resultat.Value).Version);
    }

    [Fact]
    public async Task GetHealth_DatabasenSvararInte_Ger503()
    {
        using var db = TrasigDb();

        var resultat = Assert.IsType<ObjectResult>(await NewController(db, "abc123").GetHealth(CancellationToken.None));

        Assert.Equal(StatusCodes.Status503ServiceUnavailable, resultat.StatusCode);
        var svar = Assert.IsType<HealthResponse>(resultat.Value);
        Assert.Equal("databasen-svarar-inte", svar.Status);
        Assert.Equal("abc123", svar.Version);
    }
}
