namespace Samhallsinformation.Application.Events;

using Samhallsinformation.Models;

public static class AktuellaHandelser
{
    /// <summary>
    /// Det som är aktuellt just nu. Har källan sagt när händelsen slutar gälla avgör det,
    /// annars räknas allt som publicerats sedan <paramref name="från"/>. Samma regel som
    /// ärAktuell i frontend/src/lib/laget.ts.
    /// </summary>
    public static IQueryable<CanonicalEvent> Aktuella(
        this IQueryable<CanonicalEvent> query, DateTime från, DateTime nu) =>
        query.Where(e => (e.GallerTill == null && e.PublishedAt >= från) || e.GallerTill > nu);
}
