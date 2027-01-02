namespace Jellyfin.Plugin.JellyLive.Services;

/// <summary>
/// What a radio station says about itself and the song that is on, read from the stream that is already playing.
/// Asking the provider separately would open a second connection, and many accounts allow only one.
/// </summary>
public sealed partial class StreamProxyService
{
    private const string IcyRequestHeader = "Icy-MetaData";
    private const int MaxTitleDistance = 128 * 1024;
    private const int FirstSampleBytes = 8 * 1024;
    private const int MaxSampleBytes = 512 * 1024;
    private static readonly TimeSpan StationPieceTtl = TimeSpan.FromMinutes(1);

    private readonly ConcurrentDictionary<string, PlayingStation> _playingStations = new(StringComparer.Ordinal);

    private sealed class PlayingStation
    {
        public IcyMetadataResult Info { get; set; } = IcyMetadataResult.None;

        /// <summary>A station that comes in pieces (HLS) is known until no new piece is asked for.</summary>
        public DateTimeOffset Until { get; set; } = DateTimeOffset.MaxValue;
    }

    /// <summary>What is known about the station that plays under this key, or null when none does.</summary>
    public IcyMetadataResult? GetPlayingStationInfo(string stationKey) =>
        _playingStations.TryGetValue(stationKey, out var station) && station.Until > DateTimeOffset.UtcNow ? station.Info : null;

    private PlayingStation StartStation(string stationKey, IcyMetadataResult info) =>
        _playingStations[stationKey] = new PlayingStation { Info = info };

