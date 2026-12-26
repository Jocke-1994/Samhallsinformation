namespace Samhallsinformation.Models;

public class CanonicalEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public int SourceId { get; set; }
    public string ExternalId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTime PublishedAt { get; set; }
    public string Url { get; set; } = string.Empty;

    // Sparar originaldata för att uppfylla punkt 6 i din beskrivning
    public string RawData { get; set; } = string.Empty;
    public string? Geography { get; set; }

    // Länen händelsen gäller, kommaseparerade ("Gävleborgs län,Västernorrlands län"), när
    // källan själv anger dem vid sidan av platsnamnet. I dag bara SMHI. null = läs Geography.
    public string? Lan { get; set; }

    // När händelsen slutar gälla, om källan säger det. I dag bara SMHI:s varningar.
    // null = räkna från PublishedAt (se AktuellaHandelser).
    public DateTime? GallerTill { get; set; }
    public string? EventType { get; set; } // Källans egen händelsekategori, t.ex. Polisens "Misshandel"/"Trafikbrott" — underlag för framtida användarstyrd filtrering (FAS 4)
    public string Severity { get; set; } = "Bra att veta"; // Punkt 7 fallback
    public bool IsNational { get; set; }
    public DateTime IngestedAt { get; set; } = DateTime.UtcNow;

    // V4-1b (E3#10): satt när en redan sparad rad uppdateras för att källan (t.ex.
    // Trafikverket/SMHI) ändrat innehållet för samma ExternalId. Aldrig satt vid
    // insert — null betyder "aldrig ändrad sedan den sparades".
    public DateTime? UpdatedAt { get; set; }
}