namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class StationInfoTests
{
    /// <summary>MP3 frames with 128 kbps, 44.1 kHz, stereo.</summary>
    private static byte[] Mp3(int frames)
    {
        var sound = new byte[frames * 417];
        for (var i = 0; i < frames; i++) new byte[] { 0xFF, 0xFB, 0x90, 0x00 }.CopyTo(sound, i * 417);
        return sound;
    }

    private static byte[] Title(string text)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        var block = new byte[1 + ((bytes.Length + 15) / 16 * 16)];
        block[0] = (byte)((block.Length - 1) / 16);
        bytes.CopyTo(block, 1);
        return block;
    }

    [Theory]
    [InlineData(1)]
    [InlineData(7)]
    [InlineData(1000)]
    public void SongTitleFilter_TakesTitlesOutOfTheSound(int pieceLength)
    {
        var sound = Mp3(3);
        byte[] stream = [.. sound[..400], .. Title("StreamTitle='Guns N' Roses - Don't Cry';"), .. sound[400..800], 0, .. sound[800..1200], .. Title("StreamTitle='Björk - Jóga';"), .. sound[1200..]];
        var titles = new List<string?>();
        var filter = new StreamProxyService.SongTitleFilter(400, titles.Add);
        var result = new List<byte>();

        foreach (var piece in stream.Chunk(pieceLength))
        {
            ReadOnlyMemory<byte> data = piece;
            while (filter.TakeSound(ref data) is { Length: > 0 } part) result.AddRange(part.ToArray());
        }

        Assert.Equal(sound, result);
        Assert.Equal(["Guns N' Roses - Don't Cry", "Björk - Jóga"], titles);
    }

    [Fact]
    public void WithSoundFormat_ReadsMp3AndAac()
    {
        var mp3 = StreamProxyService.WithSoundFormat(StreamProxyService.IcyMetadataResult.None, [1, 2, 0xFF, 0xFB, 3, .. Mp3(5)]);
        Assert.Equal(("MP3", 128, 44100, 2), (mp3.Codec, mp3.BitrateKbps, mp3.SampleRateHz, mp3.Channels));

        var aac = new byte[341 * 5]; // 341 bytes for 1024 samples at 48 kHz are 128 kbps
        for (var i = 0; i < 5; i++) new byte[] { 0xFF, 0xF1, 0x4C, 0x80, 341 >> 3, (341 & 7) << 5, 0xFC }.CopyTo(aac, i * 341);
        var info = StreamProxyService.WithSoundFormat(StreamProxyService.IcyMetadataResult.None, aac);
        Assert.Equal(("AAC", 128, 48000, 2), (info.Codec, info.BitrateKbps, info.SampleRateHz, info.Channels));

        Assert.Same(StreamProxyService.IcyMetadataResult.None, StreamProxyService.WithSoundFormat(StreamProxyService.IcyMetadataResult.None, new byte[4000]));

        // The same MP3 as the second track of a transport stream
        var packets = Mp3(5).Chunk(184).SelectMany((part, i) => new byte[][] { [0x47, 0x01, 0x00, 0x10, .. new byte[184]], [0x47, 0x01, 0x01, 0x10, .. part, .. new byte[184 - part.Length]] }).SelectMany(p => p).ToArray();
        var ts = StreamProxyService.WithSoundFormat(StreamProxyService.IcyMetadataResult.None, packets);
        Assert.Equal(("MP3", 128, 44100, 2), (ts.Codec, ts.BitrateKbps, ts.SampleRateHz, ts.Channels));
    }

    [Fact]
    public void WithFfmpegLine_ReadsStationSongAndFormat()
    {
        string[] lines =
        [
            "[info] Input #0, mp3, from 'http://tv.invalid/live/user/pass/2.ts':",
            "[info]     icy-name        : Café Plain FM",
            "[info]     icy-genre       : Pop, Rock",
            "[info]     icy-br          : 192",
            "[info]     StreamTitle     : First Song",
            "[info]   Stream #0:0: Audio: mp3 (mp3float), 44100 Hz, stereo, fltp, 128 kb/s",
            "[http @ 0x7f9d] [verbose] Metadata update for StreamTitle: Björk - Don't Stop",
            "[http @ 0x7f9d] [verbose] Metadata update for StreamUrl: ",
        ];
        var info = lines.Aggregate(StreamProxyService.IcyMetadataResult.None, StreamProxyService.WithFfmpegLine);
        Assert.Equal(new("Björk - Don't Stop", "Café Plain FM", "Pop, Rock", 192, "MP3", null, 44100, 2), info);

        var tv = StreamProxyService.WithFfmpegLine(StreamProxyService.IcyMetadataResult.None, "[info]   Stream #0:1[0x101](eng): Audio: ac3 ([129][0][0][0] / 0x0081), 48000 Hz, 5.1(side), fltp, 384 kb/s");
        Assert.Equal(("AC-3", 48000, 6, 384), (tv.Codec, tv.SampleRateHz, tv.Channels, tv.BitrateKbps));
    }

    [Fact]
    public async Task ProxyAsync_KnowsTheSongWhileTheStationPlays()
    {
        var sound = Mp3(40);
        StreamProxyService? proxy = null;
        StreamProxyService.IcyMetadataResult? whilePlaying = null;
        string? asked = null;
        proxy = new StreamProxyService(new StationFactory(request =>
        {
            asked = request.Headers.TryGetValues("Icy-MetaData", out var values) ? values.First() : null;
            var response = new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent([.. sound[..9000], .. Title("StreamTitle='A - B';"), .. sound[9000..]]), RequestMessage = request };
            response.Content.Headers.ContentType = new("audio/mpeg");
            response.Headers.TryAddWithoutValidation("icy-name", "Club Radio");
            response.Headers.TryAddWithoutValidation("icy-metaint", "9000");
            return response;
        }));
        var context = new DefaultHttpContext();
        using var output = new WatchedStream(() => whilePlaying = proxy.GetPlayingStationInfo("station") ?? whilePlaying);
        context.Response.Body = output;

        await proxy.ProxyAsync(context, "http://tv.invalid/live/user/pass/2.ts", stationKey: "station");

        Assert.Equal("1", asked);
        Assert.Equal(sound, output.ToArray());
        Assert.Null(context.Response.ContentLength);
        Assert.Equal(new("A - B", "Club Radio", null, 128, "MP3", null, 44100, 2), whilePlaying);
        Assert.Null(proxy.GetPlayingStationInfo("station"));
    }

    private sealed class WatchedStream(Action onWrite) : MemoryStream
    {
        public override ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default)
        {
            onWrite();
            return base.WriteAsync(buffer, cancellationToken);
        }
    }

    private sealed class StationFactory(Func<HttpRequestMessage, HttpResponseMessage> answer) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new Handler(answer));

        private sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
                Task.FromResult(answer(request));
        }
    }
}
