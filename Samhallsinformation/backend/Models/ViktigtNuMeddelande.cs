namespace Samhallsinformation.Models;

// Ett meddelande från en myndighet som fästs överst i flödet ("Viktigt nu").
// Skilt från MaintenanceBanner, som handlar om sajten själv (drift, nyheter).
// Texten är ett ordagrant citat från källan (beslut 2026-12-06): systemet
// tolkar inte och skapar inget eget innehåll. Rubriken skriver admin som
// etikett, och länken till originalet är obligatorisk.
public class ViktigtNuMeddelande
{
    public Guid Id { get; set; }

    // "Bra att veta" | "Viktigt" | "Kritisk": samma nivåer som flödet.
    // Kritisk visas som ett rött fält överst som besökare inte kan dölja.
    public string Niva { get; set; } = "Viktigt";

    public string Rubrik { get; set; } = "";
    public string Text { get; set; } = "";

    // Myndigheten som står för informationen, t.ex. "MSB" eller "Polisen".
    public string Kalla { get; set; } = "";

    // "Hela landet" eller ett län.
    public string Omrade { get; set; } = "Hela landet";

    // Länk till originalet hos källan (https). Krävs.
    public string Lank { get; set; } = "";

    public DateTime VisasFranUtc { get; set; }
    public DateTime VisasTillUtc { get; set; }

    // Satt när admin avslutar meddelandet i förtid ("Avsluta nu").
    public DateTime? AvslutadUtc { get; set; }

    public string SkapadAv { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

// Längdgränser, delade av databasen, valideringen och testerna.
public static class ViktigtNuGranser
{
    public const int RubrikMax = 120;
    public const int TextMax = 280;
    public const int KallaMax = 80;
    public const int LankMax = 500;

    public static readonly string[] Nivaer = ["Bra att veta", "Viktigt", "Kritisk"];
    public const string HelaLandet = "Hela landet";
}
