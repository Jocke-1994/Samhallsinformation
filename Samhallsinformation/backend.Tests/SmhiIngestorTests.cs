namespace Samhallsinformation.Tests;

using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Samhallsinformation.Ingestors;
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
}
