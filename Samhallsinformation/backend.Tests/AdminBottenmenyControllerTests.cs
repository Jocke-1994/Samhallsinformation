using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Xunit;

namespace Samhallsinformation.Tests;

public class AdminBottenmenyControllerTests
{
    private static AppDbContext NyDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static (AdminBottenmenyController, User) Skapa(AppDbContext db, string? sparad = null)
    {
        var användare = new User { Name = "Admin", Email = "a@example.com", PasswordHash = "x", Role = "Admin", AdminBottenmeny = sparad };
        db.Users.Add(användare);
        db.SaveChanges();
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
            new[] { new Claim(ClaimTypes.NameIdentifier, användare.Id.ToString()) }, "TestAuth"));
        var controller = new AdminBottenmenyController(db)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = principal } },
        };
        return (controller, användare);
    }

    private static List<string>? Sidor(IActionResult svar) =>
        Assert.IsType<AdminBottenmenyDto>(Assert.IsType<OkObjectResult>(svar).Value).Sidor;

    [Fact]
    public async Task Hämta_IngetSparat_GerNullSåAttStandardmenynVisas()
    {
        using var db = NyDb();
        var (controller, _) = Skapa(db);
        Assert.Null(Sidor(await controller.Hämta()));
    }

    [Fact]
    public async Task Spara_SparasIOrdningPåKontot_OchLäsesTillbaka()
    {
        using var db = NyDb();
        var (controller, användare) = Skapa(db);

        await controller.Spara(new AdminBottenmenyDto(["support-inbox", "oversikt", "kallor"]));

        Assert.Equal("support-inbox,oversikt,kallor", (await db.Users.FindAsync(användare.Id))!.AdminBottenmeny);
        Assert.Equal(["support-inbox", "oversikt", "kallor"], Sidor(await controller.Hämta()));
    }

    [Fact]
    public async Task Spara_TomLista_GerEnMenyMedBaraMer()
    {
        using var db = NyDb();
        var (controller, _) = Skapa(db);
        await controller.Spara(new AdminBottenmenyDto([]));
        Assert.Equal([], Sidor(await controller.Hämta()));
    }

    [Fact]
    public async Task Spara_Null_ÅterställerStandardmenyn()
    {
        using var db = NyDb();
        var (controller, användare) = Skapa(db, "kallor");
        await controller.Spara(new AdminBottenmenyDto(null));
        Assert.Null((await db.Users.FindAsync(användare.Id))!.AdminBottenmeny);
    }

    [Theory]
    [InlineData("oversikt,kallor,faq,rapporter,sandlada")] // fler än fyra
    [InlineData("oversikt,finns-inte")] // okänd sida
    [InlineData("oversikt,oversikt")] // dubblett
    public async Task Spara_OgiltigMeny_GerBadRequest_OchInget_Sparas(string sidor)
    {
        using var db = NyDb();
        var (controller, användare) = Skapa(db, "kallor");

        Assert.IsType<BadRequestObjectResult>(await controller.Spara(new AdminBottenmenyDto([.. sidor.Split(',')])));
        Assert.Equal("kallor", (await db.Users.FindAsync(användare.Id))!.AdminBottenmeny);
    }

    [Fact]
    public async Task Hämta_SidaSomInteFinnsLängre_HoppasÖver()
    {
        using var db = NyDb();
        var (controller, _) = Skapa(db, "oversikt,borttagen-sida,kallor");
        Assert.Equal(["oversikt", "kallor"], Sidor(await controller.Hämta()));
    }
}
