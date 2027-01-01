namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    public static bool NeedsAudioTranscode(string? codec)
        => !string.IsNullOrWhiteSpace(codec) && IncompatibleAudioCodecs.Contains(codec.Trim());

    public static string? FindToolPath(string toolName)
    {
        string[] candidates =
        [
            $"/usr/lib/jellyfin-ffmpeg/{toolName}",
            $"/usr/bin/{toolName}",
            $"/usr/local/bin/{toolName}"
        ];
        foreach (var path in candidates)
        {
            if (File.Exists(path)) return path;
        }

        var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        var ext = OperatingSystem.IsWindows() ? ".exe" : string.Empty;
        foreach (var dir in pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var full = Path.Combine(dir, toolName + ext);
            if (File.Exists(full)) return full;
        }

        return null;
    }

    public async Task<(string? Codec, double? Duration, bool NeedsTranscode, bool FfmpegAvailable)> ProbeAudioCodecAsync(
        string targetUrl,
        CancellationToken cancellationToken = default,
        string? userAgent = null)
    {
        var ua = EffectiveUserAgent(userAgent);
        var ffmpegPath = FindToolPath("ffmpeg");
        var ffprobePath = FindToolPath("ffprobe");
        if (string.IsNullOrEmpty(ffprobePath) || string.IsNullOrEmpty(ffmpegPath))
        {
            return (null, null, false, !string.IsNullOrEmpty(ffmpegPath));
        }

        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(targetUrl)));
        if (_audioProbeCache.TryGetValue(key, out var cached) && cached.ExpiresAt > DateTimeOffset.UtcNow)
        {
            return (cached.Codec, cached.Duration, NeedsAudioTranscode(cached.Codec), true);
        }

        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(8));

            var psi = new System.Diagnostics.ProcessStartInfo
            {
                FileName = ffprobePath,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            psi.ArgumentList.Add("-v");
            psi.ArgumentList.Add("error");
            psi.ArgumentList.Add("-select_streams");
            psi.ArgumentList.Add("a:0");
            psi.ArgumentList.Add("-show_entries");
            psi.ArgumentList.Add("stream=codec_name:format=duration");
            psi.ArgumentList.Add("-of");
            psi.ArgumentList.Add("default=noprint_wrappers=1");
            psi.ArgumentList.Add("-rw_timeout");
            psi.ArgumentList.Add("6000000");
            psi.ArgumentList.Add("-user_agent");
            psi.ArgumentList.Add(ua);
            psi.ArgumentList.Add("-i");
            psi.ArgumentList.Add(targetUrl);

            using var proc = System.Diagnostics.Process.Start(psi);
            if (proc is null) return (null, null, false, true);

            var output = await proc.StandardOutput.ReadToEndAsync(cts.Token).ConfigureAwait(false);
            await proc.WaitForExitAsync(cts.Token).ConfigureAwait(false);

            string? codec = null;
            double? duration = null;
            foreach (var rawLine in output.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (rawLine.StartsWith("codec_name=", StringComparison.OrdinalIgnoreCase))
                {
                    codec ??= rawLine["codec_name=".Length..].Trim().ToLowerInvariant();
                }
                else if (rawLine.StartsWith("duration=", StringComparison.OrdinalIgnoreCase)
                    && double.TryParse(rawLine["duration=".Length..].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedDur)
                    && parsedDur > 0 && double.IsFinite(parsedDur))
                {
                    duration = parsedDur;
                }
            }

            _audioProbeCache[key] = new ProbeCacheEntry(codec, duration, DateTimeOffset.UtcNow.Add(ProbeCacheTtl));
            return (codec, duration, NeedsAudioTranscode(codec), true);
        }
        catch
        {
            return (null, null, false, true);
        }
    }

    public double? GetCachedStreamDuration(string? key)
        => !string.IsNullOrEmpty(key) && _streamDurations.TryGetValue(key, out var d) && d > 0 ? d : null;

    public async Task ProxyAudioTranscodeAsync(
        HttpContext httpContext,
        string targetUrl,
        double startSeconds = 0,
        CancellationToken cancellationToken = default,
        string? userAgent = null,
        string? durationCacheKey = null)
    {
        var ua = EffectiveUserAgent(userAgent);
        var ffmpegPath = FindToolPath("ffmpeg");
        if (string.IsNullOrEmpty(ffmpegPath))
        {
            await ProxyAsync(httpContext, targetUrl, cancellationToken, ua).ConfigureAwait(false);
            return;
        }

        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            httpContext.Response.StatusCode = StatusCodes.Status400BadRequest;
            await httpContext.Response.WriteAsync("Unsupported stream URL scheme.", cancellationToken).ConfigureAwait(false);
            return;
        }

        var psi = new System.Diagnostics.ProcessStartInfo
        {
            FileName = ffmpegPath,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-hide_banner");
        psi.ArgumentList.Add("-nostats");
        psi.ArgumentList.Add("-loglevel");
        psi.ArgumentList.Add("info");
        psi.ArgumentList.Add("-user_agent");
        psi.ArgumentList.Add(ua);
        psi.ArgumentList.Add("-reconnect");
        psi.ArgumentList.Add("1");
        psi.ArgumentList.Add("-reconnect_streamed");
        psi.ArgumentList.Add("1");
        psi.ArgumentList.Add("-reconnect_delay_max");
        psi.ArgumentList.Add("2");
        if (startSeconds > 0.5 && double.IsFinite(startSeconds))
        {
            psi.ArgumentList.Add("-ss");
            psi.ArgumentList.Add(Math.Floor(startSeconds).ToString(CultureInfo.InvariantCulture));
        }
        psi.ArgumentList.Add("-i");
        psi.ArgumentList.Add(targetUrl);
        psi.ArgumentList.Add("-map");
        psi.ArgumentList.Add("0:v:0");
        psi.ArgumentList.Add("-map");
        psi.ArgumentList.Add("0:a:0?");
        psi.ArgumentList.Add("-c:v");
        psi.ArgumentList.Add("copy");
        psi.ArgumentList.Add("-c:a");
        psi.ArgumentList.Add("aac");
        psi.ArgumentList.Add("-b:a");
        psi.ArgumentList.Add("192k");
        psi.ArgumentList.Add("-ac");
        psi.ArgumentList.Add("2");
        psi.ArgumentList.Add("-movflags");
        psi.ArgumentList.Add("frag_keyframe+empty_moov+default_base_moof");
        psi.ArgumentList.Add("-f");
        psi.ArgumentList.Add("mp4");
        psi.ArgumentList.Add("pipe:1");

        using var proc = System.Diagnostics.Process.Start(psi);
        if (proc is null)
        {
            httpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
            return;
        }

        // Read stderr to the end, also after the duration was found: when its pipe is full, ffmpeg stops
        // writing the video too and playback freezes after a few minutes.
        var errReader = proc.StandardError;
        _ = Task.Run(async () =>
        {
            try
            {
                var wanted = !string.IsNullOrEmpty(durationCacheKey);
                string? line;
                while ((line = await errReader.ReadLineAsync().ConfigureAwait(false)) is not null)
                {
                    if (!wanted) continue;
                    if (ParseFfmpegDurationSeconds(line) is not { } secs) continue;
                    _streamDurations[durationCacheKey!] = secs;
                    wanted = false;
                }
            }
            catch { /* ffmpeg exited */ }
        });

        try
        {
            httpContext.Response.StatusCode = StatusCodes.Status200OK;
            httpContext.Response.ContentType = "video/mp4";
            await proc.StandardOutput.BaseStream.CopyToAsync(httpContext.Response.Body, cancellationToken).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            // Client closed stream
        }
        finally
        {
            try
            {
                if (!proc.HasExited) proc.Kill(entireProcessTree: true);
            }
            catch
            {
                /* noop */
            }
        }
    }

    private sealed record ProbeCacheEntry(string? Codec, double? Duration, DateTimeOffset ExpiresAt);

    public static double? ParseFfmpegDurationSeconds(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var m = FfmpegDurationRegex().Match(text);
        if (!m.Success) return null;
        if (!int.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var h)) return null;
        if (!int.TryParse(m.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var min)) return null;
        if (!double.TryParse(m.Groups[3].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var sec)) return null;
        var total = (h * 3600.0) + (min * 60.0) + sec;
        return total > 0 && double.IsFinite(total) ? total : null;
    }

    [GeneratedRegex(@"Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)", RegexOptions.IgnoreCase)]
    private static partial Regex FfmpegDurationRegex();
}
