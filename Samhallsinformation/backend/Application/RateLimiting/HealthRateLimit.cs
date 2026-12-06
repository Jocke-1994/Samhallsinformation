namespace Samhallsinformation.Application.RateLimiting;

using System.Threading.RateLimiting;

/// <summary>
/// Rate limit-policy för <c>GET /api/health</c>: 60 anrop/minut per klient-IP. Endpointen är
/// anonym och varje anrop gör en liten databasfråga (med en anslutning ur poolen), så utan
/// tak kan vem som helst konkurrera med ingestorn och riktiga besökare om anslutningarna. Kontrollen efter deploy
/// frågar högst var 10:e sekund. Partitionen är per IP (IPv6 normaliserat till /64 via
/// <see cref="ClientIpPartition"/>).
/// </summary>
public static class HealthRateLimit
{
    public const string PolicyName = "health";
    public const int PermitLimit = 60;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    public static RateLimitPartition<string> GetPartition(HttpContext httpContext) =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: ClientIpPartition.KeyFor(httpContext.Connection.RemoteIpAddress),
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = PermitLimit,
                Window = Window,
                QueueLimit = 0,
            });
}
