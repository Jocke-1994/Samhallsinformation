namespace Samhallsinformation.Application.Auth;

using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Samhallsinformation.Application.RateLimiting;

/// <summary>
/// Rate limit-policyer för <c>/api/auth/*</c>. <see cref="Anonymous"/> sitter på hela AuthController,
/// så en ny endpoint får det strängaste taket om den inte uttryckligen väljer ett annat.
///
/// Uppdelningen finns för att många kan dela IP (mobilnät, skola, kontor): vanliga anrop från
/// inloggade ska inte förbruka samma fem försök som inloggningen. Policyerna per användare kräver
/// att UseRateLimiter ligger EFTER UseAuthentication i Program.cs, annars är användaren okänd.
/// </summary>
public static class AuthRateLimits
{
    /// <summary>Inloggning, registrering och engångslänkar: 5/min per IP.</summary>
    public const string Anonymous = "auth";

    /// <summary>Förnyelse och utloggning: 60/min per IP. Kräver en slumpad token som inte går att gissa,
    /// och en utloggning som nekas lämnar sessionen öppen på servern.</summary>
    public const string Session = "auth-session";

    /// <summary>Läsa och ändra det egna kontot: 60/min per användare.</summary>
    public const string Account = "auth-account";

    /// <summary>Inloggade anrop som prövar lösenordet, skickar mejl eller är tunga: 5/min per användare.</summary>
    public const string SensitiveAccount = "auth-sensitive";

    public const int StrictPermitLimit = 5;
    public const int NormalPermitLimit = 60;
    public const int SensitivePerIpPermitLimit = 20;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    public static RateLimitPartition<string> AnonymousPartition(HttpContext ctx) => Fixed(IpKey(ctx), StrictPermitLimit);
    public static RateLimitPartition<string> SessionPartition(HttpContext ctx) => Fixed(IpKey(ctx), NormalPermitLimit);
    public static RateLimitPartition<string> AccountPartition(HttpContext ctx) => Fixed(UserKey(ctx), NormalPermitLimit);
    public static RateLimitPartition<string> SensitiveAccountPartition(HttpContext ctx) => Fixed(UserKey(ctx), StrictPermitLimit);

    /// <summary>Extra tak för <see cref="SensitiveAccount"/>: 20/min per IP, utöver taket per användare. Annars
    /// kan en avsändare med många konton skicka mejl till främmande adresser via e-postbytet. Används som
    /// GlobalLimiter, som körs tillsammans med endpointens egen policy; övriga anrop berörs inte.</summary>
    public static RateLimitPartition<string> SensitivePerIpPartition(HttpContext ctx) =>
        ctx.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName == SensitiveAccount
            ? Fixed(IpKey(ctx), SensitivePerIpPermitLimit)
            : RateLimitPartition.GetNoLimiter("");

    private static string IpKey(HttpContext ctx) => ClientIpPartition.KeyFor(ctx.Connection.RemoteIpAddress);

    // Utan inloggad användare (anropet får ändå 401 av [Authorize]) räknas IP-adressen.
    private static string UserKey(HttpContext ctx) =>
        ctx.User.FindFirstValue(ClaimTypes.NameIdentifier) is { Length: > 0 } id ? "user:" + id : IpKey(ctx);

    private static RateLimitPartition<string> Fixed(string key, int permitLimit) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permitLimit,
            Window = Window,
            QueueLimit = 0,
        });
}
