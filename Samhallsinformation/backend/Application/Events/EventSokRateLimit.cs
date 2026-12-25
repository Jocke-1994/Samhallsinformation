namespace Samhallsinformation.Application.Events;

using System.Threading.RateLimiting;
using Samhallsinformation.Application.RateLimiting;

/// <summary>
/// Rate limit-policy för <c>GET /api/events</c>: 60 sökningar/minut per klient-IP. En sökning
/// läser igenom texten i händelserna och är därför dyrare än en vanlig hämtning av flödet,
/// som inte har något tak. Bara anrop med <c>sokord</c> räknas.
/// </summary>
public static class EventSokRateLimit
{
    public const string PolicyName = "events-sokord";
    public const int PermitLimit = 60;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    public static RateLimitPartition<string> GetPartition(HttpContext httpContext) =>
        string.IsNullOrWhiteSpace(httpContext.Request.Query["sokord"])
            ? RateLimitPartition.GetNoLimiter("utan-sokord")
            : RateLimitPartition.GetFixedWindowLimiter(
                partitionKey: ClientIpPartition.KeyFor(httpContext.Connection.RemoteIpAddress),
                factory: _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = PermitLimit,
                    Window = Window,
                    QueueLimit = 0,
                });
}
