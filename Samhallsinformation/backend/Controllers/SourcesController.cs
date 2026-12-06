namespace Samhallsinformation.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Application.Events;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Application.Sources;
using Samhallsinformation.Data;
using Samhallsinformation.Ingestors;
using Samhallsinformation.Models;
using Samhallsinformation.Services;

[ApiController]
[Route("api/[controller]")]
public class SourcesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IEnumerable<IIngestor> _dedicatedIngestors;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IAktivitetsloggService _aktivitetslogg;
    private readonly ILogger<SourcesController>? _logger;

    public SourcesController(AppDbContext db, IEnumerable<IIngestor> dedicatedIngestors, IHttpClientFactory httpClientFactory, IAktivitetsloggService aktivitetslogg, ILogger<SourcesController>? logger = null)
    {
        _db = db;
        _dedicatedIngestors = dedicatedIngestors;
        _httpClientFactory = httpClientFactory;
        _aktivitetslogg = aktivitetslogg;
        _logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> GetSources()
    {
        // Publik DTO — bara det frontend läser (sidomeny, Mina källor, onboarding).
        // Aldrig LastFetchError/LastFetchedAt/Url/BaseUrl/Type/IsPublished utåt;
        // de finns kvar i /api/admin/sources.
        // Alla källor läses för ämnet: en opublicerad källa i samma grupp kan
        // vara den som bär gruppens valda ämne.
        var alla = await _db.Sources.AsNoTracking().ToListAsync();
        var amnen = Amnen.PerKortnamn(alla);
        return Ok(alla
            .Where(s => s.IsPublished)
            .Select(s => new PublicSourceDto(s.Id, s.Name, s.ShortName, s.IsActive, amnen[s.ShortName])));
    }

    // De fasta ämnena i menyns ordning. Listan finns bara här; frontend hämtar
    // den i stället för att ha en egen kopia som kan glida isär.
    [HttpGet("amnen")]
    public IActionResult GetAmnen() => Ok(Amnen.Alla);

    [HttpGet("/api/admin/sources")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> GetAdminSources()
    {
        var sources = await _db.Sources.ToListAsync();
        var gruppAmnen = Amnen.PerKortnamn(sources);

        var counts = await _db.Events
            .GroupBy(e => e.SourceId)
            .Select(g => new { SourceId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.SourceId, x => x.Count);

        var result = sources.Select(s => new
        {
            s.Id,
            s.Name,
            s.ShortName,
            s.BaseUrl,
            s.Url,
            s.Category,
            // Valt ämne (null = inget valt) och det som faktiskt visas.
            s.Amne,
            EffektivtAmne = gruppAmnen[s.ShortName],
            s.Type,
            s.IsActive,
            s.IsPublished,
            s.LastFetchedAt,
            s.LastFetchError,
            EventCount = counts.TryGetValue(s.Id, out var c) ? c : 0,
        });

        return Ok(result);
    }

    [HttpPost("/api/admin/sources")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> CreateSource([FromBody] CreateSourceRequest req)
    {
        if (!ArGiltigtAmne(req.Amne)) return BadRequest(OgiltigtAmne);

        // Källor med samma kortnamn visas som en källa i menyn och delar ämne.
        // Utan valt ämne ärver den nya källan gruppens; med valt ämne följer
        // gruppen med.
        var grupp = await _db.Sources.Where(s => s.ShortName == req.ShortName).ToListAsync();
        var andradeSyskon = req.Amne == null || grupp.Count == 0
            ? [] : SattAmne(grupp, req.Amne, Amnen.GruppensAmne(grupp));
        var source = new Source
        {
            Name = req.Name,
            ShortName = req.ShortName,
            BaseUrl = req.BaseUrl,
            Url = req.Url,
            Category = req.Category,
            // Utan valt ämne gäller gruppens (avgörs vid läsning, se Amnen.PerKortnamn).
            Amne = req.Amne,
            Type = req.Type,
            IsActive = false,
            IsPublished = false,
        };

        _db.Sources.Add(source);
        await _db.SaveChangesAsync();
        await _aktivitetslogg.LogAsync(
            AktörTyper.Admin, LoggTyper.Konfiguration,
            $"Källa skapad — {source.Name}",
            $"{source.ShortName}, typ {source.Type}, ämne {Amnen.GruppensAmne(grupp.Append(source))}"
                + (andradeSyskon.Count > 0 ? $" (även {string.Join(", ", andradeSyskon)})" : ""));
        return Ok(source);
    }

    [HttpPatch("/api/admin/sources/{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateSource(int id, [FromBody] UpdateSourceRequest req)
    {
        var source = await _db.Sources.FindAsync(id);
        if (source == null) return NotFound();
        if (!ArGiltigtAmne(req.Amne)) return BadRequest(OgiltigtAmne);

        // Ämnet som visas innan något ändras: förvalet beror på kortnamnet,
        // som kan bytas i samma anrop.
        var gruppFore = await _db.Sources.Where(s => s.ShortName == source.ShortName).ToListAsync();
        var amneFore = Amnen.GruppensAmne(gruppFore);

        var ändringar = new List<string>();
        if (req.Name != null && req.Name != source.Name) { ändringar.Add($"Namn: {source.Name} → {req.Name}"); source.Name = req.Name; }
        if (req.ShortName != null && req.ShortName != source.ShortName)
        {
            ändringar.Add($"Kortnamn: {source.ShortName} → {req.ShortName}");
            var nyGrupp = await _db.Sources
                .Where(s => s.ShortName == req.ShortName && s.Id != source.Id)
                .ToListAsync();
            // Går källan in i en befintlig grupp tar den gruppens ämne. Annars
            // låses ämnet som visades, så att förvalet inte tyst byter det.
            source.Amne = nyGrupp.Count > 0 ? Amnen.GruppensAmne(nyGrupp) : amneFore;
            source.ShortName = req.ShortName;
            var amneEfter = source.Amne;
            if (req.Amne == null && amneEfter != amneFore)
                ändringar.Add($"Ämne: {amneFore} → {amneEfter} (samma som övriga {req.ShortName})");
        }
        if (req.Url != null && req.Url != source.Url) { ändringar.Add($"URL: {source.Url} → {req.Url}"); source.Url = req.Url; }
        if (req.Category != null && req.Category != source.Category) { ändringar.Add($"Kategori: {source.Category} → {req.Category}"); source.Category = req.Category; }
        if (req.Amne != null)
        {
            // Källor med samma kortnamn (t.ex. Polisen och Polisen Efterlysningar)
            // visas som en källa i menyn och ska alltid ha samma ämne. Ett valt
            // ämne sparas även när det är samma som förvalet, så att det står kvar.
            var syskon = await _db.Sources
                .Where(s => s.ShortName == source.ShortName && s.Id != source.Id)
                .ToListAsync();
            source.Amne = req.Amne;
            var andrade = SattAmne(syskon, req.Amne, amneFore);
            if (req.Amne != amneFore || andrade.Count > 0)
                ändringar.Add($"Ämne: {amneFore} → {req.Amne}"
                    + (andrade.Count > 0 ? $" (även {string.Join(", ", andrade)})" : ""));
        }
        if (req.IsActive.HasValue && req.IsActive.Value != source.IsActive) { ändringar.Add($"Aktiv: {source.IsActive} → {req.IsActive.Value}"); source.IsActive = req.IsActive.Value; }
        if (req.IsPublished.HasValue && req.IsPublished.Value != source.IsPublished) { ändringar.Add($"Publicerad: {source.IsPublished} → {req.IsPublished.Value}"); source.IsPublished = req.IsPublished.Value; }

        await _db.SaveChangesAsync();
        if (ändringar.Count > 0)
            await _aktivitetslogg.LogAsync(
                AktörTyper.Admin, LoggTyper.Konfiguration,
                $"Källa redigerad — {source.Name}", string.Join(", ", ändringar));
        return Ok(source);
    }

    // Sätter ämnet på gruppens källor. Ger deras namn om gruppens visade ämne
    // ändras (då ändras det för alla), annars en tom lista.
    private static List<string> SattAmne(IReadOnlyCollection<Source> kallor, string amne, string visatFore)
    {
        foreach (var k in kallor) k.Amne = amne;
        return visatFore == amne ? [] : kallor.Select(k => k.Name).ToList();
    }

    private const string OgiltigtAmne = "Ämnet måste vara ett av de fasta ämnena.";

    // Null = ändra inte (PATCH) / inget valt ännu (skapa).
    private static bool ArGiltigtAmne(string? amne) => amne == null || Amnen.Alla.Contains(amne);

    // Kör om källans ingestor och skriver över redan sparade händelser (matchar ExternalId)
    // med nyss hämtad data — för att se ingestor-ändringar (t.ex. formatfixar) slå igenom
    // på data som redan ligger i databasen, utan att vänta på att nya händelser dyker upp.
    [HttpPost("/api/admin/sources/{id}/resync")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> ResyncSource(int id)
    {
        var source = await _db.Sources.FindAsync(id);
        if (source == null) return NotFound();

        // En pausad (IsActive=false) källa ska inte hämtas — varken av bakgrundscykeln eller
        // manuellt. Vi rör varken LastFetchError eller aktivitetsloggen: det är inget fel.
        // IsPublished påverkas inte (sandlådekällor ska gå att köra om).
        if (!IngestorBackgroundService.ShouldIngest(source))
            return BadRequest(new { error = "Källan är inaktiv (IsActive=false) och hämtas inte. Aktivera källan först." });

        var ingestor = _dedicatedIngestors.FirstOrDefault(i => i.Source.Id == id);
        if (ingestor == null)
        {
            if (source.Type != SourceType.RSS || string.IsNullOrWhiteSpace(source.Url))
                return BadRequest(new { error = "Källan har ingen dedikerad ingestor och stöds inte av generisk RSS-resync" });

            ingestor = new GenericRssIngestor(_httpClientFactory.CreateClient(), source);
        }

        try
        {
            var (inserted, updated, _) = await EventSync.SyncAsync(_db, ingestor, overwriteExisting: true, logger: _logger);
            source.LastFetchedAt = DateTime.UtcNow;
            source.LastFetchError = null;
            await _db.SaveChangesAsync();
            await _aktivitetslogg.LogAsync(
                AktörTyper.Admin, LoggTyper.Konfiguration,
                $"Källa omsynkad — {source.Name}", $"{inserted} nya, {updated} uppdaterade");
            return Ok(new { inserted, updated });
        }
        catch (DbUpdateException ex) when (EventsUniqueIndex.IsEventDuplicateViolation(ex))
        {
            // Unikt index på Events(SourceId, ExternalId) (V3-2): bakgrundsingesten hann spara samma händelse.
            // Inget källfel — ingenting sparades (SaveChanges rullades tillbaka), inget LastFetchError.
            _db.ChangeTracker.Clear();
            _logger?.LogWarning("Resync av {SourceId}: samtidig körning hann spara samma händelse(r) (unikt index på Events)", id);
            return Conflict(new { error = "En samtidig körning hann spara samma händelser. Försök igen om en stund." });
        }
        catch (Exception ex)
        {
            source.LastFetchError = ex.Message.Length > 500 ? ex.Message[..500] : ex.Message;
            await _db.SaveChangesAsync();
            await _aktivitetslogg.LogAsync(
                AktörTyper.Admin, LoggTyper.Konfiguration,
                $"Källa omsynk misslyckades — {source.Name}", ex.Message);
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpDelete("/api/admin/sources/{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> DeleteSource(int id)
    {
        var source = await _db.Sources.FindAsync(id);
        if (source == null) return NotFound();

        // Seedade/dedikerade källor återskapas av Program.cs vid varje start — radering vore inte varaktig
        // (och den återskapade dedikerade källan blir IsPublished=true med alla gamla händelser synliga).
        if (SeededSources.IsSeeded(source, _dedicatedIngestors))
            return BadRequest(new { error = "Dedikerade källor kan inaktiveras men inte raderas — sätt dem som inaktiva i stället." });

        var namn = source.Name;
        var r = await SourceDeletion.DeleteAsync(_db, id);
        await _aktivitetslogg.LogAsync(
            AktörTyper.Admin, LoggTyper.Konfiguration,
            $"Källa borttagen — {namn}",
            $"Id {id}. Borttaget: {r.Events} händelser, {r.Subscriptions} prenumerationer, " +
            $"{r.SavedEvents} sparade händelser, {r.ShareLogs} delningsloggar, {r.RunLogs} körloggar");
        return NoContent();
    }
}

// IsActive behålls: Sidebar och useUnreadSourceIds filtrerar på s.isActive.
// Amne är alltid ifyllt i svaret (Amnen.Effektivt: valt ämne, förval eller standard).
public record PublicSourceDto(int Id, string Name, string ShortName, bool IsActive, string? Amne);

public record CreateSourceRequest(
    string Name,
    string ShortName,
    string BaseUrl,
    string? Url,
    string? Category,
    SourceType Type,
    string? Amne = null
);

public record UpdateSourceRequest(
    string? Name,
    string? ShortName,
    string? Url,
    string? Category,
    bool? IsActive,
    bool? IsPublished,
    string? Amne = null
);
