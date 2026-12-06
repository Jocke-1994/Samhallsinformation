namespace Samhallsinformation.Controllers;

using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Application;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Application.FeatureFlags;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Samhallsinformation.Services;

// "Just nu": meddelanden från myndigheter som fästs överst i flödet.
// Publik läsning (bara pågående meddelanden), admin-styrd skrivning.
// Meddelanden tas aldrig bort, de avslutas, så att Historik visar vad som
// visats och när.
[ApiController]
public class ViktigtNuController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IAktivitetsloggService _aktivitetslogg;

    public ViktigtNuController(AppDbContext db, IAktivitetsloggService aktivitetslogg)
    {
        _db = db;
        _aktivitetslogg = aktivitetslogg;
    }

    public const string FlaggNyckel = "viktigt_nu";

    [HttpGet("api/viktigt-nu")]
    [AllowAnonymous]
    public async Task<IActionResult> GetAktiva()
    {
        // Datan döljs på servern så länge flaggan är av, inte bara i UI:t.
        // En flagga som bara admin ser (EndastAdmin) räknas som av för alla
        // andra, samma regel som FeatureFlagsController och FaqController.
        // User är ifylld när ett giltigt Bearer-token skickas med.
        var ärAdmin = User.IsInRole("Admin");
        var overrides = await _db.FeatureFlagOverrides
            .ToDictionaryAsync(f => f.Key, f => f.EndastAdmin && f.Value && !ärAdmin ? false : f.Value);
        if (!FeatureFlagDefaults.IsEffectivelyActive(FlaggNyckel, overrides))
            return Ok(Array.Empty<object>());

        var nu = DateTime.UtcNow;
        var aktiva = await _db.ViktigtNuMeddelanden
            .Where(m => m.AvslutadUtc == null && m.VisasFranUtc <= nu && nu < m.VisasTillUtc)
            .ToListAsync();

        // Kritisk först, sedan Viktigt, sist Bra att veta. Inom en nivå: nyast först.
        return Ok(aktiva
            .OrderByDescending(m => Array.IndexOf(ViktigtNuGranser.Nivaer, m.Niva))
            .ThenByDescending(m => m.VisasFranUtc)
            .Select(m => PublikDto(m, nu)));
    }

    [HttpGet("api/admin/viktigt-nu")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> GetAllaAdmin()
    {
        var alla = await _db.ViktigtNuMeddelanden
            .OrderByDescending(m => m.VisasFranUtc)
            .ToListAsync();
        return Ok(alla.Select(AdminDto));
    }

    [HttpPost("api/admin/viktigt-nu")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] ViktigtNuRequest req)
    {
        req = Normalisera(req);
        var nu = DateTime.UtcNow;
        var fel = Validera(req) ?? ValideraSlutIFramtiden(req, nu);
        if (fel != null) return BadRequest(fel);

        var meddelande = new ViktigtNuMeddelande
        {
            Id = Guid.NewGuid(),
            SkapadAv = Kapa(User.FindFirstValue("name") ?? User.FindFirstValue(ClaimTypes.Email) ?? "Okänd", 200),
            CreatedAt = nu,
        };
        Tillampa(meddelande, req, nu);
        _db.ViktigtNuMeddelanden.Add(meddelande);
        await _db.SaveChangesAsync();
        await _aktivitetslogg.LogAsync(
            AktörTyper.Admin, LoggTyper.Konfiguration, "Just nu skapat", LoggDetalj(meddelande));
        return Ok(AdminDto(meddelande));
    }

    [HttpPut("api/admin/viktigt-nu/{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Update(Guid id, [FromBody] ViktigtNuRequest req)
    {
        var meddelande = await _db.ViktigtNuMeddelanden.FindAsync(id);
        if (meddelande == null) return NotFound();
        if (meddelande.AvslutadUtc != null) return Conflict("Meddelandet är avslutat och kan inte ändras.");
        var nu = DateTime.UtcNow;
        // Ett utgånget meddelande ligger i Historik och ska visa vad som
        // visades och när; det publiceras inte igen genom en ny sluttid.
        if (meddelande.VisasTillUtc <= nu) return Conflict("Meddelandet har gått ut och kan inte ändras.");

        req = Normalisera(req);
        var fel = Validera(req) ?? ValideraSlutIFramtiden(req, nu);
        if (fel != null) return BadRequest(fel);

        Tillampa(meddelande, req, nu);
        await _db.SaveChangesAsync();
        await _aktivitetslogg.LogAsync(
            AktörTyper.Admin, LoggTyper.Konfiguration, "Just nu redigerat", LoggDetalj(meddelande));
        return Ok(AdminDto(meddelande));
    }

    // "Avsluta nu": slutar visas direkt men finns kvar i Historik.
    [HttpPost("api/admin/viktigt-nu/{id}/avsluta")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Avsluta(Guid id)
    {
        var meddelande = await _db.ViktigtNuMeddelanden.FindAsync(id);
        if (meddelande == null) return NotFound();
        var nu = DateTime.UtcNow;
        // Ett meddelande som redan gått ut har slutat visas; att avsluta det
        // skulle bara ge en missvisande sluttid i Historik.
        if (meddelande.AvslutadUtc == null && meddelande.VisasTillUtc > nu)
        {
            meddelande.AvslutadUtc = nu;
            meddelande.UpdatedAt = nu;
            await _db.SaveChangesAsync();
            await _aktivitetslogg.LogAsync(
                AktörTyper.Admin, LoggTyper.Konfiguration, "Just nu avslutat", LoggDetalj(meddelande));
        }
        return Ok(AdminDto(meddelande));
    }

    private static void Tillampa(ViktigtNuMeddelande m, ViktigtNuRequest req, DateTime nu)
    {
        // UpdatedAt är "senaste innehållsändring": den ingår i nyckeln för dolda
        // meddelanden hos besökare, så att ändrad text visas igen. Bara nya
        // tider ska inte ta fram ett meddelande som någon dolt.
        var nyttInnehall = m.Niva != req.Niva || m.Rubrik != req.Rubrik || UtanCitattecken(m.Text) != req.Text
            || m.Kalla != req.Kalla || m.Omrade != req.Omrade || m.Lank != req.Lank;
        m.Niva = req.Niva;
        m.Rubrik = req.Rubrik;
        m.Text = req.Text;
        m.Kalla = req.Kalla;
        m.Omrade = req.Omrade!;
        m.Lank = req.Lank;
        m.VisasFranUtc = req.VisasFranUtc;
        m.VisasTillUtc = req.VisasTillUtc;
        if (nyttInnehall || m.UpdatedAt == default) m.UpdatedAt = nu;
    }

    // V3-6: en JSON-sträng utan "Z" ger Kind=Unspecified, som Npgsql vägrar mot timestamptz.
    private static ViktigtNuRequest Normalisera(ViktigtNuRequest req) => req with
    {
        Niva = (req.Niva ?? "").Trim(),
        Rubrik = (req.Rubrik ?? "").Trim(),
        Text = UtanCitattecken(req.Text),
        Kalla = (req.Kalla ?? "").Trim(),
        Omrade = string.IsNullOrWhiteSpace(req.Omrade) ? ViktigtNuGranser.HelaLandet : req.Omrade.Trim(),
        Lank = (req.Lank ?? "").Trim(),
        VisasFranUtc = UtcDateTime.Ensure(req.VisasFranUtc),
        VisasTillUtc = UtcDateTime.Ensure(req.VisasTillUtc),
    };

    internal static string? Validera(ViktigtNuRequest req)
    {
        if (!ViktigtNuGranser.Nivaer.Contains(req.Niva)) return "Ogiltig nivå.";
        if (req.Rubrik.Length == 0) return "Rubrik krävs.";
        if (req.Rubrik.Length > ViktigtNuGranser.RubrikMax) return $"Rubriken får vara högst {ViktigtNuGranser.RubrikMax} tecken.";
        if (req.Text.Length == 0) return "Text krävs.";
        if (req.Text.Length > ViktigtNuGranser.TextMax) return $"Texten får vara högst {ViktigtNuGranser.TextMax} tecken.";
        if (req.Kalla.Length == 0) return "Källa krävs.";
        if (req.Kalla.Length > ViktigtNuGranser.KallaMax) return $"Källan får vara högst {ViktigtNuGranser.KallaMax} tecken.";
        if (req.Omrade != ViktigtNuGranser.HelaLandet && !SvenskaLan.LanKommuner.ContainsKey(req.Omrade!))
            return "Området måste vara Hela landet eller ett län.";
        if (req.Lank.Length > ViktigtNuGranser.LankMax) return $"Länken får vara högst {ViktigtNuGranser.LankMax} tecken.";
        if (!ArKallLank(req.Lank)) return "Länk till källan krävs (https://…).";
        if (req.VisasTillUtc <= req.VisasFranUtc) return "Visas till måste vara efter Visas från.";
        return null;
    }

    // Par av öppnande och stängande citattecken. Bara ett par som omsluter hela
    // texten tas bort, och bara om inga andra citattecken finns inuti: då hör
    // de till källans text och ska stå kvar (ordagrant citat). Enkla citattecken
    // (' ‘ ’ ‚) räknas inte: de används också som apostrofer ("‘90-talets", "Lars’").
    private static readonly (char Oppna, char Stang)[] CitatPar =
    [
        ('"', '"'), ('\u201D', '\u201D'), ('\u201C', '\u201D'), ('\u201C', '\u201C'),
        ('\u201E', '\u201C'), ('\u201E', '\u201D'),
        ('\u00AB', '\u00BB'), ('\u00BB', '\u00AB'), ('\u00BB', '\u00BB'),
        ('\u2039', '\u203A'),
    ];

    // Tecken som inte får finnas inuti för att det yttre paret ska tas bort.
    private const string AndraCitattecken = "\"\u201D\u201C\u201E\u00AB\u00BB\u2039\u203A";

    // Osynliga tecken som följer med vid kopiering från webb och PDF.
    private static readonly char[] Osynliga =
        ['\uFEFF', '\u200B', '\u200C', '\u200D', '\u200E', '\u200F', '\u2060', '\u00AD'];

    private const string Skiljetecken = ".!?";

    // Samma som frontendens trimma(): blanktecken och osynliga tecken i båda ändar.
    private static string Trimma(string s)
    {
        while (true)
        {
            var n = s.Trim().Trim(Osynliga);
            if (n == s) return n;
            s = n;
        }
    }

    internal static string UtanCitattecken(string? text)
    {
        var t = Trimma(text ?? "");
        while (t.Length >= 2)
        {
            // En punkt direkt efter det stängande citattecknet ("”Gå inomhus”.")
            // flyttas in, så att citatet blir helt. ? och ! flyttas inte: de kan
            // ändra vad källan sade.
            var efter = '\0';
            var kropp = t;
            if (kropp.Length >= 3 && kropp[^1] == '.' && CitatPar.Any(p => kropp[^2] == p.Stang))
            {
                efter = kropp[^1];
                kropp = kropp[..^1];
            }
            var inre = kropp[1..^1];
            if (!CitatPar.Any(p => kropp[0] == p.Oppna && kropp[^1] == p.Stang)
                || inre.IndexOfAny(AndraCitattecken.ToCharArray()) >= 0)
                break;
            var ny = Trimma(inre);
            if (efter != '\0' && ny.Length > 0 && Skiljetecken.Contains(ny[^1]))
            {
                // ”Gå inomhus.”. → samma tecken två gånger, ett räcker. Olika
                // tecken (”… inomhus.”!) lämnas orörda: inget ska försvinna.
                if (ny[^1] != efter) break;
                efter = '\0';
            }
            t = efter != '\0' && ny.Length > 0 ? ny + efter : ny;
        }
        return t;
    }

    // Ett meddelande som redan har gått ut skulle hamna direkt i Historik, där
    // det inte går att redigera.
    private static string? ValideraSlutIFramtiden(ViktigtNuRequest req, DateTime nu) =>
        req.VisasTillUtc <= nu ? "Visas till måste ligga i framtiden." : null;

    // Bara https-adresser med ett riktigt värdnamn. Inga mellanslag eller
    // kontrolltecken, som webbläsaren annars tyst stryker vid tolkning.
    private static bool ArKallLank(string lank) =>
        !lank.Any(c => char.IsControl(c) || char.IsWhiteSpace(c))
        && Uri.TryCreate(lank, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && uri.Host.Contains('.')
        && string.IsNullOrEmpty(uri.UserInfo);

    // Kolumnen är varchar(200); ett långt visningsnamn ska inte ge 500 på Postgres.
    private static string Kapa(string s, int max) => s.Length <= max ? s : s[..max];

    private static string LoggDetalj(ViktigtNuMeddelande m) =>
        $"{m.Niva}, {m.Kalla}, {m.Omrade}: {m.Rubrik} ({m.Lank})";

    private static object PublikDto(ViktigtNuMeddelande m, DateTime nu) => new
    {
        m.Id,
        m.Niva,
        m.Rubrik,
        m.Text,
        m.Kalla,
        m.Omrade,
        m.Lank,
        m.VisasFranUtc,
        m.VisasTillUtc,
        // Dolda meddelanden kopplas till id + senaste ändring, så att en
        // ändrad text visas igen för den som dolt den gamla.
        m.UpdatedAt,
        // Tid kvar räknat på serverns klocka. Webbläsaren räknar sluttiden
        // från när svaret kom, så en enhet vars klocka går fel varken döljer
        // ett pågående meddelande eller visar ett utgånget.
        SekunderKvar = (long)Math.Ceiling((m.VisasTillUtc - nu).TotalSeconds),
    };

    private static object AdminDto(ViktigtNuMeddelande m) => new
    {
        m.Id,
        m.Niva,
        m.Rubrik,
        m.Text,
        m.Kalla,
        m.Omrade,
        m.Lank,
        m.VisasFranUtc,
        m.VisasTillUtc,
        m.AvslutadUtc,
        m.SkapadAv,
        m.CreatedAt,
        m.UpdatedAt,
    };
}

public record ViktigtNuRequest(
    string Niva, string Rubrik, string Text, string Kalla, string? Omrade, string Lank,
    DateTime VisasFranUtc, DateTime VisasTillUtc);
