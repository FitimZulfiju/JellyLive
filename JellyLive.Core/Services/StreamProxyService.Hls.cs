namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    private sealed class HlsRemuxSession
    {
        public required string Token { get; init; }
        public required string Key { get; init; }
        public required string Directory { get; init; }
        public required System.Diagnostics.Process Process { get; init; }
        public required bool ConvertsPicture { get; init; }
        public required int StartSeconds { get; init; }
        public DateTimeOffset LastAccessUtc { get; set; } = DateTimeOffset.UtcNow;

        public bool IsAlive
        {
            get
            {
                try { return !Process.HasExited; }
                catch { return false; }
            }
        }

        public void DisposeSafe()
        {
            try
            {
                if (!Process.HasExited)
                {
                    Process.Kill(entireProcessTree: true);
                }
            }
            catch { /* best effort */ }
            try { Process.Dispose(); } catch { /* best effort */ }
            try
            {
                if (System.IO.Directory.Exists(Directory))
                {
                    System.IO.Directory.Delete(Directory, recursive: true);
                }
            }
            catch { /* best effort */ }
        }
    }

    /// <summary>Is a conversion running? Then its playlist can be read again without a new stream address.</summary>
    public bool IsHlsRemuxRunning(string sessionKey, bool convertPicture = false, int startSeconds = 0) =>
        _hlsTokenByKey.TryGetValue(sessionKey, out var token) && _hlsSessionsByToken.TryGetValue(token, out var sess)
        && sess.IsAlive && sess.ConvertsPicture == convertPicture && sess.StartSeconds == startSeconds;

    /// <summary>Ends a conversion at once, so ffmpeg does not keep the connection to the provider.</summary>
    public void StopHlsRemux(string sessionKey)
    {
        if (_hlsTokenByKey.TryRemove(sessionKey, out var token) && _hlsSessionsByToken.TryRemove(token, out var sess))
        {
            sess.DisposeSafe();
        }
    }

    /// <summary>
    /// A closed browser tab never asks for the end of its conversion, so each one watches itself.
    /// A conversion that has finished, such as a whole movie, holds no connection and keeps its files.
    /// </summary>
    private async Task StopHlsRemuxWhenIdleAsync(HlsRemuxSession sess)
    {
        while (sess.IsAlive && _hlsSessionsByToken.ContainsKey(sess.Token))
        {
            if (sess.LastAccessUtc < DateTimeOffset.UtcNow - HlsAbandonedTimeout)
            {
                _hlsTokenByKey.TryRemove(new KeyValuePair<string, string>(sess.Key, sess.Token));
                if (_hlsSessionsByToken.TryRemove(sess.Token, out _)) sess.DisposeSafe();
                return;
            }
            await Task.Delay(TimeSpan.FromSeconds(5)).ConfigureAwait(false);
        }
    }

    private void PruneHlsSessions()
    {
        var cutoff = DateTimeOffset.UtcNow - HlsIdleTimeout;
        foreach (var (token, sess) in _hlsSessionsByToken)
        {
            if (sess.LastAccessUtc < cutoff || !sess.IsAlive)
            {
                if (_hlsSessionsByToken.TryRemove(token, out var removed))
                {
                    if (_hlsTokenByKey.TryGetValue(removed.Key, out var cur) && string.Equals(cur, token, StringComparison.Ordinal))
                    {
                        _hlsTokenByKey.TryRemove(removed.Key, out _);
                    }
                    removed.DisposeSafe();
                }
            }
        }
    }

    private async Task ReadFfmpegOutputAsync(TextReader output, string sessionKey, string targetUrl, string? stationKey)
    {
        var station = stationKey is null ? null : StartStation(stationKey, IcyMetadataResult.None);
        var problems = new StringBuilder();
        var isInput = true;
        try
        {
            while (await output.ReadLineAsync().ConfigureAwait(false) is { } line)
            {
                isInput &= !line.Contains("Output #0", StringComparison.Ordinal);
                if (line.Contains("[warning]", StringComparison.Ordinal) || line.Contains("[error]", StringComparison.Ordinal) || line.Contains("[fatal]", StringComparison.Ordinal))
                {
                    if (problems.Length < 800) problems.AppendLine(line);
                }
                else if (station is not null && (isInput || line.Contains("Metadata update for", StringComparison.Ordinal)))
                {
                    station.Info = WithFfmpegLine(station.Info, line);
                }
            }
        }
        catch { /* the conversion was ended */ }
        finally
        {
            if (station is not null) EndStation(stationKey!, station);
        }
        if (problems.Length > 0)
        {
            // The address holds the login of the provider account
            _logger?.LogWarning("JellyLive HLS remux stderr ({Key}): {Err}", sessionKey, problems.Replace(targetUrl, RedactedHost(targetUrl)).ToString());
        }
    }

    /// <param name="convertPicture">
    /// Also converts the picture, for channels whose picture the browser can't decode, such as interlaced H.264 without
    /// key frames or HEVC. This needs much more processor time than copying it.
    /// </param>
    /// <param name="startSeconds">Where a movie or episode begins.</param>
    public async Task<(string? Playlist, string? Error)> GetOrStartHlsRemuxPlaylistAsync(
        string sessionKey,
        string? targetUrl,
        string? userAgent,
        string segmentBasePath,
        CancellationToken cancellationToken,
        bool convertPicture = false,
        string? stationKey = null,
        int startSeconds = 0)
    {
        PruneHlsSessions();
        var ffmpegPath = FindToolPath("ffmpeg");
        if (string.IsNullOrEmpty(ffmpegPath))
        {
            return (null, "FFmpeg is not available on the Jellyfin server.");
        }

        HlsRemuxSession? sess = null;
        await _hlsLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            PruneHlsSessions();
            if (_hlsTokenByKey.TryGetValue(sessionKey, out var existingToken)
                && _hlsSessionsByToken.TryGetValue(existingToken, out var existing)
                && existing.IsAlive
                && existing.ConvertsPicture == convertPicture
                && existing.StartSeconds == startSeconds)
            {
                existing.LastAccessUtc = DateTimeOffset.UtcNow;
                sess = existing;
            }
            else if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var uri)
                || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                return (null, "Unsupported stream URL scheme.");
            }
            else
            {
                // End the other kind of conversion first, some providers allow a single connection
                StopHlsRemux(sessionKey);
                var token = Guid.NewGuid().ToString("N");
                var dir = Path.Combine(Path.GetTempPath(), "jellylive-hls", token);
                Directory.CreateDirectory(dir);
                var playlistPath = Path.Combine(dir, "live.m3u8");
                var segPattern = Path.Combine(dir, "seg%05d.ts");
                var ua = EffectiveUserAgent(userAgent);

                var psi = new System.Diagnostics.ProcessStartInfo
                {
                    FileName = ffmpegPath,
                    RedirectStandardOutput = false,
                    RedirectStandardError = true,
                    StandardErrorEncoding = Encoding.UTF8,
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                psi.ArgumentList.Add("-hide_banner");
                psi.ArgumentList.Add("-nostats");
                psi.ArgumentList.Add("-loglevel");
                psi.ArgumentList.Add(stationKey is null ? "level+warning" : "level+verbose"); // song titles are only in the details
                psi.ArgumentList.Add("-user_agent");
                psi.ArgumentList.Add(ua);
                psi.ArgumentList.Add("-reconnect");
                psi.ArgumentList.Add("1");
                psi.ArgumentList.Add("-reconnect_streamed");
                psi.ArgumentList.Add("1");
                psi.ArgumentList.Add("-reconnect_delay_max");
                psi.ArgumentList.Add("2");
                psi.ArgumentList.Add("-fflags");
                psi.ArgumentList.Add("+genpts+discardcorrupt");
                if (startSeconds > 0)
                {
                    psi.ArgumentList.Add("-ss");
                    psi.ArgumentList.Add(startSeconds.ToString(CultureInfo.InvariantCulture));
                }
                psi.ArgumentList.Add("-i");
                psi.ArgumentList.Add(targetUrl);
                psi.ArgumentList.Add("-map");
                psi.ArgumentList.Add("0:v:0?"); // radio stations have no picture
                psi.ArgumentList.Add("-map");
                psi.ArgumentList.Add("0:a:0?");
                foreach (var arg in HlsPictureArguments(convertPicture))
                {
                    psi.ArgumentList.Add(arg);
                }
                psi.ArgumentList.Add("-c:a");
                psi.ArgumentList.Add("aac");
                psi.ArgumentList.Add("-b:a");
                psi.ArgumentList.Add("128k");
                psi.ArgumentList.Add("-ac");
                psi.ArgumentList.Add("2");
                psi.ArgumentList.Add("-f");
                psi.ArgumentList.Add("hls");
                psi.ArgumentList.Add("-hls_time");
                psi.ArgumentList.Add("2");
                psi.ArgumentList.Add("-hls_list_size");
                psi.ArgumentList.Add("6");
                psi.ArgumentList.Add("-hls_flags");
                psi.ArgumentList.Add("delete_segments+append_list+independent_segments");
                psi.ArgumentList.Add("-hls_segment_filename");
                psi.ArgumentList.Add(segPattern);
                psi.ArgumentList.Add(playlistPath);

                var proc = System.Diagnostics.Process.Start(psi);
                if (proc is null)
                {
                    try { Directory.Delete(dir, recursive: true); } catch { /* best effort */ }
                    return (null, "Failed to start FFmpeg remux process.");
                }

                // Drain stderr asynchronously so ffmpeg never blocks on pipe buffer
                _ = Task.Run(() => ReadFfmpegOutputAsync(proc.StandardError, sessionKey, targetUrl, stationKey));

                sess = new HlsRemuxSession
                {
                    Token = token,
                    Key = sessionKey,
                    Directory = dir,
                    Process = proc,
                    ConvertsPicture = convertPicture,
                    StartSeconds = startSeconds,
                    LastAccessUtc = DateTimeOffset.UtcNow
                };
                _hlsSessionsByToken[token] = sess;
                _hlsTokenByKey[sessionKey] = token;
                _ = StopHlsRemuxWhenIdleAsync(sess);
            }
        }
        finally
        {
            _hlsLock.Release();
        }

        // Wait for live.m3u8 to contain at least one .ts segment. Converting the picture takes longer.
        var m3u8Path = Path.Combine(sess.Directory, "live.m3u8");
        var deadline = DateTimeOffset.UtcNow.AddSeconds(convertPicture ? 25 : 14);
        string? rawPlaylist = null;
        while (DateTimeOffset.UtcNow < deadline && !cancellationToken.IsCancellationRequested)
        {
            sess.LastAccessUtc = DateTimeOffset.UtcNow;
            if (File.Exists(m3u8Path))
            {
                try
                {
                    var text = await File.ReadAllTextAsync(m3u8Path, cancellationToken).ConfigureAwait(false);
                    if (text.Contains(".ts", StringComparison.OrdinalIgnoreCase))
                    {
                        rawPlaylist = text;
                        break;
                    }
                }
                catch (IOException)
                {
                    // Being written by ffmpeg right now; retry
                }
            }
            if (!sess.IsAlive)
            {
                break;
            }
            await Task.Delay(250, cancellationToken).ConfigureAwait(false);
        }

        if (string.IsNullOrEmpty(rawPlaylist))
        {
            if (!sess.IsAlive)
            {
                PruneHlsSessions();
                return (null, "FFmpeg exited before producing HLS segments.");
            }
            return (null, "Timed out waiting for HLS segments from FFmpeg.");
        }

        var prefix = $"{segmentBasePath.TrimEnd('/')}/{sess.Token}/";
        var lines = rawPlaylist.Split('\n');
        var sb = new StringBuilder(rawPlaylist.Length + 256);
        foreach (var raw in lines)
        {
            var line = raw.TrimEnd('\r');
            if (line.Length > 0 && !line.StartsWith('#') && line.EndsWith(".ts", StringComparison.OrdinalIgnoreCase))
            {
                var safeName = Path.GetFileName(line);
                sb.Append(prefix).Append(safeName).Append('\n');
            }
            else if (line.Length > 0)
            {
                sb.Append(line).Append('\n');
            }
        }
        return (sb.ToString(), null);
    }

    /// <summary>The ffmpeg options for the picture: a plain copy, or progressive H.264 of at most 1080 lines with a key frame every 2 seconds.</summary>
    public static IReadOnlyList<string> HlsPictureArguments(bool convertPicture) => convertPicture
        ?
        [
            "-vf", "yadif=deint=interlaced,scale=-2:'min(1080,ih)'",
            "-c:v", "libx264", "-preset", "superfast", "-crf", "23", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p",
            "-sc_threshold", "0", "-force_key_frames", "expr:gte(t,n_forced*2)"
        ]
        : ["-c:v", "copy"];

    public bool TryGetHlsSegmentPath(string token, string fileName, out string fullPath, out string contentType)
    {
        fullPath = string.Empty;
        contentType = "video/mp2t";
        if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(fileName))
        {
            return false;
        }
        if (!_hlsSessionsByToken.TryGetValue(token, out var sess))
        {
            return false;
        }
        var safeName = Path.GetFileName(fileName);
        if (!string.Equals(safeName, fileName, StringComparison.Ordinal)
            || (!HlsSegmentFileRegex().IsMatch(safeName) && !string.Equals(safeName, "live.m3u8", StringComparison.OrdinalIgnoreCase)))
        {
            return false;
        }
        var candidate = Path.Combine(sess.Directory, safeName);
        if (!File.Exists(candidate))
        {
            return false;
        }
        sess.LastAccessUtc = DateTimeOffset.UtcNow;
        fullPath = candidate;
        contentType = safeName.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase)
            ? "application/vnd.apple.mpegurl"
            : "video/mp2t";
        return true;
    }

    [GeneratedRegex(@"^seg\d+\.ts$", RegexOptions.IgnoreCase)]
    private static partial Regex HlsSegmentFileRegex();
}
