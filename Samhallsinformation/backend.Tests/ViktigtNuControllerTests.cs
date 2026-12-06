namespace Samhallsinformation.Tests;

using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Xunit;

public class ViktigtNuControllerTests
{
    // Flaggan på för alla, så att GetAktiva svarar med data.
    private static AppDbContext NewDb(bool flagga = true, bool endastAdmin = false)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);
        if (flagga)
        {
            db.FeatureFlagOverrides.Add(new FeatureFlagOverride
            {
                Key = ViktigtNuController.FlaggNyckel,
                Value = true,
                EndastAdmin = endastAdmin,
            });
            db.SaveChanges();
        }
        return db;
    }

    private static ViktigtNuController NewController(
        AppDbContext db, IAktivitetsloggService? logg = null, string? roll = "Admin")
    {
        var claims = new List<Claim> { new("name", "Admin Testsson") };
        if (roll != null) claims.Add(new Claim(ClaimTypes.Role, roll));
        var user = roll == null ? new ClaimsPrincipal(new ClaimsIdentity()) : new ClaimsPrincipal(new ClaimsIdentity(claims, "test"));
        return new ViktigtNuController(db, logg ?? Substitute.For<IAktivitetsloggService>())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } },
        };
    }

    private static ViktigtNuRequest Giltig(
        string niva = "Viktigt", string? lank = "https://www.krisinformation.se/x",
        DateTime? fran = null, DateTime? till = null) => new(
        niva, "SE-Alert tas i bruk", "VMA kan skickas direkt till mobiler.", "MSB", null, lank!,
        fran ?? DateTime.UtcNow.AddHours(-1), till ?? DateTime.UtcNow.AddDays(7));

    private static ViktigtNuMeddelande Rad(
        string niva, DateTime fran, DateTime till, DateTime? avslutad = null, string rubrik = "R") => new()
        {
            Id = Guid.NewGuid(),
            Niva = niva,
            Rubrik = rubrik,
            Text = "T",
            Kalla = "MSB",
            Omrade = "Hela landet",
            Lank = "https://msb.se",
            VisasFranUtc = fran,
            VisasTillUtc = till,
            AvslutadUtc = avslutad,
            SkapadAv = "x",
            CreatedAt = fran,
            UpdatedAt = fran,
        };

    private static List<JsonElement> Lista(IActionResult resultat)
    {
        var ok = Assert.IsType<OkObjectResult>(resultat);
        return JsonSerializer.Deserialize<List<JsonElement>>(JsonSerializer.Serialize(ok.Value))!;
    }

    [Fact]
    public async Task GetAktiva_FiltrerarPaTidOchAvslut_SorterarKritiskForst()
    {
        using var db = NewDb();
        var nu = DateTime.UtcNow;
        db.ViktigtNuMeddelanden.AddRange(
            Rad("Bra att veta", nu.AddHours(-3), nu.AddDays(1), rubrik: "bra"),
            Rad("Kritisk", nu.AddHours(-1), nu.AddDays(1), rubrik: "kritisk"),
            Rad("Viktigt", nu.AddHours(-2), nu.AddDays(1), rubrik: "viktigt"),
            Rad("Viktigt", nu.AddHours(1), nu.AddDays(1), rubrik: "kommande"),
            Rad("Viktigt", nu.AddDays(-3), nu.AddHours(-1), rubrik: "slut"),
            Rad("Viktigt", nu.AddHours(-1), nu.AddDays(1), avslutad: nu.AddMinutes(-5), rubrik: "avslutad"));
        await db.SaveChangesAsync();

        var rubriker = Lista(await NewController(db).GetAktiva()).Select(e => e.GetProperty("Rubrik").GetString()).ToList();

        Assert.Equal(["kritisk", "viktigt", "bra"], rubriker);
    }

    [Fact]
    public async Task GetAktiva_FlagganAv_GerTomLista()
    {
        using var db = NewDb(flagga: false);
        db.ViktigtNuMeddelanden.Add(Rad("Kritisk", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1)));
        await db.SaveChangesAsync();

        Assert.Empty(Lista(await NewController(db, roll: null).GetAktiva()));
        Assert.Empty(Lista(await NewController(db, roll: "Admin").GetAktiva()));
    }

    [Fact]
    public async Task GetAktiva_FlagganBaraForAdmin_DoljsForAndra()
    {
        using var db = NewDb(endastAdmin: true);
        db.ViktigtNuMeddelanden.Add(Rad("Viktigt", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1)));
        await db.SaveChangesAsync();

        Assert.Empty(Lista(await NewController(db, roll: null).GetAktiva()));
        Assert.Empty(Lista(await NewController(db, roll: "Support").GetAktiva()));
        Assert.Single(Lista(await NewController(db, roll: "Admin").GetAktiva()));
    }

    [Theory]
    [InlineData("Gå inomhus.", "Gå inomhus.")]
    [InlineData("  ”Gå inomhus.”  ", "Gå inomhus.")]
    [InlineData("\"Gå inomhus.\"", "Gå inomhus.")]
    [InlineData("«Gå inomhus.»", "Gå inomhus.")]
    // Apostrofer räknas inte som citattecken.
    [InlineData("’Gå inomhus.’", "’Gå inomhus.’")]
    [InlineData("'90-talets regler gäller enligt Lars'", "'90-talets regler gäller enligt Lars'")]
    [InlineData("‘90-talets regler gäller enligt Lars’", "‘90-talets regler gäller enligt Lars’")]
    // ? och ! efter citatet flyttas inte in.
    [InlineData("”Skolorna är stängda”?", "”Skolorna är stängda”?")]
    [InlineData("\u200B”Gå inomhus.”\u200E", "Gå inomhus.")]
    // Andra citattecken inuti: det yttre paret hör till källans text.
    [InlineData("»Gå inomhus« och «stäng»", "»Gå inomhus« och «stäng»")]
    // Olika skiljetecken före och efter: inget tas bort.
    [InlineData("”Varning, gå inomhus.”!", "”Varning, gå inomhus.”!")]
    [InlineData("\uFEFF \uFEFF”Gå inomhus.”", "Gå inomhus.")]
    [InlineData("»Gå inomhus och stäng fönster»", "Gå inomhus och stäng fönster")]
    [InlineData("“Gå inomhus.“", "Gå inomhus.")]
    [InlineData("‚Gå inomhus.‘", "‚Gå inomhus.‘")]
    // Inget annat än citattecknen tas bort: punkten utanför står kvar.
    [InlineData("”Gå inomhus och stäng fönster”.", "”Gå inomhus och stäng fönster”.")]
    [InlineData("\"Gå inomhus.”", "Gå inomhus.")]
    [InlineData("›Gå inomhus.›", "Gå inomhus.")]
    [InlineData("\uFEFF”Gå inomhus.”", "Gå inomhus.")]
    // Citattecken som hör till källans text står kvar.
    [InlineData("Myndigheten kallar läget \"allvarligt\"", "Myndigheten kallar läget \"allvarligt\"")]
    [InlineData("\"Gå inomhus\", säger MSB.", "\"Gå inomhus\", säger MSB.")]
    [InlineData("\"A\" och \"B\"", "\"A\" och \"B\"")]
    [InlineData("'90-talets regler gäller.", "'90-talets regler gäller.")]
    public async Task Create_TextMedCitattecken_SparasUtanDem(string text, string forvantat)
    {
        using var db = NewDb();

        await NewController(db).Create(Giltig() with { Text = text });

        Assert.Equal(forvantat, db.ViktigtNuMeddelanden.Single().Text);
    }

    [Fact]
    public async Task Update_BaraNyTidPaTextMedCitattecken_BehallerUpdatedAt()
    {
        using var db = NewDb();
        var rad = Rad("Viktigt", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1));
        rad.Text = "”Gå inomhus.”";
        rad.UpdatedAt = DateTime.UtcNow.AddDays(-1);
        db.ViktigtNuMeddelanden.Add(rad);
        await db.SaveChangesAsync();
        var fore = rad.UpdatedAt;

        await NewController(db).Update(rad.Id, Giltig(till: DateTime.UtcNow.AddDays(5)) with
        {
            Niva = rad.Niva,
            Rubrik = rad.Rubrik,
            Text = "Gå inomhus.",
            Kalla = rad.Kalla,
            Omrade = rad.Omrade,
            Lank = rad.Lank,
        });

        Assert.Equal(fore, db.ViktigtNuMeddelanden.Single().UpdatedAt);
    }

    [Fact]
    public async Task Create_BaraCitattecken_Nekas()
    {
        using var db = NewDb();

        Assert.IsType<BadRequestObjectResult>(await NewController(db).Create(Giltig() with { Text = "”  ”" }));
    }

    [Fact]
    public async Task Create_SlutIDatid_Nekas()
    {
        using var db = NewDb();
        var nu = DateTime.UtcNow;

        var resultat = await NewController(db).Create(Giltig(fran: nu.AddDays(-3), till: nu.AddMinutes(-1)));

        Assert.IsType<BadRequestObjectResult>(resultat);
        Assert.Empty(db.ViktigtNuMeddelanden);
    }

    [Fact]
    public async Task GetAktiva_PublikDto_VisarInteVemSomSkapade()
    {
        using var db = NewDb();
        db.ViktigtNuMeddelanden.Add(Rad("Viktigt", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1)));
        await db.SaveChangesAsync();

        var post = Assert.Single(Lista(await NewController(db).GetAktiva()));

        Assert.False(post.TryGetProperty("SkapadAv", out _));
        Assert.False(post.TryGetProperty("AvslutadUtc", out _));
        Assert.True(post.TryGetProperty("UpdatedAt", out _));
    }

    [Fact]
    public async Task Create_GiltigtMeddelande_SparasMedSkapareOchLoggas()
    {
        using var db = NewDb();
        var logg = Substitute.For<IAktivitetsloggService>();

        var resultat = await NewController(db, logg).Create(Giltig() with { Omrade = "  " });

        Assert.IsType<OkObjectResult>(resultat);
        var sparad = Assert.Single(db.ViktigtNuMeddelanden);
        Assert.Equal("Admin Testsson", sparad.SkapadAv);
        Assert.Equal("Hela landet", sparad.Omrade);
        await logg.Received(1).LogAsync(AktörTyper.Admin, LoggTyper.Konfiguration, "Just nu skapat", Arg.Any<string>());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("http://msb.se")]
    [InlineData("javascript:alert(1)")]
    [InlineData("https://localhost")]
    [InlineData("https://user:pw@msb.se")]
    [InlineData("https://msb.se/a b")]
    [InlineData("/intern-sida")]
    public async Task Create_UtanGiltigKallLank_Nekas(string? lank)
    {
        using var db = NewDb();

        var resultat = await NewController(db).Create(Giltig(lank: lank));

        Assert.IsType<BadRequestObjectResult>(resultat);
        Assert.Empty(db.ViktigtNuMeddelanden);
    }

    [Fact]
    public async Task Create_OgiltigaFalt_Nekas()
    {
        using var db = NewDb();
        var c = NewController(db);

        Assert.IsType<BadRequestObjectResult>(await c.Create(Giltig(niva: "Akut")));
        Assert.IsType<BadRequestObjectResult>(await c.Create(Giltig() with { Rubrik = " " }));
        Assert.IsType<BadRequestObjectResult>(await c.Create(Giltig() with { Text = new string('x', ViktigtNuGranser.TextMax + 1) }));
        Assert.IsType<BadRequestObjectResult>(await c.Create(Giltig() with { Kalla = "" }));
        Assert.IsType<BadRequestObjectResult>(await c.Create(Giltig() with { Omrade = "Narnia" }));
        var nu = DateTime.UtcNow;
        Assert.IsType<BadRequestObjectResult>(await c.Create(Giltig(fran: nu, till: nu)));
        Assert.Empty(db.ViktigtNuMeddelanden);
    }

    [Fact]
    public async Task Create_TextPaExaktMaxlangd_Godkanns()
    {
        using var db = NewDb();

        var resultat = await NewController(db).Create(Giltig() with
        {
            Text = new string('x', ViktigtNuGranser.TextMax),
            Rubrik = new string('r', ViktigtNuGranser.RubrikMax),
            Omrade = "Västra Götalands län",
        });

        Assert.IsType<OkObjectResult>(resultat);
    }

    [Fact]
    public async Task Create_TidUtanZon_BlirUtc()
    {
        using var db = NewDb();
        var fran = DateTime.SpecifyKind(new DateTime(2026, 12, 11, 7, 0, 0), DateTimeKind.Unspecified);

        await NewController(db).Create(Giltig(fran: fran, till: fran.AddDays(3)));

        Assert.Equal(DateTimeKind.Utc, db.ViktigtNuMeddelanden.Single().VisasFranUtc.Kind);
    }

    [Fact]
    public async Task Avsluta_SlutarVisasMenFinnsKvarIHistorik()
    {
        using var db = NewDb();
        var rad = Rad("Viktigt", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1));
        db.ViktigtNuMeddelanden.Add(rad);
        await db.SaveChangesAsync();
        var c = NewController(db);

        Assert.IsType<OkObjectResult>(await c.Avsluta(rad.Id));

        Assert.Empty(Lista(await c.GetAktiva()));
        Assert.Single(Lista(await c.GetAllaAdmin()));
        Assert.NotNull(db.ViktigtNuMeddelanden.Single().AvslutadUtc);
    }

    [Fact]
    public async Task Avsluta_TvaGanger_BehallerForstaTiden()
    {
        using var db = NewDb();
        var forst = DateTime.UtcNow.AddMinutes(-10);
        var rad = Rad("Viktigt", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1), avslutad: forst);
        db.ViktigtNuMeddelanden.Add(rad);
        await db.SaveChangesAsync();
        var logg = Substitute.For<IAktivitetsloggService>();

        await NewController(db, logg).Avsluta(rad.Id);

        Assert.Equal(forst, db.ViktigtNuMeddelanden.Single().AvslutadUtc);
        await logg.DidNotReceiveWithAnyArgs().LogAsync(default!, default!, default!, default!);
    }

    [Fact]
    public async Task Update_BaraNyTid_BehallerUpdatedAt()
    {
        using var db = NewDb();
        var c = NewController(db);
        await c.Create(Giltig());
        var forst = db.ViktigtNuMeddelanden.Single();
        var gammal = forst.UpdatedAt;
        await Task.Delay(5);

        await c.Update(forst.Id, Giltig(till: DateTime.UtcNow.AddDays(10)));
        Assert.Equal(gammal, db.ViktigtNuMeddelanden.Single().UpdatedAt);

        await c.Update(forst.Id, Giltig() with { Text = "Koka vattnet." });
        Assert.NotEqual(gammal, db.ViktigtNuMeddelanden.Single().UpdatedAt);
    }

    [Fact]
    public async Task Update_UtgangetMeddelande_Nekas()
    {
        using var db = NewDb();
        var rad = Rad("Viktigt", DateTime.UtcNow.AddDays(-2), DateTime.UtcNow.AddMinutes(-1));
        db.ViktigtNuMeddelanden.Add(rad);
        await db.SaveChangesAsync();

        var resultat = await NewController(db).Update(rad.Id, Giltig());

        Assert.IsType<ConflictObjectResult>(resultat);
        Assert.True(db.ViktigtNuMeddelanden.Single().VisasTillUtc < DateTime.UtcNow);
    }

    [Fact]
    public async Task GetAktiva_SkickarTidKvarEnligtServern()
    {
        using var db = NewDb();
        db.ViktigtNuMeddelanden.Add(Rad("Kritisk", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddHours(3)));
        await db.SaveChangesAsync();

        var post = Lista(await NewController(db, roll: null).GetAktiva()).Single();

        Assert.InRange(post.GetProperty("SekunderKvar").GetInt64(), 3 * 3600 - 60, 3 * 3600);
    }

    [Fact]
    public async Task Create_LangtNamn_KapasTill200()
    {
        using var db = NewDb();
        var c = NewController(db);
        c.ControllerContext.HttpContext.User = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("name", new string('x', 300)), new Claim(ClaimTypes.Role, "Admin")], "test"));

        await c.Create(Giltig());

        Assert.Equal(200, db.ViktigtNuMeddelanden.Single().SkapadAv.Length);
    }

    [Fact]
    public async Task Avsluta_RedanUtgang_AndrarInget()
    {
        using var db = NewDb();
        var rad = Rad("Viktigt", DateTime.UtcNow.AddDays(-2), DateTime.UtcNow.AddDays(-1));
        db.ViktigtNuMeddelanden.Add(rad);
        await db.SaveChangesAsync();

        Assert.IsType<OkObjectResult>(await NewController(db).Avsluta(rad.Id));
        Assert.Null(db.ViktigtNuMeddelanden.Single().AvslutadUtc);
    }

    [Fact]
    public async Task Update_AvslutatMeddelande_Nekas()
    {
        using var db = NewDb();
        var rad = Rad("Viktigt", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1), avslutad: DateTime.UtcNow);
        db.ViktigtNuMeddelanden.Add(rad);
        await db.SaveChangesAsync();

        Assert.IsType<ConflictObjectResult>(await NewController(db).Update(rad.Id, Giltig()));
    }

    [Fact]
    public async Task Update_GiltigAndring_Sparas()
    {
        using var db = NewDb();
        var rad = Rad("Viktigt", DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddDays(1));
        db.ViktigtNuMeddelanden.Add(rad);
        await db.SaveChangesAsync();

        var resultat = await NewController(db).Update(rad.Id, Giltig(niva: "Kritisk") with { Rubrik = "Ny rubrik" });

        Assert.IsType<OkObjectResult>(resultat);
        var sparad = db.ViktigtNuMeddelanden.Single();
        Assert.Equal("Kritisk", sparad.Niva);
        Assert.Equal("Ny rubrik", sparad.Rubrik);
    }

    [Fact]
    public async Task UpdateOchAvsluta_OkantId_Ger404()
    {
        using var db = NewDb();
        var c = NewController(db);

        Assert.IsType<NotFoundResult>(await c.Update(Guid.NewGuid(), Giltig()));
        Assert.IsType<NotFoundResult>(await c.Avsluta(Guid.NewGuid()));
    }
}