    private PlayingStation ContinueStation(string stationKey)
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var old in _playingStations.Where(s => s.Value.Until <= now)) _playingStations.TryRemove(old);
        var station = _playingStations.GetOrAdd(stationKey, _ => new PlayingStation());
        station.Until = now + StationPieceTtl;
        return station;
    }

    private void EndStation(string stationKey, PlayingStation station) =>
        _playingStations.TryRemove(KeyValuePair.Create(stationKey, station));

    private static (IcyMetadataResult Info, int TitleDistance) ReadStationHeaders(HttpResponseMessage response)
    {
        string? Header(string name) =>
            response.Headers.NonValidated.TryGetValues($"icy-{name}", out var values) ? FixEncoding(values.First()).Trim() : null;
        int? Number(string name) =>
            int.TryParse(Header(name)?.Split(',')[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var number) && number > 0 ? number : null;

        var mediaType = response.Content.Headers.ContentType?.MediaType?.ToLowerInvariant() ?? string.Empty;
        var codec = mediaType switch
        {
            _ when mediaType.Contains("aac", StringComparison.Ordinal) || mediaType.Contains("mp4", StringComparison.Ordinal) => "AAC",
            _ when mediaType.Contains("audio/mpeg", StringComparison.Ordinal) || mediaType.Contains("mp3", StringComparison.Ordinal) => "MP3", // not a playlist (mpegurl)
            _ when mediaType.Contains("ogg", StringComparison.Ordinal) || mediaType.Contains("vorbis", StringComparison.Ordinal) => "OGG",
            _ when mediaType.Contains("opus", StringComparison.Ordinal) => "OPUS",
            _ when mediaType.Contains("flac", StringComparison.Ordinal) => "FLAC",
            _ => null
        };
        var distance = Number("metaint") is { } value and <= MaxTitleDistance ? value : 0;
        return (new IcyMetadataResult(null, CleanStationName(Header("name")), CleanStationName(Header("genre")), Number("br"), codec, Header("url")), distance);
    }

    /// <summary>Passes a station on and takes the song titles out of it, which a browser would play as noise.</summary>
    private async Task CopyStationAsync(byte[] firstBytes, Stream source, Stream target, int titleDistance, PlayingStation station, CancellationToken cancellationToken)
    {
        var titles = new SongTitleFilter(titleDistance, title => station.Info = station.Info with { LiveInfo = title });
        using var sample = new MemoryStream();
        var nextSample = FirstSampleBytes;

        async Task PassOnAsync(ReadOnlyMemory<byte> data)
        {
            while (titles.TakeSound(ref data) is { Length: > 0 } sound)
            {
                if (station.Info.SampleRateHz is null && sample.Length < MaxSampleBytes)
                {
                    sample.Write(sound.Span);
                    if (sample.Length >= nextSample)
                    {
                        station.Info = WithSoundFormat(station.Info, sample.ToArray());
                        nextSample *= 2;
                    }
                }
                await target.WriteAsync(sound, cancellationToken).ConfigureAwait(false);
            }
        }

        await PassOnAsync(firstBytes).ConfigureAwait(false);
        var buffer = new byte[16 * 1024];
        int count;
        while ((count = await source.ReadAsync(buffer, cancellationToken).ConfigureAwait(false)) > 0)
        {
            await PassOnAsync(buffer.AsMemory(0, count)).ConfigureAwait(false);
        }
        if (station.Info.SampleRateHz is null) station.Info = WithSoundFormat(station.Info, sample.ToArray()); // a short piece
    }

    /// <summary>
    /// After every <paramref name="distance"/> bytes of sound comes one byte with the length of the title (in steps of 16),
    /// then the title. Without a distance everything is sound.
    /// </summary>
    public sealed class SongTitleFilter(int distance, Action<string?> onTitle)
    {
        private int _soundCount;
        private byte[]? _title;
        private int _titleCount;

        /// <summary>The next piece of sound; empty when <paramref name="data"/> has been used up.</summary>
        public ReadOnlyMemory<byte> TakeSound(ref ReadOnlyMemory<byte> data)
        {
            while (!data.IsEmpty)
            {
                if (distance <= 0 || _soundCount < distance)
                {
                    var length = distance <= 0 ? data.Length : Math.Min(distance - _soundCount, data.Length);
                    var sound = data[..length];
                    data = data[length..];
                    if (distance > 0) _soundCount += length;
                    return sound;
                }

                if (_title is null)
                {
                    _title = new byte[data.Span[0] * 16];
                    _titleCount = 0;
                    data = data[1..];
                }
                var part = Math.Min(_title.Length - _titleCount, data.Length);
                data.Span[..part].CopyTo(_title.AsSpan(_titleCount));
                _titleCount += part;
                data = data[part..];
                if (_titleCount < _title.Length) break;

                // No title means that the last one still counts
                if (_title.Length > 0) onTitle(ReadSongTitle(_title));
                _title = null;
                _soundCount = 0;
            }
            return ReadOnlyMemory<byte>.Empty;
        }
    }

    private static string? ReadSongTitle(byte[] block) =>
        CleanStationText(IcyStreamTitleRegex().Match(FixEncoding(Encoding.Latin1.GetString(block))).Groups[1].Value);

    private static readonly UTF8Encoding StrictUtf8 = new(false, throwOnInvalidBytes: true);

    /// <summary>Text arrives as Latin-1, but most stations send UTF-8.</summary>
    private static string FixEncoding(string latin1)
    {
        try { return StrictUtf8.GetString(Encoding.Latin1.GetBytes(latin1)); }
        catch (DecoderFallbackException) { return latin1; }
    }

    private static string? CleanStationText(string? text)
    {
        var clean = string.Concat((text ?? string.Empty).Where(c => !char.IsControl(c))).Trim();
        return StationPlaceholders.Contains(clean) ? null : clean;
    }

    private static readonly HashSet<string> StationPlaceholders = new(StringComparer.OrdinalIgnoreCase) { "", "-", "—", "n/a", "none", "null", "unknown", "undefined" };

    /// <summary>Some stations send the name of their encoder instead of their own.</summary>
    private static string? CleanStationName(string? text)
    {
        var clean = CleanStationText(CleanStationText(text)?.Trim('"', '\''));
        return clean is null || EncoderNameRegex().IsMatch(clean) ? null : clean;
    }

    [GeneratedRegex(@"transcoder|encoder|liquidsoap|stream_?id|__v\d+|\d{4}-\d{2}-\d{2}[_T ]\d{2}:\d{2}", RegexOptions.IgnoreCase)]
    private static partial Regex EncoderNameRegex();

    private static readonly int[] Mpeg1Bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
    private static readonly int[] Mpeg2Bitrates = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    private static readonly int[] Mpeg1Layer2Bitrates = [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384];
    private static readonly int[] Mpeg1SampleRates = [44100, 48000, 32000];
    private static readonly int[] AacSampleRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];

    /// <summary>Adds what the sound itself shows. Many providers send no headers about it.</summary>
    public static IcyMetadataResult WithSoundFormat(IcyMetadataResult info, ReadOnlySpan<byte> sound)
    {
        foreach (var track in ReadTransportStream(sound))
        {
            if (WithFrameFormat(info, track) is { SampleRateHz: not null } found) return found;
            if (WithFrameFormat(info, track) is { Codec: "AAC", Channels: not null } compact) return compact;
        }
        return WithFrameFormat(info, sound);
    }

    private const int PacketBytes = 188;

    /// <summary>The content of an MPEG transport stream, one entry per track; nothing when it is none.</summary>
    private static IEnumerable<byte[]> ReadTransportStream(ReadOnlySpan<byte> data)
    {
        var start = 0;
        while (start < PacketBytes && !IsPacket(data, start)) start++;
        if (start == PacketBytes) return [];

        var tracks = new SortedDictionary<int, List<byte>>();
        for (var at = start; at + PacketBytes <= data.Length && data[at] == 0x47; at += PacketBytes)
        {
            var packet = data.Slice(at, PacketBytes);
            if ((packet[3] & 0x10) == 0) continue;
            var content = (packet[3] & 0x20) == 0 ? 4 : 5 + packet[4];
            // A new piece starts with a header of its own
            if ((packet[1] & 0x40) != 0 && content + 9 < PacketBytes && packet[content] == 0 && packet[content + 1] == 0 && packet[content + 2] == 1) content += 9 + packet[content + 8];
            if (content >= PacketBytes) continue;
            var track = ((packet[1] & 0x1F) << 8) | packet[2];
            if (!tracks.TryGetValue(track, out var bytes)) tracks[track] = bytes = [];
            bytes.AddRange(packet[content..]);
        }
        return tracks.Values.Select(bytes => bytes.ToArray());

        static bool IsPacket(ReadOnlySpan<byte> data, int at) =>
            at + (2 * PacketBytes) < data.Length && data[at] == 0x47 && data[at + PacketBytes] == 0x47 && data[at + (2 * PacketBytes)] == 0x47;
    }

    private static IcyMetadataResult WithFrameFormat(IcyMetadataResult info, ReadOnlySpan<byte> sound)
    {
        for (var at = 0; at + 7 < sound.Length; at++)
        {
            if (ReadFrame(sound[at..]) is not { } first) continue;

            // One match can be chance, so the next two frames have to be where the first says
            var end = at;
            var count = 0;
            var isSteady = true;
            while (end + 7 < sound.Length && ReadFrame(sound[end..]) is { } frame && frame.Codec == first.Codec && frame.SampleRate == first.SampleRate)
            {
                isSteady &= frame.BitrateKbps == first.BitrateKbps;
                end += frame.Length;
                count++;
            }
            if (count < 3) continue;

            // AAC frames don't name a bitrate, and MP3 with a changing one has no single value
            var bitrate = first.Codec == "AAC"
                ? (int)Math.Round((end - at) * 8d * first.SampleRate / 1024 / count / 1000 / 8) * 8
                : isSteady ? first.BitrateKbps : 0;
            return info with
            {
                Codec = first.Codec,
                BitrateKbps = info.BitrateKbps ?? (bitrate > 0 ? bitrate : null),
                // HE-AAC names half of its real rate
                SampleRateHz = first.Codec == "AAC" && first.SampleRate <= 24000 ? null : first.SampleRate,
                Channels = first.Channels > 0 ? first.Channels : null
            };
        }
        return info;
    }

    private static (string Codec, int Length, int BitrateKbps, int SampleRate, int Channels)? ReadFrame(ReadOnlySpan<byte> b)
    {
        if (b[0] != 0xFF) return null;
        if ((b[1] & 0xF6) == 0xF0) // AAC
        {
            var rate = (b[2] >> 2) & 0xF;
            var length = ((b[3] & 3) << 11) | (b[4] << 3) | (b[5] >> 5);
            return rate < AacSampleRates.Length && length > 7 ? ("AAC", length, 0, AacSampleRates[rate], ((b[2] & 1) << 2) | (b[3] >> 6)) : null;
        }

        var version = (b[1] >> 3) & 3; // 3: MPEG-1, 2: MPEG-2, 0: MPEG-2.5
        var bitrate = b[2] >> 4;
        var sampleRate = (b[2] >> 2) & 3;
        var layer = 4 - ((b[1] >> 1) & 3);
        if ((b[1] & 0xE0) != 0xE0 || layer is not (2 or 3) || version == 1 || bitrate is 0 or 15 || sampleRate == 3) return null;
        var isMpeg1 = version == 3;
        var kbps = (!isMpeg1 ? Mpeg2Bitrates : layer == 2 ? Mpeg1Layer2Bitrates : Mpeg1Bitrates)[bitrate];
        var hz = Mpeg1SampleRates[sampleRate] / (isMpeg1 ? 1 : version == 2 ? 2 : 4);
        return ($"MP{layer}", ((isMpeg1 || layer == 2 ? 144000 : 72000) * kbps / hz) + ((b[2] >> 1) & 1), kbps, hz, b[3] >> 6 == 3 ? 1 : 2);
    }

    /// <summary>Takes over what ffmpeg prints about the station that it converts.</summary>
    public static IcyMetadataResult WithFfmpegLine(IcyMetadataResult info, string line)
    {
        if (FfmpegStationRegex().Match(line) is { Success: true } text)
        {
            var isTitle = text.Groups[1].Value.Equals("StreamTitle", StringComparison.OrdinalIgnoreCase);
            var value = isTitle ? CleanStationText(text.Groups[2].Value) : CleanStationName(text.Groups[2].Value);
            return text.Groups[1].Value.ToLowerInvariant() switch
            {
                "icy-name" => info with { StationName = value },
                "icy-genre" => info with { Genre = value },
                "icy-br" => int.TryParse(value?.Split(',')[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var kbps) && kbps > 0 ? info with { BitrateKbps = kbps } : info,
                _ => info with { LiveInfo = value }
            };
        }
        if (info.SampleRateHz is null && FfmpegAudioRegex().Match(line) is { Success: true } audio)
        {
            int? Number(int group) => int.TryParse(audio.Groups[group].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var number) && number > 0 ? number : null;
            return info with
            {
                Codec = audio.Groups[1].Value.ToUpperInvariant() switch { "AC3" => "AC-3", "EAC3" => "E-AC-3", var name => name },
                SampleRateHz = Number(2),
                Channels = audio.Groups[3].Value switch { "mono" => 1, "stereo" => 2, var layout when layout.StartsWith("5.1", StringComparison.Ordinal) => 6, _ => null },
                BitrateKbps = info.BitrateKbps ?? Number(4)
            };
        }
        return info;
    }

    [GeneratedRegex(@"(?:^|\s|for )(icy-name|icy-genre|icy-br|StreamTitle)\s*:\s?(.*)$", RegexOptions.IgnoreCase)]
    private static partial Regex FfmpegStationRegex();

    [GeneratedRegex(@"Stream #0:\d+.*?: Audio: (\w+).*?, (\d+) Hz, ([^,]+)(?:, \w+)?(?:, (\d+) kb/s)?")]
    private static partial Regex FfmpegAudioRegex();
}
