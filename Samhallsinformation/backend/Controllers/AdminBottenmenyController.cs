namespace Samhallsinformation.Controllers;

using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Samhallsinformation.Data;

// Vilka sidor som ligger i adminpanelens bottenmeny på mobil, och i vilken
// ordning (admin på mobil, steg 7). Sparas på kontot så att menyn följer med
// till andra enheter. Bara [Authorize], inte rollstyrd: det är en inställning
// på det egna kontot, och servern ger ingen åtkomst till sidorna själva —
// varje sida skyddas av sin egen controller. Frontend visar bara sidor som
// rollen får se, även om en annan roll en gång sparat dem.
[ApiController]
[Route("api/user/adminmeny")]
[Authorize]
public class AdminBottenmenyController : ControllerBase
{
    /// <summary>Högst fyra egna sidor; Mer ligger alltid sist och sparas inte.</summary>
    public const int MaxSidor = 4;

    /// <summary>Sidorna som finns i adminpanelen (frontendens AdminSection).</summary>
    public static readonly HashSet<string> KändaSidor =
    [
        "oversikt", "kallor", "sandlada", "viktigt-nu", "uppdateringar", "faq",
        "anvandare", "support-inbox", "handelsesok", "aktivitetslogg", "rapporter",
        "felsökning", "impersonation", "feature-flags", "funktionsideer",
    ];

    private readonly AppDbContext _db;

    public AdminBottenmenyController(AppDbContext db) => _db = db;

    private Guid CurrentUserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    [HttpGet]
    public async Task<IActionResult> Hämta()
    {
        var användare = await _db.Users.FindAsync(CurrentUserId);
        if (användare == null) return NotFound();
        return Ok(new AdminBottenmenyDto(Tolka(användare.AdminBottenmeny)));
    }

    /// <summary>Sparar menyn. <c>sidor: null</c> återställer standardmenyn.</summary>
    [HttpPut]
    public async Task<IActionResult> Spara([FromBody] AdminBottenmenyDto begäran)
    {
        var sidor = begäran.Sidor;
        if (sidor != null)
        {
            if (sidor.Count > MaxSidor)
                return BadRequest(new { message = $"Högst {MaxSidor} sidor får ligga i menyn." });
            if (sidor.Any(s => !KändaSidor.Contains(s)))
                return BadRequest(new { message = "Okänd sida i menyn." });
            if (sidor.Distinct().Count() != sidor.Count)
                return BadRequest(new { message = "Samma sida kan bara ligga en gång i menyn." });
        }

        var användare = await _db.Users.FindAsync(CurrentUserId);
        if (användare == null) return NotFound();

        användare.AdminBottenmeny = sidor == null ? null : string.Join(',', sidor);
        await _db.SaveChangesAsync();
        return Ok(new AdminBottenmenyDto(sidor));
    }

    private static List<string>? Tolka(string? sparad) =>
        sparad == null
            ? null
            : sparad.Split(',', StringSplitOptions.RemoveEmptyEntries).Where(KändaSidor.Contains).ToList();
}

public record AdminBottenmenyDto(List<string>? Sidor);
