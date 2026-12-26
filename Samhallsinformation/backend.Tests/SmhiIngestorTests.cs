namespace Samhallsinformation.Tests;

using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Samhallsinformation.Ingestors;
using Samhallsinformation.Models;
using Xunit;

public class SmhiIngestorTests
{
    private sealed class FastSvar(string json) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json"),
            });
    }

    // Områden och län från SMHI:s öppna API, 2026-12-26.
    [Theory]
    [InlineData("Skåne län", """[{"id":12,"sv":"Skåne län","en":"Skåne County"}]""", "Skåne län")]
    [InlineData("Stora delar av södra Norrland",
        """[{"id":22,"sv":"Västernorrlands län"},{"id":21,"sv":"Gävleborgs län"}]""",
        "Gävleborgs län,Västernorrlands län")]
    [InlineData("Södra Bottenhavet", """[{"id":44,"sv":"Södra Bottenhavet"}]""", null)]
    [InlineData("Utan län", "[]", null)]
    [InlineData("Utan fältet", "null", null)]
    public async Task FetchEvents_AffectedAreas_SavesTheCountiesAndKeepsTheAreaName(
        string område, string berörda, string? väntat)
    {
        var json = $$"""
            [{"id":3433,"warningAreas":[{"id":10943,"published":"2026-12-26T08:37:02.325Z",
              "areaName":{"sv":"{{område}}"},"warningLevel":{"code":"YELLOW"},
              "eventDescription":{"sv":"Plötslig ishalka"},"affectedAreas":{{berörda}}}]}]
            """;
        var ingestor = new SmhiApiIngestor(
            new HttpClient(new FastSvar(json)), NullLogger<SmhiApiIngestor>.Instance);

        var händelse = Assert.Single(await ingestor.FetchEventsAsync());

        Assert.Equal(väntat, händelse.Lan);
        Assert.Equal(område, händelse.Geography);
        Assert.False(händelse.IsNational);
    }

    [Theory]
    [InlineData("YELLOW", "\"2099-12-27T14:00:00.413Z\"", "2099-12-27T14:00:00.413Z")]
    [InlineData("MESSAGE", "\"2099-12-27T14:00:00Z\"", "2099-12-27T14:00:00Z")]
    [InlineData("MESSAGE", "null", null)] // vattenbrist, ligger ute i månader
    public async Task FetchEvents_ApproximateEnd_BecomesGallerTill(string nivå, string slut, string? väntat)
    {
        var händelse = await HämtaAsync(nivå, slut);

        Assert.Equal(väntat is null ? null : DateTimeOffset.Parse(väntat).UtcDateTime, händelse.GallerTill);
    }

    [Theory]
    [InlineData("null")]
    [InlineData("\"2026-01-01T14:00:00Z\"")] // tiden har passerat men SMHI har kvar varningen
    public async Task FetchEvents_WarningWithoutFutureEnd_IsValidUntilSmhiRemovesIt(string sluttid)
    {
        var slut = (await HämtaAsync("ORANGE", sluttid)).GallerTill;

        // Mer än ett dygn fram, och samma tid hela dagen så att raden inte skrivs om vid varje hämtning.
        Assert.True(slut > DateTime.UtcNow.AddHours(23));
        Assert.Equal(TimeSpan.Zero, slut!.Value.TimeOfDay);
    }

    private static async Task<CanonicalEvent> HämtaAsync(string nivå, string slut)
    {
        var json = $$"""
            [{"id":1,"warningAreas":[{"id":2,"published":"2026-12-26T08:37:02Z","approximateEnd":{{slut}},
              "areaName":{"sv":"Skåne län"},"warningLevel":{"code":"{{nivå}}"},
              "eventDescription":{"sv":"Vind"} }]}]
            """;
        var ingestor = new SmhiApiIngestor(
            new HttpClient(new FastSvar(json)), NullLogger<SmhiApiIngestor>.Instance);
        return Assert.Single(await ingestor.FetchEventsAsync());
    }
}
