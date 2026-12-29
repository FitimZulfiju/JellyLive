using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.LiveTv;
using MediaBrowser.Model.Dto;

namespace Jellyfin.Plugin.JellyLive.Services;

/// <summary>
/// Registers a lightweight placeholder Live TV channel with Jellyfin only when
/// JellyLive has at least one enabled direct source and no native tuner is configured.
/// This causes Jellyfin to expose the native "Live TV" view in the UI without
/// importing thousands of IPTV channels into Jellyfin's database or guide refresh.
/// </summary>
public sealed class JellyLiveNativeTvService : ILiveTvService
{
    public const string PlaceholderChannelId = "jellylive-native-placeholder";
    public const string PlaceholderChannelName = "JellyLive";

    private readonly IConfigurationManager _configurationManager;
    private readonly ILogger<JellyLiveNativeTvService> _logger;

    public JellyLiveNativeTvService(
        IConfigurationManager configurationManager,
        ILogger<JellyLiveNativeTvService> logger)
    {
        _configurationManager = configurationManager;
        _logger = logger;
    }

    public string Name => "JellyLive";

    public string HomePageUrl => "#/jellylive";

    public Task<IEnumerable<ChannelInfo>> GetChannelsAsync(CancellationToken cancellationToken)
    {
        var cfg = Plugin.Instance?.Configuration;
        var hasEnabledSource = cfg?.Enabled == true
            && cfg.Sources?.Any(s => s is not null && s.Enabled) == true;

        if (!hasEnabledSource)
        {
            return Task.FromResult<IEnumerable<ChannelInfo>>([]);
        }

        // If Jellyfin already has a native tuner configured (M3U / HDHomeRun / etc.),
        // don't pollute the native channel list with a placeholder entry.
        var hasNativeTuner = HasNativeTunerHost();
        if (hasNativeTuner)
        {
            return Task.FromResult<IEnumerable<ChannelInfo>>([]);
        }

        _logger.LogDebug("JellyLive: exposing placeholder channel so Jellyfin enables native Live TV view.");

        var channel = new ChannelInfo
        {
            Id = PlaceholderChannelId,
            Name = PlaceholderChannelName,
            Number = "0",
            ChannelType = ChannelType.TV,
            ChannelGroup = "JellyLive",
            HasImage = false
        };

        return Task.FromResult<IEnumerable<ChannelInfo>>([channel]);
    }

    private bool HasNativeTunerHost()
    {
        try
        {
            var opts = _configurationManager.GetConfiguration<LiveTvOptions>("livetv");
            return opts?.TunerHosts is { Length: > 0 };
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "JellyLive: could not read LiveTvOptions; assuming no native tuner host.");
            return false;
        }
    }

    public Task CancelTimerAsync(string timerId, CancellationToken cancellationToken)
        => Task.CompletedTask;

    public Task CancelSeriesTimerAsync(string timerId, CancellationToken cancellationToken)
        => Task.CompletedTask;

    public Task CreateTimerAsync(TimerInfo info, CancellationToken cancellationToken)
        => Task.CompletedTask;

    public Task CreateSeriesTimerAsync(SeriesTimerInfo info, CancellationToken cancellationToken)
        => Task.CompletedTask;

    public Task UpdateTimerAsync(TimerInfo info, CancellationToken cancellationToken)
        => Task.CompletedTask;

    public Task UpdateSeriesTimerAsync(SeriesTimerInfo info, CancellationToken cancellationToken)
        => Task.CompletedTask;

    public Task<IEnumerable<TimerInfo>> GetTimersAsync(CancellationToken cancellationToken)
        => Task.FromResult<IEnumerable<TimerInfo>>([]);

    public Task<SeriesTimerInfo> GetNewTimerDefaultsAsync(CancellationToken cancellationToken, ProgramInfo? program = null)
        => Task.FromResult(new SeriesTimerInfo());

    public Task<IEnumerable<SeriesTimerInfo>> GetSeriesTimersAsync(CancellationToken cancellationToken)
        => Task.FromResult<IEnumerable<SeriesTimerInfo>>([]);

    public Task<IEnumerable<ProgramInfo>> GetProgramsAsync(string channelId, DateTime startDateUtc, DateTime endDateUtc, CancellationToken cancellationToken)
        => Task.FromResult<IEnumerable<ProgramInfo>>([]);

    public Task<MediaSourceInfo> GetChannelStream(string channelId, string streamId, CancellationToken cancellationToken)
        => throw new NotSupportedException("Open JellyLive in the Jellyfin web UI or ChannelGrid to play direct IPTV sources.");

    public Task<List<MediaSourceInfo>> GetChannelStreamMediaSources(string channelId, CancellationToken cancellationToken)
        => Task.FromResult<List<MediaSourceInfo>>([]);

    public Task CloseLiveStream(string id, CancellationToken cancellationToken)
        => Task.CompletedTask;

    public Task ResetTuner(string id, CancellationToken cancellationToken)
        => Task.CompletedTask;
}
