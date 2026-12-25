namespace Samhallsinformation.Models;

public class Source
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string ShortName { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = string.Empty;
    public string? Url { get; set; }
    public string? Category { get; set; }
    // Ett av de fasta ämnena i Amnen.Alla (menyn och flödet grupperar på det).
    // Null = inte valt i Källhantering; då gäller Amnen.Effektivt.
    public string? Amne { get; set; }
    // Flödets namn och exempeltext när en grupp (samma kortnamn) visas uppdelad i
    // flöden, t.ex. "Händelser" med "Inbrott, Stockholm". Fasta texter som admin
    // skriver i Källhantering (beslut 2026-12-09). Null = härleds, se Floden.
    public string? FlodeNamn { get; set; }
    public string? FlodeExempel { get; set; }
    public SourceType Type { get; set; }
    public bool IsActive { get; set; }
    public bool IsPublished { get; set; }
    public DateTime? LastFetchedAt { get; set; }
    public string? LastFetchError { get; set; }
}

// Flödesnamnet som visas när en grupp delas upp i flöden. Ett namn valt i
// Källhantering vinner. Annars resten av namnet efter kortnamnet ("Polisen
// Nyheter" → "Nyheter"), och för gruppens huvudflöde (namn = kortnamn) "Händelser".
public static class Floden
{
    public const int MaxNamn = 40;
    public const int MaxExempel = 120;
    public const string Huvudflode = "Händelser";

    public static string Namn(Source s)
    {
        if (!string.IsNullOrWhiteSpace(s.FlodeNamn)) return s.FlodeNamn;
        var prefix = s.ShortName + " ";
        if (s.Name.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) && s.Name.Length > prefix.Length)
            return s.Name[prefix.Length..];
        return Huvudflode;
    }
}

// De fasta ämnena som källor sorteras under (beslut 2026-12-05). Listan finns
// bara här; frontend hämtar den från GET /api/sources/amnen. (Mockläget i
// frontend/src/api/sources.ts har en kopia, MOCK_AMNEN: uppdatera den också.)
public static class Amnen
{
    // Skrivskyddad: listan styr både menyns ordning och valideringen.
    public static readonly IReadOnlyList<string> Alla = Array.AsReadOnly<string>(
    [
        "Polis och rätt",
        "Kris och beredskap",
        "Väder och natur",
        Trafik,
        "Hälsa och vård",
        "Livsmedel och produkter",
        "Kommun och region",
        "Myndighetsnyheter",
    ]);

    public const string Standard = "Myndighetsnyheter";
    public const string Trafik = "Trafik och resor";

    // Förval för källorna som fanns när ämnen infördes, så att inget behöver
    // ställas in för hand och ingen befintlig rad skrivs över. Ett ämne valt i
    // Källhantering vinner alltid.
    private static readonly Dictionary<string, string> Forval = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Polisen"] = "Polis och rätt",
        ["Krisinformation"] = "Kris och beredskap",
        ["SMHI"] = "Väder och natur",
        ["Trafikverket"] = Trafik,
        ["Folkhälsomyndigheten"] = "Hälsa och vård",
        ["Läkemedelsverket"] = "Hälsa och vård",
        ["Livsmedelsverket"] = "Livsmedel och produkter",
        ["Kemikalieinspektionen"] = "Livsmedel och produkter",
        // Kurerade listan i Källhantering skapar KEMI; bootstrappern döper om
        // den till Kemikalieinspektionen först vid nästa start.
        ["KEMI"] = "Livsmedel och produkter",
    };

    // Källor med samma kortnamn visas som en källa och delar ämne. Gruppens
    // ämne avgörs vid läsning: det först valda (lägst id) eller förvalet. Då
    // stämmer det även när en källa läggs till eller döps om utanför
    // Källhantering (t.ex. vid start).
    public static Dictionary<string, string> PerKortnamn(IEnumerable<Source> kallor) =>
        kallor.GroupBy(s => s.ShortName, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => GruppensAmne(g), StringComparer.Ordinal);

    public static string GruppensAmne(IEnumerable<Source> grupp)
    {
        var lista = grupp.OrderBy(s => s.Id).ToList();
        return Effektivt(lista.Select(s => s.Amne).FirstOrDefault(a => !string.IsNullOrWhiteSpace(a)),
            lista.Select(s => s.ShortName).FirstOrDefault());
    }

    public static string Effektivt(string? amne, string? kortnamn) =>
        !string.IsNullOrWhiteSpace(amne) ? amne
        : kortnamn != null && Forval.TryGetValue(kortnamn, out var forval) ? forval
        : Standard;
}
