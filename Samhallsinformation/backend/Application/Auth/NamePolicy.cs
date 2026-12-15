namespace Samhallsinformation.Application.Auth;

/// <summary>Övre gräns för namn och visningsnamn. Frontendens <c>maxLength</c> ska följa <see cref="MaxLength"/>.</summary>
public static class NamePolicy
{
    public const int MaxLength = 100;

    public static string? Validate(string? name) =>
        name?.Trim().Length > MaxLength ? $"Namnet får vara högst {MaxLength} tecken" : null;

    // Namn från Google kan användaren inte rätta i formuläret, så de kortas i stället för att nekas.
    public static string Shorten(string name)
    {
        name = name.Trim();
        if (name.Length <= MaxLength) return name;
        var length = char.IsHighSurrogate(name[MaxLength - 1]) ? MaxLength - 1 : MaxLength; // dela inte en emoji
        return name[..length];
    }
}
