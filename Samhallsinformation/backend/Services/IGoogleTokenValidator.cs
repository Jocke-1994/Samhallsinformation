namespace Samhallsinformation.Services;

// EmailVerified = Googles email_verified-claim. Utan den bevisar tokenet inte att adressen tillhör inloggaren.
public record GooglePayload(string Email, string Name, bool EmailVerified);

public interface IGoogleTokenValidator
{
    // Returnerar null om token är ogiltig/utgången/fel audience. Kastar bara
    // GoogleUnavailableException, när Googles nycklar inte går att hämta.
    Task<GooglePayload?> ValidateAsync(string idToken);
}

public class GoogleUnavailableException(Exception inner) : Exception("Googles nycklar kunde inte hämtas", inner);
